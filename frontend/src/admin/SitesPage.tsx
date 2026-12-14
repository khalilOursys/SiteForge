import {
  ADMIN_PAGE_SIZE,
  ADMIN_SITE_FILTERS,
  type AdminSiteFilter,
  type AdminSiteRow,
  BILLING_STATE_LABELS,
} from '@siteforge/shared';
import { ChevronRight } from 'lucide-react';
import { fetchSites } from './adminApi';
import { BILLING_TONES, formatDateTime, formatDay, PACK_LABELS, purgeLabel } from './format';
import { AdminLink, adminHref, navigate } from './router';
import {
  Badge,
  TableBox,
  EmptyLine,
  ErrorState,
  FilterChips,
  Loading,
  PageHeader,
  Pagination,
  SearchBox,
  TD,
  TH,
  useLoad,
} from './ui';

const STATUS_LABELS: Record<AdminSiteFilter, string> = {
  all: 'Tous',
  published: 'Publiés',
  draft: 'Brouillons',
  deleted: 'Supprimés',
};

function filterOf(value: string | null): AdminSiteFilter {
  return (ADMIN_SITE_FILTERS as readonly string[]).includes(value ?? '')
    ? (value as AdminSiteFilter)
    : 'all';
}

/** The short note under « Dernière publication »: an admin's last action, or the purge date. */
function noteOf(site: AdminSiteRow): { text: string; className: string } | null {
  if (site.purgeAt) return { text: purgeLabel(site.purgeAt), className: 'text-amber-800' };
  const last = site.lastAdminAction;
  if (!last) return null;
  const day = formatDay(last.createdAt);
  return last.action === 'site.unpublish'
    ? { text: `Dépublié ${day}`, className: 'text-rose-800' }
    : { text: `Restauré ${day}`, className: 'text-emerald-700' };
}

/** « Sites » (design screen 5): search, status chips, the table; each row opens the owner. */
export function SitesPage({ params }: { params: URLSearchParams }) {
  const q = params.get('q') ?? '';
  const status = filterOf(params.get('status'));
  const page = Math.max(1, Number(params.get('page')) || 1);
  const list = useLoad(() => fetchSites({ q, status, page }), [q, status, page]);
  const go = (next: { q?: string; status?: AdminSiteFilter; page?: number }) =>
    navigate(adminHref('/sites', { q, status, ...next, page: next.page ?? 1 }));

  const counts = list.data?.counts;
  return (
    <>
      <PageHeader
        title="Sites"
        subtitle={
          counts
            ? `${counts.all - counts.deleted} site${counts.all - counts.deleted > 1 ? 's' : ''} actif${counts.all - counts.deleted > 1 ? 's' : ''} et ${counts.deleted} supprimé${counts.deleted > 1 ? 's' : ''} en attente de purge${q ? ' pour cette recherche' : ''}. Ouvrez la fiche du propriétaire pour dépublier ou restaurer.`
            : 'Ouvrez la fiche du propriétaire pour dépublier ou restaurer.'
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBox
          id="site-search"
          label="Rechercher par nom ou sous-domaine"
          value={q}
          onSearch={(value) => go({ q: value })}
        />
        <FilterChips
          label="Filtrer par statut"
          value={status}
          onChange={(value) => go({ status: value })}
          options={ADMIN_SITE_FILTERS.map((id) => ({
            id,
            label: STATUS_LABELS[id],
            count: counts?.[id] ?? 0,
          }))}
        />
      </div>
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {!list.data && list.loading && <Loading />}
      {list.data && (
        <>
          <TableBox label="Liste des sites" busy={list.loading}>
            <table className="w-full min-w-[980px] border-collapse">
              <caption className="sr-only">Sites, du plus récemment modifié au plus ancien</caption>
              <thead className="bg-slate-50">
                <tr className="border-b border-slate-200">
                  <th scope="col" className={`${TH} rounded-tl-2xl`}>
                    Site
                  </th>
                  <th scope="col" className={TH}>
                    Propriétaire
                  </th>
                  <th scope="col" className={TH}>
                    Formule
                  </th>
                  <th scope="col" className={TH}>
                    Statut
                  </th>
                  <th scope="col" className={TH}>
                    Abonnement
                  </th>
                  <th scope="col" className={TH}>
                    Dernière publication
                  </th>
                  <th scope="col" className={`${TH} w-11 rounded-tr-2xl`}>
                    <span className="sr-only">Ouvrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((site) => {
                  const href = adminHref(`/clients/${site.clientId}`);
                  const note = noteOf(site);
                  return (
                    <tr
                      key={site.id}
                      className="cursor-pointer border-b border-slate-100 last:border-b-0 hover:bg-slate-50"
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest('a')) return;
                        navigate(href);
                      }}
                    >
                      <td className={TD}>
                        <AdminLink
                          href={href}
                          className="group flex min-h-11 min-w-0 flex-col justify-center text-inherit no-underline"
                        >
                          <span className="font-semibold [overflow-wrap:anywhere] text-slate-900 group-hover:underline">
                            {site.name}
                          </span>
                          <span className="font-mono text-xs [overflow-wrap:anywhere] text-slate-600">
                            {site.subdomain ?? 'pas de sous-domaine'}
                          </span>
                        </AdminLink>
                      </td>
                      <td className={`${TD} [overflow-wrap:anywhere] text-slate-700`}>
                        {site.ownerEmail}
                      </td>
                      <td className={`${TD} text-slate-700`}>{PACK_LABELS[site.pack]}</td>
                      <td className={TD}>
                        {site.deletedAt ? (
                          <Badge tone="rose">Supprimé</Badge>
                        ) : site.status === 'published' ? (
                          <Badge tone="green">Publié</Badge>
                        ) : (
                          <Badge tone="slate">Brouillon</Badge>
                        )}
                      </td>
                      <td className={TD}>
                        <Badge tone={BILLING_TONES[site.billingState]}>
                          {BILLING_STATE_LABELS[site.billingState]}
                        </Badge>
                      </td>
                      <td className={TD}>
                        <span className="flex flex-col">
                          <span className="text-slate-700">
                            {site.lastPublishedAt
                              ? formatDateTime(site.lastPublishedAt)
                              : site.subdomain
                                ? '—'
                                : 'Jamais publié'}
                          </span>
                          {note && <span className={`text-xs ${note.className}`}>{note.text}</span>}
                        </span>
                      </td>
                      <td className={`${TD} text-right text-slate-600`}>
                        <ChevronRight
                          className="ml-auto h-5 w-5"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {list.data.items.length === 0 && (
              <EmptyLine>Aucun site ne correspond à cette recherche.</EmptyLine>
            )}
          </TableBox>
          <Pagination
            page={page}
            pageSize={ADMIN_PAGE_SIZE}
            total={list.data.total}
            noun="sites"
            onPage={(next) => go({ page: next })}
          />
        </>
      )}
    </>
  );
}
