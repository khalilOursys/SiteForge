// SiteForge's own subscription billing (step 45, T091–T093; spec `docs/spec/abonnement.md`,
// decisions `billing-*`): the client pays for each published site after a free trial. The state is
// computed from the stored dates and the provider's (Stripe's) status, so no scheduled job is
// needed to block a site when its trial ends.
import type { ExtraDesignRefusal, ExtraDesignsSummary } from './design.js';

/** Days of free trial from a site's first publication (decision `billing-trial-length`). */
export const TRIAL_DAYS = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The billing periods offered (decision `billing-price`: one monthly and one yearly price per pack). */
export const BILLING_INTERVALS = ['month', 'year'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

export function isBillingInterval(value: unknown): value is BillingInterval {
  return typeof value === 'string' && (BILLING_INTERVALS as readonly string[]).includes(value);
}

/**
 * A site's billing state (spec § 3):
 * - `none`: never published, nothing to pay;
 * - `trial`: within the free trial, no paid subscription running;
 * - `active`: paid subscription running;
 * - `past_due`: a renewal payment failed, the provider retries (site still online);
 * - `canceled`: cancellation asked, online until the end of the paid period;
 * - `blocked`: trial over without a running subscription, or the subscription ended unpaid.
 */
export const BILLING_STATES = [
  'none',
  'trial',
  'active',
  'past_due',
  'canceled',
  'blocked',
] as const;
export type BillingState = (typeof BILLING_STATES)[number];

/** What `siteBillingState()` reads: the `subscription` row of a site (null: never published). */
export interface SiteBillingRow {
  trialEndsAt: Date | string | null;
  /** The provider's subscription status (Stripe `Subscription.Status`), null before any payment. */
  providerStatus: string | null;
  /** End of the paid period (Stripe: the subscription item's `current_period_end`). */
  currentPeriodEnd: Date | string | null;
  /** The subscription ends at `currentPeriodEnd` (cancelled in the portal). */
  cancelAtPeriodEnd: boolean;
}

/** Stripe statuses where the subscription is paid and running. */
const RUNNING_STATUSES = new Set(['active', 'trialing']);

function time(value: Date | string | null): number | null {
  if (value === null) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** The trial's end for a site first published at `publishedAt`. */
export function trialEndOf(publishedAt: Date | string): Date {
  return new Date(new Date(publishedAt).getTime() + TRIAL_DAYS * DAY_MS);
}

/** A site's billing state at `now` (spec § 3). */
export function siteBillingState(row: SiteBillingRow | null, now: Date = new Date()): BillingState {
  const trialEnd = row ? time(row.trialEndsAt) : null;
  if (!row || trialEnd === null) return 'none';
  const at = now.getTime();
  const periodEnd = time(row.currentPeriodEnd);
  const status = row.providerStatus;

  if (status && RUNNING_STATUSES.has(status)) {
    if (!row.cancelAtPeriodEnd) return 'active';
    // Cancelled in the portal: online until the end of the paid period (then Stripe sends
    // `customer.subscription.deleted`; computing it here doesn't wait for that webhook).
    if (periodEnd !== null && at < periodEnd) return 'canceled';
  } else if (status === 'past_due') {
    return 'past_due';
  }
  // No running subscription (none yet, `incomplete`, `canceled`, `unpaid`, `incomplete_expired`,
  // `paused`): the trial, while it lasts, else blocked.
  return at < trialEnd ? 'trial' : 'blocked';
}

/**
 * Whether a new extra (charged) design is allowed in this billing state (step 47, decisions
 * `paid-design-states`, `paid-design-trial`): never published and the trial wait for the first
 * « Payer », an active subscription takes it on its next invoice; the others are refused.
 */
export function extraDesignRefusalOf(state: BillingState): ExtraDesignRefusal | null {
  return state === 'past_due' || state === 'canceled' || state === 'blocked' ? state : null;
}

/** Whether a published site's public pages and routes are refused (T093). */
export function isSiteBlocked(row: SiteBillingRow | null, now: Date = new Date()): boolean {
  return siteBillingState(row, now) === 'blocked';
}

/**
 * States where « Payer » opens a new Checkout page. In `active`, `past_due` and `canceled` the
 * subscription still runs: « Gérer mon abonnement » opens the Stripe portal (card change, and
 * « Renouveler » for a cancelled one, which a second Checkout would charge twice).
 */
export function billingNeedsCheckout(state: BillingState): boolean {
  return state === 'trial' || state === 'blocked';
}

/** States where the client has a Stripe subscription to manage in the portal. */
export function billingHasPortal(state: BillingState): boolean {
  return state === 'active' || state === 'past_due' || state === 'canceled';
}

/** The trial is « about to end » in its last day: the builder then shows a banner (T093). */
export const TRIAL_WARNING_MS = DAY_MS;

/** What the builder's banner warns about (dashboard and Steps 6–8), or nothing. */
export type BillingAlert = 'trial-ending' | 'past-due' | 'blocked';

export function billingAlertOf(
  billing: Pick<SiteBillingSummary, 'state' | 'trialEndsAt'> | null | undefined,
  now: Date = new Date(),
): BillingAlert | null {
  if (!billing) return null;
  if (billing.state === 'blocked') return 'blocked';
  if (billing.state === 'past_due') return 'past-due';
  if (billing.state !== 'trial') return null;
  const end = time(billing.trialEndsAt);
  if (end === null || end - now.getTime() > TRIAL_WARNING_MS) return null;
  // Read while the trial still ran: the page stayed open past its end.
  return end <= now.getTime() ? 'blocked' : 'trial-ending';
}

/** An admin's « Prolonger l'essai » (decision `billing-admin-extend`): whole days, 1 to 30. */
export const TRIAL_EXTENSION_MAX_DAYS = 30;

/** The extended trial's end: `days` from now, or from its current end if that is later. */
export function extendedTrialEnd(trialEndsAt: Date, days: number, now: Date = new Date()): Date {
  return new Date(Math.max(trialEndsAt.getTime(), now.getTime()) + days * DAY_MS);
}

/**
 * States where the trial can be extended: the trial runs, or the site is blocked. With a running
 * subscription there is nothing to extend, and a site never published has no trial yet.
 */
export function canExtendTrial(state: BillingState): boolean {
  return state === 'trial' || state === 'blocked';
}

/**
 * The key that limits a client to one trial per business name (decision `billing-scope`):
 * `Boulangerie  Lefèvre ` and `boulangerie lefevre` give the same key. Deleting a site and
 * recreating it under the same name doesn't give a new trial.
 */
export function trialKeyOf(businessName: string): string {
  return String(businessName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** One price of the offer, read from Stripe (never a constant of the code, spec § 1). */
export interface BillingPrice {
  interval: BillingInterval;
  /** Amount TTC in cents. */
  amountCents: number;
  /** ISO currency code, lowercase (`eur`). */
  currency: string;
}

/** `GET /api/sites/:id/billing`. Dates are ISO strings in JSON. */
export interface SiteBillingResponse {
  state: BillingState;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  interval: BillingInterval | null;
  /** The two prices of the site's pack; empty when billing isn't configured on the server. */
  prices: BillingPrice[];
  /** Whether the server has its Stripe keys (false: « Payer » is disabled with a message). */
  configured: boolean;
  /** The extra AI designs to bill and paid (step 47, T095). */
  extraDesigns: ExtraDesignsSummary;
}

/** The billing summary on each dashboard card (`GET /api/dashboard`). */
export interface SiteBillingSummary {
  state: BillingState;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  /** The extra AI designs to bill and paid (step 47, T095). */
  extraDesigns: ExtraDesignsSummary;
}

/** `POST /api/sites/:id/billing/portal`: the provider's page to open. */
export interface BillingRedirectResponse {
  url: string;
}

/**
 * How « Payer » shows the Checkout session (step 50, T100): `elements` is SiteForge's own payment
 * form in a modal, with Stripe's Payment Element (Stripe's `ui_mode: 'elements'`); `hosted` is
 * Stripe's hosted page of step 45, kept for when Stripe.js can't load (decision
 * `pay-form-fallback`). The default is `elements`.
 */
export const BILLING_CHECKOUT_UIS = ['elements', 'hosted'] as const;
export type BillingCheckoutUi = (typeof BILLING_CHECKOUT_UIS)[number];

export function isBillingCheckoutUi(value: unknown): value is BillingCheckoutUi {
  return typeof value === 'string' && (BILLING_CHECKOUT_UIS as readonly string[]).includes(value);
}

/** `POST /api/sites/:id/billing/checkout` body. */
export interface BillingCheckoutRequest {
  interval: BillingInterval;
  /** Default `elements`. */
  ui?: BillingCheckoutUi;
}

/** What a line of the Checkout session is: the pack's subscription, or the extra AI designs. */
export type BillingCheckoutLineKind = 'subscription' | 'extra-designs';

/** One line of the Checkout session, as Stripe computed it (never a constant of the code). */
export interface BillingCheckoutLine {
  kind: BillingCheckoutLineKind;
  /** Stripe's product name, for reference (the builder shows its own French label per kind). */
  description: string;
  quantity: number;
  /** The line's amount TTC in cents (unit price × quantity). */
  amountCents: number;
}

/** `elements`: what the payment modal needs to mount Stripe's Payment Element. */
export interface BillingCheckoutForm {
  ui: 'elements';
  /** The session's client secret, for Stripe.js (`initCheckout…`). Never the secret API key. */
  clientSecret: string;
  /** Stripe's publishable key (`pk_…`), the only key that reaches the browser. */
  publishableKey: string;
  interval: BillingInterval;
  lines: BillingCheckoutLine[];
  /** What is charged now, TTC in cents: the session's `amount_total`. */
  totalCents: number;
  currency: string;
}

/** `hosted`: Stripe's page to open (the fallback). */
export interface BillingCheckoutHosted {
  ui: 'hosted';
  url: string;
}

/** `POST /api/sites/:id/billing/checkout`. */
export type BillingCheckoutResponse = BillingCheckoutForm | BillingCheckoutHosted;

/**
 * `GET /api/sites/:id/billing/checkout`: the last Checkout session « Payer » opened for the site,
 * read from Stripe (step 50: Step 8 asks after a 3-D Secure redirect, nothing is kept in the
 * browser). `none`: no session yet; `open`: not paid (the bank refused, or it was cancelled);
 * `complete`: paid, the subscription becomes active with the webhook; `expired`: replaced or
 * past its 24 hours.
 */
export type BillingCheckoutStatus = 'none' | 'open' | 'complete' | 'expired';

export interface BillingCheckoutStatusResponse {
  status: BillingCheckoutStatus;
}

/**
 * Query parameter the payment returns with to Step 8: `?paiement=succes|annule` from Stripe's
 * hosted page, `?paiement=retour` from the payment form after a bank's 3-D Secure page (step 50).
 */
export const BILLING_RETURN_PARAM = 'paiement';
export const BILLING_RETURN_SUCCESS = 'succes';
export const BILLING_RETURN_CANCEL = 'annule';
export const BILLING_RETURN_REDIRECT = 'retour';
/** A blocked site's « Réactiver le site » link: Step 8 opens the payment modal at once (step 50). */
export const BILLING_RETURN_PAY = 'payer';

/** The payment modal's French texts (step 50, T100). */
export const PAYMENT_FORM_MESSAGES = {
  title: 'Payer l’abonnement',
  loading: 'Préparation du paiement sécurisé…',
  stripeUnavailable:
    'Le formulaire de paiement n’a pas pu se charger (bloqueur de publicités, connexion…). Vous pouvez payer sur la page sécurisée de Stripe.',
  hostedFallback: 'Payer sur la page Stripe',
  declined:
    'Votre banque a refusé le paiement : rien n’a été prélevé. Réessayez ou utilisez une autre carte.',
  authentication:
    'La vérification de votre banque (3-D Secure) n’a pas abouti : rien n’a été prélevé. Vous pouvez réessayer.',
  insufficientFunds:
    'Paiement refusé pour provision insuffisante : rien n’a été prélevé. Utilisez une autre carte.',
  expiredCard: 'Cette carte a expiré : utilisez une autre carte.',
  incorrectCvc: 'Le code de sécurité (CVC) est incorrect : vérifiez-le et réessayez.',
  network: 'La connexion au service de paiement a échoué. Vérifiez votre connexion et réessayez.',
  checkCard: 'Vérifiez les informations de votre carte ci-dessus, puis réessayez.',
  success: 'Paiement accepté, merci !',
  successDetail:
    'Votre abonnement s’active dans quelques secondes : la page se met à jour toute seule.',
  secureNote:
    'Les données de votre carte sont saisies chez notre prestataire Stripe et ne passent jamais par SiteForge.',
} as const;

/**
 * The French message for a refused payment (step 50), from Stripe's decline code. `null` (no code)
 * is usually a failed or cancelled 3-D Secure check.
 */
export function paymentFailureMessage(declineCode: string | null | undefined): string {
  switch (declineCode) {
    case null:
    case undefined:
    case '':
      return PAYMENT_FORM_MESSAGES.authentication;
    case 'insufficient_funds':
      return PAYMENT_FORM_MESSAGES.insufficientFunds;
    case 'expired_card':
      return PAYMENT_FORM_MESSAGES.expiredCard;
    case 'incorrect_cvc':
    case 'invalid_cvc':
      return PAYMENT_FORM_MESSAGES.incorrectCvc;
    case 'authentication_required':
      return PAYMENT_FORM_MESSAGES.authentication;
    default:
      return PAYMENT_FORM_MESSAGES.declined;
  }
}

export const BILLING_INTERVAL_LABELS: Record<BillingInterval, string> = {
  month: 'mois',
  year: 'an',
};

export const BILLING_STATE_LABELS: Record<BillingState, string> = {
  none: 'Pas encore publié',
  trial: 'Essai gratuit',
  active: 'Abonnement actif',
  past_due: 'Paiement en échec',
  canceled: 'Abonnement résilié',
  blocked: 'Site suspendu',
};

export const BILLING_MESSAGES = {
  intervalRequired: 'Choisissez un abonnement mensuel ou annuel.',
  notConfigured:
    'Le paiement en ligne n’est pas encore disponible. Réessayez plus tard ou contactez-nous.',
  notPublished: 'Publiez d’abord votre site : l’abonnement commence après l’essai gratuit.',
  alreadyActive: 'Votre abonnement est déjà actif : gérez-le depuis « Gérer mon abonnement ».',
  noCustomer: 'Aucun abonnement à gérer pour ce site : utilisez « Payer ».',
  providerError: 'Le service de paiement ne répond pas. Réessayez dans quelques instants.',
  paymentPending:
    'Paiement reçu : la confirmation arrive dans quelques secondes. Cette page se met à jour toute seule.',
  paymentConfirmed: 'Merci ! Votre abonnement est actif.',
  paymentCanceled: 'Paiement annulé : rien n’a été prélevé.',
  blocked: 'Votre site est suspendu : réactivez-le en payant l’abonnement.',
  pastDue:
    'Le dernier paiement a échoué : mettez à jour votre carte pour garder votre site en ligne.',
  invalidSignature: 'Signature du webhook invalide.',
  invalidUi: 'Mode de paiement inconnu.',
  /** A completed payment whose webhook hasn't come yet: no second « Payer ». */
  checkoutCompleted:
    'Votre paiement a déjà été reçu : la confirmation arrive dans quelques secondes.',
  /** Back from the bank's page with the payment not done (refused or cancelled). */
  paymentNotCompleted: 'Le paiement n’a pas abouti : rien n’a été prélevé. Vous pouvez réessayer.',
} as const;
