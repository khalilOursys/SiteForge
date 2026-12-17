import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CATALOGUE_LIMITS,
  CATALOGUE_MESSAGES,
  type ManageOrderList,
  type ShopCatalogue,
  type ShopOrder,
} from '@siteforge/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import {
  CATEGORY_NOT_FOUND_MESSAGE,
  IMAGE_NOT_FOUND_MESSAGE,
  PRODUCT_NOT_FOUND_MESSAGE,
  SHOP_NOT_FOUND_MESSAGE,
} from '../src/catalogue/catalogue.service';
import { ORDER_MESSAGES } from '../src/catalogue/orders.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RATE_LIMIT_MESSAGES } from '../src/rate-limit/rate-limit';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { TERMS } from './auth-fixtures';

// Step 12: catalogue (owner), storefront and orders (public), against the local PostgreSQL 16
// (DATABASE_URL in backend/.env), with DATA_DIR pointed at a temporary folder. One app for the
// whole file, so the `order` rate limit (10 per 10 minutes per IP) counts every order request
// here: the last test uses up the rest.

/** A real 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/** A real 1×1 lossless WebP. */
const WEBP = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');

const CUSTOMER = {
  name: 'Camille Durand',
  email: ' Camille.Durand@Example.FR ',
  phone: '06 12 34 56 78',
  address: '12 rue des Lilas',
  postalCode: '69003',
  city: 'Lyon',
};

describe('Catalogue and orders (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let dataDir: string;
  const previousDataDir = process.env.DATA_DIR;
  const emails: string[] = [];
  let cookie: string;
  let shopId: string;

  const http = () => request(app.getHttpServer());

  async function newClient(): Promise<string> {
    const email = `catalogue-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client boutique', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  /**
   * A new site, marked published in the database: since step 13 the public routes answer only for
   * published sites (drafts: `test/publishing.e2e-spec.ts`), and they check nothing else.
   */
  async function newSite(owner: string, pack: 'ecommerce' | 'showcase' = 'ecommerce') {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', owner)
      .send({ name: 'Atelier Lin & Coton', pack })
      .expect(201);
    await prisma.site.update({ where: { id: res.body.id }, data: { status: 'published' } });
    return res.body.id as string;
  }

  const createCategory = async (siteId: string, body: Record<string, unknown>) =>
    (
      await http()
        .post(`/api/sites/${siteId}/categories`)
        .set('Cookie', cookie)
        .send(body)
        .expect(201)
    ).body as {
      id: string;
      imageUrl: string | null;
      position: number;
      parentId: string | null;
    };

  const createProduct = async (siteId: string, body: Record<string, unknown>) =>
    (
      await http()
        .post(`/api/sites/${siteId}/products`)
        .set('Cookie', cookie)
        .send(body)
        .expect(201)
    ).body as { id: string; price: number; stock: number; images: { id: string; url: string }[] };

  const order = (siteId: string, body: Record<string, unknown>) =>
    http().post(`/api/public/sites/${siteId}/orders`).send(body);

  /** The file on disk behind a `/api/files/…` URL. */
  const diskPath = (url: string) => join(dataDir, url.replace(/^\/api\/files\//, ''));

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-data-'));
    process.env.DATA_DIR = dataDir;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    cookie = await newClient();
    shopId = await newSite(cookie);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
  });

  describe('categories: the two-level rule', () => {
    it('creates a level-1 category with defaults, then a subcategory under it', async () => {
      const siteId = await newSite(cookie);
      const res = await http()
        .post(`/api/sites/${siteId}/categories`)
        .set('Cookie', cookie)
        .send({ name: '  Vêtements  ', description: 'Coton bio.' })
        .expect(201);
      expect(res.body).toMatchObject({
        name: 'Vêtements',
        description: 'Coton bio.',
        imageUrl: null,
        imageAlt: '',
        position: 0,
        visible: true,
        parentId: null,
      });
      const sub = await createCategory(siteId, {
        name: 'T-shirts',
        parentId: res.body.id,
        position: 1,
      });
      expect(sub).toMatchObject({ parentId: res.body.id });
    });

    it('refuses a third level, a parent from another site and an unknown parent', async () => {
      const siteId = await newSite(cookie);
      const otherSite = await newSite(cookie);
      const top = await createCategory(siteId, { name: 'Vêtements' });
      const sub = await createCategory(siteId, { name: 'T-shirts', parentId: top.id });
      const foreign = await createCategory(otherSite, { name: 'Ailleurs' });

      for (const parentId of [sub.id, foreign.id, randomUUID()]) {
        const res = await http()
          .post(`/api/sites/${siteId}/categories`)
          .set('Cookie', cookie)
          .send({ name: 'Trop profond', parentId })
          .expect(400);
        expect(res.body.message).toEqual([CATALOGUE_MESSAGES.invalidParent]);
      }
      const bad = await http()
        .post(`/api/sites/${siteId}/categories`)
        .set('Cookie', cookie)
        .send({ name: '', position: -1 })
        .expect(400);
      expect(bad.body.message).toEqual([
        CATALOGUE_MESSAGES.categoryNameRequired,
        CATALOGUE_MESSAGES.invalidPosition,
      ]);
    });

    it('refuses to make a parent a subcategory, or a category its own parent', async () => {
      const siteId = await newSite(cookie);
      const a = await createCategory(siteId, { name: 'A' });
      const b = await createCategory(siteId, { name: 'B' });
      await createCategory(siteId, { name: 'A1', parentId: a.id });

      const withChildren = await http()
        .patch(`/api/sites/${siteId}/categories/${a.id}`)
        .set('Cookie', cookie)
        .send({ parentId: b.id })
        .expect(400);
      expect(withChildren.body.message).toEqual([CATALOGUE_MESSAGES.parentHasChildren]);

      const self = await http()
        .patch(`/api/sites/${siteId}/categories/${b.id}`)
        .set('Cookie', cookie)
        .send({ parentId: b.id })
        .expect(400);
      expect(self.body.message).toEqual([CATALOGUE_MESSAGES.invalidParent]);

      // B (no children) can become a subcategory of A, and go back to level 1.
      await http()
        .patch(`/api/sites/${siteId}/categories/${b.id}`)
        .set('Cookie', cookie)
        .send({ parentId: a.id, visible: false })
        .expect(200)
        .expect((res) =>
          expect(res.body).toMatchObject({ parentId: a.id, visible: false, name: 'B' }),
        );
      await http()
        .patch(`/api/sites/${siteId}/categories/${b.id}`)
        .set('Cookie', cookie)
        .send({ parentId: null })
        .expect(200)
        .expect((res) => expect(res.body.parentId).toBeNull());
    });

    it('refuses to delete a category that still has subcategories or products (409)', async () => {
      const siteId = await newSite(cookie);
      const top = await createCategory(siteId, { name: 'Accessoires' });
      const sub = await createCategory(siteId, { name: 'Sacs', parentId: top.id });
      const product = await createProduct(siteId, {
        name: 'Cabas',
        categoryId: sub.id,
        price: 89.5,
      });
      const del = (id: string, status: number) =>
        http().delete(`/api/sites/${siteId}/categories/${id}`).set('Cookie', cookie).expect(status);

      // Step 23: nothing cascades; children first, then products.
      expect((await del(top.id, 409)).body.message).toEqual([
        CATALOGUE_MESSAGES.categoryHasChildren,
      ]);
      expect((await del(sub.id, 409)).body.message).toEqual([
        CATALOGUE_MESSAGES.categoryHasProducts,
      ]);
      expect(await prisma.category.count({ where: { siteId } })).toBe(2);

      await http()
        .delete(`/api/sites/${siteId}/products/${product.id}`)
        .set('Cookie', cookie)
        .expect(204);
      await del(sub.id, 204);
      await del(top.id, 204);
      expect(await prisma.category.count({ where: { siteId } })).toBe(0);
      expect((await del(top.id, 404)).body.message).toBe(CATEGORY_NOT_FOUND_MESSAGE);
    });

    it('puts a new or moved category after its siblings', async () => {
      const siteId = await newSite(cookie);
      const a = await createCategory(siteId, { name: 'A' });
      const b = await createCategory(siteId, { name: 'B' });
      const a1 = await createCategory(siteId, { name: 'A1', parentId: a.id });
      const a2 = await createCategory(siteId, { name: 'A2', parentId: a.id });
      expect([a.position, b.position, a1.position, a2.position]).toEqual([0, 1, 0, 1]);

      const moved = await http()
        .patch(`/api/sites/${siteId}/categories/${b.id}`)
        .set('Cookie', cookie)
        .send({ parentId: a.id })
        .expect(200);
      expect(moved.body).toMatchObject({ parentId: a.id, position: 2 });
      const back = await http()
        .patch(`/api/sites/${siteId}/categories/${a2.id}`)
        .set('Cookie', cookie)
        .send({ parentId: null })
        .expect(200);
      expect(back.body).toMatchObject({ parentId: null, position: 1 });
    });

    it('hides and shows a category', async () => {
      const siteId = await newSite(cookie);
      const a = await createCategory(siteId, { name: 'A' });
      const toggle = (visible: boolean) =>
        http()
          .patch(`/api/sites/${siteId}/categories/${a.id}`)
          .set('Cookie', cookie)
          .send({ visible })
          .expect(200);
      expect((await toggle(false)).body.visible).toBe(false);
      expect((await toggle(true)).body.visible).toBe(true);
      const bad = await http()
        .patch(`/api/sites/${siteId}/categories/${a.id}`)
        .set('Cookie', cookie)
        .send({ visible: 'non' })
        .expect(400);
      expect(bad.body.message).toEqual([CATALOGUE_MESSAGES.invalidVisible]);
    });

    it('reorders one level at a time (PUT categories/order)', async () => {
      const siteId = await newSite(cookie);
      const a = await createCategory(siteId, { name: 'A' });
      const b = await createCategory(siteId, { name: 'B' });
      const c = await createCategory(siteId, { name: 'C' });
      const b1 = await createCategory(siteId, { name: 'B1', parentId: b.id });
      const b2 = await createCategory(siteId, { name: 'B2', parentId: b.id });
      const put = (body: object) =>
        http().put(`/api/sites/${siteId}/categories/order`).set('Cookie', cookie).send(body);

      const top = await put({ parentId: null, ids: [c.id, a.id, b.id] }).expect(200);
      const names = (list: { name: string; parentId: string | null }[], parentId: string | null) =>
        list.filter((x) => x.parentId === parentId).map((x) => x.name);
      expect(names(top.body, null)).toEqual(['C', 'A', 'B']);
      const subs = await put({ parentId: b.id, ids: [b2.id, b1.id] }).expect(200);
      expect(names(subs.body, b.id)).toEqual(['B2', 'B1']);
      expect(names(subs.body, null)).toEqual(['C', 'A', 'B']);
      const owner = await http()
        .get(`/api/sites/${siteId}/catalogue`)
        .set('Cookie', cookie)
        .expect(200);
      expect(names(owner.body.categories, null)).toEqual(['C', 'A', 'B']);

      // Missing, duplicated, foreign or wrong-level ids; an empty list.
      const otherSite = await newSite(cookie);
      const foreign = await createCategory(otherSite, { name: 'Ailleurs' });
      for (const ids of [
        [a.id, b.id],
        [a.id, b.id, c.id, c.id],
        [a.id, b.id, foreign.id],
        [a.id, b.id, b1.id],
        [],
      ]) {
        const res = await put({ parentId: null, ids }).expect(400);
        expect(res.body.message).toEqual([CATALOGUE_MESSAGES.invalidCategoryOrder]);
      }
      // The parent must be a level-1 category of the site.
      for (const parentId of [b1.id, foreign.id, randomUUID()]) {
        const res = await put({ parentId, ids: [b1.id, b2.id] }).expect(400);
        expect(res.body.message).toEqual([CATALOGUE_MESSAGES.invalidParent]);
      }
      // Nothing moved; another client's site answers 404.
      const after = await prisma.category.findMany({
        where: { siteId, parentId: null },
        orderBy: { position: 'asc' },
      });
      expect(after.map((x) => x.name)).toEqual(['C', 'A', 'B']);
      const stranger = await newClient();
      await http()
        .put(`/api/sites/${siteId}/categories/order`)
        .set('Cookie', stranger)
        .send({ parentId: null, ids: [a.id, b.id, c.id] })
        .expect(404);
    });
  });

  describe('products', () => {
    it('stores euros as cents and answers in euros', async () => {
      const siteId = await newSite(cookie);
      const cat = await createCategory(siteId, { name: 'Robes' });
      const res = await http()
        .post(`/api/sites/${siteId}/products`)
        .set('Cookie', cookie)
        .send({
          name: 'Robe midi lin',
          categoryId: cat.id,
          price: 115,
          compareAtPrice: 139.9,
          stock: 7,
        })
        .expect(201);
      expect(res.body).toMatchObject({
        name: 'Robe midi lin',
        categoryId: cat.id,
        price: 115,
        compareAtPrice: 139.9,
        stock: 7,
        status: 'active',
        description: '',
        images: [],
      });
      const row = await prisma.product.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row.priceCents).toBe(11500);
      expect(row.compareAtPriceCents).toBe(13990);

      // A price change is checked against the stored crossed-out price.
      const tooHigh = await http()
        .patch(`/api/sites/${siteId}/products/${res.body.id}`)
        .set('Cookie', cookie)
        .send({ price: 150 })
        .expect(400);
      expect(tooHigh.body.message).toEqual([CATALOGUE_MESSAGES.compareAtNotHigher]);
      await http()
        .patch(`/api/sites/${siteId}/products/${res.body.id}`)
        .set('Cookie', cookie)
        .send({ price: 150, compareAtPrice: null, status: 'draft' })
        .expect(200)
        .expect((r) =>
          expect(r.body).toMatchObject({ price: 150, compareAtPrice: null, status: 'draft' }),
        );
    });

    it('refuses invalid fields and a category of another site, in French', async () => {
      const siteId = await newSite(cookie);
      const otherSite = await newSite(cookie);
      const foreign = await createCategory(otherSite, { name: 'Ailleurs' });

      const invalid = await http()
        .post(`/api/sites/${siteId}/products`)
        .set('Cookie', cookie)
        .send({ name: ' ', categoryId: 'x', price: 12.345, stock: -2, status: 'actif' })
        .expect(400);
      expect(invalid.body.message).toEqual([
        CATALOGUE_MESSAGES.productNameRequired,
        CATALOGUE_MESSAGES.categoryRequired,
        CATALOGUE_MESSAGES.invalidPrice,
        CATALOGUE_MESSAGES.invalidStock,
        CATALOGUE_MESSAGES.invalidStatus,
      ]);

      const crossSite = await http()
        .post(`/api/sites/${siteId}/products`)
        .set('Cookie', cookie)
        .send({ name: 'Produit', categoryId: foreign.id, price: 10 })
        .expect(400);
      expect(crossSite.body.message).toEqual([CATALOGUE_MESSAGES.categoryRequired]);

      const compare = await http()
        .post(`/api/sites/${siteId}/products`)
        .set('Cookie', cookie)
        .send({ name: 'Produit', categoryId: foreign.id, price: 10, compareAtPrice: 10 })
        .expect(400);
      expect(compare.body.message).toEqual([CATALOGUE_MESSAGES.compareAtNotHigher]);
    });

    it('uploads, serves and deletes product images; deleting the product removes its files', async () => {
      const siteId = await newSite(cookie);
      const cat = await createCategory(siteId, { name: 'Bijoux' });
      const product = await createProduct(siteId, { name: 'Bague', categoryId: cat.id, price: 45 });

      const first = await http()
        .post(`/api/sites/${siteId}/products/${product.id}/images`)
        .set('Cookie', cookie)
        .field('alt', 'Bague en argent, vue de face')
        .attach('file', PNG, { filename: 'bague.png', contentType: 'image/png' })
        .expect(201);
      // Step 23 (`product-image-limits`): the alt text is required.
      for (const alt of [undefined, '   ']) {
        const base = http()
          .post(`/api/sites/${siteId}/products/${product.id}/images`)
          .set('Cookie', cookie);
        const noAlt = await (alt === undefined ? base : base.field('alt', alt))
          .attach('file', PNG, { filename: 'bague-2.png', contentType: 'image/png' })
          .expect(400);
        expect(noAlt.body.message).toEqual([CATALOGUE_MESSAGES.imageAltRequired]);
      }
      const second = await http()
        .post(`/api/sites/${siteId}/products/${product.id}/images`)
        .set('Cookie', cookie)
        .field('alt', ' Bague portée ')
        .attach('file', WEBP, { filename: 'bague-2.webp', contentType: 'image/webp' })
        .expect(201);
      const images = second.body.images as { id: string; url: string; alt: string }[];
      expect(images).toHaveLength(2);
      expect(images[0]).toMatchObject({
        id: first.body.images[0].id,
        alt: 'Bague en argent, vue de face',
      });
      expect(images[1].alt).toBe('Bague portée');
      expect(images[0].url).toMatch(
        new RegExp(`^/api/files/products/${siteId}/[0-9a-f-]{36}\\.png$`),
      );
      expect(images[1].url).toMatch(/\.webp$/);
      await http().get(images[0].url).expect(200).expect('Content-Type', 'image/png');
      await http().get(images[1].url).expect(200).expect('Content-Type', 'image/webp');
      expect(await prisma.productImage.count({ where: { productId: product.id } })).toBe(2); // the refused uploads saved nothing

      // Product images: PNG, JPG or WebP; no SVG (unlike logos and category images).
      for (const [bytes, filename] of [
        [Buffer.from('pas une image'), 'x.png'],
        [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'x.svg'],
      ] as const) {
        const refused = await http()
          .post(`/api/sites/${siteId}/products/${product.id}/images`)
          .set('Cookie', cookie)
          .field('alt', 'Image')
          .attach('file', bytes, { filename, contentType: 'image/png' })
          .expect(415);
        expect(refused.body.message).toBe(CATALOGUE_MESSAGES.productImageType);
      }

      const afterDelete = await http()
        .delete(`/api/sites/${siteId}/products/${product.id}/images/${images[0].id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(afterDelete.body.images.map((i: { id: string }) => i.id)).toEqual([images[1].id]);
      expect(existsSync(diskPath(images[0].url))).toBe(false);
      await http()
        .delete(`/api/sites/${siteId}/products/${product.id}/images/${images[0].id}`)
        .set('Cookie', cookie)
        .expect(404)
        .expect((res) => expect(res.body.message).toBe(IMAGE_NOT_FOUND_MESSAGE));

      expect(existsSync(diskPath(images[1].url))).toBe(true);
      await http()
        .delete(`/api/sites/${siteId}/products/${product.id}`)
        .set('Cookie', cookie)
        .expect(204);
      expect(existsSync(diskPath(images[1].url))).toBe(false);
      await http()
        .patch(`/api/sites/${siteId}/products/${product.id}`)
        .set('Cookie', cookie)
        .send({ name: 'Disparu' })
        .expect(404)
        .expect((res) => expect(res.body.message).toBe(PRODUCT_NOT_FOUND_MESSAGE));
    });

    it('caps images at 6, edits alt texts and reorders them', async () => {
      const siteId = await newSite(cookie);
      const cat = await createCategory(siteId, { name: 'Bijoux' });
      const product = await createProduct(siteId, {
        name: 'Collier',
        categoryId: cat.id,
        price: 60,
      });
      const upload = (alt: string) =>
        http()
          .post(`/api/sites/${siteId}/products/${product.id}/images`)
          .set('Cookie', cookie)
          .field('alt', alt)
          .attach('file', PNG, { filename: 'collier.png', contentType: 'image/png' });
      let images: { id: string; alt: string; url: string }[] = [];
      for (let i = 1; i <= CATALOGUE_LIMITS.productImagesMax; i += 1) {
        images = (await upload(`Vue ${i}`).expect(201)).body.images;
      }
      expect(images.map((i) => i.alt)).toEqual([
        'Vue 1',
        'Vue 2',
        'Vue 3',
        'Vue 4',
        'Vue 5',
        'Vue 6',
      ]);
      const seventh = await upload('Vue 7').expect(400);
      expect(seventh.body.message).toEqual([CATALOGUE_MESSAGES.tooManyImages]);

      // Alt text: required, trimmed, at most 200 characters; 404 for an unknown image.
      const patch = (imageId: string, body: unknown) =>
        http()
          .patch(`/api/sites/${siteId}/products/${product.id}/images/${imageId}`)
          .set('Cookie', cookie)
          .send(body as object);
      const renamed = await patch(images[2].id, { alt: '  Collier sur le cou  ' }).expect(200);
      expect(renamed.body.images[2].alt).toBe('Collier sur le cou');
      for (const body of [{ alt: '' }, {}]) {
        const res = await patch(images[2].id, body).expect(400);
        expect(res.body.message).toEqual([CATALOGUE_MESSAGES.imageAltRequired]);
      }
      const long = await patch(images[2].id, { alt: 'x'.repeat(201) }).expect(400);
      expect(long.body.message).toEqual([CATALOGUE_MESSAGES.imageAltTooLong]);
      await patch(randomUUID(), { alt: 'Ailleurs' })
        .expect(404)
        .expect((res) => expect(res.body.message).toBe(IMAGE_NOT_FOUND_MESSAGE));

      // Order: every image once.
      const put = (ids: string[]) =>
        http()
          .put(`/api/sites/${siteId}/products/${product.id}/images/order`)
          .set('Cookie', cookie)
          .send({ ids });
      const ids = images.map((i) => i.id);
      const reversed = [...ids].reverse();
      const ordered = await put(reversed).expect(200);
      expect(ordered.body.images.map((i: { id: string }) => i.id)).toEqual(reversed);
      const owner = await http()
        .get(`/api/sites/${siteId}/catalogue`)
        .set('Cookie', cookie)
        .expect(200);
      expect(owner.body.products[0].images.map((i: { id: string }) => i.id)).toEqual(reversed);
      for (const bad of [
        ids.slice(1),
        [...ids.slice(1), ids[1]],
        [...ids.slice(1), randomUUID()],
        [],
      ]) {
        const res = await put(bad).expect(400);
        expect(res.body.message).toEqual([CATALOGUE_MESSAGES.invalidImageOrder]);
      }
      // A deleted image's file goes; the others keep their order.
      await http()
        .delete(`/api/sites/${siteId}/products/${product.id}/images/${reversed[0]}`)
        .set('Cookie', cookie)
        .expect(200)
        .expect((res) =>
          expect(res.body.images.map((i: { id: string }) => i.id)).toEqual(reversed.slice(1)),
        );
      expect(existsSync(diskPath(images[images.length - 1].url))).toBe(false);
    });

    it('saves a product in a subcategory with a EUR price and a stock (T049)', async () => {
      const siteId = await newSite(cookie);
      const top = await createCategory(siteId, { name: 'Maison' });
      const sub = await createCategory(siteId, { name: 'Bougies', parentId: top.id });
      const res = await http()
        .post(`/api/sites/${siteId}/products`)
        .set('Cookie', cookie)
        .send({ name: 'Bougie figue', categoryId: sub.id, price: 12.5, stock: 8, status: 'draft' })
        .expect(201);
      expect(res.body).toMatchObject({
        categoryId: sub.id,
        price: 12.5,
        stock: 8,
        status: 'draft',
      });
      const row = await prisma.product.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row).toMatchObject({ categoryId: sub.id, priceCents: 1250, stock: 8 });

      // Missing category, negative or non-numeric price, fractional stock: 400 in French.
      for (const [body, message] of [
        [{ name: 'X', price: 10 }, CATALOGUE_MESSAGES.categoryRequired],
        [{ name: 'X', categoryId: sub.id, price: -1 }, CATALOGUE_MESSAGES.invalidPrice],
        [{ name: 'X', categoryId: sub.id, price: '12,50' }, CATALOGUE_MESSAGES.invalidPrice],
        [{ name: 'X', categoryId: sub.id, price: 1, stock: 1.5 }, CATALOGUE_MESSAGES.invalidStock],
      ] as const) {
        const bad = await http()
          .post(`/api/sites/${siteId}/products`)
          .set('Cookie', cookie)
          .send(body)
          .expect(400);
        expect(bad.body.message).toEqual([message]);
      }
      // Moving it to a category of another site is refused too.
      const otherSite = await newSite(cookie);
      const foreign = await createCategory(otherSite, { name: 'Ailleurs' });
      const moved = await http()
        .patch(`/api/sites/${siteId}/products/${res.body.id}`)
        .set('Cookie', cookie)
        .send({ categoryId: foreign.id })
        .expect(400);
      expect(moved.body.message).toEqual([CATALOGUE_MESSAGES.categoryRequired]);
    });

    it('replaces a category image and deletes the old file', async () => {
      const siteId = await newSite(cookie);
      const cat = await createCategory(siteId, { name: 'Linge de maison' });
      const upload = () =>
        http()
          .post(`/api/sites/${siteId}/categories/${cat.id}/image`)
          .set('Cookie', cookie)
          .attach('file', PNG, { filename: 'linge.png', contentType: 'image/png' })
          .expect(200);
      const first = (await upload()).body as { imageUrl: string; imageAlt: string };
      expect(first.imageAlt).toBe('Linge de maison');
      const second = (await upload()).body as { imageUrl: string };
      expect(second.imageUrl).not.toBe(first.imageUrl);
      expect(existsSync(diskPath(first.imageUrl))).toBe(false);
      expect(existsSync(diskPath(second.imageUrl))).toBe(true);

      await http()
        .delete(`/api/sites/${siteId}/categories/${cat.id}`)
        .set('Cookie', cookie)
        .expect(204);
      expect(existsSync(diskPath(second.imageUrl))).toBe(false);
    });

    it("answers 404 on another client's site", async () => {
      const intruder = await newClient();
      await http()
        .get(`/api/sites/${shopId}/catalogue`)
        .set('Cookie', intruder)
        .expect(404)
        .expect((res) => expect(res.body.message).toBe(SITE_NOT_FOUND_MESSAGE));
      await http()
        .post(`/api/sites/${shopId}/categories`)
        .set('Cookie', intruder)
        .send({ name: 'Intrus' })
        .expect(404);
      await http().get(`/api/sites/${shopId}/orders`).set('Cookie', intruder).expect(404);
      await http().get(`/api/sites/${shopId}/catalogue`).expect(401);
    });
  });

  describe('public storefront and orders', () => {
    let tshirt: { id: string };
    let robe: { id: string };
    let draft: { id: string };
    let hiddenProduct: { id: string };

    beforeAll(async () => {
      const vetements = await createCategory(shopId, { name: 'Vêtements', position: 1 });
      const tshirts = await createCategory(shopId, { name: 'T-shirts', parentId: vetements.id });
      const robes = await createCategory(shopId, {
        name: 'Robes',
        parentId: vetements.id,
        position: 2,
      });
      await createCategory(shopId, { name: 'Vide', position: 3 });
      const cachee = await createCategory(shopId, { name: 'Cachée', visible: false, position: 4 });
      tshirt = await createProduct(shopId, {
        name: 'T-shirt Écru',
        categoryId: tshirts.id,
        price: 39,
        compareAtPrice: 49,
        stock: 18,
      });
      robe = await createProduct(shopId, {
        name: 'Robe lin',
        categoryId: robes.id,
        price: 115,
        stock: 2,
      });
      draft = await createProduct(shopId, {
        name: 'Brouillon',
        categoryId: tshirts.id,
        price: 10,
        stock: 5,
        status: 'draft',
      });
      hiddenProduct = await createProduct(shopId, {
        name: 'Produit caché',
        categoryId: cachee.id,
        price: 20,
        stock: 5,
      });
    });

    it('applies the visibility rules server-side, without a session', async () => {
      const res = await http().get(`/api/public/sites/${shopId}/catalogue`).expect(200);
      const body = res.body as ShopCatalogue;
      expect(body.categories.map((c) => c.name)).toEqual(['T-shirts', 'Vêtements', 'Robes']);
      expect(body.products.map((p) => p.name).sort()).toEqual(['Robe lin', 'T-shirt Écru']);

      // The owner still sees everything.
      const owner = await http()
        .get(`/api/sites/${shopId}/catalogue`)
        .set('Cookie', cookie)
        .expect(200);
      expect((owner.body as ShopCatalogue).categories).toHaveLength(5);
      expect((owner.body as ShopCatalogue).products).toHaveLength(4);
    });

    it('answers 404 for a showcase site and an unknown site', async () => {
      const showcase = await newSite(cookie, 'showcase');
      await http()
        .get(`/api/public/sites/${showcase}/catalogue`)
        .expect(404)
        .expect((res) => expect(res.body.message).toBe(SHOP_NOT_FOUND_MESSAGE));
      await http()
        .get(`/api/public/sites/${randomUUID()}/catalogue`)
        .expect(404)
        .expect((res) => expect(res.body.message).toBe(SITE_NOT_FOUND_MESSAGE));
      await order(showcase, { customer: CUSTOMER, items: [{ productId: tshirt.id, quantity: 1 }] })
        .expect(404)
        .expect((res) => expect(res.body.message).toBe(SHOP_NOT_FOUND_MESSAGE));
    });

    let placed: ShopOrder;

    it('recomputes prices from the database, decrements stock and saves the order', async () => {
      const res = await order(shopId, {
        customer: { ...CUSTOMER, notes: 'Sonner deux fois.' },
        items: [
          // Tampered fields are ignored: only ids and quantities are read.
          { productId: tshirt.id, quantity: 2, price: 0.01, unitPrice: 0.01 },
          { productId: robe.id, quantity: 1 },
          { productId: tshirt.id, quantity: 1 },
        ],
        total: 0.01,
      }).expect(201);
      placed = res.body as ShopOrder;
      expect(placed.reference).toMatch(/^CMD-[2-9A-HJ-NP-Z]{8}$/);
      expect(placed.status).toBe('new');
      expect(placed.items).toEqual([
        {
          productId: tshirt.id,
          name: 'T-shirt Écru',
          unitPrice: 39,
          quantity: 3,
          lineTotal: 117,
          vatRateBp: 2000,
          vat: 0,
        },
        {
          productId: robe.id,
          name: 'Robe lin',
          unitPrice: 115,
          quantity: 1,
          lineTotal: 115,
          vatRateBp: 2000,
          vat: 0,
        },
      ]);
      expect(placed.total).toBe(232);
      expect(placed.customer).toEqual({
        ...CUSTOMER,
        email: 'camille.durand@example.fr',
        notes: 'Sonner deux fois.',
      });

      const stock = await prisma.product.findMany({
        where: { id: { in: [tshirt.id, robe.id] } },
        select: { id: true, stock: true },
      });
      expect(Object.fromEntries(stock.map((p) => [p.id, p.stock]))).toEqual({
        [tshirt.id]: 15,
        [robe.id]: 1,
      });
      const row = await prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
      expect(row.totalCents).toBe(23200);

      // The owner's order page (step 49): the same order, plus its link and empty history.
      const owner = await http()
        .get(`/api/sites/${shopId}/orders/${placed.id}`)
        .set('Cookie', cookie)
        .expect(200);
      // `checkoutUrl` (step 28) is only in the answer to the visitor who placed it.
      const { checkoutUrl, ...shown } = placed as ShopOrder & { checkoutUrl: string | null };
      expect(checkoutUrl).toBeNull();
      expect(owner.body).toMatchObject({ ...shown, customerId: null, history: [] });
    });

    it('refuses short stock, drafts and hidden products with 409, saving nothing', async () => {
      const before = await prisma.order.count({ where: { siteId: shopId } });
      const res = await order(shopId, {
        customer: CUSTOMER,
        items: [
          { productId: robe.id, quantity: 2 },
          { productId: draft.id, quantity: 1 },
          { productId: hiddenProduct.id, quantity: 1 },
          { productId: randomUUID(), quantity: 1 },
        ],
      }).expect(409);
      expect(res.body.message).toEqual([
        ORDER_MESSAGES.notEnoughStock('Robe lin', 1),
        ORDER_MESSAGES.unavailableNamed('Brouillon'),
        ORDER_MESSAGES.unavailableNamed('Produit caché'),
        ORDER_MESSAGES.unavailable,
      ]);
      expect(await prisma.order.count({ where: { siteId: shopId } })).toBe(before);
      expect((await prisma.product.findUniqueOrThrow({ where: { id: robe.id } })).stock).toBe(1);
    });

    it('refuses invalid details and an empty cart with French messages', async () => {
      const res = await order(shopId, {
        customer: { ...CUSTOMER, email: 'pas-un-email', city: ' ' },
        items: [],
      }).expect(400);
      expect(res.body.message).toEqual([
        CATALOGUE_MESSAGES.customerEmailInvalid,
        CATALOGUE_MESSAGES.customerCityRequired,
        CATALOGUE_MESSAGES.cartEmpty,
      ]);
    });

    it('answers a filled honeypot like a real order but saves nothing', async () => {
      const before = await prisma.order.count({ where: { siteId: shopId } });
      const res = await order(shopId, {
        customer: CUSTOMER,
        items: [{ productId: tshirt.id, quantity: 1 }],
        website: 'https://spam.example',
      }).expect(201);
      expect(res.body).toMatchObject({ status: 'new', total: 39 });
      expect(await prisma.order.count({ where: { siteId: shopId } })).toBe(before);
      expect((await prisma.product.findUniqueOrThrow({ where: { id: tshirt.id } })).stock).toBe(15);
    });

    it('keeps the order lines when the product is deleted', async () => {
      await http()
        .delete(`/api/sites/${shopId}/products/${robe.id}`)
        .set('Cookie', cookie)
        .expect(204);
      const list = await http()
        .get(`/api/sites/${shopId}/orders`)
        .set('Cookie', cookie)
        .expect(200);
      const newest = (list.body as ManageOrderList).items[0];
      const owner = await http()
        .get(`/api/sites/${shopId}/orders/${newest.id}`)
        .set('Cookie', cookie)
        .expect(200);
      expect((owner.body as ShopOrder).items[1]).toEqual({
        productId: null,
        name: 'Robe lin',
        unitPrice: 115,
        quantity: 1,
        lineTotal: 115,
        vatRateBp: 2000,
        vat: 0,
      });
    });

    it('deleting a site removes its catalogue and orders', async () => {
      const siteId = await newSite(cookie);
      const top = await createCategory(siteId, { name: 'A' });
      const sub = await createCategory(siteId, { name: 'A1', parentId: top.id });
      const product = await createProduct(siteId, {
        name: 'P',
        categoryId: sub.id,
        price: 5,
        stock: 3,
      });
      await order(siteId, {
        customer: CUSTOMER,
        items: [{ productId: product.id, quantity: 1 }],
      }).expect(201);

      await prisma.site.delete({ where: { id: siteId } });
      expect(await prisma.category.count({ where: { siteId } })).toBe(0);
      expect(await prisma.product.count({ where: { siteId } })).toBe(0);
      expect(await prisma.order.count({ where: { siteId } })).toBe(0);
    });

    it('limits orders to 10 per 10 minutes per IP', async () => {
      let res: request.Response | undefined;
      for (let i = 0; i < 11; i++) {
        res = await order(shopId, { customer: CUSTOMER, items: [] });
        if (res.status === 429) break;
        expect(res.status).toBe(400);
      }
      expect(res?.status).toBe(429);
      expect(res?.body.message).toBe(RATE_LIMIT_MESSAGES.order);
      expect(res?.headers['retry-after']).toBeDefined();
    });
  });
});
