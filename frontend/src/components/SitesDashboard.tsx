import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, Loader2, Store } from 'lucide-react';
import {
  BILLING_MESSAGES,
  billingHasPortal,
  RECOVERY_DAYS,
  type SiteBillingSummary,
} from '@siteforge/shared';
import {
  fetchDashboard,
  type ApiDashboardSite,
  type ApiDeletedSite,
  type AuthClient,
} from '../lib/api';
import type { SiteProject, SiteStatus } from '../types/builder';
import { manageHref } from '../lib/manageLinks';
import { formatDateTimeFr, logoSrc } from '../lib/storage';
import { MotionBlock } from './MotionBlock';
import { PaymentModal } from './PaymentModal';
import { billingPackLabel, SiteBillingBanner, SiteBillingLine } from './SiteBilling';

/** A confirmation the app shows in its modal (same shape as `App`'s `ConfirmModalState`). */
interface ConfirmRequest {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
}

interface SitesDashboardProps {
  user: AuthClient | null;
  sites: SiteProject[];
  /** Loading of the client's sites with their details (`App`). */
  sitesStatus: 'idle' | 'loading' | 'ready' | 'error';
  onReloadSites: () => void;
  /** Fresh publication state from `GET /api/dashboard`, merged into the app's sites. */
  onDashboardLoaded: (sites: ApiDashboardSite[]) => void;
  /** Publish, republish or unpublish on the API; the French error, or null. */
  onSetStatus: (site: SiteProject, status: SiteStatus) => Promise<string | null>;
  onConfirm: (request: ConfirmRequest) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  activeSiteId: string | null;
  onCreateSite: () => void;
  onOpenSite: (siteId: string, step: number) => void;
  /** Deletes on the API (recovery window, step 22) once confirmed here; true when done. */
  onDeleteSite: (site: SiteProject) => Promise<boolean>;
  /** « Restaurer » a deleted site; the French error, or null. */
  onRestoreSite: (siteId: string) => Promise<string | null>;
  /** « Supprimer mon compte » with the password; the French error, or null (then logged out). */
  onDeleteAccount: (password: string) => Promise<string | null>;
  onExportGdpr: () => void;
  onGoToLogin: () => void;
}

type DisplayStatus = 'draft' | 'published' | 'changed' | 'suspended';

const STATUS_LABELS: Record<DisplayStatus, string> = {
  draft: 'Brouillon',
  published: 'Publié',
  changed: 'Modifications non publiées',
  // Published, but its trial or subscription is over unpaid (step 45, T093).
  suspended: 'Suspendu',
};

const STATUS_BADGES: Record<DisplayStatus, string> = {
  draft: 'border-slate-300 bg-slate-50 text-slate-700',
  published: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  changed: 'border-amber-300 bg-amber-50 text-amber-900',
  suspended: 'border-red-200 bg-red-50 text-red-900',
};

const BUTTON_SECONDARY =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 cursor-pointer';

/** Client dashboard (step 22, T046): every site with its status, and the actions on it. */
export function SitesDashboard({
  user,
  sites,
  sitesStatus,
  onReloadSites,
  onDashboardLoaded,
  onSetStatus,
  onConfirm,
  onToast,
  activeSiteId,
  onCreateSite,
  onOpenSite,
  onDeleteSite,
  onRestoreSite,
  onDeleteAccount,
  onExportGdpr,
  onGoToLogin,
}: SitesDashboardProps) {
  /** Site id → draft differs from the published snapshot, from `GET /api/dashboard`. */
  const [unpublished, setUnpublished] = useState<Record<string, boolean>>({});
  /** Site id → subscription state and trial end (step 45, T091), from `GET /api/dashboard`. */
  const [billing, setBilling] = useState<Record<string, SiteBillingSummary>>({});
  const [freshStatus, setFreshStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  /** Deleted sites still restorable (step 22, T047). */
  const [deletedSites, setDeletedSites] = useState<ApiDeletedSite[]>([]);
  /** Site id whose publish, unpublish or restore is running. */
  const [busySiteId, setBusySiteId] = useState<string | null>(null);
  /** « Supprimer mon compte »: the password form, open or not. */
  const [accountFormOpen, setAccountFormOpen] = useState(false);
  const [accountPassword, setAccountPassword] = useState('');
  const [accountError, setAccountError] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  /** The site whose payment modal is open (step 50, T100). */
  const [payingSiteId, setPayingSiteId] = useState<string | null>(null);
  const payPoll = useRef(0);

  /** Applies a fresh `GET /api/dashboard` answer. */
  const apply = useCallback(
    (fresh: { sites: ApiDashboardSite[]; deletedSites: ApiDeletedSite[] }) => {
      setUnpublished(Object.fromEntries(fresh.sites.map((s) => [s.id, s.unpublishedChanges])));
      setBilling(Object.fromEntries(fresh.sites.map((s) => [s.id, s.billing])));
      setDeletedSites(fresh.deletedSites);
      onDashboardLoaded(fresh.sites);
      setFreshStatus('ready');
    },
    [onDashboardLoaded],
  );

  const refresh = () => {
    setFreshStatus('loading');
    fetchDashboard()
      .then(apply)
      .catch(() => setFreshStatus('error'));
  };

  // Fresh state each time the dashboard opens: edits made in the builder since then count.
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchDashboard()
      .then((fresh) => {
        if (!cancelled) apply(fresh);
      })
      .catch(() => {
        if (!cancelled) setFreshStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [userId, apply]);

  // After a payment in the modal: read the dashboard again until Stripe's webhook has made the
  // subscription active (15 reads, 2 s apart, as Step 8).
  const waitForPayment = useCallback(
    (siteId: string) => {
      window.clearTimeout(payPoll.current);
      const poll = (attempt: number) => {
        fetchDashboard()
          .then((fresh) => {
            apply(fresh);
            const state = fresh.sites.find((s) => s.id === siteId)?.billing.state;
            if (state === 'active' || state === 'past_due') {
              onToast(BILLING_MESSAGES.paymentConfirmed, 'success');
              return;
            }
            if (attempt < 15) payPoll.current = window.setTimeout(() => poll(attempt + 1), 2000);
          })
          .catch(() => undefined);
      };
      poll(1);
    },
    [apply, onToast],
  );
  useEffect(() => () => window.clearTimeout(payPoll.current), []);

  /** « Payer »: the payment modal; a failed renewal goes to Step 8 (the card is in the portal). */
  const payFor = (siteId: string) => {
    if (billing[siteId]?.state === 'past_due') onOpenSite(siteId, 8);
    else setPayingSiteId(siteId);
  };
  const payingSite = payingSiteId ? sites.find((s) => s.id === payingSiteId) : undefined;

  if (!user) {
    return (
      <MotionBlock className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
        <h1 className="text-2xl font-bold text-slate-950">Connexion requise</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Connectez-vous ou créez un compte pour consulter et gérer vos sites.
        </p>
        <button
          type="button"
          onClick={onGoToLogin}
          className="mt-5 min-h-11 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
        >
          Aller à la connexion
        </button>
      </MotionBlock>
    );
  }

  const displayStatus = (site: SiteProject): DisplayStatus =>
    site.status !== 'published'
      ? 'draft'
      : billing[site.id]?.state === 'blocked'
        ? 'suspended'
        : unpublished[site.id]
          ? 'changed'
          : 'published';

  const publish = async (site: SiteProject) => {
    const republish = site.status === 'published';
    setBusySiteId(site.id);
    const error = await onSetStatus(site, 'published');
    setBusySiteId(null);
    if (error) {
      onToast(error, 'error');
      return;
    }
    setUnpublished((prev) => ({ ...prev, [site.id]: false }));
    // The first publication starts the free trial (step 45): fetch the card's billing line.
    if (!republish) refresh();
    onToast(
      republish
        ? `Site republié le ${formatDateTimeFr(Date.now())} : vos modifications sont publiées.`
        : 'Votre site est publié.',
      'success',
    );
  };

  const unpublish = (site: SiteProject) => {
    const label = site.plan?.businessName || site.name || 'ce site';
    onConfirm({
      title: `Dépublier « ${label} » ?`,
      body: 'Le site ne sera plus accessible en ligne. Son adresse reste réservée et vous pourrez le republier à tout moment.',
      confirmLabel: 'Dépublier',
      onConfirm: () => {
        void (async () => {
          setBusySiteId(site.id);
          const error = await onSetStatus(site, 'draft');
          setBusySiteId(null);
          if (error) {
            onToast(error, 'error');
            return;
          }
          setUnpublished((prev) => ({ ...prev, [site.id]: false }));
          onToast('Le site a été dépublié : il n’est plus accessible en ligne.', 'success');
        })();
      },
    });
  };

  const remove = (site: SiteProject) => {
    const label = site.plan?.businessName || site.name || 'ce site';
    onConfirm({
      title: `Supprimer « ${label} » ?`,
      body: `Le site est mis hors ligne immédiatement. Vous pouvez le restaurer pendant ${RECOVERY_DAYS} jours depuis « Mes sites » ; passé ce délai, ses pages, textes, images, produits et commandes sont supprimés définitivement.${
        billing[site.id] && billingHasPortal(billing[site.id].state)
          ? ' Son abonnement s’arrête à la fin de la période déjà payée, sans nouveau prélèvement.'
          : ''
      }`,
      confirmLabel: 'Supprimer le site',
      onConfirm: () => {
        void onDeleteSite(site).then((done) => {
          if (done) refresh();
        });
      },
    });
  };

  const restore = async (siteId: string) => {
    setBusySiteId(siteId);
    const error = await onRestoreSite(siteId);
    setBusySiteId(null);
    if (error) {
      onToast(error, 'error');
      refresh();
      return;
    }
    setDeletedSites((prev) => prev.filter((s) => s.id !== siteId));
    setUnpublished((prev) => ({ ...prev, [siteId]: false }));
  };

  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!accountPassword) {
      setAccountError('Saisissez votre mot de passe pour confirmer la suppression.');
      return;
    }
    setAccountError('');
    setDeletingAccount(true);
    const error = await onDeleteAccount(accountPassword);
    // On success the app logs out and this dashboard is gone.
    if (error) {
      setDeletingAccount(false);
      setAccountError(error);
    }
  };

  const header = (
    <MotionBlock variant="hero" className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <p className="font-mono text-xs text-slate-500">Espace client · {user.name}</p>
        <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl tabular-nums">
          Mes sites{sitesStatus === 'ready' ? ` (${sites.length})` : ''}
        </h1>
        <p className="max-w-2xl text-sm text-slate-600">
          Modifiez, publiez et suivez chacun de vos sites vitrines ou e-commerce.
        </p>
      </div>

      <div className="flex w-full flex-wrap gap-2.5 sm:w-auto">
        <button
          type="button"
          onClick={onExportGdpr}
          className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer sm:flex-none"
        >
          Télécharger mes données
        </button>
        <button
          type="button"
          onClick={onCreateSite}
          className="min-h-11 flex-1 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer sm:flex-none"
        >
          Créer un nouveau site
        </button>
      </div>
    </MotionBlock>
  );

  if (sitesStatus === 'loading' || sitesStatus === 'idle') {
    return (
      <div className="space-y-6">
        {header}
        <div
          className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Chargement de vos sites…
        </div>
      </div>
    );
  }

  if (sitesStatus === 'error') {
    return (
      <div className="space-y-6">
        {header}
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center" role="alert">
          <h2 className="text-lg font-bold text-red-900">Impossible de charger vos sites</h2>
          <p className="mt-1 text-sm text-red-800">
            Vérifiez votre connexion, puis réessayez. Vos sites ne sont pas perdus.
          </p>
          <button
            type="button"
            onClick={onReloadSites}
            className="mt-4 min-h-11 rounded-lg bg-red-700 px-5 py-2 text-sm font-semibold text-white hover:bg-red-800 cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      {freshStatus === 'error' && sites.length > 0 && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="alert"
        >
          <span>Impossible de vérifier les modifications non publiées de vos sites.</span>
          <button
            type="button"
            onClick={refresh}
            className="min-h-11 rounded-lg border border-amber-400 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      )}

      {sites.length === 0 ? (
        <MotionBlock className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center sm:p-12">
          <h2 className="text-xl font-bold">Aucun site pour le moment</h2>
          <p className="mt-2 text-sm text-slate-600">
            Créez votre premier site vitrine ou boutique en ligne en quelques minutes.
          </p>
          <button
            type="button"
            onClick={onCreateSite}
            className="mt-5 min-h-11 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            Créer mon premier site
          </button>
        </MotionBlock>
      ) : (
        <>
          <SiteBillingBanner
            sites={sites.flatMap((site) =>
              billing[site.id]
                ? [
                    {
                      siteId: site.id,
                      name: site.plan?.businessName || site.name,
                      billing: billing[site.id],
                    },
                  ]
                : [],
            )}
            onPay={payFor}
          />
          <ul className="space-y-4" aria-busy={freshStatus === 'loading'}>
            {sites.map((site, idx) => {
              const status = displayStatus(site);
              const busy = busySiteId === site.id;
              const name = site.plan ? site.plan.businessName : site.name;
              return (
                <li key={site.id}>
                  <MotionBlock
                    variant="card"
                    delay={idx * 0.06}
                    className="studio-surface flex flex-col gap-4 rounded-2xl p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-600">
                          {logoSrc(site.logo) ? (
                            <img
                              src={logoSrc(site.logo)}
                              alt={site.logo.alt || site.name}
                              className="h-full w-full object-contain p-1"
                            />
                          ) : (
                            <span aria-hidden="true">
                              {(site.name || 'S').slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <h2 className="break-words text-lg font-bold text-slate-950">{name}</h2>
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                            <span>
                              {site.pack === 'ecommerce'
                                ? 'Pack 2 : Site e-commerce'
                                : 'Pack 1 : Site vitrine'}
                            </span>
                            {site.id === activeSiteId && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-blue-700">
                                  Ouvert dans l’assistant
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex min-h-7 items-center rounded-full border px-2.5 text-xs font-semibold ${STATUS_BADGES[status]}`}
                      >
                        {STATUS_LABELS[status]}
                      </span>
                    </div>

                    <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-3">
                      <div className="min-w-0">
                        <dt className="text-slate-500">Adresse</dt>
                        <dd className="mt-0.5 break-all font-mono text-slate-900">
                          {site.status === 'published' && site.publicUrl ? (
                            <a
                              href={site.publicUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-700 underline underline-offset-4 hover:text-blue-800"
                            >
                              {site.publicUrl.replace(/^https?:\/\//, '')}
                              <span className="sr-only"> (nouvel onglet)</span>
                            </a>
                          ) : (
                            <span className="font-sans text-slate-600">Pas encore en ligne</span>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Dernière publication</dt>
                        <dd className="mt-0.5 text-slate-900 tabular-nums">
                          {site.status === 'published'
                            ? formatDateTimeFr(site.lastPublishedAt ?? site.publishedAt)
                            : 'Jamais publié ou dépublié'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Dernière modification</dt>
                        <dd className="mt-0.5 text-slate-900 tabular-nums">
                          {formatDateTimeFr(site.updatedAt)}
                        </dd>
                      </div>
                    </dl>

                    {billing[site.id] && (
                      <SiteBillingLine
                        siteId={site.id}
                        billing={billing[site.id]}
                        onPay={() => payFor(site.id)}
                        onToast={onToast}
                      />
                    )}

                    {site.status === 'published' && unpublished[site.id] && (
                      <p className="text-xs text-amber-900">
                        Des modifications faites depuis la dernière publication ne sont pas encore
                        en ligne : cliquez sur « Republier » pour les publier.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenSite(site.id, site.plan ? 6 : 2)}
                          className="min-h-11 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                        >
                          {site.plan ? 'Modifier' : 'Continuer l’assistant'}
                        </button>
                        {site.plan && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void publish(site)}
                            className={BUTTON_SECONDARY}
                          >
                            {busy && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            )}
                            {site.status === 'published' ? 'Republier' : 'Publier'}
                          </button>
                        )}
                        {site.status === 'published' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => unpublish(site)}
                            className={BUTTON_SECONDARY}
                          >
                            Dépublier
                          </button>
                        )}
                        {site.status === 'published' && site.publicUrl && (
                          <a
                            href={site.publicUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={BUTTON_SECONDARY}
                          >
                            <span>Voir le site</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            <span className="sr-only">(nouvel onglet)</span>
                          </a>
                        )}
                        {site.pack === 'ecommerce' && (
                          <button
                            type="button"
                            onClick={() => onOpenSite(site.id, 7)}
                            className={`${BUTTON_SECONDARY} tabular-nums`}
                          >
                            Catalogue ({site.products.length})
                          </button>
                        )}
                        {site.pack === 'ecommerce' && (
                          // The shop's « Gérer » space (step 49, decision `manage-entry`): its own
                          // page, with the same login.
                          <a href={manageHref(site.id)} className={BUTTON_SECONDARY}>
                            <Store className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Gérer</span>
                            <span className="sr-only"> la boutique {site.name}</span>
                          </a>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => remove(site)}
                        className="min-h-11 rounded-lg border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        Supprimer
                      </button>
                    </div>
                  </MotionBlock>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {deletedSites.length > 0 && (
        <section aria-labelledby="deleted-sites-title" className="space-y-3">
          <div className="space-y-1">
            <h2 id="deleted-sites-title" className="text-xl font-bold text-slate-950">
              Sites supprimés ({deletedSites.length})
            </h2>
            <p className="text-sm text-slate-600">
              Hors ligne. Vous pouvez les restaurer pendant {RECOVERY_DAYS} jours après leur
              suppression ; ils reviennent en brouillon.
            </p>
          </div>
          <ul className="space-y-3">
            {deletedSites.map((site) => (
              <li
                key={site.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-4"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="break-words font-semibold text-slate-900">{site.name}</p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Supprimé le {formatDateTimeFr(site.deletedAt)} · suppression définitive le{' '}
                    {formatDateTimeFr(site.purgeAt)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busySiteId === site.id}
                  onClick={() => void restore(site.id)}
                  className={BUTTON_SECONDARY}
                >
                  {busySiteId === site.id && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  )}
                  Restaurer
                  <span className="sr-only"> « {site.name} »</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-labelledby="account-deletion-title"
        className="space-y-3 rounded-2xl border border-red-200 bg-white p-4 sm:p-5"
      >
        <div className="space-y-1">
          <h2 id="account-deletion-title" className="text-lg font-bold text-slate-950">
            Supprimer mon compte
          </h2>
          <p className="text-sm text-slate-600">
            Tous vos sites sont mis hors ligne immédiatement et vous êtes déconnecté. Pendant{' '}
            {RECOVERY_DAYS} jours, vous pouvez tout restaurer en vous reconnectant ; ensuite votre
            compte, vos sites, leurs images, produits et commandes sont supprimés définitivement.
            Vos abonnements s’arrêtent à la fin de la période déjà payée. Pensez à télécharger vos
            données avant.
          </p>
        </div>
        {accountFormOpen ? (
          <form onSubmit={deleteAccount} className="space-y-3" noValidate>
            <div className="space-y-1">
              <label
                htmlFor="account-delete-password"
                className="text-sm font-semibold text-slate-900"
              >
                Mot de passe *
              </label>
              <input
                id="account-delete-password"
                type="password"
                autoComplete="current-password"
                required
                value={accountPassword}
                onChange={(e) => setAccountPassword(e.target.value)}
                aria-describedby={accountError ? 'account-delete-error' : undefined}
                className="min-h-11 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3.5 text-sm"
              />
            </div>
            {accountError && (
              <p
                id="account-delete-error"
                role="alert"
                className="text-sm font-medium text-red-700"
              >
                {accountError}
              </p>
            )}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={deletingAccount}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                {deletingAccount && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Supprimer définitivement mon compte
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => {
                  setAccountFormOpen(false);
                  setAccountPassword('');
                  setAccountError('');
                }}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Annuler
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAccountFormOpen(true)}
            className="min-h-11 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
          >
            Supprimer mon compte…
          </button>
        )}
      </section>

      {payingSite && (
        <PaymentModal
          siteId={payingSite.id}
          siteName={payingSite.plan?.businessName || payingSite.name}
          packLabel={billingPackLabel(payingSite.pack)}
          onClose={() => setPayingSiteId(null)}
          onPaid={() => waitForPayment(payingSite.id)}
        />
      )}
    </div>
  );
}
