import {
  BILLING_STATE_LABELS,
  canExtendTrial,
  designLabel,
  formatDesignPrice,
  SITE_EXPORT_LABELS,
  STANDARD_DESIGN_LABEL,
  TRIAL_DAYS,
  TRIAL_EXTENSION_MAX_DAYS,
  type AdminActionDetails,
  type AdminAccount,
  type AdminActionKind,
  type AdminActionRow,
  type AdminClientPage,
  type AdminClientSite,
  type AdminOrderDetail,
  type AdminOrderFilter,
  type AdminOrderRow,
  type SiteExportSource,
  ADMIN_ORDER_FILTERS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  STRIPE_ACCOUNT_STATE_LABELS,
  VAT_FRANCHISE_MENTION,
  VAT_STATUS_LABELS,
  type StripeAccountState,
} from '@siteforge/shared';
import {
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  Download,
  ExternalLink,
  EyeOff,
  FileArchive,
  RotateCcw,
} from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { apiErrorMessage } from '../lib/api';
import { downloadBlob, downloadJson, formatEur } from '../lib/storage';
import {
  exportClient,
  exportSite,
  extendTrial,
  fetchClientOrder,
  fetchClientOrders,
  fetchClientPage,
  restoreClient,
  restoreSite,
  unpublishSite,
} from './adminApi';
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog';
import {
  ACTION_TONES,
  actionDetails,
  actionLabel,
  BILLING_TONES,
  daysUntil,
  formatDate,
  formatDateTime,
  formatDay,
  formatLongDate,
  formatTime,
  formatWhen,
  ORDER_STATUS_TONES,
  PAYMENT_STATUS_TONES,
  PACK_LABELS,
  plural,
  shortId,
} from './format';
import { AdminLink, adminHref } from './router';
import {
  Avatar,
  Badge,
  BTN_DANGER_OUTLINE,
  BTN_OUTLINE,
  BTN_PRIMARY,
  CARD,
  ErrorState,
  ICON_SM,
  InfoStrip,
  INPUT,
  LINK,
  Loading,
  StatusLine,
  TableBox,
  TD,
  TH,
  useLoad,
} from './ui';

const DIALOG_ICON = 'h-[22px] w-[22px]';

/**
 * « Fiche client » (design screen 4). Opening it writes `client.view` in the log on the server
 * (the info strip shows when); the actions patch the page with what the API returns rather than
 * reloading it, which would log another visit.
 */
export function ClientPage({ clientId, admin }: { clientId: string; admin: AdminAccount }) {
  const page = useLoad(() => fetchClientPage(clientId), [clientId]);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [status, setStatus] = useState('');

  if (page.error && !page.data) {
    return (
      <>
        <Breadcrumb name="Fiche client" />
        <ErrorState message={page.error} onRetry={page.loading ? undefined : page.reload} />
      </>
    );
  }
  if (!page.data) return <Loading />;
  const data = page.data;
  const { client } = data;

  /** The log entry the API just wrote, shown at once in « Journal de ce client ». */
  const logged = (
    action: AdminActionKind,
    reason: string,
    site?: AdminClientSite,
    extra?: AdminActionDetails,
  ) => {
    const entry = localLogEntry(admin, client, action, reason, site, extra);
    page.setData((current) => ({ ...current, actions: [entry, ...current.actions] }));
  };
  const replaceSite = (updated: AdminClientSite) =>
    page.setData((current) => ({
      ...current,
      sites: current.sites.map((site) => (site.id === updated.id ? updated : site)),
    }));

  const askExport = () => {
    setStatus('');
    setConfirm({
      title: `Export RGPD de ${client.email} ?`,
      description:
        'Le fichier JSON contient le compte, les sites, le catalogue, les commandes et les messages reçus, sans mot de passe. Il est téléchargé sur cet appareil : transmettez-le au client par un moyen sûr.',
      confirmLabel: 'Télécharger l’export',
      tone: 'primary',
      icon: <Download className={DIALOG_ICON} strokeWidth={1.8} aria-hidden="true" />,
      run: async (reason) => {
        const document = await exportClient(client.id, reason);
        const day = new Date().toISOString().slice(0, 10);
        downloadJson(document, `siteforge-export-${client.id.slice(0, 8)}-${day}.json`);
        logged('client.export', reason);
        setStatus('Export RGPD téléchargé. L’action est inscrite dans le journal.');
      },
    });
  };
  const askRestoreAccount = () => {
    setStatus('');
    setConfirm({
      title: `Restaurer le compte ${client.email} ?`,
      description: `${client.name} pourra de nouveau se connecter. Ses sites reviennent en brouillon : ils restent hors ligne jusqu’à ce qu’il ou elle les republie.`,
      confirmLabel: 'Restaurer le compte',
      tone: 'primary',
      icon: <RotateCcw className={DIALOG_ICON} strokeWidth={1.8} aria-hidden="true" />,
      run: async (reason) => {
        const updated = await restoreClient(client.id, reason);
        page.setData((current) => ({ ...current, client: updated }));
        logged('client.restore', reason);
        setStatus('Compte restauré. L’action est inscrite dans le journal.');
      },
    });
  };
  const askUnpublish = (site: AdminClientSite) => {
    setStatus('');
    setConfirm({
      title: `Dépublier ${site.subdomain ?? site.name} ?`,
      description: `Le site ${site.name} de ${client.email} ne sera plus en ligne : ses visiteurs verront la page « Site introuvable ». Le site reste en brouillon chez son propriétaire, qui pourra le republier.`,
      confirmLabel: 'Dépublier le site',
      tone: 'danger',
      icon: <EyeOff className={DIALOG_ICON} strokeWidth={1.8} aria-hidden="true" />,
      run: async (reason) => {
        const updated = await unpublishSite(site.id, reason);
        replaceSite(updated);
        logged('site.unpublish', reason, updated);
        setStatus(`Site ${site.name} dépublié. L’action est inscrite dans le journal.`);
      },
    });
  };
  const askRestoreSite = (site: AdminClientSite) => {
    setStatus('');
    setConfirm({
      title: `Restaurer ${site.subdomain ?? site.name} ?`,
      description: `Le site ${site.name} revient en brouillon dans « Mes sites » de ${client.email}, qui pourra le republier.`,
      confirmLabel: 'Restaurer le site',
      tone: 'primary',
      icon: <RotateCcw className={DIALOG_ICON} strokeWidth={1.8} aria-hidden="true" />,
      run: async (reason) => {
        const updated = await restoreSite(site.id, reason);
        replaceSite(updated);
        logged('site.restore', reason, updated);
        setStatus(`Site ${site.name} restauré. L’action est inscrite dans le journal.`);
      },
    });
  };

  /**
   * « Exporter en projet React » (Pack 1: the published version or the draft) / « Exporter la
   * boutique » (Pack 2: the published shop, the whole application with its data) (step 31).
   */
  const askExportSite = (site: AdminClientSite) => {
    setStatus('');
    const shop = site.pack === 'ecommerce';
    const name = site.subdomain ?? site.name;
    const published = site.status === 'published';
    setConfirm({
      title: shop ? `Exporter la boutique ${name} ?` : `Exporter ${name} en projet React ?`,
      description: shop
        ? `Le fichier zip contient l’application complète de la boutique (serveur, « Gérer » et site), son catalogue, ses commandes et les comptes de ses clients : des données personnelles. Il est téléchargé sur cet appareil : transmettez-le à ${client.email} par un moyen sûr.`
        : `Le fichier zip contient un projet Vite + React qui affiche le site ${site.name} comme en ligne, avec ses images. Il se lance avec npm install puis npm run dev.`,
      confirmLabel: 'Télécharger l’export',
      tone: 'primary',
      icon: <FileArchive className={DIALOG_ICON} strokeWidth={1.8} aria-hidden="true" />,
      choice:
        !shop && published
          ? {
              legend: 'Version à exporter',
              initial: 'published',
              options: [
                { value: 'published', label: 'Version publiée', hint: 'Le site tel qu’en ligne.' },
                {
                  value: 'draft',
                  label: 'Brouillon',
                  hint: 'Avec les modifications pas encore republiées.',
                },
              ],
            }
          : undefined,
      run: async (reason, _number, choice) => {
        const source: SiteExportSource =
          shop || (published && choice !== 'draft') ? 'published' : 'draft';
        const { blob, fileName } = await exportSite(site.id, reason, source);
        downloadBlob(blob, fileName ?? `${name}.zip`);
        logged('site.export', reason, site, { pack: shop ? 'pack2' : 'pack1', source });
        setStatus(`Export de ${site.name} téléchargé. L’action est inscrite dans le journal.`);
      },
    });
  };

  const askExtendTrial = (site: AdminClientSite) => {
    setStatus('');
    const blocked = site.billing.state === 'blocked';
    setConfirm({
      title: `Prolonger l’essai de ${site.subdomain ?? site.name} ?`,
      description: blocked
        ? `L’essai gratuit du site ${site.name} est terminé. Il reprend à partir de maintenant pour le nombre de jours choisi${site.status === 'published' ? ' : le site est de nouveau en ligne tout de suite' : ''}.`
        : `Les jours choisis s’ajoutent à la fin actuelle de l’essai du site ${site.name}.`,
      confirmLabel: 'Prolonger l’essai',
      tone: 'primary',
      icon: <CalendarPlus className={DIALOG_ICON} strokeWidth={1.8} aria-hidden="true" />,
      number: {
        label: `Nombre de jours (1 à ${TRIAL_EXTENSION_MAX_DAYS})`,
        min: 1,
        max: TRIAL_EXTENSION_MAX_DAYS,
        initial: TRIAL_DAYS,
      },
      reasonRequired: true,
      run: async (reason, days) => {
        const updated = await extendTrial(site.id, days, reason);
        replaceSite(updated);
        logged('site.extend-trial', reason, updated, {
          days,
          trialEndsAt: updated.billing.trialEndsAt ?? undefined,
        });
        setStatus(`Essai de ${site.name} prolongé. L’action est inscrite dans le journal.`);
      },
    });
  };

  const termsLine = client.termsAcceptedAt
    ? formatDate(client.termsAcceptedAt) === formatDate(client.createdAt)
      ? 'CGU et politique de confidentialité acceptées le même jour'
      : `CGU et politique de confidentialité acceptées le ${formatLongDate(client.termsAcceptedAt)}`
    : 'Acceptation des CGU non enregistrée (compte antérieur)';

  return (
    <>
      <Breadcrumb name={client.name} />

      <section
        aria-label="Client"
        className="flex flex-wrap items-center gap-5 rounded-[20px] border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgb(15_23_42/0.04)]"
      >
        <Avatar name={client.name} size="lg" />
        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="m-0 min-w-0 font-display text-[28px] leading-tight font-bold tracking-[-0.02em] [overflow-wrap:anywhere] text-slate-900">
              {client.name}
            </h1>
            {client.deletedAt ? (
              <Badge tone="rose">Supprimé</Badge>
            ) : (
              <Badge tone="green">Actif</Badge>
            )}
          </div>
          <span className="[overflow-wrap:anywhere] text-slate-700">{client.email}</span>
          <span className="text-[13px] text-slate-600">
            Inscription le {formatLongDate(client.createdAt)} · {termsLine}
          </span>
        </div>
        <button type="button" className={BTN_PRIMARY} onClick={askExport}>
          <Download className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
          Export RGPD
        </button>
      </section>

      {client.deletedAt && client.purgeAt && (
        <section
          aria-label="Compte supprimé"
          className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4"
        >
          <div className="min-w-0 flex-[1_1_300px]">
            <p className="m-0 font-semibold text-rose-900">
              Compte supprimé le {formatLongDate(client.deletedAt)}
            </p>
            <p className="m-0 mt-0.5 text-[13px] text-rose-800">
              {client.restorable
                ? `Connexion bloquée et sites hors ligne. Purge définitive le ${formatLongDate(client.purgeAt)}, dans ${plural(daysUntil(client.purgeAt), 'jour', 'jours')}.`
                : 'Le délai de récupération est dépassé : le compte sera effacé à la prochaine purge.'}
            </p>
          </div>
          {client.restorable && (
            <button type="button" className={BTN_OUTLINE} onClick={askRestoreAccount}>
              <RotateCcw className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
              Restaurer le compte
            </button>
          )}
        </section>
      )}

      <InfoStrip icon="eye">
        Ouverture de cette fiche inscrite dans le journal {formatDay(data.viewedAt)} à{' '}
        {formatTime(data.viewedAt)}.
      </InfoStrip>
      <StatusLine message={status} />

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-6">
          <section aria-labelledby="sites-title" className="flex flex-col gap-3">
            <h2 id="sites-title" className="m-0 font-display text-[22px] font-bold text-slate-900">
              Sites{' '}
              <span className="ml-1 text-base font-semibold text-slate-600">
                {data.sites.length}
              </span>
            </h2>
            {data.sites.length === 0 ? (
              <p className={`${CARD} m-0 px-5 py-6 text-center text-slate-600`}>Aucun site.</p>
            ) : (
              <div className="flex flex-wrap gap-4">
                {data.sites.map((site) => (
                  <SiteCard
                    key={site.id}
                    site={site}
                    accountDeleted={Boolean(client.deletedAt)}
                    onUnpublish={() => askUnpublish(site)}
                    onRestore={() => askRestoreSite(site)}
                    onExtendTrial={() => askExtendTrial(site)}
                    onExport={() => askExportSite(site)}
                  />
                ))}
              </div>
            )}
          </section>
          <OrdersSection clientId={client.id} orders={data.orders} />
        </div>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-6">
          <section aria-labelledby="account-title" className={`${CARD} p-5`}>
            <h2
              id="account-title"
              className="m-0 mb-3 font-display text-xl font-bold text-slate-900"
            >
              Compte
            </h2>
            <dl className="m-0 flex flex-col gap-2.5 text-[13px]">
              <Row label="Identifiant">
                <span className="font-mono">{shortId(client.id)}</span>
              </Row>
              <Row label="Inscription">{formatDate(client.createdAt)}</Row>
              <Row label="CGU acceptées">
                {client.termsAcceptedAt ? formatDate(client.termsAcceptedAt) : 'Non enregistrée'}
              </Row>
              <Row label="Suppression">
                {client.deletedAt && client.purgeAt
                  ? `Le ${formatDate(client.deletedAt)}, purge le ${formatDate(client.purgeAt)}`
                  : 'Aucune'}
              </Row>
              <Row label="Mot de passe">Jamais affiché</Row>
            </dl>
            <p className="m-0 mt-3 text-[13px] text-slate-600">
              L’export RGPD contient le compte, les sites, le catalogue et les commandes, au format
              JSON.
            </p>
          </section>

          <section aria-labelledby="client-log-title" className={`${CARD} px-5 pt-5 pb-2`}>
            <div className="flex items-center justify-between gap-3">
              <h2
                id="client-log-title"
                className="m-0 font-display text-xl font-bold text-slate-900"
              >
                Journal de ce client
              </h2>
              <AdminLink href={adminHref('/journal', { target: client.id })} className={LINK}>
                Tout voir
              </AdminLink>
            </div>
            <ul className="m-0 mt-1 list-none p-0">
              {data.actions.map((entry) => (
                <li key={entry.id} className="flex flex-col gap-1 border-t border-slate-100 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone={ACTION_TONES[entry.action] ?? 'slate'}>
                      {actionLabel(entry.action)}
                    </Badge>
                    <span className="text-xs whitespace-nowrap text-slate-600">
                      {formatWhen(entry.createdAt)}
                    </span>
                  </div>
                  <span className="text-[13px] [overflow-wrap:anywhere] text-slate-600">
                    {entry.site?.subdomain ?? entry.site?.name ?? ''}
                    {entry.site && actionDetails(entry) !== '—' ? ' · ' : ''}
                    {actionDetails(entry) !== '—'
                      ? actionDetails(entry)
                      : entry.site
                        ? ''
                        : entry.admin.email}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

/** What the API wrote for an action just done here (the real entry shows on the next visit). */
function localLogEntry(
  admin: AdminAccount,
  client: AdminClientPage['client'],
  action: AdminActionKind,
  reason: string,
  site?: AdminClientSite,
  extra?: AdminActionDetails,
): AdminActionRow {
  const now = new Date();
  return {
    id: `local-${now.getTime()}`,
    createdAt: now.toISOString(),
    action,
    admin: { id: admin.id, email: admin.email },
    clientId: client.id,
    client: { name: client.name, email: client.email },
    siteId: site?.id ?? null,
    site: site ? { name: site.name, subdomain: site.subdomain } : null,
    details: reason || extra ? { ...(reason ? { reason } : {}), ...extra } : null,
  };
}

function Breadcrumb({ name }: { name: string }) {
  return (
    <nav aria-label="Fil d’Ariane" className="flex flex-wrap items-center gap-2 text-[13px]">
      <AdminLink href={adminHref('/clients')} className={`${LINK} gap-1`}>
        <ChevronLeft className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
        Clients
      </AdminLink>
      <span aria-hidden="true" className="text-slate-400">
        /
      </span>
      <span
        aria-current="page"
        className="min-w-0 font-semibold [overflow-wrap:anywhere] text-slate-700"
      >
        {name}
      </span>
    </nav>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-600">{label}</dt>
      <dd className="m-0 text-right font-semibold [overflow-wrap:anywhere] text-slate-900">
        {children}
      </dd>
    </div>
  );
}

function SiteCard({
  site,
  accountDeleted,
  onUnpublish,
  onRestore,
  onExtendTrial,
  onExport,
}: {
  site: AdminClientSite;
  accountDeleted: boolean;
  onUnpublish: () => void;
  onRestore: () => void;
  onExtendTrial: () => void;
  onExport: () => void;
}) {
  const online = site.status === 'published' && !site.deletedAt;
  // A shop is exported from its published version; a showcase site also from its draft (step 31).
  const exportable = !site.deletedAt && (site.pack === 'showcase' || online);
  const extendable = !site.deletedAt && !accountDeleted && canExtendTrial(site.billing.state);
  return (
    <article className={`${CARD} flex min-w-0 flex-[1_1_300px] flex-col gap-3.5 p-5`}>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
          {site.deletedAt ? (
            <Badge tone="rose">Supprimé</Badge>
          ) : online ? (
            <Badge tone="green">Publié</Badge>
          ) : (
            <Badge tone="slate">Brouillon</Badge>
          )}
          <Badge tone="slate">{PACK_LABELS[site.pack]}</Badge>
        </div>
        <h3 className="m-0 font-display text-lg font-bold [overflow-wrap:anywhere] text-slate-900">
          {site.name}
        </h3>
        <span
          className={
            site.subdomain
              ? 'font-mono text-xs [overflow-wrap:anywhere] text-slate-600'
              : 'text-[13px] text-slate-600'
          }
        >
          {site.subdomain ?? 'Pas encore de sous-domaine'}
        </span>
      </div>
      <dl className="m-0 flex flex-col gap-1.5 text-[13px]">
        <Row label="Créé le">{formatDate(site.createdAt)}</Row>
        <Row label="Dernière publication">
          {site.lastPublishedAt
            ? formatDateTime(site.lastPublishedAt)
            : site.subdomain
              ? '—'
              : 'Jamais publié'}
        </Row>
        <Row label="Domaine choisi">{site.domain ?? 'Aucun'}</Row>
        <Row label="Design">
          {site.activeDesignNumber === null
            ? STANDARD_DESIGN_LABEL
            : designLabel(site.activeDesignNumber)}
          {site.customDesignCount > 0 && (
            <span className="block font-normal text-slate-600">
              {site.customDesignCount > 1
                ? `${site.customDesignCount} designs IA créés`
                : '1 design IA créé'}
            </span>
          )}
        </Row>
        {site.pack === 'ecommerce' && <Row label="Commandes">{site.orderCount}</Row>}
        {site.shopPayments && <ShopPaymentsRows payments={site.shopPayments} />}
        <BillingRows billing={site.billing} />
        {site.deletedAt && site.purgeAt && (
          <Row label="Supprimé le">
            <span>
              {formatDate(site.deletedAt)}
              <span className="block font-semibold text-amber-800">
                Purge le {formatDate(site.purgeAt)}
              </span>
            </span>
          </Row>
        )}
      </dl>
      <div className="mt-auto flex flex-wrap gap-2">
        {site.publicUrl && (
          <a
            href={site.publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={BTN_OUTLINE}
          >
            <ExternalLink className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
            Voir le site
            <span className="sr-only"> {site.name} (nouvel onglet)</span>
          </a>
        )}
        {online && (
          <button type="button" className={BTN_DANGER_OUTLINE} onClick={onUnpublish}>
            <EyeOff className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
            Dépublier
            <span className="sr-only"> {site.name}</span>
          </button>
        )}
        {site.deletedAt && site.restorable && !accountDeleted && (
          <button type="button" className={BTN_OUTLINE} onClick={onRestore}>
            <RotateCcw className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
            Restaurer le site
            <span className="sr-only"> {site.name}</span>
          </button>
        )}
        {site.deletedAt && site.restorable && accountDeleted && (
          <p className="m-0 text-[13px] text-slate-600">
            Restaurez d’abord le compte pour restaurer ce site.
          </p>
        )}
        {site.deletedAt && !site.restorable && (
          <p className="m-0 text-[13px] text-slate-600">Délai de récupération dépassé.</p>
        )}
        {extendable && (
          <button type="button" className={BTN_OUTLINE} onClick={onExtendTrial}>
            <CalendarPlus className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
            Prolonger l’essai
            <span className="sr-only"> de {site.name}</span>
          </button>
        )}
        {exportable && (
          <button type="button" className={BTN_OUTLINE} onClick={onExport}>
            <FileArchive className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
            {SITE_EXPORT_LABELS[site.pack === 'ecommerce' ? 'pack2' : 'pack1']}
            <span className="sr-only"> {site.name}</span>
          </button>
        )}
        {!site.deletedAt && !online && !extendable && !exportable && (
          <p className="m-0 text-[13px] text-slate-600">Aucune action possible sur un brouillon.</p>
        )}
      </div>
    </article>
  );
}

/**
 * The site's subscription to SiteForge, read-only (step 45): state, dates, Stripe's reference; and
 * its extra AI designs, to bill and paid (step 47, T095, decision `paid-design-admin`).
 */
function BillingRows({ billing }: { billing: AdminClientSite['billing'] }) {
  const { state, trialEndsAt, currentPeriodEnd, interval, subscriptionReference } = billing;
  const extra = billing.extraDesigns;
  return (
    <>
      <Row label="Abonnement">
        <Badge tone={BILLING_TONES[state]}>{BILLING_STATE_LABELS[state]}</Badge>
        {interval && subscriptionReference && (
          <span className="block font-normal text-slate-600">
            {interval === 'year' ? 'Formule annuelle' : 'Formule mensuelle'}
          </span>
        )}
      </Row>
      {trialEndsAt && <Row label="Fin de l’essai">{formatDateTime(trialEndsAt)}</Row>}
      {currentPeriodEnd && (
        <Row label="Fin de la période payée">{formatDateTime(currentPeriodEnd)}</Row>
      )}
      {subscriptionReference && (
        <Row label="Référence Stripe">
          <span className="font-mono text-xs">{subscriptionReference}</span>
        </Row>
      )}
      {extra.toBill + extra.paid > 0 && (
        <Row label="Designs IA payants">
          {extra.toBill > 0 ? (
            <span className="tabular-nums">
              {extra.toBill} à facturer
              {extra.currency && ` (${formatDesignPrice(extra.toBillCents, extra.currency)})`}
            </span>
          ) : (
            'Aucun à facturer'
          )}
          {extra.invoiced > 0 && (
            <span className="block font-normal text-slate-600">
              dont {extra.invoiced} sur la prochaine facture
            </span>
          )}
          <span className="block font-normal text-slate-600">
            {extra.paid > 1 ? `${extra.paid} payés` : `${extra.paid} payé`}
          </span>
        </Row>
      )}
    </>
  );
}

const STRIPE_STATE_TONES: Record<StripeAccountState, 'slate' | 'amber' | 'blue' | 'green'> = {
  none: 'slate',
  incomplete: 'amber',
  pending: 'blue',
  active: 'green',
};

/**
 * A shop's payments, read-only (step 28): the methods turned on, the VAT status and its Stripe
 * connected account's onboarding, with the account's reference. Never a key nor a secret.
 */
function ShopPaymentsRows({
  payments,
}: {
  payments: NonNullable<AdminClientSite['shopPayments']>;
}) {
  const { stripe } = payments;
  const methods = [
    payments.onlineEnabled && 'En ligne',
    payments.inPersonEnabled && 'À la livraison ou au retrait',
  ].filter(Boolean);
  return (
    <>
      <Row label="Paiements de la boutique">{methods.join(', ') || 'Aucun'}</Row>
      <Row label="Compte Stripe de la boutique">
        <Badge tone={STRIPE_STATE_TONES[stripe.state]}>
          {STRIPE_ACCOUNT_STATE_LABELS[stripe.state]}
        </Badge>
        {stripe.accountReference && (
          <span className="block font-mono text-xs font-normal text-slate-600">
            {stripe.accountReference}
          </span>
        )}
        {stripe.accountReference && (
          <span className="block font-normal text-slate-600">
            Paiements {stripe.chargesEnabled ? 'acceptés' : 'pas encore acceptés'}, virements{' '}
            {stripe.payoutsEnabled ? 'actifs' : 'pas encore actifs'}
          </span>
        )}
      </Row>
      <Row label="TVA">{VAT_STATUS_LABELS[payments.vatStatus]}</Row>
    </>
  );
}

function OrdersSection({
  clientId,
  orders,
}: {
  clientId: string;
  orders: AdminClientPage['orders'];
}) {
  const [rows, setRows] = useState<AdminOrderRow[]>(orders.items);
  const [total, setTotal] = useState(orders.total);
  const [loadedPage, setLoadedPage] = useState(0);
  const [status, setStatus] = useState<AdminOrderFilter>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** The order whose detail is open, and its detail once loaded (each opening is logged). */
  const [open, setOpen] = useState<{ id: string; detail: AdminOrderDetail | null } | null>(null);
  const remaining = total - rows.length;

  /** Each page read is logged as a view of the client's orders. */
  const load = async (page: number, filter: AdminOrderFilter) => {
    setBusy(true);
    setError('');
    try {
      const next = await fetchClientOrders(clientId, page, filter);
      // Page 1 holds the newest orders already shown (or a new filter), so it replaces them.
      setRows((current) => {
        if (page === 1) return next.items;
        const seen = new Set(current.map((order) => order.id));
        return [...current, ...next.items.filter((order) => !seen.has(order.id))];
      });
      setTotal(next.total);
      setLoadedPage(next.page);
      setStatus(filter);
    } catch (err) {
      setError(apiErrorMessage(err, 'Le chargement des commandes a échoué.'));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (orderId: string) => {
    if (open?.id === orderId) {
      setOpen(null);
      return;
    }
    setOpen({ id: orderId, detail: null });
    setError('');
    try {
      const detail = await fetchClientOrder(clientId, orderId);
      setOpen((current) => (current?.id === orderId ? { id: orderId, detail } : current));
    } catch (err) {
      setOpen(null);
      setError(apiErrorMessage(err, 'Le chargement de la commande a échoué.'));
    }
  };

  return (
    <section aria-labelledby="orders-title" className={CARD}>
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5 pb-3">
        <div className="flex flex-col gap-1">
          <h2 id="orders-title" className="m-0 font-display text-[22px] font-bold text-slate-900">
            Commandes{' '}
            <span className="ml-1 text-base font-semibold text-slate-600">{orders.total}</span>
          </h2>
          {orders.total > 0 && (
            <span className="font-semibold text-slate-700">
              {formatEur(orders.totalAmount)} au total
            </span>
          )}
        </div>
        {orders.total > 0 && (
          <div className="flex flex-col gap-1">
            <label htmlFor="admin-order-status" className="font-semibold text-slate-700">
              Statut
            </label>
            <select
              id="admin-order-status"
              value={status}
              disabled={busy}
              onChange={(event) => void load(1, event.target.value as AdminOrderFilter)}
              className={`${INPUT} min-h-11`}
            >
              {ADMIN_ORDER_FILTERS.map((filter) => (
                <option key={filter} value={filter}>
                  {filter === 'all' ? 'Tous les statuts' : ORDER_STATUS_LABELS[filter]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <p className="m-0 px-5 pb-3 text-xs text-slate-600">
        Lecture seule : seul le propriétaire de la boutique change le statut d’une commande, depuis
        son espace « Gérer ».
      </p>
      {rows.length === 0 ? (
        <p className="m-0 border-t border-slate-100 px-5 py-6 text-center text-slate-600">
          {status === 'all' ? 'Aucune commande.' : 'Aucune commande avec ce statut.'}
        </p>
      ) : (
        <TableBox label="Commandes du client" card={false} busy={busy}>
          <table className="w-full min-w-[600px] border-collapse">
            <caption className="sr-only">Commandes, de la plus récente à la plus ancienne</caption>
            <thead className="bg-slate-50">
              <tr className="border-y border-slate-200">
                <th scope="col" className={TH}>
                  Référence
                </th>
                <th scope="col" className={TH}>
                  Date
                </th>
                <th scope="col" className={TH}>
                  Acheteur
                </th>
                <th scope="col" className={TH}>
                  Articles
                </th>
                <th scope="col" className={TH}>
                  Total
                </th>
                <th scope="col" className={TH}>
                  Statut
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((order) => {
                const expanded = open?.id === order.id;
                return (
                  <Fragment key={order.id}>
                    <tr className="border-b border-slate-100 last:border-b-0">
                      <td className={`${TD} text-slate-900`}>
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={`admin-order-${order.id}`}
                          onClick={() => void toggle(order.id)}
                          className="inline-flex min-h-11 items-center gap-1 bg-transparent p-0 text-left font-mono text-xs font-semibold text-blue-700 hover:underline"
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                          {order.reference}
                          <span className="sr-only">
                            {expanded ? ' : masquer le détail' : ' : afficher le détail'}
                          </span>
                        </button>
                        <span className="block font-sans text-xs text-slate-600">
                          {order.siteName}
                        </span>
                      </td>
                      <td className={`${TD} text-slate-700`}>{formatDateTime(order.createdAt)}</td>
                      <td className={`${TD} [overflow-wrap:anywhere] text-slate-700`}>
                        {order.customerName}
                      </td>
                      <td className={`${TD} text-slate-700`}>{order.itemCount}</td>
                      <td className={`${TD} font-semibold whitespace-nowrap text-slate-900`}>
                        {formatEur(order.total)}
                      </td>
                      <td className={TD}>
                        <span className="flex flex-col items-start gap-1">
                          <Badge tone={ORDER_STATUS_TONES[order.status]}>
                            {ORDER_STATUS_LABELS[order.status]}
                          </Badge>
                          <Badge tone={PAYMENT_STATUS_TONES[order.paymentStatus]}>
                            {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                            <span className="sr-only">
                              {order.paymentMethod === 'online' ? ' (en ligne)' : ' (en personne)'}
                            </span>
                          </Badge>
                        </span>
                      </td>
                    </tr>
                    {expanded && (
                      <tr id={`admin-order-${order.id}`} className="border-b border-slate-100">
                        <td colSpan={6} className="bg-slate-50 px-5 py-4">
                          {open.detail ? (
                            <OrderDetail detail={open.detail} />
                          ) : (
                            <Loading label="Chargement de la commande…" />
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </TableBox>
      )}
      {error && (
        <p role="alert" className="m-0 mx-5 mb-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-rose-800">
          {error}
        </p>
      )}
      {remaining > 0 && (
        <div className="border-t border-slate-100 px-5 py-3">
          <button
            type="button"
            className={BTN_OUTLINE}
            disabled={busy}
            onClick={() => void load(loadedPage + 1, status)}
          >
            {busy
              ? 'Chargement…'
              : `Afficher ${remaining > 1 ? `les ${remaining} autres commandes` : 'l’autre commande'}`}
          </button>
        </div>
      )}
    </section>
  );
}

/** An order's detail on the client page (step 49): buyer, lines and status history. */
function OrderDetail({ detail }: { detail: AdminOrderDetail }) {
  const { customer } = detail;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4 text-slate-700">
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="m-0 text-[15px] font-bold text-slate-900">Acheteur</h3>
        <span className="[overflow-wrap:anywhere]">{customer.name}</span>
        <span className="[overflow-wrap:anywhere]">{customer.email}</span>
        <span>{customer.phone}</span>
        <span className="[overflow-wrap:anywhere]">
          {customer.address}, {customer.postalCode} {customer.city}
        </span>
        {customer.notes && (
          <span className="whitespace-pre-line [overflow-wrap:anywhere]">
            Note : {customer.notes}
          </span>
        )}
        <span className="text-xs text-slate-600">
          {detail.customerId ? 'Client avec un compte sur la boutique' : 'Commande sans compte'}
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="m-0 text-[15px] font-bold text-slate-900">Articles</h3>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {detail.items.map((item, index) => (
            <li key={index} className="[overflow-wrap:anywhere]">
              {item.quantity} × {item.name} — {formatEur(item.lineTotal)}
            </li>
          ))}
        </ul>
        <span className="font-semibold text-slate-900">Total : {formatEur(detail.total)}</span>
        <span className="text-xs text-slate-600">
          {detail.vatStatus === 'subject'
            ? `dont TVA ${formatEur(detail.vatTotal)}`
            : VAT_FRANCHISE_MENTION}
        </span>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1">
        <h3 className="m-0 text-[15px] font-bold text-slate-900">Paiement</h3>
        <span>{PAYMENT_METHOD_LABELS[detail.paymentMethod]}</span>
        <Badge tone={PAYMENT_STATUS_TONES[detail.paymentStatus]}>
          {PAYMENT_STATUS_LABELS[detail.paymentStatus]}
        </Badge>
        {detail.paidAt && <span>Payée le {formatDateTime(detail.paidAt)}</span>}
        {detail.paymentReference && (
          <span className="[overflow-wrap:anywhere]">
            Référence Stripe : <span className="font-mono text-xs">{detail.paymentReference}</span>
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="m-0 text-[15px] font-bold text-slate-900">Historique du statut</h3>
        <ol className="m-0 flex list-none flex-col gap-1 p-0">
          <li>Passée le {formatDateTime(detail.createdAt)}</li>
          {detail.history.map((event) => (
            <li key={event.at + event.to}>
              {ORDER_STATUS_LABELS[event.from]} → {ORDER_STATUS_LABELS[event.to]},{' '}
              {formatDateTime(event.at)}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
