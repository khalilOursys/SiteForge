import {
  MANAGE_OVERVIEW_DAYS,
  ORDER_STATUS_LABELS,
  ORDER_STATUSES,
  ORDER_STATUSES_TO_HANDLE,
  type ManageOrderRow,
} from '@siteforge/shared';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  ORDER_STATUS_TONES,
  PAYMENT_STATUS_TONES,
  formatDateTime,
  paymentSummary,
  plural,
} from '../admin/format';
import { AdminLink } from '../admin/router';
import {
  Badge,
  CARD,
  EmptyLine,
  ErrorState,
  LINK,
  Loading,
  PageHeader,
  TD,
  TH,
  TableBox,
  useLoad,
} from '../admin/ui';
import { formatEur } from '../lib/storage';
import type { ManageContext } from './ManageApp';
import { fetchOverview } from './manageApi';

/** « Vue d'ensemble » of a shop's « Gérer » space (step 49, decision `manage-pages`). */
export function OverviewPage({ context }: { context: ManageContext }) {
  const overview = useLoad(() => fetchOverview(context.siteId), [context.siteId]);
  const data = overview.data;
  const toHandle = data
    ? ORDER_STATUSES_TO_HANDLE.reduce((sum, status) => sum + data.statusCounts[status], 0)
    : 0;

  return (
    <>
      <PageHeader
        title="Vue d’ensemble"
        subtitle="Les commandes à traiter et l’activité de votre boutique."
      />
      {overview.error && <ErrorState message={overview.error} onRetry={overview.reload} />}
      {!data && !overview.error && <Loading />}
      {data && (
        <>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4 p-0">
            <Stat label="Commandes à traiter" value={String(toHandle)}>
              <AdminLink
                href={context.href('/commandes', { status: 'to-handle' })}
                className={LINK}
              >
                Voir les commandes à traiter
              </AdminLink>
            </Stat>
            <Stat
              label={`Commandes sur ${MANAGE_OVERVIEW_DAYS} jours`}
              value={String(data.last30Days.orders)}
            />
            <Stat
              label={`Chiffre d’affaires sur ${MANAGE_OVERVIEW_DAYS} jours`}
              value={formatEur(data.last30Days.revenue)}
              note="Commandes annulées non comptées"
            />
            <Stat
              label={`Nouveaux clients sur ${MANAGE_OVERVIEW_DAYS} jours`}
              value={String(data.last30Days.newCustomers)}
              note={`${plural(data.customerCount, 'compte client', 'comptes clients')} au total`}
            >
              <AdminLink href={context.href('/clients')} className={LINK}>
                Voir les clients
              </AdminLink>
            </Stat>
            <Stat
              label="Catalogue"
              value={plural(data.productCount, 'produit', 'produits')}
              note={plural(data.categoryCount, 'catégorie', 'catégories')}
            >
              <span className="flex flex-wrap gap-x-4">
                <AdminLink href={context.href('/produits')} className={LINK}>
                  Gérer les produits
                </AdminLink>
                <AdminLink href={context.href('/categories')} className={LINK}>
                  Gérer les catégories
                </AdminLink>
              </span>
            </Stat>
          </ul>

          <section aria-labelledby="overview-statuses" className={`${CARD} px-5 py-4`}>
            <h2
              id="overview-statuses"
              className="m-0 mb-3 font-display text-[22px] font-bold text-slate-900"
            >
              Commandes par statut
            </h2>
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {ORDER_STATUSES.map((status) => (
                <li key={status}>
                  <AdminLink
                    href={context.href('/commandes', { status })}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 font-semibold text-slate-700 no-underline hover:bg-slate-50"
                  >
                    {ORDER_STATUS_LABELS[status]}
                    <span className="text-xs opacity-85">{data.statusCounts[status]}</span>
                  </AdminLink>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="overview-recent" className={CARD}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 pb-3">
              <h2
                id="overview-recent"
                className="m-0 font-display text-[22px] font-bold text-slate-900"
              >
                Dernières commandes
              </h2>
              <AdminLink href={context.href('/commandes')} className={LINK}>
                Toutes les commandes
              </AdminLink>
            </div>
            {data.recentOrders.length === 0 ? (
              <EmptyLine>
                Aucune commande pour l’instant. Elles apparaîtront ici dès qu’un visiteur commandera
                sur votre boutique.
              </EmptyLine>
            ) : (
              <OrdersTable
                context={context}
                rows={data.recentOrders}
                label="Tableau des dernières commandes"
                card={false}
              />
            )}
          </section>
        </>
      )}
    </>
  );
}

function Stat({
  label,
  value,
  note,
  children,
}: {
  label: string;
  value: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <li className={`${CARD} flex flex-col gap-1 px-5 py-4`}>
      <span className="font-semibold text-slate-600">{label}</span>
      <span className="font-display text-[30px] leading-tight font-bold text-slate-900 tabular-nums">
        {value}
      </span>
      {note && <span className="text-xs text-slate-600">{note}</span>}
      {children}
    </li>
  );
}

/**
 * The orders table of « Commandes », the overview and a customer's page (`customer={false}`: the
 * page already names the customer): each reference opens the order.
 */
export function OrdersTable({
  context,
  rows,
  label,
  busy = false,
  card = true,
  customer = true,
}: {
  context: ManageContext;
  rows: ManageOrderRow[];
  label: string;
  busy?: boolean;
  card?: boolean;
  customer?: boolean;
}) {
  return (
    <TableBox label={label} busy={busy} card={card}>
      <table className={`w-full ${customer ? 'min-w-[640px]' : 'min-w-[480px]'} border-collapse`}>
        <caption className="sr-only">{label}</caption>
        <thead className="bg-slate-50">
          <tr className="border-y border-slate-200">
            <th scope="col" className={TH}>
              Référence
            </th>
            <th scope="col" className={TH}>
              Date
            </th>
            {customer && (
              <th scope="col" className={TH}>
                Client
              </th>
            )}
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
          {rows.map((order) => (
            <tr key={order.id} className="border-b border-slate-100 last:border-b-0">
              <td className={TD}>
                <AdminLink
                  href={context.href(`/commandes/${order.id}`)}
                  className="inline-flex min-h-11 items-center gap-1 font-mono text-xs font-semibold text-blue-700 hover:underline"
                >
                  {order.reference}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </AdminLink>
              </td>
              <td className={`${TD} whitespace-nowrap text-slate-700`}>
                {formatDateTime(order.createdAt)}
              </td>
              {customer && (
                <td className={`${TD} [overflow-wrap:anywhere] text-slate-700`}>
                  <span className="block font-semibold text-slate-900">{order.customerName}</span>
                  <span className="block text-xs text-slate-600">{order.customerEmail}</span>
                </td>
              )}
              <td className={`${TD} text-slate-700 tabular-nums`}>{order.itemCount}</td>
              <td className={`${TD} font-semibold whitespace-nowrap text-slate-900 tabular-nums`}>
                {formatEur(order.total)}
              </td>
              <td className={TD}>
                <span className="flex flex-col items-start gap-1">
                  <Badge tone={ORDER_STATUS_TONES[order.status]}>
                    {ORDER_STATUS_LABELS[order.status]}
                  </Badge>
                  {/* Step 28: the payment, separate from the processing status. */}
                  <Badge tone={PAYMENT_STATUS_TONES[order.paymentStatus]}>
                    {paymentSummary(order)}
                  </Badge>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableBox>
  );
}
