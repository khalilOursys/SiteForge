import { useCallback, useEffect, useRef, useState } from 'react';
import { CreditCard, ExternalLink, HandCoins, Loader2, Receipt } from 'lucide-react';
import {
  CASH_LIMIT_CENTS,
  IN_PERSON_MEAN_LABELS,
  IN_PERSON_MEANS,
  PAYMENT_METHOD_LABELS,
  STRIPE_ACCOUNT_STATE_LABELS,
  VAT_FRANCHISE_MENTION,
  VAT_STATUS_LABELS,
  VAT_STATUSES,
  type InPersonMean,
  type ShopPaymentSettings,
  type ShopPaymentSettingsInput,
  type StripeAccountState,
} from '@siteforge/shared';
import {
  apiErrorMessage,
  fetchShopPayments,
  startShopOnboarding,
  updateShopPayments,
} from '../lib/api';
import { formatEur } from '../lib/storage';
import { MotionBlock } from './MotionBlock';

interface ShopPaymentsPanelProps {
  siteId: string;
  /** `retour` (back from Stripe: read the account again) or `relancer` (ask for a new link). */
  stripeReturn: string | null;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

const STATE_TONES: Record<StripeAccountState, string> = {
  none: 'border-slate-300 bg-slate-100 text-slate-800',
  incomplete: 'border-amber-300 bg-amber-50 text-amber-900',
  pending: 'border-sky-300 bg-sky-50 text-sky-900',
  active: 'border-emerald-300 bg-emerald-50 text-emerald-900',
};

const STATE_TEXTS: Record<StripeAccountState, string> = {
  none: 'Pour encaisser par carte sur votre boutique, créez votre compte Stripe : Stripe vérifie votre identité et verse les paiements directement sur votre compte bancaire. SiteForge ne prend aucune commission ; seuls les frais de Stripe s’appliquent.',
  incomplete:
    'Votre compte Stripe est créé, mais l’inscription n’est pas terminée. Reprenez-la pour activer le paiement en ligne.',
  pending:
    'Stripe vérifie vos informations. Le paiement en ligne apparaîtra sur votre boutique dès que Stripe aura autorisé les encaissements.',
  active:
    'Stripe autorise les encaissements. Vos clients peuvent payer par carte si le paiement en ligne est activé ci-dessous.',
};

const CARD = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs';
const CHECK_ROW =
  'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-3 py-2.5 hover:bg-slate-50';

/**
 * Step 7's « Paiement et TVA » tab (step 28, T057; decisions `shop-payment-modes`,
 * `in-person-methods`, `shop-vat-display`): the shop's Stripe account (created and onboarded on
 * Stripe's hosted pages), the payment methods its customers can choose, the in-person means and the
 * VAT status. Each change is saved at once and the screen shows the API's answer.
 */
export function ShopPaymentsPanel({ siteId, stripeReturn, onToast }: ShopPaymentsPanelProps) {
  const [settings, setSettings] = useState<ShopPaymentSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const handledReturn = useRef(false);

  const openOnboarding = useCallback(async () => {
    setOpening(true);
    setSaveError(null);
    try {
      const { url } = await startShopOnboarding(siteId);
      window.location.assign(url);
    } catch (error) {
      setSaveError(apiErrorMessage(error, 'Stripe n’a pas pu être ouvert. Réessayez.'));
      setOpening(false);
    }
  }, [siteId]);

  const load = useCallback(
    async (refresh: boolean) => {
      setLoadError(null);
      try {
        setSettings(await fetchShopPayments(siteId, refresh));
      } catch (error) {
        setLoadError(apiErrorMessage(error, 'Les réglages de paiement n’ont pas pu être chargés.'));
      }
    },
    [siteId],
  );

  useEffect(() => {
    if (handledReturn.current) return;
    handledReturn.current = true;
    fetchShopPayments(siteId, stripeReturn === 'retour').then(
      (loaded) => {
        setSettings(loaded);
        // The onboarding link expired or was already used: Stripe asks for a new one.
        if (stripeReturn === 'relancer') void openOnboarding();
      },
      (error: unknown) =>
        setLoadError(apiErrorMessage(error, 'Les réglages de paiement n’ont pas pu être chargés.')),
    );
  }, [siteId, openOnboarding, stripeReturn]);

  const save = async (input: ShopPaymentSettingsInput) => {
    const previous = settings;
    // The box or radio shows the click at once; the server's answer (or the old value) follows.
    setSettings((current) => current && { ...current, ...input });
    setSaving(true);
    setSaveError(null);
    try {
      setSettings(await updateShopPayments(siteId, input));
      onToast('Réglages de paiement enregistrés.', 'success');
    } catch (error) {
      setSettings(previous);
      setSaveError(apiErrorMessage(error, 'Les réglages n’ont pas pu être enregistrés.'));
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return (
      <MotionBlock className={CARD}>
        {loadError ? (
          <div role="alert" className="space-y-3 text-sm text-red-800">
            <p>{loadError}</p>
            <button
              type="button"
              onClick={() => void load(false)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Chargement des réglages de paiement…
          </p>
        )}
      </MotionBlock>
    );
  }

  const { stripe, checkout } = settings;
  const toggleMean = (mean: InPersonMean, on: boolean) =>
    void save({
      inPersonMeans: on
        ? [...settings.inPersonMeans, mean]
        : settings.inPersonMeans.filter((m) => m !== mean),
    });
  const onboardingLabel =
    stripe.state === 'none'
      ? 'Créer mon compte Stripe'
      : stripe.state === 'active'
        ? 'Compléter mes informations Stripe'
        : 'Reprendre l’inscription sur Stripe';

  return (
    <div className="space-y-5" aria-busy={saving}>
      {saveError && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {saveError}
        </p>
      )}

      <MotionBlock className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-950">
            <CreditCard className="h-5 w-5" aria-hidden="true" />
            Paiement en ligne avec Stripe
          </h2>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${STATE_TONES[stripe.state]}`}
          >
            {STRIPE_ACCOUNT_STATE_LABELS[stripe.state]}
          </span>
        </div>
        <p className="text-sm text-slate-700">{STATE_TEXTS[stripe.state]}</p>
        {stripe.state === 'active' && !stripe.payoutsEnabled && (
          <p className="text-xs text-slate-600">
            Les versements sur votre compte bancaire ne sont pas encore actifs : Stripe vous indique
            ce qui manque dans votre tableau de bord.
          </p>
        )}
        {!settings.providerConfigured ? (
          <p className="text-sm text-slate-600">
            Le paiement en ligne n’est pas encore disponible sur SiteForge. Vos clients peuvent
            commander et payer à la livraison ou au retrait.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={opening}
              onClick={() => void openOnboarding()}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer disabled:cursor-wait disabled:opacity-60"
            >
              {opening && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {onboardingLabel}
            </button>
            {stripe.state !== 'none' && (
              <a
                href="https://dashboard.stripe.com/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50"
              >
                Tableau de bord Stripe
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">(nouvel onglet)</span>
              </a>
            )}
            {stripe.state !== 'none' && (
              <button
                type="button"
                onClick={() => void load(true)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                Actualiser l’état
              </button>
            )}
          </div>
        )}
      </MotionBlock>

      <MotionBlock delay={0.04} className={CARD}>
        <fieldset className="space-y-3" disabled={saving}>
          <legend className="flex items-center gap-2 text-lg font-bold text-slate-950">
            <HandCoins className="h-5 w-5" aria-hidden="true" />
            Modes de paiement proposés
          </legend>
          <label className={CHECK_ROW}>
            <input
              type="checkbox"
              className="mt-1 h-5 w-5"
              checked={settings.onlineEnabled}
              onChange={(e) => void save({ onlineEnabled: e.target.checked })}
            />
            <span className="text-sm">
              <span className="font-semibold">{PAYMENT_METHOD_LABELS.online}</span>
              <span className="block text-slate-600">
                {checkout.online
                  ? 'Affiché sur votre boutique.'
                  : 'Affiché dès que Stripe autorise les encaissements sur votre compte.'}
              </span>
            </span>
          </label>
          <label className={CHECK_ROW}>
            <input
              type="checkbox"
              className="mt-1 h-5 w-5"
              checked={settings.inPersonEnabled}
              onChange={(e) => void save({ inPersonEnabled: e.target.checked })}
            />
            <span className="text-sm">
              <span className="font-semibold">{PAYMENT_METHOD_LABELS.in_person}</span>
              <span className="block text-slate-600">
                La commande est enregistrée sans paiement : vous convenez avec le client de la
                livraison ou du retrait, puis vous encaissez.
              </span>
            </span>
          </label>
          {settings.inPersonEnabled && (
            <div className="space-y-2 pl-1">
              <p className="text-sm font-semibold text-slate-900">Moyens acceptés en personne</p>
              <div className="flex flex-wrap gap-2">
                {IN_PERSON_MEANS.map((mean) => (
                  <label key={mean} className={CHECK_ROW}>
                    <input
                      type="checkbox"
                      className="mt-0.5 h-5 w-5"
                      checked={settings.inPersonMeans.includes(mean)}
                      onChange={(e) => toggleMean(mean, e.target.checked)}
                    />
                    <span className="text-sm">{IN_PERSON_MEAN_LABELS[mean]}</span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-600">
                Aucun coché : « à convenir avec vous ». Les espèces ne sont pas proposées pour une
                commande de plus de {formatEur(CASH_LIMIT_CENTS / 100)} (plafond légal).
              </p>
            </div>
          )}
          {!checkout.online && !settings.inPersonEnabled && (
            <p className="text-xs text-slate-700">
              Tant que le paiement en ligne n’est pas actif, vos clients peuvent toujours commander
              et payer à la livraison ou au retrait.
            </p>
          )}
        </fieldset>
      </MotionBlock>

      <MotionBlock delay={0.08} className={CARD}>
        <fieldset className="space-y-3" disabled={saving}>
          <legend className="flex items-center gap-2 text-lg font-bold text-slate-950">
            <Receipt className="h-5 w-5" aria-hidden="true" />
            TVA
          </legend>
          {VAT_STATUSES.map((status) => (
            <label key={status} className={CHECK_ROW}>
              <input
                type="radio"
                name="vat-status"
                className="mt-1 h-5 w-5"
                checked={settings.vatStatus === status}
                onChange={() => void save({ vatStatus: status })}
              />
              <span className="text-sm">
                <span className="font-semibold">{VAT_STATUS_LABELS[status]}</span>
                <span className="block text-slate-600">
                  {status === 'franchise'
                    ? `Aucune TVA facturée ; le panier et le récapitulatif portent la mention « ${VAT_FRANCHISE_MENTION} ».`
                    : 'Les prix sont affichés TTC avec le détail de la TVA par taux ; choisissez le taux de chaque produit dans l’onglet « Produits ».'}
                </span>
              </span>
            </label>
          ))}
          <p className="text-xs text-slate-600">
            C’est vous qui déclarez votre régime : SiteForge ne vérifie pas les seuils de la
            franchise. En cas de doute, demandez à votre expert-comptable.
          </p>
        </fieldset>
      </MotionBlock>
    </div>
  );
}
