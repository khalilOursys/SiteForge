// Pack 2 catalogue and orders (step 12): request schemas, response shapes and the storefront
// visibility rule, shared by the API and the frontend. Prices are euros in the API and the UI and
// integer cents in the database (decision `price-storage`). Messages are French: owners and shop
// visitors see them. Enum values are English (decision `enum-values`): the UI shows « actif »,
// « brouillon », « nouvelle ».
import { z } from 'zod';
import { CATALOGUE_LIMITS, CATALOGUE_MESSAGES } from './shop-rules.js';
import {
  DEFAULT_VAT_RATE_BP,
  IN_PERSON_MEANS,
  PAYMENT_METHODS,
  SHOP_PAYMENT_MESSAGES,
  VAT_STATUSES,
  isVatRateBp,
  type InPersonMean,
  type PaymentMethod,
  type PaymentStatus,
  type ShopCheckoutSettings,
  type StripeAccountState,
  type VatStatus,
} from './shop-payment.js';

export const PRODUCT_STATUSES = ['active', 'draft'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/**
 * The order workflow (step 49, decision `order-statuses`): its labels and allowed changes are in
 * `shop-manage.ts`.
 */
export const ORDER_STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// ---------------------------------------------------------------------------------------------
// Money

/** Euros → integer cents. Callers check `isEuroAmount()` first. */
export function eurosToCents(euros: number): number {
  return Math.round(euros * 100);
}

/** Integer cents → euros (exact for the amounts the API stores). */
export function centsToEuros(cents: number): number {
  return cents / 100;
}

/** A finite amount of at least 0 euros, at most `priceMax`, with at most two decimals. */
export function isEuroAmount(value: number): boolean {
  if (!Number.isFinite(value) || value < 0 || value > CATALOGUE_LIMITS.priceMax) return false;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

/** The crossed-out price must be strictly higher than the selling price (cents or euros). */
export function compareAtPriceError(price: number, compareAtPrice: number | null): string | null {
  return compareAtPrice !== null && compareAtPrice <= price
    ? CATALOGUE_MESSAGES.compareAtNotHigher
    : null;
}

// ---------------------------------------------------------------------------------------------
// Owner requests (session required)

const uuid = (message: string) => z.string({ error: message }).regex(/^[0-9a-f-]{36}$/i, message);
const euros = (message: string) => z.number({ error: message }).refine(isEuroAmount, { message });

const categoryFields = {
  name: z
    .string({ error: CATALOGUE_MESSAGES.categoryNameRequired })
    .trim()
    .min(1, CATALOGUE_MESSAGES.categoryNameRequired)
    .max(CATALOGUE_LIMITS.categoryNameMax, CATALOGUE_MESSAGES.categoryNameTooLong),
  description: z
    .string()
    .trim()
    .max(CATALOGUE_LIMITS.categoryDescriptionMax, CATALOGUE_MESSAGES.categoryDescriptionTooLong),
  imageAlt: z.string().trim().max(CATALOGUE_LIMITS.imageAltMax, CATALOGUE_MESSAGES.imageAltTooLong),
  position: z
    .number({ error: CATALOGUE_MESSAGES.invalidPosition })
    .int(CATALOGUE_MESSAGES.invalidPosition)
    .min(0, CATALOGUE_MESSAGES.invalidPosition)
    .max(CATALOGUE_LIMITS.positionMax, CATALOGUE_MESSAGES.invalidPosition),
  visible: z.boolean({ error: CATALOGUE_MESSAGES.invalidVisible }),
  /** null = level-1 category. The service checks that it is a level-1 category of the site. */
  parentId: uuid(CATALOGUE_MESSAGES.invalidParent).nullable(),
};

/**
 * `POST /api/sites/:id/categories`. The image is uploaded separately (multipart). Without
 * `position`, the category goes after its siblings (step 23).
 */
export const categoryCreateSchema = z.object({
  name: categoryFields.name,
  description: categoryFields.description.default(''),
  imageAlt: categoryFields.imageAlt.default(''),
  position: categoryFields.position.optional(),
  visible: categoryFields.visible.default(true),
  parentId: categoryFields.parentId.default(null),
});
export type CategoryCreateInput = z.input<typeof categoryCreateSchema>;

/**
 * `PATCH /api/sites/:id/categories/:categoryId`: a field left out is unchanged. `{ visible }`
 * hides or shows it. A category moved under another parent without `position` goes last there.
 */
export const categoryUpdateSchema = z.object(categoryFields).partial();
export type CategoryUpdateInput = z.input<typeof categoryUpdateSchema>;

/**
 * `PUT /api/sites/:id/categories/order` (step 23): the new order of one level, i.e. every
 * level-1 category (`parentId: null`) or every subcategory of one parent, each id once.
 */
export const categoryOrderSchema = z.object({
  parentId: uuid(CATALOGUE_MESSAGES.invalidParent).nullable(),
  ids: z
    .array(uuid(CATALOGUE_MESSAGES.invalidCategoryOrder), {
      error: CATALOGUE_MESSAGES.invalidCategoryOrder,
    })
    .min(1, CATALOGUE_MESSAGES.invalidCategoryOrder)
    .max(CATALOGUE_LIMITS.positionMax + 1, CATALOGUE_MESSAGES.invalidCategoryOrder)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: CATALOGUE_MESSAGES.invalidCategoryOrder,
    }),
});
export type CategoryOrderInput = z.input<typeof categoryOrderSchema>;

const productFields = {
  name: z
    .string({ error: CATALOGUE_MESSAGES.productNameRequired })
    .trim()
    .min(1, CATALOGUE_MESSAGES.productNameRequired)
    .max(CATALOGUE_LIMITS.productNameMax, CATALOGUE_MESSAGES.productNameTooLong),
  categoryId: uuid(CATALOGUE_MESSAGES.categoryRequired),
  description: z
    .string()
    .trim()
    .max(CATALOGUE_LIMITS.productDescriptionMax, CATALOGUE_MESSAGES.productDescriptionTooLong),
  /** Euros, e.g. 12.5. */
  price: euros(CATALOGUE_MESSAGES.invalidPrice),
  /** Euros, or null for none. */
  compareAtPrice: euros(CATALOGUE_MESSAGES.invalidCompareAtPrice).nullable(),
  stock: z
    .number({ error: CATALOGUE_MESSAGES.invalidStock })
    .int(CATALOGUE_MESSAGES.invalidStock)
    .min(0, CATALOGUE_MESSAGES.invalidStock)
    .max(CATALOGUE_LIMITS.stockMax, CATALOGUE_MESSAGES.invalidStock),
  status: z.enum(PRODUCT_STATUSES, { error: CATALOGUE_MESSAGES.invalidStatus }),
  /** VAT rate in basis points (step 28, `VAT_RATES_BP`); ignored while the shop is under the franchise. */
  vatRateBp: z
    .number({ error: SHOP_PAYMENT_MESSAGES.invalidVatRate })
    .refine(isVatRateBp, { message: SHOP_PAYMENT_MESSAGES.invalidVatRate }),
};

/** `POST /api/sites/:id/products`. Images are uploaded separately (multipart). */
export const productCreateSchema = z
  .object({
    name: productFields.name,
    categoryId: productFields.categoryId,
    description: productFields.description.default(''),
    price: productFields.price,
    compareAtPrice: productFields.compareAtPrice.default(null),
    stock: productFields.stock.default(0),
    status: productFields.status.default('active'),
    vatRateBp: productFields.vatRateBp.default(DEFAULT_VAT_RATE_BP),
  })
  .superRefine((value, ctx) => {
    const error = compareAtPriceError(value.price, value.compareAtPrice);
    if (error) ctx.addIssue({ code: 'custom', path: ['compareAtPrice'], message: error });
  });
export type ProductCreateInput = z.input<typeof productCreateSchema>;

/**
 * `PATCH /api/sites/:id/products/:productId`: a field left out is unchanged. The service checks
 * the crossed-out price against the merged product.
 */
export const productUpdateSchema = z.object(productFields).partial();
export type ProductUpdateInput = z.input<typeof productUpdateSchema>;

/**
 * Product image formats (decision `product-image-limits`): no SVG, unlike logos and category
 * images. The API checks the file's bytes; the MIME types are the browser's quick check.
 */
export const PRODUCT_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
/** `accept` attribute of the product image file input. */
export const PRODUCT_IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';

/** Required alt text of a product image (multipart `alt` on upload, JSON on update). */
export const productImageAltSchema = z
  .string({ error: CATALOGUE_MESSAGES.imageAltRequired })
  .trim()
  .min(1, CATALOGUE_MESSAGES.imageAltRequired)
  .max(CATALOGUE_LIMITS.imageAltMax, CATALOGUE_MESSAGES.imageAltTooLong);

/** `PATCH /api/sites/:id/products/:productId/images/:imageId` (step 23): the alt text. */
export const productImageUpdateSchema = z.object({ alt: productImageAltSchema });
export type ProductImageUpdateInput = z.input<typeof productImageUpdateSchema>;

/** `PUT /api/sites/:id/products/:productId/images/order` (step 23): every image id once. */
export const productImageOrderSchema = z.object({
  ids: z
    .array(uuid(CATALOGUE_MESSAGES.invalidImageOrder), {
      error: CATALOGUE_MESSAGES.invalidImageOrder,
    })
    .min(1, CATALOGUE_MESSAGES.invalidImageOrder)
    .max(CATALOGUE_LIMITS.productImagesMax, CATALOGUE_MESSAGES.invalidImageOrder)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: CATALOGUE_MESSAGES.invalidImageOrder,
    }),
});
export type ProductImageOrderInput = z.input<typeof productImageOrderSchema>;

/**
 * A price typed in a form, French or English style (« 12,50 », « 12.5 », « 1 200 », « 12,50 € »)
 * → euros, or null when it isn't an amount with at most two decimals (`isEuroAmount()`).
 */
export function parseEuroInput(value: string): number | null {
  const compact = value.replace(/[\s\u00a0\u202f€]/g, '');
  if (!/^\d+([.,]\d{1,2})?$/.test(compact)) return null;
  const euros = Number(compact.replace(',', '.'));
  return isEuroAmount(euros) ? euros : null;
}

/** Euros → the value a price field shows when editing (« 12,50 »). */
export function formatEuroInput(euros: number): string {
  return euros.toFixed(2).replace('.', ',');
}

// ---------------------------------------------------------------------------------------------
// Public order (storefront visitors, no session)

const requiredText = (max: number, message: string) =>
  z.string({ error: message }).trim().min(1, message).max(max, CATALOGUE_MESSAGES.fieldTooLong);

export const orderCustomerSchema = z.object({
  name: requiredText(CATALOGUE_LIMITS.customerNameMax, CATALOGUE_MESSAGES.customerNameRequired),
  email: z
    .string({ error: CATALOGUE_MESSAGES.customerEmailInvalid })
    .trim()
    .toLowerCase()
    .max(CATALOGUE_LIMITS.customerEmailMax, CATALOGUE_MESSAGES.customerEmailInvalid)
    .pipe(z.email(CATALOGUE_MESSAGES.customerEmailInvalid)),
  phone: requiredText(CATALOGUE_LIMITS.customerPhoneMax, CATALOGUE_MESSAGES.customerPhoneRequired),
  address: requiredText(
    CATALOGUE_LIMITS.customerAddressMax,
    CATALOGUE_MESSAGES.customerAddressRequired,
  ),
  postalCode: requiredText(
    CATALOGUE_LIMITS.customerPostalCodeMax,
    CATALOGUE_MESSAGES.customerPostalCodeRequired,
  ),
  city: requiredText(CATALOGUE_LIMITS.customerCityMax, CATALOGUE_MESSAGES.customerCityRequired),
  notes: z
    .string()
    .trim()
    .max(CATALOGUE_LIMITS.customerNotesMax, CATALOGUE_MESSAGES.fieldTooLong)
    .default(''),
});
export type OrderCustomerInput = z.input<typeof orderCustomerSchema>;

/**
 * `POST /api/public/sites/:id/orders`: the visitor's cart (decision `cart-storage`: kept in the
 * browser) and details. Only product ids and quantities are taken: the server reads the prices,
 * names and stock from the database.
 */
export const orderRequestSchema = z.object({
  customer: orderCustomerSchema,
  items: z
    .array(
      z.object({
        productId: uuid(CATALOGUE_MESSAGES.invalidProduct),
        quantity: z
          .number({ error: CATALOGUE_MESSAGES.invalidQuantity })
          .int(CATALOGUE_MESSAGES.invalidQuantity)
          .min(1, CATALOGUE_MESSAGES.invalidQuantity)
          .max(CATALOGUE_LIMITS.orderQuantityMax, CATALOGUE_MESSAGES.invalidQuantity),
      }),
      { error: CATALOGUE_MESSAGES.cartEmpty },
    )
    .min(1, CATALOGUE_MESSAGES.cartEmpty)
    .max(CATALOGUE_LIMITS.orderLinesMax, CATALOGUE_MESSAGES.tooManyLines),
  /**
   * The payment method the customer chose (step 28, decision `shop-payment-modes`), among those the
   * shop offers (the public catalogue's `checkout`). Left out: in person.
   */
  paymentMethod: z
    .enum(PAYMENT_METHODS, { error: SHOP_PAYMENT_MESSAGES.invalidMethod })
    .default('in_person'),
  /** Honeypot, as on the contact form: a filled value gets a fake receipt and nothing is saved. */
  website: z.string().max(200).optional(),
});
export type OrderRequestInput = z.input<typeof orderRequestSchema>;
/** What the server works with after parsing (trimmed, email lowercased, `notes` defaulted). */
export type OrderRequest = z.output<typeof orderRequestSchema>;

// ---------------------------------------------------------------------------------------------
// Responses

export interface ShopCategory {
  id: string;
  /** null for a level-1 category. */
  parentId: string | null;
  name: string;
  description: string;
  /** Served image (`/api/files/products/…`), or null. */
  imageUrl: string | null;
  imageAlt: string;
  position: number;
  visible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShopProductImage {
  id: string;
  url: string;
  alt: string;
}

export interface ShopProduct {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  /** Euros. */
  price: number;
  /** Euros, or null. */
  compareAtPrice: number | null;
  stock: number;
  status: ProductStatus;
  /** VAT rate in basis points (step 28): 2000, 1000, 550 or 210. */
  vatRateBp: number;
  /** In display order. */
  images: ShopProductImage[];
  createdAt: string;
  updatedAt: string;
}

/** The whole catalogue of a site: categories by position, products newest first. */
export interface ShopCatalogue {
  categories: ShopCategory[];
  products: ShopProduct[];
}

/** `GET /api/public/sites/:id/catalogue`: the catalogue and what the checkout offers (step 28). */
export interface PublicShopCatalogue extends ShopCatalogue {
  checkout: ShopCheckoutSettings;
}

export interface ShopOrderItem {
  /** null once the product has been deleted; the name and price are the order-time snapshot. */
  productId: string | null;
  name: string;
  /** Euros. */
  unitPrice: number;
  quantity: number;
  /** Euros. */
  lineTotal: number;
  /** The product's VAT rate when ordered, basis points (step 28). */
  vatRateBp: number;
  /** The VAT included in `lineTotal`, euros; 0 under the franchise. */
  vat: number;
}

export interface ShopOrderCustomer {
  name: string;
  email: string;
  phone: string;
  address: string;
  postalCode: string;
  city: string;
  notes: string;
}

export interface ShopOrder {
  id: string;
  /** Shown to the visitor and the owner, e.g. « CMD-7K2M9QXA ». */
  reference: string;
  status: OrderStatus;
  customer: ShopOrderCustomer;
  items: ShopOrderItem[];
  /** Euros. */
  total: number;
  /** How the customer pays (step 28). */
  paymentMethod: PaymentMethod;
  /** Separate from `status` (the processing). */
  paymentStatus: PaymentStatus;
  /** The shop's VAT status when the order was placed. */
  vatStatus: VatStatus;
  /** The VAT included in `total`, euros; 0 under the franchise. */
  vatTotal: number;
  /** When the online payment succeeded, or null. */
  paidAt: string | null;
  createdAt: string;
}

/**
 * `POST /api/public/sites/:id/orders`: the order, and for an online payment the url of Stripe's
 * payment page to go to (null for an order paid in person).
 */
export interface PlacedShopOrder extends ShopOrder {
  checkoutUrl: string | null;
}

// ---------------------------------------------------------------------------------------------
// The shop's payment settings (step 28, owner)

/**
 * `PATCH /api/sites/:id/payments`: a field left out is unchanged. The service checks the merged
 * settings keep at least one payment method on.
 */
export const shopPaymentSettingsSchema = z
  .object({
    vatStatus: z.enum(VAT_STATUSES, { error: SHOP_PAYMENT_MESSAGES.invalidVatStatus }),
    onlineEnabled: z.boolean({ error: SHOP_PAYMENT_MESSAGES.noMethod }),
    inPersonEnabled: z.boolean({ error: SHOP_PAYMENT_MESSAGES.noMethod }),
    inPersonMeans: z
      .array(z.enum(IN_PERSON_MEANS, { error: SHOP_PAYMENT_MESSAGES.invalidMeans }), {
        error: SHOP_PAYMENT_MESSAGES.invalidMeans,
      })
      .max(IN_PERSON_MEANS.length, SHOP_PAYMENT_MESSAGES.invalidMeans)
      .transform((means) => IN_PERSON_MEANS.filter((mean) => means.includes(mean))),
  })
  .partial();
export type ShopPaymentSettingsInput = z.input<typeof shopPaymentSettingsSchema>;

/** `GET /api/sites/:id/payments`: the settings and the Stripe account's state (never its keys). */
export interface ShopPaymentSettings {
  vatStatus: VatStatus;
  onlineEnabled: boolean;
  inPersonEnabled: boolean;
  inPersonMeans: InPersonMean[];
  stripe: {
    state: StripeAccountState;
    chargesEnabled: boolean;
    payoutsEnabled: boolean;
    detailsSubmitted: boolean;
  };
  /** What the shop's checkout offers with these settings. */
  checkout: ShopCheckoutSettings;
  /** SiteForge has Stripe set up (`STRIPE_SECRET_KEY`): otherwise onboarding answers 503. */
  providerConfigured: boolean;
}

/** `POST /api/sites/:id/payments/onboarding`: Stripe's onboarding page to open (single use). */
export interface ShopOnboardingLink {
  url: string;
}

// ---------------------------------------------------------------------------------------------
// Storefront visibility (ported from frontend `src/lib/storefront.ts`)

type VisibilityCategory = Pick<ShopCategory, 'id' | 'parentId' | 'visible'>;
type VisibilityProduct = Pick<ShopProduct, 'categoryId' | 'status'>;

/**
 * The storefront rule: a category shows only if it is `visible` and holds at least one `active`
 * product. A level-1 category also shows when one of its subcategories shows. A subcategory
 * shows only under a level-1 category that is itself visible. A product shows only if it is
 * `active` and its category shows; drafts and products of hidden categories stay private.
 * Returns the ids of what the storefront may show.
 */
export function visibleCatalogueIds(
  categories: readonly VisibilityCategory[],
  products: readonly (VisibilityProduct & { id: string })[],
): { categoryIds: Set<string>; productIds: Set<string> } {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const withActiveProducts = new Set(
    products.filter((p) => p.status === 'active').map((p) => p.categoryId),
  );

  const categoryIds = new Set<string>();
  // Subcategories first: a level-1 category with no product of its own shows through them.
  for (const sub of categories) {
    if (!sub.parentId) continue;
    const parent = byId.get(sub.parentId);
    if (!parent || parent.parentId || !parent.visible) continue;
    if (sub.visible && withActiveProducts.has(sub.id)) categoryIds.add(sub.id);
  }
  for (const cat of categories) {
    if (cat.parentId || !cat.visible) continue;
    const hasVisibleSub = categories.some((c) => c.parentId === cat.id && categoryIds.has(c.id));
    if (withActiveProducts.has(cat.id) || hasVisibleSub) categoryIds.add(cat.id);
  }

  const productIds = new Set(
    products.filter((p) => p.status === 'active' && categoryIds.has(p.categoryId)).map((p) => p.id),
  );
  return { categoryIds, productIds };
}

/** The part of a catalogue a storefront visitor may see (`visibleCatalogueIds()`). */
export function visibleCatalogue(catalogue: ShopCatalogue): ShopCatalogue {
  const { categoryIds, productIds } = visibleCatalogueIds(catalogue.categories, catalogue.products);
  return {
    categories: catalogue.categories.filter((c) => categoryIds.has(c.id)),
    products: catalogue.products.filter((p) => productIds.has(p.id)),
  };
}
