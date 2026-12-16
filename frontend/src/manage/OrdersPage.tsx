import {
  ORDER_FILTERS,
  ORDER_FILTER_LABELS,
  ORDER_SORTS,
  ORDER_SORT_LABELS,
  type OrderFilter,
  type OrderSort,
} from '@siteforge/shared';
import { navigate } from '../admin/router';
import {
  EmptyLine,
  ErrorState,
  FilterChips,
  INPUT,
  Loading,
  PageHeader,
  Pagination,
  SearchBox,
  CARD,
  useLoad,
} from '../admin/ui';
import type { ManageContext } from './ManageApp';
import { fetchOrders } from './manageApi';
import { OrdersTable } from './OverviewPage';

function pick<T extends string>(values: readonly T[], value: string | null, fallback: T): T {
  return (values as readonly string[]).includes(value ?? '') ? (value as T) : fallback;
}

/**
 * « Commandes » (step 49, T054): search (reference, name, e-mail), status chips with their counts,
 * sort and pages, all in the URL (`?q=&status=&sort=&page=`), so a reload or « Retour » keeps them.
 */
export function OrdersPage({
  context,
  params,
}: {
  context: ManageContext;
  params: URLSearchParams;
}) {
  const q = params.get('q') ?? '';
  const status = pick<OrderFilter>(ORDER_FILTERS, params.get('status'), 'all');
  const sort = pick<OrderSort>(ORDER_SORTS, params.get('sort'), 'newest');
  const page = Math.max(1, Number(params.get('page')) || 1);
  const list = useLoad(
    () => fetchOrders(context.siteId, { q, status, sort, page }),
    [context.siteId, q, status, sort, page],
  );
  const go = (next: { q?: string; status?: OrderFilter; sort?: OrderSort; page?: number }) => {
    const merged = { q, status, sort, ...next };
    navigate(
      context.href('/commandes', {
        q: merged.q,
        status: merged.status,
        sort: merged.sort === 'newest' ? undefined : merged.sort,
        page: next.page ?? 1,
      }),
    );
  };

  const data = list.data;
  const filtered = q !== '' || status !== 'all';
  return (
    <>
      <PageHeader
        title="Commandes"
        subtitle={
          data
            ? `${data.counts.all} commande${data.counts.all > 1 ? 's' : ''}${q ? ' pour cette recherche' : ''}, dont ${data.counts['to-handle']} à traiter.`
            : 'Les commandes passées sur votre boutique.'
        }
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SearchBox
          id="order-search"
          label="Rechercher par référence, nom ou e-mail"
          value={q}
          onSearch={(value) => go({ q: value })}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="order-sort" className="font-semibold text-slate-700">
            Trier par
          </label>
          <select
            id="order-sort"
            value={sort}
            onChange={(event) => go({ sort: event.target.value as OrderSort })}
            className={`${INPUT} min-h-11`}
          >
            {ORDER_SORTS.map((option) => (
              <option key={option} value={option}>
                {ORDER_SORT_LABELS[option]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <FilterChips
        label="Filtrer par statut"
        value={status}
        onChange={(value) => go({ status: value })}
        options={ORDER_FILTERS.map((id) => ({
          id,
          label: ORDER_FILTER_LABELS[id],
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
                ? 'Aucune commande ne correspond à cette recherche ou à ce filtre.'
                : 'Aucune commande pour l’instant. Elles apparaîtront ici dès qu’un visiteur commandera sur votre boutique.'}
            </EmptyLine>
          </div>
        ) : (
          <OrdersTable
            context={context}
            rows={data.items}
            label="Commandes de la boutique"
            busy={list.loading}
          />
        ))}
      {data && data.total > data.pageSize && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          noun="commandes"
          onPage={(next) => go({ page: next })}
        />
      )}
    </>
  );
}
