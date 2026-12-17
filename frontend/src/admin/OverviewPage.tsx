import type { AdminActionKind, AdminOverview, AdminPurgeRow } from '@siteforge/shared';
import { Clock, Globe, RotateCcw, ShoppingBag, Users } from 'lucide-react';
import { useState, type ComponentType, type ReactNode } from 'react';
import { fetchOverview, restoreClient, restoreSite } from './adminApi';
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog';
import {
  actionLabel,
  actionTarget,
  formatDay,
  formatShortDate,
  formatToday,
  formatWhen,
  PACK_LABELS,
  plural,
  purgeLabel,
} from './format';
import { AdminLink, adminHref, navigate } from './router';
import {
  Avatar,
  Badge,
  BTN_OUTLINE,
  CARD,
  ErrorState,
  ICON_SM,
  InfoStrip,
  LINK,
  Loading,
  PageHeader,
  SearchBox,
  StatusLine,
  useLoad,
} from './ui';

/** The dot before each of « Dernières actions » (the badge colors). */
const DOTS: Record<AdminActionKind, string> = {
  'admin.login': 'bg-slate-400',
  'admin.password': 'bg-slate-400',
  'client.view': 'bg-slate-400',
  'client.export': 'bg-blue-700',
  'client.restore': 'bg-emerald-700',
  'site.unpublish': 'bg-rose-700',
  'site.restore': 'bg-emerald-700',
  'site.extend-trial': 'bg-blue-700',
  'site.export': 'bg-blue-700',
};

/** The line under a row of « Suppressions en cours ». */
function purgeDetail(row: AdminPurgeRow): string {
  const deleted = `supprimé le ${formatShortDate(row.deletedAt)}`;
  if (row.kind === 'site') {
    // The title is the subdomain when there is one, else the name: don't repeat it.
    return [row.subdomain ? row.name : null, row.email, deleted].filter(Boolean).join(' · ');
  }
  const sites = row.siteCount ?? 0;
  const what =
    sites === 0
      ? 'Le compte, sans site'
      : sites === 1
        ? 'Le compte et son site'
        : `Le compte et ses ${sites} sites`;
  return `${what} · ${deleted}`;
}

/** « Vue d'ensemble » (design screen 2), the landing page after login. */
export function OverviewPage() {
  const overview = useLoad(fetchOverview, []);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [status, setStatus] = useState('');

  const askRestore = (row: AdminPurgeRow) => {
    setStatus('');
    const site = row.kind === 'site';
    setConfirm({
      title: site
        ? `Restaurer ${row.subdomain ?? row.name} ?`
        : `Restaurer le compte ${row.email} ?`,
      description: site
        ? `Le site ${row.name} de ${row.email} revient en brouillon : son propriétaire le retrouve dans « Mes sites » et pourra le republier.`
        : `Le compte de ${row.name} est rétabli : la connexion est de nouveau possible et ses sites reviennent en brouillon.`,
      confirmLabel: site ? 'Restaurer le site' : 'Restaurer le compte',
      tone: 'primary',
      icon: <RotateCcw className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden="true" />,
      run: async (reason) => {
        if (site) await restoreSite(row.id, reason);
        else await restoreClient(row.id, reason);
        setStatus(site ? `Site ${row.name} restauré.` : `Compte ${row.email} restauré.`);
        overview.reload();
      },
    });
  };

  return (
    <>
      <PageHeader title="Vue d’ensemble" eyebrow={formatToday()}>
        <SearchBox
          id="overview-search"
          label="Rechercher un client par e-mail"
          value=""
          className="max-w-[420px] flex-[1_1_300px]"
          onSearch={(q) => q && navigate(adminHref('/clients', { q }))}
        />
      </PageHeader>
      <InfoStrip>
        Chaque fiche client ouverte et chaque action sont inscrites dans le journal, qui est
        conservé même après la purge d’un compte.
      </InfoStrip>
      <StatusLine message={status} />
      {overview.error && <ErrorState message={overview.error} onRetry={overview.reload} />}
      {!overview.data && overview.loading && <Loading />}
      {overview.data && <OverviewContent data={overview.data} onRestore={askRestore} />}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function OverviewContent({
  data,
  onRestore,
}: {
  data: AdminOverview;
  onRestore: (row: AdminPurgeRow) => void;
}) {
  const { figures } = data;
  const pending = figures.pendingPurge.sites + figures.pendingPurge.accounts;
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <Figure
          label="Clients"
          icon={Users}
          value={figures.clients.total}
          note={`+${figures.clients.newLast7Days} cette semaine`}
          noteClass="font-semibold text-emerald-700"
        />
        <Figure
          label="Sites publiés"
          icon={Globe}
          value={figures.sites.published}
          note={`sur ${plural(figures.sites.total, 'site', 'sites')}, ${figures.sites.drafts} en brouillon`}
        />
        <Figure
          label="Commandes · 30 jours"
          icon={ShoppingBag}
          value={figures.orders.last30Days}
          note={`sur ${plural(figures.orders.shops, 'boutique', 'boutiques')}, ${figures.orders.today} aujourd’hui`}
        />
        <Figure
          label="En attente de purge"
          icon={Clock}
          value={pending}
          note={`${plural(figures.pendingPurge.sites, 'site', 'sites')} et ${plural(figures.pendingPurge.accounts, 'compte', 'comptes')}, restaurables`}
          amber
        />
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <section aria-labelledby="deletions-title" className={`${CARD} min-w-0 flex-[3_1_440px]`}>
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-5 pt-5 pb-3">
            <div className="min-w-0">
              <h2
                id="deletions-title"
                className="m-0 font-display text-xl font-bold text-slate-900"
              >
                Suppressions en cours
              </h2>
              <p className="m-0 mt-0.5 text-[13px] text-slate-600">
                Restaurables pendant 30 jours, puis effacées par la purge quotidienne.
              </p>
            </div>
            {pending > 0 && (
              <AdminLink href={adminHref('/sites', { status: 'deleted' })} className={LINK}>
                Voir les sites supprimés
              </AdminLink>
            )}
          </div>
          {data.purges.length === 0 ? (
            <p className="m-0 border-t border-slate-100 px-5 py-6 text-center text-slate-600">
              Aucune suppression en cours.
            </p>
          ) : (
            <ul className="m-0 list-none px-2 pb-2">
              {data.purges.map((row) => (
                <li
                  key={`${row.kind}-${row.id}`}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-slate-100 px-3 py-3.5"
                >
                  <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="slate">{row.kind === 'site' ? 'Site' : 'Compte'}</Badge>
                      <AdminLink
                        href={adminHref(`/clients/${row.clientId}`)}
                        className="inline-flex min-h-11 min-w-11 items-center font-semibold [overflow-wrap:anywhere] text-slate-900 hover:underline"
                      >
                        {row.kind === 'site' ? (row.subdomain ?? row.name) : row.email}
                      </AdminLink>
                    </div>
                    <span className="text-[13px] [overflow-wrap:anywhere] text-slate-600">
                      {purgeDetail(row)}
                    </span>
                  </div>
                  <Badge tone="amber">{purgeLabel(row.purgeAt)}</Badge>
                  <button type="button" className={BTN_OUTLINE} onClick={() => onRestore(row)}>
                    <RotateCcw className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
                    Restaurer
                    <span className="sr-only">
                      {row.kind === 'site' ? ` le site ${row.name}` : ` le compte ${row.email}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="log-title"
          className={`${CARD} min-w-0 flex-[2_1_320px] px-5 pt-5 pb-2`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="log-title" className="m-0 font-display text-xl font-bold text-slate-900">
              Dernières actions
            </h2>
            <AdminLink href={adminHref('/journal')} className={LINK}>
              Journal complet
            </AdminLink>
          </div>
          {data.actions.length === 0 ? (
            <p className="m-0 py-6 text-center text-slate-600">Aucune action pour l’instant.</p>
          ) : (
            <ul className="m-0 mt-1 list-none p-0">
              {data.actions.map((entry) => {
                const target = actionTarget(entry);
                return (
                  <li key={entry.id} className="flex gap-3 border-t border-slate-100 py-3">
                    <span
                      className={`mt-2 h-2 w-2 shrink-0 rounded-full ${DOTS[entry.action] ?? 'bg-slate-400'}`}
                      aria-hidden="true"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-semibold text-slate-900">
                        {actionLabel(entry.action)}
                      </span>
                      <span className="text-[13px] [overflow-wrap:anywhere] text-slate-600">
                        {target.main}
                        {entry.details?.reason ? ` · motif : ${entry.details.reason}` : ''}
                      </span>
                    </div>
                    <span className="text-xs whitespace-nowrap text-slate-600">
                      {formatWhen(entry.createdAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <ListCard title="Inscriptions récentes" id="signups-title" empty="Aucune inscription.">
          {data.signups.map((client) => (
            <li key={client.id} className="border-t border-slate-100">
              <AdminLink
                href={adminHref(`/clients/${client.id}`)}
                className="flex min-h-11 items-center gap-3 rounded-[10px] px-2 py-2.5 text-inherit no-underline hover:bg-slate-50"
              >
                <Avatar name={client.name} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold [overflow-wrap:anywhere] text-slate-900">
                    {client.name}
                  </span>
                  <span className="text-[13px] [overflow-wrap:anywhere] text-slate-600">
                    {client.email}
                  </span>
                </span>
                <span className="flex flex-col items-end text-xs whitespace-nowrap text-slate-600">
                  <span>{formatShortDate(client.createdAt)}</span>
                  <span>{plural(client.siteCount, 'site', 'sites', 'Aucun site')}</span>
                </span>
              </AdminLink>
            </li>
          ))}
        </ListCard>
        <ListCard title="Publications récentes" id="published-title" empty="Aucun site publié.">
          {data.publications.map((site) => (
            <li key={site.id} className="border-t border-slate-100">
              <AdminLink
                href={adminHref(`/clients/${site.clientId}`)}
                className="flex min-h-11 items-center gap-3 rounded-[10px] px-2 py-2.5 text-inherit no-underline hover:bg-slate-50"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold [overflow-wrap:anywhere] text-slate-900">
                    {site.name}
                  </span>
                  <span className="font-mono text-xs [overflow-wrap:anywhere] text-slate-600">
                    {site.subdomain}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1 whitespace-nowrap">
                  <Badge tone="slate">{PACK_LABELS[site.pack]}</Badge>
                  <span className="text-xs text-slate-600">{formatDay(site.lastPublishedAt)}</span>
                </span>
              </AdminLink>
            </li>
          ))}
        </ListCard>
      </div>
    </>
  );
}

function Figure({
  label,
  icon: Icon,
  value,
  note,
  noteClass = 'text-slate-600',
  amber = false,
}: {
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: 'true' }>;
  value: number;
  note: string;
  noteClass?: string;
  amber?: boolean;
}) {
  return (
    <div
      className={`flex min-w-0 flex-[1_1_140px] flex-col gap-3 rounded-2xl border p-5 shadow-[0_1px_2px_rgb(15_23_42/0.04)] ${
        amber ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[13px] font-semibold ${amber ? 'text-amber-800' : 'text-slate-600'}`}
        >
          {label}
        </span>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
            amber ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
          }`}
        >
          <Icon className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
        </span>
      </div>
      <span
        className={`font-display text-4xl leading-none font-bold tracking-[-0.02em] ${
          amber ? 'text-amber-900' : 'text-slate-900'
        }`}
      >
        {value}
      </span>
      <span className={`text-[13px] ${amber ? 'font-semibold text-amber-800' : noteClass}`}>
        {note}
      </span>
    </div>
  );
}

function ListCard({
  title,
  id,
  empty,
  children,
}: {
  title: string;
  id: string;
  empty: string;
  children: ReactNode[];
}) {
  return (
    <section aria-labelledby={id} className={`${CARD} min-w-0 flex-[1_1_380px] px-3 pt-5 pb-2`}>
      <h2 id={id} className="m-0 mx-2 mb-2 font-display text-xl font-bold text-slate-900">
        {title}
      </h2>
      {children.length === 0 ? (
        <p className="m-0 py-6 text-center text-slate-600">{empty}</p>
      ) : (
        <ul className="m-0 list-none p-0">{children}</ul>
      )}
    </section>
  );
}
