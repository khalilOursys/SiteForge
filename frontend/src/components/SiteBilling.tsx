import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Clock, ExternalLink, Loader2 } from 'lucide-react';
import {
  BILLING_INTERVAL_LABELS,
  BILLING_MESSAGES,
  BILLING_RETURN_PAY,
  BILLING_RETURN_REDIRECT,
  BILLING_RETURN_SUCCESS,
  billingAlertOf,
  billingHasPortal,
  billingNeedsCheckout,
  extraDesignsToBillLabel,
  TRIAL_DAYS,
  type BillingAlert,
  type BillingInterval,
  type BillingPrice,
  type BillingState,
  type ExtraDesignsSummary,
  type SiteBillingResponse,
  type SiteBillingSummary,
} from '@siteforge/shared';
import {
  apiErrorMessage,
  fetchBillingCheckoutState,
  fetchSiteBilling,
  openBillingPortal,
} from '../lib/api';
import { formatDateTimeFr } from '../lib/storage';
import { PaymentModal } from './PaymentModal';

/** How long Step 8 waits for Stripe's webhook after a payment: 15 reads, 2 s apart. */
const POLL_ATTEMPTS = 15;
const POLL_INTERVAL_MS = 2000;

const INTERVAL_NAMES: Record<BillingInterval, string> = { month: 'Mensuel', year: 'Annuel' };

/** « Pack 1 : Site vitrine » / « Pack 2 : Site e-commerce », for the payment modal. */
export function billingPackLabel(pack: 'vitrine' | 'ecommerce'): string {
  return pack === 'ecommerce' ? 'Pack 2 : Site e-commerce' : 'Pack 1 : Site vitrine';
}

function formatPrice(price: BillingPrice): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: price.currency.toUpperCase(),
  }).format(price.amountCents / 100);
}

/** Sends the browser to a Stripe page (the portal). */
function goTo(url: string) {
  window.location.assign(url);
}

/** Step 8's « Abonnement » panel, where the banner's button leads. */
const BILLING_PANEL_ID = 'abonnement';

/** Step 8 is already open: shows and focuses its « Abonnement » panel. */
export function showBillingPanel() {
  const panel = document.getElementById(BILLING_PANEL_ID);
  panel?.scrollIntoView({ block: 'start' });
  panel?.focus({ preventScroll: true });
}

/** When the extra AI designs to bill will be paid, by billing state (decision `paid-design-trial`). */
function extraDesignsWhen(state: BillingState): string {
  if (state === 'none' || state === 'trial')
    return 'Ajoutés à votre premier paiement de l’abonnement.';
  if (state === 'blocked') return 'Ajoutés à votre prochain paiement de l’abonnement.';
  return 'Ajoutés à votre prochaine facture d’abonnement.';
}

/**
 * « Designs IA à facturer : 3 × 1,00 € » (step 47, T095, decision `paid-design-display`): the
 * extra AI designs made and not paid yet; nothing when there are none.
 */
export function ExtraDesignsToBill({
  summary,
  state,
  compact = false,
}: {
  summary: ExtraDesignsSummary;
  state: BillingState;
  compact?: boolean;
}) {
  const label = extraDesignsToBillLabel(summary);
  if (!label) return null;
  if (compact) return <p className="tabular-nums">{label}</p>;
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
      <p className="font-semibold text-slate-900 tabular-nums">{label}</p>
      <p className="text-xs text-slate-600">{extraDesignsWhen(state)}</p>
    </div>
  );
}

const BUTTON_PRIMARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer';
const BUTTON_SECONDARY =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 cursor-pointer';

/**
 * Step 8's « Abonnement » panel (step 45, T091–T092): the trial's end, the pack's prices (read from
 * Stripe), « Payer », which opens the payment modal where the period is chosen (step 50, T100),
 * « Gérer mon abonnement » once a subscription runs, and after a payment the wait for Stripe's
 * confirmation.
 */
export function SiteBillingPanel({
  siteId,
  siteName,
  packLabel,
  isPublished,
  returnResult,
  onToast,
  onLoaded,
}: {
  siteId: string;
  siteName: string;
  packLabel: string;
  /** Re-read when the site is published (the first publication starts the trial). */
  isPublished: boolean;
  /**
   * `?paiement=` the payment came back with: `succes` | `annule` from Stripe's hosted page,
   * `retour` from a bank's 3-D Secure page (step 50: the result is read from the server), `payer`
   * from a blocked site's link (the payment modal opens at once), or null.
   */
  returnResult: string | null;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  /** Each fresh state, for the banner above the step (a stable function). */
  onLoaded?: (siteId: string, billing: SiteBillingSummary) => void;
}) {
  const [billing, setBilling] = useState<SiteBillingResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [redirecting, setRedirecting] = useState(false);
  /** The payment modal is open (step 50). */
  const [paying, setPaying] = useState(false);
  const autoOpened = useRef(false);
  const [waiting, setWaiting] = useState(returnResult === BILLING_RETURN_SUCCESS);
  // What the return means: paid (wait for the webhook), cancelled, or not completed (refused).
  const [outcome, setOutcome] = useState<'success' | 'cancel' | 'not-completed' | null>(() =>
    returnResult === BILLING_RETURN_SUCCESS
      ? 'success'
      : returnResult &&
          returnResult !== BILLING_RETURN_REDIRECT &&
          returnResult !== BILLING_RETURN_PAY
        ? 'cancel'
        : null,
  );
  const announced = useRef(false);

  const load = useCallback(async () => {
    try {
      const fresh = await fetchSiteBilling(siteId);
      setBilling(fresh);
      setLoadError('');
      return fresh;
    } catch (error) {
      setLoadError(apiErrorMessage(error, 'Impossible de charger votre abonnement.'));
      return null;
    }
  }, [siteId]);

  useEffect(() => {
    let cancelled = false;
    fetchSiteBilling(siteId)
      .then((fresh) => {
        if (cancelled) return;
        setBilling(fresh);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(apiErrorMessage(error, 'Impossible de charger votre abonnement.'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [siteId, isPublished]);

  useEffect(() => {
    if (billing) onLoaded?.(siteId, billing);
  }, [billing, siteId, onLoaded]);

  // Back from a bank's page (step 50): the session's status, from the server (nothing is kept in
  // the browser). Paid: wait for the webhook as after a success; otherwise nothing was charged.
  useEffect(() => {
    if (returnResult !== BILLING_RETURN_REDIRECT) return;
    let cancelled = false;
    fetchBillingCheckoutState(siteId)
      .then(({ status }) => {
        if (cancelled) return;
        if (status === 'complete') {
          setWaiting(true);
          setOutcome('success');
        } else if (status === 'open') {
          setOutcome('not-completed');
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [returnResult, siteId]);

  // After a payment the webhook may come a few seconds later: read again until it is active.
  useEffect(() => {
    if (outcome !== 'success') return;
    let cancelled = false;
    let timer = 0;
    const poll = async (attempt: number) => {
      const fresh = await load();
      if (cancelled) return;
      const done = fresh && (fresh.state === 'active' || fresh.state === 'past_due');
      if (done || attempt >= POLL_ATTEMPTS) {
        setWaiting(false);
        if (done && !announced.current) {
          announced.current = true;
          onToast(BILLING_MESSAGES.paymentConfirmed, 'success');
        }
        return;
      }
      timer = window.setTimeout(() => void poll(attempt + 1), POLL_INTERVAL_MS);
    };
    void poll(1);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [outcome, load, onToast]);

  // A blocked site's « Réactiver le site » (`?paiement=payer`): the modal opens once the state is
  // known, if there is something to pay.
  const canPay = !!billing && billing.configured && billing.prices.length > 0;
  useEffect(() => {
    if (returnResult !== BILLING_RETURN_PAY || autoOpened.current || !billing) return;
    autoOpened.current = true;
    if (canPay && billingNeedsCheckout(billing.state)) window.setTimeout(() => setPaying(true), 0);
  }, [returnResult, billing, canPay]);

  /** The modal's payment went through: wait for the webhook, as after Stripe's page. */
  const onPaid = useCallback(() => {
    setWaiting(true);
    setOutcome('success');
  }, []);

  const manage = async () => {
    setRedirecting(true);
    try {
      const { url } = await openBillingPortal(siteId);
      goTo(url);
    } catch (error) {
      setRedirecting(false);
      onToast(apiErrorMessage(error, BILLING_MESSAGES.providerError), 'error');
    }
  };

  const heading = <h2 className="text-lg font-bold text-slate-950">Abonnement</h2>;

  if (!billing) {
    return (
      <section className="studio-surface space-y-3 rounded-2xl p-6" aria-labelledby="billing-title">
        <h2 id="billing-title" className="text-lg font-bold text-slate-950">
          Abonnement
        </h2>
        {loadError ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-red-800" role="alert">
            <span>{loadError}</span>
            <button type="button" onClick={() => void load()} className={BUTTON_SECONDARY}>
              Réessayer
            </button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-slate-600" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Chargement de votre abonnement…
          </p>
        )}
      </section>
    );
  }

  const { state } = billing;
  const priceOf = (value: BillingInterval) => billing.prices.find((p) => p.interval === value);

  return (
    <section
      id={BILLING_PANEL_ID}
      tabIndex={-1}
      className="studio-surface scroll-mt-24 space-y-4 rounded-2xl p-6"
      aria-label="Abonnement"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {heading}
        {state === 'active' && (
          <span className="text-xs font-semibold text-emerald-700">Abonnement actif</span>
        )}
      </div>

      {(outcome === 'cancel' || outcome === 'not-completed') && (
        <p
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
          role="status"
        >
          {outcome === 'cancel'
            ? BILLING_MESSAGES.paymentCanceled
            : BILLING_MESSAGES.paymentNotCompleted}
        </p>
      )}
      {waiting && (
        <p
          className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900"
          role="status"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          {BILLING_MESSAGES.paymentPending}
        </p>
      )}

      {state === 'none' && (
        <p className="text-sm text-slate-600">
          Votre site profite de {TRIAL_DAYS} jours d’essai gratuit dès sa première publication.
          L’abonnement commence ensuite : vous pourrez payer ici à tout moment.
        </p>
      )}
      {state === 'trial' && (
        <p className="text-sm text-slate-700">
          <span className="font-semibold text-slate-950">Essai gratuit</span> jusqu’au{' '}
          <span className="tabular-nums">{formatDateTimeFr(billing.trialEndsAt)}</span>. Payez
          l’abonnement avant cette date pour que votre site reste en ligne.
        </p>
      )}
      {state === 'blocked' && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900">
          {BILLING_MESSAGES.blocked}
        </p>
      )}
      {state === 'active' && (
        <p className="text-sm text-slate-700">
          Abonnement {billing.interval ? INTERVAL_NAMES[billing.interval].toLowerCase() : ''} en
          cours
          {billing.currentPeriodEnd && (
            <>
              {' '}
              · prochain renouvellement le{' '}
              <span className="tabular-nums">{formatDateTimeFr(billing.currentPeriodEnd)}</span>
            </>
          )}
          .
        </p>
      )}
      {state === 'past_due' && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {BILLING_MESSAGES.pastDue}
        </p>
      )}
      {state === 'canceled' && (
        <p className="text-sm text-slate-700">
          Abonnement résilié : votre site reste en ligne jusqu’au{' '}
          <span className="tabular-nums">{formatDateTimeFr(billing.currentPeriodEnd)}</span>. Vous
          pouvez le reprendre depuis « Gérer mon abonnement ».
        </p>
      )}

      <ExtraDesignsToBill summary={billing.extraDesigns} state={state} />

      {billingNeedsCheckout(state) && (
        <div className="space-y-3">
          {canPay ? (
            <p className="text-sm text-slate-700">
              {(['month', 'year'] as const).flatMap((value, index) => {
                const price = priceOf(value);
                if (!price) return [];
                return [
                  <span key={value}>
                    {index > 0 && ' ou '}
                    <span className="font-semibold text-slate-950 tabular-nums">
                      {formatPrice(price)} TTC / {BILLING_INTERVAL_LABELS[value]}
                    </span>
                  </span>,
                ];
              })}
              <span className="block text-xs text-slate-600">
                Mensuel ou annuel : vous choisissez au moment du paiement.
              </span>
            </p>
          ) : (
            <p className="text-sm text-amber-900">
              {billing.configured ? BILLING_MESSAGES.providerError : BILLING_MESSAGES.notConfigured}
            </p>
          )}
          <button
            type="button"
            disabled={!canPay || waiting}
            onClick={() => setPaying(true)}
            className={`${BUTTON_PRIMARY} w-full sm:w-auto`}
          >
            Payer
          </button>
          <p className="text-xs text-slate-500">
            Paiement par carte bancaire, sécurisé par notre prestataire Stripe, sans quitter
            SiteForge. Vous pouvez résilier à tout moment.
          </p>
        </div>
      )}

      {billingHasPortal(state) && (
        <div className="space-y-2">
          <button
            type="button"
            disabled={redirecting}
            onClick={() => void manage()}
            className={BUTTON_SECONDARY}
          >
            {redirecting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>Gérer mon abonnement</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <p className="text-xs text-slate-500">
            Carte bancaire, factures et résiliation, sur la page sécurisée de Stripe.
          </p>
        </div>
      )}

      {paying && (
        <PaymentModal
          siteId={siteId}
          siteName={siteName}
          packLabel={packLabel}
          prices={billing.prices}
          onClose={() => {
            setPaying(false);
            void load();
          }}
          onPaid={onPaid}
        />
      )}
    </section>
  );
}

/**
 * The dashboard card's subscription line (step 45, T091): the trial's end or the state, with
 * « Payer » (the payment modal since step 50) or « Gérer mon abonnement » (the Stripe portal).
 */
export function SiteBillingLine({
  siteId,
  billing,
  onPay,
  onToast,
}: {
  siteId: string;
  billing: SiteBillingSummary;
  onPay: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}) {
  const [redirecting, setRedirecting] = useState(false);
  const { state } = billing;
  const toBill = <ExtraDesignsToBill summary={billing.extraDesigns} state={state} compact />;
  // Never published: no subscription line, only the extra designs waiting for the first payment.
  if (state === 'none') {
    return extraDesignsToBillLabel(billing.extraDesigns) ? (
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800">
        {toBill}
      </div>
    ) : null;
  }

  const manage = async () => {
    setRedirecting(true);
    try {
      goTo((await openBillingPortal(siteId)).url);
    } catch (error) {
      setRedirecting(false);
      onToast(apiErrorMessage(error, BILLING_MESSAGES.providerError), 'error');
    }
  };

  const tone =
    state === 'blocked'
      ? 'border-red-200 bg-red-50 text-red-900'
      : state === 'past_due'
        ? 'border-amber-300 bg-amber-50 text-amber-950'
        : 'border-slate-200 bg-slate-50 text-slate-800';
  const text =
    state === 'trial' ? (
      <>
        Essai gratuit jusqu’au{' '}
        <span className="tabular-nums">{formatDateTimeFr(billing.trialEndsAt)}</span>
      </>
    ) : state === 'active' ? (
      <>
        Abonnement actif
        {billing.currentPeriodEnd && (
          <>
            {' '}
            · renouvellement le{' '}
            <span className="tabular-nums">{formatDateTimeFr(billing.currentPeriodEnd)}</span>
          </>
        )}
      </>
    ) : state === 'canceled' ? (
      <>
        Abonnement résilié · en ligne jusqu’au{' '}
        <span className="tabular-nums">{formatDateTimeFr(billing.currentPeriodEnd)}</span>
      </>
    ) : state === 'past_due' ? (
      BILLING_MESSAGES.pastDue
    ) : (
      BILLING_MESSAGES.blocked
    );

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${tone}`}
    >
      <div className="min-w-0 space-y-0.5">
        <p className={state === 'blocked' ? 'font-semibold' : undefined}>{text}</p>
        {toBill}
      </div>
      {billingNeedsCheckout(state) ? (
        <button
          type="button"
          onClick={onPay}
          className="min-h-11 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
        >
          Payer
        </button>
      ) : (
        <button
          type="button"
          disabled={redirecting}
          onClick={() => void manage()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
        >
          {redirecting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          Gérer mon abonnement
        </button>
      )}
    </div>
  );
}

export interface BillingBannerSite {
  siteId: string;
  /** Shown on the dashboard, where the banner covers every site. */
  name?: string;
  billing: SiteBillingSummary;
}

const ALERT_TONES: Record<BillingAlert, string> = {
  'trial-ending': 'border-amber-300 bg-amber-50 text-amber-950',
  'past-due': 'border-amber-300 bg-amber-50 text-amber-950',
  blocked: 'border-red-300 bg-red-50 text-red-900',
};

/**
 * The banner of the dashboard and of Steps 6–8 (step 45, T093): the trial ends within a day, a
 * renewal failed, or the site is suspended, with the way to pay. One line per site concerned,
 * nothing otherwise.
 */
export function SiteBillingBanner({
  sites,
  onPay,
}: {
  sites: BillingBannerSite[];
  /** Opens Step 8 of the site, where the period is chosen or the subscription managed. */
  onPay: (siteId: string) => void;
}) {
  const alerts = sites.flatMap((site) => {
    const alert = billingAlertOf(site.billing);
    return alert ? [{ ...site, alert }] : [];
  });
  if (alerts.length === 0) return null;
  const urgent = alerts.some(({ alert }) => alert !== 'trial-ending');
  return (
    <div role={urgent ? 'alert' : 'status'} className="mb-6 space-y-2.5">
      {alerts.map(({ siteId, name, billing, alert }) => {
        const Icon = alert === 'trial-ending' ? Clock : AlertTriangle;
        return (
          <div
            key={siteId}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${ALERT_TONES[alert]}`}
          >
            <p className="flex min-w-0 flex-1 basis-60 items-start gap-2.5">
              <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {name && <strong className="font-semibold">{name} : </strong>}
                {alert === 'blocked' ? (
                  BILLING_MESSAGES.blocked
                ) : alert === 'past-due' ? (
                  BILLING_MESSAGES.pastDue
                ) : (
                  <>
                    Votre essai gratuit se termine le{' '}
                    <span className="tabular-nums">{formatDateTimeFr(billing.trialEndsAt)}</span>.
                    Payez l’abonnement pour que votre site reste en ligne.
                  </>
                )}
              </span>
            </p>
            <button type="button" onClick={() => onPay(siteId)} className={BUTTON_PRIMARY}>
              {alert === 'past-due' ? 'Mettre à jour ma carte' : 'Payer'}
              {name && <span className="sr-only"> l’abonnement de {name}</span>}
            </button>
          </div>
        );
      })}
    </div>
  );
}
