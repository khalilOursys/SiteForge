import { ADMIN_CLIENT_FILTERS, ADMIN_PAGE_SIZE, type AdminClientFilter } from '@siteforge/shared';
import { ChevronRight } from 'lucide-react';
import { fetchClients } from './adminApi';
import { formatDate, purgeLabel } from './format';
import { AdminLink, adminHref, navigate } from './router';
import {
  Avatar,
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

const STATE_LABELS: Record<AdminClientFilter, string> = {
  all: 'Tous',
  active: 'Actifs',
  deleted: 'Supprimés',
};

function filterOf(value: string | null): AdminClientFilter {
  return (ADMIN_CLIENT_FILTERS as readonly string[]).includes(value ?? '')
    ? (value as AdminClientFilter)
    : 'all';
}

/** « Clients » (design screen 3): search, state chips, the table, pagination. */
export function ClientsPage({ params }: { params: URLSearchParams }) {
  const q = params.get('q') ?? '';
  const state = filterOf(params.get('state'));
  const page = Math.max(1, Number(params.get('page')) || 1);
  const list = useLoad(() => fetchClients({ q, state, page }), [q, state, page]);
  const go = (next: { q?: string; state?: AdminClientFilter; page?: number }) =>
    navigate(adminHref('/clients', { q, state, ...next, page: next.page ?? 1 }));

  const counts = list.data?.counts;
  return (
    <>
      <PageHeader
        title="Clients"
        subtitle={
          counts
            ? `${counts.all} compte${counts.all > 1 ? 's' : ''}${q ? ' pour cette recherche' : ''}, dont ${counts.deleted} supprimé${counts.deleted > 1 ? 's' : ''} en attente de purge. Les empreintes de mot de passe ne sont jamais affichées.`
            : 'Les empreintes de mot de passe ne sont jamais affichées.'
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBox
          id="client-search"
          label="Rechercher par e-mail ou par nom"
          value={q}
          onSearch={(value) => go({ q: value })}
        />
        <FilterChips
          label="Filtrer par état"
          value={state}
          onChange={(value) => go({ state: value })}
          options={ADMIN_CLIENT_FILTERS.map((id) => ({
            id,
            label: STATE_LABELS[id],
            count: counts?.[id] ?? 0,
          }))}
        />
      </div>
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {!list.data && list.loading && <Loading />}
      {list.data && (
        <>
          <TableBox label="Liste des clients" busy={list.loading}>
            <table className="w-full min-w-[760px] border-collapse">
              <caption className="sr-only">Comptes clients, du plus récent au plus ancien</caption>
              <thead className="bg-slate-50">
                <tr className="border-b border-slate-200">
                  <th scope="col" className={`${TH} rounded-tl-2xl`}>
                    Client
                  </th>
                  <th scope="col" className={TH}>
                    Inscription
                  </th>
                  <th scope="col" className={TH}>
                    Sites
                  </th>
                  <th scope="col" className={TH}>
                    État
                  </th>
                  <th scope="col" className={`${TH} w-11 rounded-tr-2xl`}>
                    <span className="sr-only">Ouvrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((client) => {
                  const href = adminHref(`/clients/${client.id}`);
                  return (
                    <tr
                      key={client.id}
                      className="cursor-pointer border-b border-slate-100 last:border-b-0 hover:bg-slate-50"
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest('a')) return;
                        navigate(href);
                      }}
                    >
                      <td className={TD}>
                        <span className="flex min-w-0 items-center gap-3">
                          <Avatar name={client.name} />
                          <AdminLink
                            href={href}
                            className="group flex min-h-11 min-w-0 flex-col justify-center text-inherit no-underline"
                          >
                            <span className="font-semibold [overflow-wrap:anywhere] text-slate-900 group-hover:underline">
                              {client.name}
                            </span>
                            <span className="text-[13px] [overflow-wrap:anywhere] text-slate-600">
                              {client.email}
                            </span>
                          </AdminLink>
                        </span>
                      </td>
                      <td className={`${TD} text-slate-700`}>{formatDate(client.createdAt)}</td>
                      <td className={`${TD} text-slate-700`}>{client.siteCount}</td>
                      <td className={TD}>
                        <span className="flex flex-col items-start gap-0.5">
                          {client.deletedAt ? (
                            <Badge tone="rose">Supprimé</Badge>
                          ) : (
                            <Badge tone="green">Actif</Badge>
                          )}
                          {client.purgeAt && (
                            <span className="text-xs text-amber-800">
                              {purgeLabel(client.purgeAt)}
                            </span>
                          )}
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
              <EmptyLine>Aucun client ne correspond à cette recherche.</EmptyLine>
            )}
          </TableBox>
          <Pagination
            page={page}
            pageSize={ADMIN_PAGE_SIZE}
            total={list.data.total}
            noun="clients"
            onPage={(next) => go({ page: next })}
          />
        </>
      )}
    </>
  );
}
