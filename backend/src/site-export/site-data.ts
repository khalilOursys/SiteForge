import * as argon2 from 'argon2';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../auth/dto';
import {
  Prisma,
  type Category,
  type Order,
  type OrderItem,
  type OrderStatusChange,
  type Page,
  type PrismaClient,
  type Product,
  type ProductImage,
  type Section,
  type ShopCustomer,
  type Site,
  type SiteDesign,
} from '../generated/prisma/client';
import { FILES_URL_PREFIX } from '../files/files.service';
import { readSnapshot } from '../publishing/published-snapshot';

/**
 * The seed of a Pack 2 export (step 31, T062; decisions `pack2-export-backend`, `pack2-export-db`,
 * `pack2-export-data` (b)): one site's rows, read from the platform's database and written into the
 * exported shop's own PostgreSQL on its first start, with the same ids (so the published snapshot,
 * the `/api/files/…` URLs and the orders' links stay valid).
 *
 * In it: the site (without its owner: `clientId` is left out), its pages and sections, the catalogue
 * (categories, products, product images), the shop's customer accounts (their Argon2 hashes: they
 * log in with the same password) and orders (lines, status history), and the custom designs the
 * site uses. Never: the client's SiteForge account and password hash (the owner comes from the
 * export's `.env`), sessions, the subscription and Stripe ids, contact messages, other sites.
 */
export const SITE_DATA_VERSION = 1;

/** JSON turns dates into strings: what the file holds. */
type Stored<T> = {
  [K in keyof T]: T[K] extends Date ? string : T[K] extends Date | null ? string | null : T[K];
};

export interface SiteData {
  version: typeof SITE_DATA_VERSION;
  exportedAt: string;
  site: Stored<Omit<Site, 'clientId'>>;
  pages: Stored<Page>[];
  sections: Stored<Section>[];
  designs: Stored<SiteDesign>[];
  categories: Stored<Category>[];
  products: Stored<Product>[];
  productImages: Stored<ProductImage>[];
  customers: Stored<ShopCustomer>[];
  orders: Stored<Order>[];
  orderItems: Stored<OrderItem>[];
  orderStatusChanges: Stored<OrderStatusChange>[];
}

type Db = Pick<
  PrismaClient,
  | 'client'
  | 'site'
  | 'page'
  | 'section'
  | 'siteDesign'
  | 'category'
  | 'product'
  | 'productImage'
  | 'shopCustomer'
  | 'order'
  | 'orderItem'
  | 'orderStatusChange'
  | '$transaction'
>;

/** Dates to ISO strings, like `JSON.stringify` (the shape the file holds). */
const stored = <T>(value: T): Stored<T> => JSON.parse(JSON.stringify(value)) as Stored<T>;
const storedRows = <T>(rows: T[]): Stored<T>[] => rows.map((row) => stored(row));

/**
 * One site's rows (see `SiteData`). The designs: the draft's active one and the one the published
 * snapshot shows, without their Stripe ids. Throws when the site doesn't exist.
 */
export async function collectSiteData(db: Db, siteId: string, now = new Date()): Promise<SiteData> {
  const found = await db.site.findUniqueOrThrow({ where: { id: siteId } });
  const { clientId: _owner, ...site } = found;
  const pages = await db.page.findMany({ where: { siteId }, orderBy: { position: 'asc' } });
  const designIds = new Set<string>();
  if (site.activeDesignId) designIds.add(site.activeDesignId);
  const snapshotDesign = site.publishedSnapshot
    ? readSnapshot(site.publishedSnapshot)?.design
    : null;
  if (snapshotDesign) designIds.add(snapshotDesign.id);
  const orders = await db.order.findMany({ where: { siteId }, orderBy: { createdAt: 'asc' } });
  const orderIds = orders.map((order) => order.id);
  const products = await db.product.findMany({ where: { siteId }, orderBy: { createdAt: 'asc' } });
  const [sections, designs, categories, productImages, customers, orderItems, orderStatusChanges] =
    await Promise.all([
      db.section.findMany({
        where: { pageId: { in: pages.map((page) => page.id) } },
        orderBy: [{ pageId: 'asc' }, { position: 'asc' }],
      }),
      db.siteDesign.findMany({ where: { siteId, id: { in: [...designIds] } } }),
      db.category.findMany({ where: { siteId }, orderBy: [{ position: 'asc' }, { id: 'asc' }] }),
      db.productImage.findMany({
        where: { productId: { in: products.map((product) => product.id) } },
        orderBy: [{ productId: 'asc' }, { position: 'asc' }],
      }),
      db.shopCustomer.findMany({ where: { siteId }, orderBy: { createdAt: 'asc' } }),
      db.orderItem.findMany({
        where: { orderId: { in: orderIds } },
        orderBy: [{ orderId: 'asc' }, { position: 'asc' }],
      }),
      db.orderStatusChange.findMany({
        where: { orderId: { in: orderIds } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
  return {
    version: SITE_DATA_VERSION,
    exportedAt: now.toISOString(),
    site: stored(site),
    pages: storedRows(pages),
    sections: storedRows(sections),
    designs: storedRows(
      designs.map((design) => ({
        ...design,
        stripeCheckoutSessionId: null,
        stripeInvoiceItemId: null,
      })),
    ),
    // Parents before their subcategories, for the import's foreign keys.
    categories: storedRows([
      ...categories.filter((category) => !category.parentId),
      ...categories.filter((category) => category.parentId),
    ]),
    products: storedRows(products),
    productImages: storedRows(productImages),
    customers: storedRows(customers),
    orders: storedRows(orders),
    orderItems: storedRows(orderItems),
    orderStatusChanges: storedRows(orderStatusChanges),
  };
}

/** The stored files folders a site's paths can point to (see `FilesService`). */
const SITE_FILE = /^(?:logos|products|images|designs)\/[0-9a-f-]{36}\/[A-Za-z0-9._/-]+$/;

/**
 * Every file the site's rows point to, as paths under DATA_DIR (`images/<siteId>/<uuid>.png`):
 * the path columns and every `/api/files/…` URL inside the plan, the snapshot, the brands…
 * Sorted, without duplicates; anything with `..` is ignored.
 */
export function siteDataFiles(data: SiteData): string[] {
  const paths = new Set<string>();
  const visit = (node: unknown): void => {
    if (typeof node === 'string') {
      const path = node.startsWith(FILES_URL_PREFIX) ? node.slice(FILES_URL_PREFIX.length) : node;
      if (SITE_FILE.test(path) && !path.split('/').includes('..')) paths.add(path);
    } else if (Array.isArray(node)) {
      node.forEach(visit);
    } else if (node && typeof node === 'object') {
      Object.values(node).forEach(visit);
    }
  };
  visit(data);
  return [...paths].sort();
}

/** The owner of the exported shop, from its `.env` (`OWNER_EMAIL`, `OWNER_PASSWORD`). */
export interface ShopOwner {
  email: string;
  password: string;
  name?: string;
}

/** French: these lines are printed to whoever starts the exported shop. */
export const OWNER_MESSAGES = {
  email: 'OWNER_EMAIL doit être une adresse e-mail valide (fichier .env).',
  password: `OWNER_PASSWORD doit contenir entre ${PASSWORD_MIN_LENGTH} et ${PASSWORD_MAX_LENGTH} caractères (fichier .env).`,
} as const;

/** The owner from environment values, or the French reason it is refused. */
export function parseShopOwner(
  env: Record<string, string | undefined>,
): { owner: ShopOwner } | { error: string } {
  const email = env.OWNER_EMAIL?.trim().toLowerCase() ?? '';
  const password = env.OWNER_PASSWORD ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { error: OWNER_MESSAGES.email };
  }
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return { error: OWNER_MESSAGES.password };
  }
  const name = env.OWNER_NAME?.trim();
  return { owner: { email, password, ...(name ? { name: name.slice(0, 100) } : {}) } };
}

const hash = (password: string) => argon2.hash(password, { type: argon2.argon2id });

/** `null` of a nullable Json column, which Prisma wants as `DbNull`. */
function jsonColumns<T extends object>(row: T, columns: readonly (keyof T)[]): T {
  const copy = { ...row } as Record<keyof T, unknown>;
  for (const column of columns) if (copy[column] === null) copy[column] = Prisma.DbNull;
  return copy as T;
}

export type ImportResult =
  | { imported: true; siteId: string }
  | { imported: false; siteId: string; passwordChanged: boolean };

/**
 * The exported shop's first start: when the database doesn't hold the site yet, creates the
 * owner's account (`owner`, an Argon2id hash) and every row of `data`, in one transaction. Later starts
 * import nothing (the shop's data is now its own) and only give the owner the password of `.env`
 * again when it changed (how the owner changes it: README). Returns what it did.
 */
export async function importSiteData(
  db: Db,
  data: SiteData,
  owner: ShopOwner,
): Promise<ImportResult> {
  if (data.version !== SITE_DATA_VERSION) {
    throw new Error(`seed/site.json: unknown version ${String(data.version)}`);
  }
  const existing = await db.site.findUnique({
    where: { id: data.site.id },
    select: { id: true, clientId: true },
  });
  if (existing) {
    const client = await db.client.findUnique({ where: { id: existing.clientId } });
    let passwordChanged = false;
    if (client) {
      const same = await argon2.verify(client.passwordHash, owner.password).catch(() => false);
      if (!same || client.email !== owner.email) {
        await db.client.update({
          where: { id: client.id },
          data: {
            email: owner.email,
            ...(same ? {} : { passwordHash: await hash(owner.password) }),
          },
        });
        passwordChanged = !same;
      }
    }
    return { imported: false, siteId: existing.id, passwordChanged };
  }

  const passwordHash = await hash(owner.password);
  const { site } = data;
  await db.$transaction(
    async (tx) => {
      const client = await tx.client.upsert({
        where: { email: owner.email },
        update: { passwordHash, deletedAt: null },
        create: { email: owner.email, name: owner.name ?? site.name, passwordHash },
      });
      await tx.site.create({
        data: jsonColumns({ ...site, clientId: client.id, activeDesignId: null, deletedAt: null }, [
          'planMeta',
          'reassurance',
          'faq',
          'legal',
          'brands',
          'publishedSnapshot',
        ]) as Prisma.SiteUncheckedCreateInput,
      });
      await tx.siteDesign.createMany({
        data: data.designs.map((design) =>
          jsonColumns(design, ['markers', 'checks', 'recipe']),
        ) as Prisma.SiteDesignCreateManyInput[],
      });
      await tx.page.createMany({ data: data.pages as Prisma.PageCreateManyInput[] });
      await tx.section.createMany({ data: data.sections as Prisma.SectionCreateManyInput[] });
      await tx.category.createMany({
        data: data.categories as Prisma.CategoryCreateManyInput[],
      });
      await tx.product.createMany({ data: data.products as Prisma.ProductCreateManyInput[] });
      await tx.productImage.createMany({
        data: data.productImages as Prisma.ProductImageCreateManyInput[],
      });
      await tx.shopCustomer.createMany({
        data: data.customers as Prisma.ShopCustomerCreateManyInput[],
      });
      await tx.order.createMany({ data: data.orders as Prisma.OrderCreateManyInput[] });
      await tx.orderItem.createMany({ data: data.orderItems as Prisma.OrderItemCreateManyInput[] });
      await tx.orderStatusChange.createMany({
        data: data.orderStatusChanges as Prisma.OrderStatusChangeCreateManyInput[],
      });
      if (site.activeDesignId && data.designs.some((d) => d.id === site.activeDesignId)) {
        await tx.site.update({
          where: { id: site.id },
          data: { activeDesignId: site.activeDesignId },
        });
      }
    },
    { timeout: 60_000 },
  );
  return { imported: true, siteId: site.id };
}
