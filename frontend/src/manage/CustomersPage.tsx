import {
  CUSTOMER_FILTERS,
  CUSTOMER_FILTER_LABELS,
  CUSTOMER_KIND_LABELS,
  CUSTOMER_SORTS,
  CUSTOMER_SORT_LABELS,
  type CustomerFilter,
  type CustomerSort,
  type ManageCustomerRow,
} from '@siteforge/shared';
import { ChevronRight } from 'lucide-react';
import { formatDate } from '../admin/format';
import { AdminLink, navigate } from '../admin/router';
import {
  Badge,
  CARD,
  EmptyLine,
  ErrorState,
  FilterChips,
  INPUT,
  InfoStrip,
  Loading,
  PageHeader,
  Pagination,
  SearchBox,
  TD,
  TH,
  TableBox,
  useLoad,
} from '../admin/ui';
import { formatEur } from '../lib/storage';
import type { ManageContext } from './ManageApp';
import { fetchCustomers } from './manageApi';

function pick<T extends string>(values: readonly T[], value: string | null, fallback: T): T {
  return (values as readonly string[]).includes(value ?? '') ? (value as T) : fallback;
}

/** The customer's page: `/clients/<id>` for an account, `/clients/sans-compte/<key>` for a guest. */
export function customerPath(row: Pick<ManageCustomerRow, 'kind' | 'id'>): string {
  return row.kind === 'guest' ? `/clients/sans-compte/${row.id}` : `/clients/${row.id}`;
}

/**
 * « Clients » (step 49, T098): the shop's customer accounts and, per decision `guest-customers`,
 * the buyers without an account grouped by e-mail; search (name, e-mail, phone), « Avec compte » /
 * « Sans compte » chips with their counts, sort (newest first by default, decision
 * `customer-sort-default`) and pages, all in the URL (`?q=&type=&sort=&page=`).
 */
export function CustomersPage({
  context,
  params,
}: {
  context: ManageContext;
  params: URLSearchParams;
}) {
  const q = params.get('q') ?? '';
  const type = pick<CustomerFilter>(CUSTOMER_FILTERS, params.get('type'), 'all');
  const sort = pick<CustomerSort>(CUSTOMER_SORTS, params.get('sort'), 'newest');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const list = useLoad(
    () => fetchCustomers(context.siteId, { q, type, sort, page }),
    [context.siteId, q, type, sort, page],
  );
  const go = (next: { q?: string; type?: CustomerFilter; sort?: CustomerSort; page?: number }) => {
    const merged = { q, type, sort, ...next };
    navigate(
      context.href('/clients', {
        q: merged.q,
        type: merged.type,
        sort: merged.sort === 'newest' ? undefined : merged.sort,
        page: next.page ?? 1,
      }),
    );
  };

  const data = list.data;
  const filtered = q !== '' || type !== 'all';
  return (
    <>
      <PageHeader
        title="Clients"
        subtitle={
          data
            ? `${data.counts.account} compte${data.counts.account > 1 ? 's' : ''} client${data.counts.account > 1 ? 's' : ''} et ${data.counts.guest} acheteur${data.counts.guest > 1 ? 's' : ''} sans compte${q ? ' pour cette recherche' : ''}.`
            : 'Les personnes qui ont un compte ou ont commandé sur votre boutique.'
        }
      />
      <InfoStrip icon="eye">
        Un client « sans compte » regroupe les commandes passées sans se connecter avec la même
        adresse e-mail. Le total dépensé ne compte pas les commandes annulées.
      </InfoStrip>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SearchBox
          id="customer-search"
          label="Rechercher par nom, e-mail ou téléphone"
          value={q}
          onSearch={(value) => go({ q: value })}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="customer-sort" className="font-semibold text-slate-700">
            Trier par
          </label>
          <select
            id="customer-sort"
            value={sort}
            onChange={(event) => go({ sort: event.target.value as CustomerSort })}
            className={`${INPUT} min-h-11`}
          >
            {CUSTOMER_SORTS.map((option) => (
              <option key={option} value={option}>
                {CUSTOMER_SORT_LABELS[option]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <FilterChips
        label="Filtrer les clients"
        value={type}
        onChange={(value) => go({ type: value })}
        options={CUSTOMER_FILTERS.map((id) => ({
          id,
          label: CUSTOMER_FILTER_LABELS[id],
          count: data?.counts[id] ?? 0,
        }))}
      />
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
      {!data && !list.error && <Loading />}
      {data &&
        (data.items.length === 0 ? (
          <div className={CARD}>
            <EmptyLine>
              {filtered
                ? 'Aucun client ne correspond à cette recherche ou à ce filtre.'
                : 'Aucun client pour l’instant. Les comptes créés sur votre boutique et les personnes qui y commandent apparaîtront ici.'}
            </EmptyLine>
          </div>
        ) : (
          <CustomersTable context={context} rows={data.items} busy={list.loading} />
        ))}
      {data && data.total > data.pageSize && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          noun="clients"
          onPage={(next) => go({ page: next })}
        />
      )}
    </>
  );
}

function CustomersTable({
  context,
  rows,
  busy,
}: {
  context: ManageContext;
  rows: ManageCustomerRow[];
  busy: boolean;
}) {
  const label = 'Clients de la boutique';
  return (
    <TableBox label={label} busy={busy}>
      <table className="w-full min-w-[720px] border-collapse">
        <caption className="sr-only">{label}</caption>
        <thead className="bg-slate-50">
          <tr className="border-y border-slate-200">
            <th scope="col" className={TH}>
              Client
            </th>
            <th scope="col" className={TH}>
              Téléphone
            </th>
            <th scope="col" className={TH}>
              Commandes
            </th>
            <th scope="col" className={TH}>
              Total dépensé
            </th>
            <th scope="col" className={TH}>
              Depuis le
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.kind}-${row.id}`} className="border-b border-slate-100 last:border-b-0">
              <td className={`${TD} [overflow-wrap:anywhere]`}>
                <AdminLink
                  href={context.href(customerPath(row))}
                  className="inline-flex min-h-11 items-center gap-1 font-semibold text-blue-700 hover:underline"
                >
                  {row.name}
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </AdminLink>
                <span className="block text-xs text-slate-600">{row.email}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  <Badge tone={row.kind === 'account' ? 'blue' : 'slate'}>
                    {CUSTOMER_KIND_LABELS[row.kind]}
                  </Badge>
                  {row.mustChangePassword && <Badge tone="amber">Mot de passe temporaire</Badge>}
                </span>
              </td>
              <td className={`${TD} whitespace-nowrap text-slate-700 tabular-nums`}>{row.phone}</td>
              <td className={`${TD} text-slate-700 tabular-nums`}>{row.orderCount}</td>
              <td className={`${TD} font-semibold whitespace-nowrap text-slate-900 tabular-nums`}>
                {formatEur(row.totalSpent)}
              </td>
              <td className={`${TD} whitespace-nowrap text-slate-700`}>
                {formatDate(row.createdAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableBox>
  );
}
