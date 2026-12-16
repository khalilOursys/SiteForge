import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Loader2, Lock, X } from 'lucide-react';
import type { Appearance, Stripe, StripeCheckoutLoadActionsSuccess } from '@stripe/stripe-js';
import {
  BILLING_INTERVAL_LABELS,
  BILLING_MESSAGES,
  PAYMENT_FORM_MESSAGES,
  paymentFailureMessage,
  type BillingCheckoutForm,
  type BillingCheckoutLine,
  type BillingInterval,
  type BillingPrice,
} from '@siteforge/shared';
import { ApiError, apiErrorMessage, createBillingCheckout, fetchSiteBilling } from '../lib/api';

/**
 * SiteForge's own subscription payment form (step 50, T100, decision `custom-payment-form-step`):
 * a modal over Step 8 or the dashboard. The server creates the Checkout session (Stripe's lines and
 * total, the extra AI designs included), Stripe.js is loaded from js.stripe.com only now, and the
 * card fields are Stripe's Payment Element (iframes: no card data ever reaches SiteForge). 3-D
 * Secure opens Stripe's own challenge over the modal. The subscription becomes active only from
 * the signed webhook, as before: `onPaid` lets the page behind wait for it.
 */

const INTERVAL_NAMES: Record<BillingInterval, string> = { month: 'Mensuel', year: 'Annuel' };

/** The builder's tokens (Tailwind blue-700, slate, red-700; Plus Jakarta Sans), for Stripe's fields. */
const APPEARANCE: Appearance = {
  theme: 'stripe',
  variables: {
    colorPrimary: '#1d4ed8',
    colorBackground: '#ffffff',
    colorText: '#0f172a',
    colorTextSecondary: '#475569',
    colorDanger: '#b91c1c',
    fontFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    fontSizeBase: '16px',
    borderRadius: '8px',
    spacingUnit: '4px',
  },
  rules: {
    '.Label': { fontWeight: '600', color: '#0f172a' },
    '.Input': { borderColor: '#cbd5e1', boxShadow: 'none', padding: '12px' },
    '.Input:focus': { borderColor: '#1d4ed8', boxShadow: '0 0 0 3px rgba(29, 78, 216, 0.25)' },
  },
};
const FONTS = [
  {
    cssSrc:
      'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap',
  },
];

/** One Stripe.js per publishable key; a failed load (blocked, offline) can be tried again. */
const stripeLoads = new Map<string, Promise<Stripe | null>>();
function loadStripeJs(publishableKey: string): Promise<Stripe | null> {
  let load = stripeLoads.get(publishableKey);
  if (!load) {
    // `pure`: the script is added to the page only by this call, never at import.
    load = import('@stripe/stripe-js/pure')
      .then(({ loadStripe }) => loadStripe(publishableKey, { locale: 'fr' }))
      .catch(() => null)
      .then((stripe) => {
        if (!stripe) stripeLoads.delete(publishableKey);
        return stripe;
      });
    stripeLoads.set(publishableKey, load);
  }
  return load;
}

function formatCents(cents: number, currency: string): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

function lineLabel(
  line: BillingCheckoutLine,
  packLabel: string,
  interval: BillingInterval,
): string {
  if (line.kind === 'extra-designs') {
    return `Design IA supplémentaire × ${line.quantity}`;
  }
  return `Abonnement ${packLabel} · ${INTERVAL_NAMES[interval].toLowerCase()}`;
}

/** What can take the focus inside the modal, Stripe's iframes included (Tab trap). */
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

type Phase = 'loading' | 'ready' | 'paying' | 'failed' | 'success';

export function PaymentModal({
  siteId,
  siteName,
  packLabel,
  prices: givenPrices,
  initialInterval = 'month',
  onClose,
  onPaid,
}: {
  siteId: string;
  siteName: string;
  /** « Pack 1 : Site vitrine »… */
  packLabel: string;
  /** The pack's prices, for the period choice; read from the API when not given (dashboard). */
  prices?: BillingPrice[];
  initialInterval?: BillingInterval;
  onClose: () => void;
  /** The payment went through (or was already received): wait for the webhook behind. */
  onPaid: () => void;
}) {
  const titleId = useId();
  const intervalName = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<StripeCheckoutLoadActionsSuccess | null>(null);
  const onPaidRef = useRef(onPaid);
  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  const [prices, setPrices] = useState<BillingPrice[]>(givenPrices ?? []);
  const [interval, setChosenInterval] = useState<BillingInterval>(initialInterval);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>('loading');
  const [form, setForm] = useState<BillingCheckoutForm | null>(null);
  /** The session couldn't be created (API answer), or Stripe.js couldn't load (fallback). */
  const [failure, setFailure] = useState<{ message: string; fallback: boolean } | null>(null);
  const [payError, setPayError] = useState('');
  const [redirecting, setRedirecting] = useState(false);

  const busy = phase === 'paying' || redirecting;

  // The prices, when the caller has none (the dashboard's summary doesn't carry them).
  useEffect(() => {
    if (givenPrices) return;
    let cancelled = false;
    fetchSiteBilling(siteId)
      .then((billing) => {
        if (!cancelled) setPrices(billing.prices);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [givenPrices, siteId]);

  // A session for the chosen period (the server expires the earlier one), then Stripe's fields.
  useEffect(() => {
    let cancelled = false;
    let element: { destroy: () => void } | null = null;

    const stripeFailed = () => {
      if (cancelled) return;
      setFailure({ message: PAYMENT_FORM_MESSAGES.stripeUnavailable, fallback: true });
      setPhase('failed');
    };

    void (async () => {
      let created: BillingCheckoutForm;
      try {
        created = await createBillingCheckout(siteId, interval, 'elements');
      } catch (error) {
        if (cancelled) return;
        // 409 `checkoutCompleted`: already paid, the webhook is on its way.
        if (error instanceof ApiError && error.status === 409) onPaidRef.current();
        setFailure({
          message: apiErrorMessage(error, BILLING_MESSAGES.providerError),
          fallback: false,
        });
        setPhase('failed');
        return;
      }
      if (cancelled) return;
      setForm(created);

      const stripe = await loadStripeJs(created.publishableKey);
      if (cancelled) return;
      if (!stripe || !mountRef.current) return stripeFailed();
      try {
        const checkout = stripe.initCheckoutElementsSdk({
          clientSecret: created.clientSecret,
          elementsOptions: { appearance: APPEARANCE, fonts: FONTS },
        });
        const paymentElement = checkout.createPaymentElement({
          layout: 'tabs',
          wallets: { applePay: 'never', googlePay: 'never', link: 'never' },
        });
        element = paymentElement;
        paymentElement.on('loaderror', stripeFailed);
        paymentElement.mount(mountRef.current);
        const loaded = await checkout.loadActions();
        if (cancelled) return;
        if (loaded.type === 'error') return stripeFailed();
        actionsRef.current = loaded.actions;
        setPhase('ready');
      } catch {
        stripeFailed();
      }
    })();

    return () => {
      cancelled = true;
      actionsRef.current = null;
      element?.destroy();
    };
  }, [siteId, interval, attempt]);

  // Focus: into the modal on open, back to what opened it on close; no page scroll behind.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    headingRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, []);

  /** A new session: another period, or « Réessayer » (the effect above runs again). */
  const restart = (next?: BillingInterval) => {
    actionsRef.current = null;
    setPhase('loading');
    setFailure(null);
    setPayError('');
    if (next) setChosenInterval(next);
    else setAttempt((n) => n + 1);
  };

  const close = () => {
    if (!busy) onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => el.offsetParent !== null || el.tagName === 'IFRAME',
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === headingRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const pay = async () => {
    const actions = actionsRef.current;
    if (!actions || phase !== 'ready') return;
    setPhase('paying');
    setPayError('');
    try {
      const result = await actions.confirm({ redirect: 'if_required' });
      if (result.type === 'success') {
        setPhase('success');
        onPaidRef.current();
        return;
      }
      const { error } = result;
      setPayError(
        error.code === 'paymentFailed'
          ? paymentFailureMessage(error.paymentFailed.declineCode)
          : // No code: an incomplete card, or a 3-D Secure check that failed (« Nous ne parvenons pas
            // à authentifier… »). Stripe.js runs with `locale: 'fr'`, so its message is French.
            error.message?.trim() || PAYMENT_FORM_MESSAGES.checkCard,
      );
    } catch {
      setPayError(PAYMENT_FORM_MESSAGES.network);
    }
    setPhase('ready');
  };

  const payOnStripe = async () => {
    setRedirecting(true);
    try {
      const { url } = await createBillingCheckout(siteId, interval, 'hosted');
      window.location.assign(url);
    } catch (error) {
      setRedirecting(false);
      setFailure({
        message: apiErrorMessage(error, BILLING_MESSAGES.providerError),
        fallback: true,
      });
    }
  };

  const showForm = phase !== 'failed' && phase !== 'success';
  const total = form && form.interval === interval ? form : null;

  // In `body`: Step 8's blocks are animated (a transform makes its own stacking context), so a
  // modal rendered inside one would sit under the next block.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-xs sm:items-center sm:p-4"
      onKeyDown={onKeyDown}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[100dvh] w-full max-w-lg flex-col overflow-y-auto rounded-t-2xl border border-slate-900/10 bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2
              id={titleId}
              ref={headingRef}
              tabIndex={-1}
              className="text-lg font-bold text-slate-950 outline-none"
            >
              {PAYMENT_FORM_MESSAGES.title}
            </h2>
            <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">
              {siteName} · {packLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
            <span className="sr-only">Fermer</span>
          </button>
        </div>

        <div className="space-y-5 px-5 py-5 sm:px-6">
          {phase === 'success' ? (
            <div className="space-y-3 py-4 text-center" role="status">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden="true" />
              <p className="text-lg font-bold text-slate-950">{PAYMENT_FORM_MESSAGES.success}</p>
              <p className="text-sm text-slate-600">{PAYMENT_FORM_MESSAGES.successDetail}</p>
            </div>
          ) : (
            <>
              {prices.length > 1 && (
                <fieldset className="space-y-2" disabled={busy || phase === 'loading'}>
                  <legend className="mb-1 text-sm font-semibold text-slate-900">Formule</legend>
                  {(['month', 'year'] as const).map((value) => {
                    const price = prices.find((p) => p.interval === value);
                    if (!price) return null;
                    return (
                      <label
                        key={value}
                        className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-sm ${
                          interval === value
                            ? 'border-blue-600 bg-blue-50 text-slate-950'
                            : 'border-slate-300 bg-white text-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <input
                            type="radio"
                            name={intervalName}
                            value={value}
                            checked={interval === value}
                            onChange={() => restart(value)}
                            className="h-4 w-4 accent-blue-700"
                          />
                          <span className="font-semibold">{INTERVAL_NAMES[value]}</span>
                        </span>
                        <span className="tabular-nums">
                          {formatCents(price.amountCents, price.currency)} TTC /{' '}
                          {BILLING_INTERVAL_LABELS[value]}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <h3 className="sr-only">Récapitulatif</h3>
                {total ? (
                  <dl className="space-y-1.5 text-sm">
                    {total.lines.map((line) => (
                      <div key={line.kind} className="flex justify-between gap-3 text-slate-700">
                        <dt className="min-w-0">{lineLabel(line, packLabel, interval)}</dt>
                        <dd className="shrink-0 tabular-nums">
                          {formatCents(line.amountCents, total.currency)}
                        </dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-bold text-slate-950">
                      <dt>Total TTC à payer aujourd’hui</dt>
                      <dd className="shrink-0 tabular-nums">
                        {formatCents(total.totalCents, total.currency)}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-sm text-slate-600">Calcul du montant…</p>
                )}
              </div>
            </>
          )}

          {phase === 'failed' && failure && (
            <div className="space-y-3">
              <p
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
                role="alert"
              >
                {failure.message}
              </p>
              <div className="flex flex-wrap gap-2.5">
                {failure.fallback && (
                  <button
                    type="button"
                    onClick={() => void payOnStripe()}
                    disabled={redirecting}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    {redirecting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    {PAYMENT_FORM_MESSAGES.hostedFallback}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => restart()}
                  disabled={redirecting}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Réessayer
                </button>
              </div>
            </div>
          )}

          {showForm && (
            <div className="space-y-4">
              {phase === 'loading' && (
                <p className="flex items-center gap-2 text-sm text-slate-600" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {PAYMENT_FORM_MESSAGES.loading}
                </p>
              )}
              {/* Stripe's Payment Element (iframes) is mounted here. */}
              <div ref={mountRef} className={phase === 'loading' ? 'min-h-0' : 'min-h-40'} />
              {payError && (
                <p
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
                  role="alert"
                >
                  {payError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void pay()}
                disabled={phase !== 'ready' || !total}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-base font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {phase === 'paying' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Paiement en cours…
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    Payer {total ? formatCents(total.totalCents, total.currency) : ''}
                  </>
                )}
              </button>
              <p className="text-xs text-slate-600">
                {PAYMENT_FORM_MESSAGES.secureNote} Abonnement renouvelé chaque{' '}
                {interval === 'month' ? 'mois' : 'année'}, résiliable à tout moment.
              </p>
            </div>
          )}

          {phase === 'success' && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              Terminé
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
