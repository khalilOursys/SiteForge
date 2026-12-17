// The shops' own payments (step 28, T057; decisions `payment-provider`, `shop-payment-modes`,
// `shop-vat-display`, `in-person-methods`, spec `docs/spec/paiement-tva.md`): the payment methods
// a merchant turns on, the order's payment status (separate from its processing status of step 49),
// the merchant's VAT status and the VAT per product rate. Zod-free (subpath export
// `@siteforge/shared/shop-payment`): the site runtime shows the VAT and the payment choice with it.
// Amounts are integer cents TTC, as in the database; rates are basis points (2000 = 20 %).

/**
 * The merchant's VAT status, declared by the merchant (spec § 4): `franchise` = franchise en base
 * (no VAT charged, the 293 B mention; the default), `subject` = « assujetti » (TTC + VAT per rate).
 */
export const VAT_STATUSES = ['franchise', 'subject'] as const;
export type VatStatus = (typeof VAT_STATUSES)[number];
export const DEFAULT_VAT_STATUS: VatStatus = 'franchise';

export const VAT_STATUS_LABELS: Record<VatStatus, string> = {
  franchise: 'Franchise en base de TVA (micro-entreprise)',
  subject: 'Assujetti à la TVA',
};

/** The mention a shop under the franchise en base shows instead of any VAT (art. 293 B du CGI). */
export const VAT_FRANCHISE_MENTION = 'TVA non applicable, art. 293 B du CGI';

/** The French VAT rates a product can have, in basis points (spec § 4, rule 4). */
export const VAT_RATES_BP = [2000, 1000, 550, 210] as const;
export type VatRateBp = (typeof VAT_RATES_BP)[number];
export const DEFAULT_VAT_RATE_BP: VatRateBp = 2000;

export function isVatRateBp(value: unknown): value is VatRateBp {
  return typeof value === 'number' && (VAT_RATES_BP as readonly number[]).includes(value);
}

/** « 20 % », « 5,5 % ». */
export function vatRateLabel(rateBp: number): string {
  return `${(rateBp / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;
}

/** What each rate is for, shown next to the choice in Step 7 (the merchant decides). */
export const VAT_RATE_HINTS: Record<VatRateBp, string> = {
  2000: 'taux normal',
  1000: 'restauration, plats à consommer tout de suite',
  550: 'la plupart des denrées alimentaires',
  210: 'cas particuliers (presse…)',
};

/** The ways a shop's customer can pay (decision `shop-payment-modes`). */
export const PAYMENT_METHODS = ['online', 'in_person'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  online: 'Paiement en ligne par carte',
  in_person: 'Paiement à la livraison ou au retrait',
};

/**
 * An order's payment status, separate from its processing status (`OrderStatus`, step 49):
 * `unpaid` (in person, not paid yet), `pending` (a Checkout session is open), `paid`, `refunded`
 * (in the merchant's Stripe Dashboard, decision `shop-refunds`), `failed` (expired or refused:
 * the order is cancelled and its stock put back).
 */
export const PAYMENT_STATUSES = ['unpaid', 'pending', 'paid', 'refunded', 'failed'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'À régler',
  pending: 'Paiement en cours',
  paid: 'Payée',
  refunded: 'Remboursée',
  failed: 'Paiement non abouti',
};

/** The in-person means a merchant ticks (decision `in-person-methods`). */
export const IN_PERSON_MEANS = ['cash', 'card', 'cheque'] as const;
export type InPersonMean = (typeof IN_PERSON_MEANS)[number];

export const IN_PERSON_MEAN_LABELS: Record<InPersonMean, string> = {
  cash: 'Espèces',
  card: 'Carte bancaire',
  cheque: 'Chèque',
};

/** Cash from a private person to a business is capped at 1,000 € (art. D112-3 CMF). */
export const CASH_LIMIT_CENTS = 100_000;

/** The in-person means shown for an order of `totalCents`: no cash above the legal cap. */
export function inPersonMeansFor(
  means: readonly InPersonMean[],
  totalCents: number,
): InPersonMean[] {
  return IN_PERSON_MEANS.filter(
    (mean) => means.includes(mean) && (mean !== 'cash' || totalCents <= CASH_LIMIT_CENTS),
  );
}

/**
 * How long an online order holds its stock: the Checkout session's `expires_at` (Stripe allows
 * 30 minutes to 24 hours). After it, the session expires and the order is cancelled.
 */
export const CHECKOUT_EXPIRY_MINUTES = 30;

/** The VAT included in a line's TTC amount: `round(ttc × rate / (1 + rate))`, per line (§ 4.6). */
export function vatOfLine(lineTotalCents: number, rateBp: number): number {
  return Math.round((lineTotalCents * rateBp) / (10_000 + rateBp));
}

export interface VatShare {
  rateBp: number;
  /** The VAT included at that rate, cents. */
  vatCents: number;
}

/** « dont TVA 20 % : x € » lines: the VAT per rate (highest rate first), rates with no VAT left out. */
export function vatBreakdown(
  lines: readonly { lineTotalCents: number; vatRateBp: number }[],
): VatShare[] {
  const byRate = new Map<number, number>();
  for (const line of lines) {
    byRate.set(
      line.vatRateBp,
      (byRate.get(line.vatRateBp) ?? 0) + vatOfLine(line.lineTotalCents, line.vatRateBp),
    );
  }
  return [...byRate]
    .map(([rateBp, vatCents]) => ({ rateBp, vatCents }))
    .filter((share) => share.vatCents > 0)
    .sort((a, b) => b.rateBp - a.rateBp);
}

/** « dont TVA 20 % » */
export function vatShareLabel(rateBp: number): string {
  return `dont TVA ${vatRateLabel(rateBp)}`;
}

/**
 * What a shop's checkout offers (the public catalogue's `checkout`): online payment only when the
 * merchant turned it on **and** Stripe allows charges; in person when turned on, and also whenever
 * online payment isn't available (the order-without-payment flow, spec § 3).
 */
export interface ShopCheckoutSettings {
  vatStatus: VatStatus;
  online: boolean;
  inPerson: boolean;
  inPersonMeans: InPersonMean[];
}

export interface ShopPaymentConfig {
  vatStatus: VatStatus;
  onlineEnabled: boolean;
  inPersonEnabled: boolean;
  inPersonMeans: readonly InPersonMean[];
  chargesEnabled: boolean;
}

export function checkoutSettingsOf(config: ShopPaymentConfig): ShopCheckoutSettings {
  const online = config.onlineEnabled && config.chargesEnabled;
  return {
    vatStatus: config.vatStatus,
    online,
    inPerson: config.inPersonEnabled || !online,
    inPersonMeans: IN_PERSON_MEANS.filter((mean) => config.inPersonMeans.includes(mean)),
  };
}

/** Where the merchant's Stripe account stands (Step 7's « Paiement » card, the admin panel). */
export const STRIPE_ACCOUNT_STATES = ['none', 'incomplete', 'pending', 'active'] as const;
export type StripeAccountState = (typeof STRIPE_ACCOUNT_STATES)[number];

export const STRIPE_ACCOUNT_STATE_LABELS: Record<StripeAccountState, string> = {
  none: 'Aucun compte Stripe',
  incomplete: 'Inscription à terminer',
  pending: 'Vérification en cours par Stripe',
  active: 'Paiements en ligne actifs',
};

export function stripeAccountStateOf(account: {
  accountId: string | null;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
}): StripeAccountState {
  if (!account.accountId) return 'none';
  if (account.chargesEnabled) return 'active';
  return account.detailsSubmitted ? 'pending' : 'incomplete';
}

/**
 * Back from Stripe's onboarding: `/?site=<id>&stripe=retour` (read the account again) or
 * `stripe=relancer` (the link expired: ask for a new one). The builder opens Step 7's
 * « Paiement et TVA » tab.
 */
export const SHOP_STRIPE_RETURN_PARAM = 'stripe';
export type ShopStripeReturn = 'retour' | 'relancer';

export const SHOP_PAYMENT_MESSAGES = {
  noMethod: 'Activez au moins un mode de paiement.',
  invalidVatStatus: 'Choisissez un régime de TVA valide.',
  invalidVatRate: 'Choisissez un taux de TVA valide (20 %, 10 %, 5,5 % ou 2,1 %).',
  invalidMeans: 'Choisissez des moyens de paiement valides.',
  invalidMethod: 'Choisissez un mode de paiement valide.',
  methodUnavailable:
    'Ce mode de paiement n’est pas proposé par la boutique. Actualisez la page et réessayez.',
  onlineUnavailable:
    'Le paiement en ligne n’est pas disponible pour le moment. Choisissez le paiement à la livraison ou au retrait, ou réessayez plus tard.',
  notShop: 'Le paiement n’existe que pour les boutiques (Pack 2).',
  stripeUnavailable:
    'Le service de paiement ne répond pas pour le moment. Réessayez dans quelques minutes.',
  notConfigured: 'Le paiement en ligne n’est pas encore configuré sur SiteForge.',
  noAccount: 'Créez d’abord le compte Stripe de la boutique.',
  checkoutNotFound: 'Ce paiement est introuvable.',
  invalidSignature: 'Signature du webhook invalide.',
  webhookNotConfigured: 'Le webhook des paiements des boutiques n’est pas configuré.',
} as const;
