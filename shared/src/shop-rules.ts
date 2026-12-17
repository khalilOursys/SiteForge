// The shop's rules without zod (step 38, T072, decision `shop-rendering`): the catalogue limits and
// French messages, the visitor's cart (decision `cart-storage`: kept in the browser, one per site)
// and the order form's checks. The generated sites' platform script (`frontend/src/site-runtime/`)
// uses them in the visitor's browser and stays small; `catalogue.ts` re-exports the limits and
// messages, and its zod schemas (`orderRequestSchema`…) remain the authority on the server.
// Exported alone as `@siteforge/shared/shop-rules`.

export const CATALOGUE_LIMITS = {
  categoryNameMax: 80,
  categoryDescriptionMax: 500,
  imageAltMax: 200,
  positionMax: 9999,
  productNameMax: 120,
  productDescriptionMax: 2000,
  /** Euros. */
  priceMax: 1_000_000,
  stockMax: 1_000_000,
  /** Decision `product-image-limits` (step 23): 6 images per product, 2 MB each. */
  productImagesMax: 6,
  /** Bytes, the same 2 MB as every other image upload. */
  productImageMaxBytes: 2 * 1024 * 1024,
  orderLinesMax: 50,
  orderQuantityMax: 999,
  customerNameMax: 100,
  customerEmailMax: 254,
  customerPhoneMax: 30,
  customerAddressMax: 200,
  customerPostalCodeMax: 10,
  customerCityMax: 100,
  customerNotesMax: 1000,
} as const;

export const CATALOGUE_MESSAGES = {
  categoryNameRequired: 'Le nom de la catégorie est obligatoire.',
  categoryNameTooLong: `Le nom de la catégorie ne doit pas dépasser ${CATALOGUE_LIMITS.categoryNameMax} caractères.`,
  categoryDescriptionTooLong: `La description de la catégorie ne doit pas dépasser ${CATALOGUE_LIMITS.categoryDescriptionMax} caractères.`,
  imageAltTooLong: `Le texte alternatif ne doit pas dépasser ${CATALOGUE_LIMITS.imageAltMax} caractères.`,
  invalidPosition: `L’ordre d’affichage doit être un nombre entier entre 0 et ${CATALOGUE_LIMITS.positionMax}.`,
  invalidVisible: 'La visibilité doit être vraie ou fausse.',
  invalidParent: 'Une sous-catégorie ne peut être rattachée qu’à une catégorie de niveau 1.',
  parentHasChildren:
    'Cette catégorie contient déjà des sous-catégories et ne peut pas devenir une sous-catégorie.',
  categoryHasProducts:
    'Cette catégorie contient encore des produits. Déplacez-les ou supprimez-les d’abord.',
  categoryHasChildren:
    'Cette catégorie contient encore des sous-catégories. Déplacez-les ou supprimez-les d’abord.',
  invalidCategoryOrder:
    'Ordre invalide : envoyez une seule fois chaque catégorie de ce niveau, et uniquement celles-ci.',
  productNameRequired: 'Le nom du produit est obligatoire.',
  productNameTooLong: `Le nom du produit ne doit pas dépasser ${CATALOGUE_LIMITS.productNameMax} caractères.`,
  productDescriptionTooLong: `La description du produit ne doit pas dépasser ${CATALOGUE_LIMITS.productDescriptionMax} caractères.`,
  categoryRequired: 'Choisissez une catégorie pour ce produit.',
  invalidPrice:
    'Prix invalide : indiquez un montant en euros, positif ou nul, avec au plus 2 décimales.',
  invalidCompareAtPrice:
    'Prix barré invalide : indiquez un montant en euros avec au plus 2 décimales, ou laissez-le vide.',
  compareAtNotHigher: 'Le prix barré doit être strictement supérieur au prix de vente.',
  invalidStock: 'Le stock doit être un nombre entier positif ou nul.',
  invalidStatus: 'Statut invalide : choisissez « actif » ou « brouillon ».',
  tooManyImages: `Un produit ne peut pas avoir plus de ${CATALOGUE_LIMITS.productImagesMax} images.`,
  imageAltRequired: 'Le texte alternatif de l’image est obligatoire (décrivez ce qu’elle montre).',
  productImageType: 'Format non pris en charge. Formats acceptés : PNG, JPG ou WebP.',
  productImageTooLarge: 'Le fichier dépasse la taille maximale autorisée de 2 Mo.',
  invalidImageOrder:
    'Ordre invalide : envoyez une seule fois chaque image de ce produit, et uniquement celles-ci.',
  customerNameRequired: 'Indiquez votre nom.',
  customerEmailInvalid: 'Adresse e-mail invalide.',
  customerPhoneRequired: 'Indiquez votre numéro de téléphone.',
  customerAddressRequired: 'Indiquez votre adresse de livraison.',
  customerPostalCodeRequired: 'Indiquez votre code postal.',
  customerCityRequired: 'Indiquez votre ville.',
  fieldTooLong: 'Un des champs est trop long.',
  cartEmpty: 'Votre panier est vide.',
  tooManyLines: `Une commande ne peut pas contenir plus de ${CATALOGUE_LIMITS.orderLinesMax} articles différents.`,
  invalidQuantity: `Quantité invalide : entre 1 et ${CATALOGUE_LIMITS.orderQuantityMax} par article.`,
  invalidProduct: 'Un article du panier est invalide.',
} as const;

/** What shop visitors see in the generated sites' shop pages (French). */
export const SHOP_MESSAGES = {
  added: 'Article ajouté au panier.',
  outOfStock: 'Ce produit est en rupture de stock.',
  stockCapped: 'Quantité limitée au stock disponible.',
  cartUnavailable: 'Impossible d’enregistrer le panier dans ce navigateur.',
  cartLoadFailed: 'Le panier n’a pas pu être chargé. Réessayez dans un instant.',
  cartChanged: 'Certains articles ne sont plus disponibles et ont été retirés du panier.',
  orderFailed: 'La commande n’a pas pu être enregistrée. Réessayez dans un instant.',
  orderPreview:
    'Aperçu : le formulaire est valide, mais aucune commande n’est envoyée depuis l’éditeur.',
  // Step 28: the payment methods the shop offers are drawn at checkout (`shop-payment.ts`).
  paymentAtCheckout: 'Paiement au moment de commander.',
  paymentWays:
    'Selon la boutique : en ligne par carte, ou à la livraison ou au retrait. Les prix et le stock sont vérifiés à la commande.',
  paymentOnlineNote:
    'Après validation, vous êtes redirigé vers la page de paiement sécurisée de Stripe. Votre panier est conservé jusqu’au paiement.',
  paymentInPersonNote:
    'La commande est enregistrée sans paiement en ligne : l’entreprise vous recontacte pour convenir de la livraison ou du retrait, et du règlement.',
  paymentCancelled:
    'Paiement annulé : la commande n’a pas été enregistrée et votre panier est conservé. Vous pouvez la valider à nouveau.',
  paymentPending:
    'Votre paiement est en cours de confirmation. Vous recevrez la confirmation de la boutique dès qu’il sera validé.',
  paymentNotCompleted:
    'Le paiement n’a pas abouti : la commande est annulée et rien n’a été débité. Votre panier est conservé.',
  checkoutLoadFailed:
    'La confirmation du paiement n’a pas pu être chargée. Actualisez la page dans un instant.',
  redirecting: 'Redirection vers la page de paiement sécurisée…',
  paymentReceived: 'Votre paiement a bien été reçu : votre commande est enregistrée.',
} as const;

// ---------------------------------------------------------------------------------------------
// Money

const EURO_FORMAT = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `39` → « 39,00 € » (French format, the same on the server and in the browser). */
export function formatEuros(euros: number): string {
  return EURO_FORMAT.format(Number.isFinite(euros) ? euros : 0);
}

/** A line's total in euros, rounded to the cent. */
export function lineTotal(unitPrice: number, quantity: number): number {
  return Math.round(unitPrice * 100 * quantity) / 100;
}

// ---------------------------------------------------------------------------------------------
// The visitor's cart (decision `cart-storage`)

/** The browser's key holding every site's cart (`{ [siteId]: CartLine[] }`), as since step 12. */
export const CART_STORAGE_KEY = 'atelier_web_v1_carts';

export interface CartLine {
  productId: string;
  quantity: number;
}

/** The carts read back from the browser, keeping only well-formed lines. */
export function parseCarts(raw: string | null): Record<string, CartLine[]> {
  let data: unknown;
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return {};
  const carts: Record<string, CartLine[]> = {};
  for (const [siteId, lines] of Object.entries(data)) {
    if (!Array.isArray(lines)) continue;
    carts[siteId] = lines
      .filter(
        (line): line is CartLine =>
          typeof line === 'object' &&
          line !== null &&
          typeof (line as CartLine).productId === 'string' &&
          Number.isInteger((line as CartLine).quantity) &&
          (line as CartLine).quantity > 0,
      )
      .map(({ productId, quantity }) => ({
        productId,
        quantity: Math.min(quantity, CATALOGUE_LIMITS.orderQuantityMax),
      }))
      .slice(0, CATALOGUE_LIMITS.orderLinesMax);
  }
  return carts;
}

/** The number of articles in a cart. */
export function cartCount(cart: readonly CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.quantity, 0);
}

/** The cart with `qty` more of a product (at least 1), capped at its stock and the order limit. */
export function cartWithAdded(
  cart: readonly CartLine[],
  product: { id: string; stock: number },
  qty: number,
): CartLine[] {
  const add = Math.max(1, Math.floor(qty) || 1);
  const cap = Math.min(product.stock, CATALOGUE_LIMITS.orderQuantityMax);
  const existing = cart.find((line) => line.productId === product.id);
  const quantity = Math.min(cap, (existing?.quantity ?? 0) + add);
  if (quantity <= 0) return [...cart];
  return existing
    ? cart.map((line) => (line.productId === product.id ? { ...line, quantity } : line))
    : [...cart, { productId: product.id, quantity }];
}

/** The cart with a line set to `quantity` (capped at `stock`); 0 or less removes it. */
export function cartWithQuantity(
  cart: readonly CartLine[],
  productId: string,
  quantity: number,
  stock: number,
): CartLine[] {
  const next = Math.min(Math.floor(quantity) || 0, stock, CATALOGUE_LIMITS.orderQuantityMax);
  return cart
    .map((line) => (line.productId === productId ? { ...line, quantity: next } : line))
    .filter((line) => line.quantity > 0);
}

export function cartWithout(cart: readonly CartLine[], productId: string): CartLine[] {
  return cart.filter((line) => line.productId !== productId);
}

// ---------------------------------------------------------------------------------------------
// The order form

/** The delivery fields, in the form's order. */
export const ORDER_FIELDS = [
  'name',
  'email',
  'phone',
  'address',
  'postalCode',
  'city',
  'notes',
] as const;
export type OrderField = (typeof ORDER_FIELDS)[number];

/** A plain e-mail check for the browser (the server's zod check is stricter). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

const REQUIRED: Record<Exclude<OrderField, 'notes' | 'email'>, { max: number; message: string }> = {
  name: {
    max: CATALOGUE_LIMITS.customerNameMax,
    message: CATALOGUE_MESSAGES.customerNameRequired,
  },
  phone: {
    max: CATALOGUE_LIMITS.customerPhoneMax,
    message: CATALOGUE_MESSAGES.customerPhoneRequired,
  },
  address: {
    max: CATALOGUE_LIMITS.customerAddressMax,
    message: CATALOGUE_MESSAGES.customerAddressRequired,
  },
  postalCode: {
    max: CATALOGUE_LIMITS.customerPostalCodeMax,
    message: CATALOGUE_MESSAGES.customerPostalCodeRequired,
  },
  city: {
    max: CATALOGUE_LIMITS.customerCityMax,
    message: CATALOGUE_MESSAGES.customerCityRequired,
  },
};

/** The problems of the order form, by field, in the form's order; empty when it can be sent. */
export function orderCustomerErrors(
  input: Record<OrderField, string>,
): { field: OrderField; message: string }[] {
  const errors: { field: OrderField; message: string }[] = [];
  for (const field of ORDER_FIELDS) {
    const value = (input[field] ?? '').trim();
    if (field === 'notes') {
      if (value.length > CATALOGUE_LIMITS.customerNotesMax) {
        errors.push({ field, message: CATALOGUE_MESSAGES.fieldTooLong });
      }
    } else if (field === 'email') {
      if (!EMAIL_PATTERN.test(value) || value.length > CATALOGUE_LIMITS.customerEmailMax) {
        errors.push({ field, message: CATALOGUE_MESSAGES.customerEmailInvalid });
      }
    } else if (!value) {
      errors.push({ field, message: REQUIRED[field].message });
    } else if (value.length > REQUIRED[field].max) {
      errors.push({ field, message: CATALOGUE_MESSAGES.fieldTooLong });
    }
  }
  return errors;
}
