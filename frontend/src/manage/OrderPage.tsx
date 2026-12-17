import {
  ORDER_STATUS_ACTIONS,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TRANSITIONS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  VAT_FRANCHISE_MENTION,
  vatShareLabel,
  type ManageOrderDetail,
  type OrderStatus,
} from '@siteforge/shared';
import { ArrowLeft } from 'lucide-react';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { ORDER_STATUS_TONES, PAYMENT_STATUS_TONES, formatDateTime } from '../admin/format';
import { AdminLink } from '../admin/router';
import {
  BTN_DANGER,
  BTN_DANGER_OUTLINE,
  BTN_OUTLINE,
  BTN_PRIMARY,
  Badge,
  CARD,
  ErrorState,
  LINK,
  Loading,
  StatusLine,
  TD,
  TH,
  TableBox,
  useLoad,
} from '../admin/ui';
import { apiErrorMessage } from '../lib/api';
import { formatEur } from '../lib/storage';
import type { ManageContext } from './ManageApp';
import { changeOrderStatus, fetchOrder } from './manageApi';

const H2 = 'm-0 font-display text-[22px] font-bold text-slate-900';

/**
 * An order's page (step 49, T054): its status with the allowed next steps (decision
 * `order-statuses`; « Annuler la commande » asks first, since it puts the stock back, decision
 * `cancel-restock`), the buyer's details, the lines and the status history.
 */
export function OrderPage({ context, orderId }: { context: ManageContext; orderId: string }) {
  const order = useLoad(() => fetchOrder(context.siteId, orderId), [context.siteId, orderId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cancelButton = useRef<HTMLButtonElement>(null);

  const data = order.data;
  const change = async (from: OrderStatus, to: OrderStatus) => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      const updated = await changeOrderStatus(context.siteId, orderId, from, to);
      order.setData(() => updated);
      setConfirmCancel(false);
      setDone(
        to === 'cancelled'
          ? 'Commande annulée. Le stock des produits a été remis à jour.'
          : `Statut changé : ${ORDER_STATUS_LABELS[to].toLowerCase()}.`,
      );
    } catch (err) {
      setError(apiErrorMessage(err, 'Le changement de statut a échoué. Veuillez réessayer.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AdminLink href={context.href('/commandes')} className={`${LINK} gap-1.5 self-start`}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Commandes
      </AdminLink>
      {order.error && !data && <ErrorState message={order.error} onRetry={order.reload} />}
      {!data && !order.error && <Loading />}
      {data && (
        <>
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="m-0 mb-1 text-[13px] font-semibold text-slate-600">
                Commande du {formatDateTime(data.createdAt)}
              </p>
              <h1 className="m-0 flex flex-wrap items-center gap-3 font-display text-[34px] leading-[1.15] font-bold text-slate-900">
                <span className="font-mono text-[26px] [overflow-wrap:anywhere]">
                  {data.reference}
                </span>
                <Badge tone={ORDER_STATUS_TONES[data.status]}>
                  {ORDER_STATUS_LABELS[data.status]}
                </Badge>
                <Badge tone={PAYMENT_STATUS_TONES[data.paymentStatus]}>
                  {PAYMENT_STATUS_LABELS[data.paymentStatus]}
                </Badge>
              </h1>
            </div>
            <span className="font-display text-[26px] font-bold text-slate-900 tabular-nums">
              {formatEur(data.total)}
            </span>
          </header>

          <StatusLine message={done} />
          {error && (
            <p role="alert" className="m-0 rounded-xl bg-rose-50 px-4 py-3 text-rose-800">
              {error}
              {error.includes('Rechargez') && (
                <>
                  {' '}
                  <button
                    type="button"
                    className={`${BTN_OUTLINE} ml-2`}
                    onClick={() => {
                      setError('');
                      order.reload();
                    }}
                  >
                    Recharger
                  </button>
                </>
              )}
            </p>
          )}

          <StatusActions
            order={data}
            busy={busy}
            confirmCancel={confirmCancel}
            cancelButton={cancelButton}
            onChange={(to) => void change(data.status, to)}
            onAskCancel={() => setConfirmCancel(true)}
            onKeep={() => {
              setConfirmCancel(false);
              cancelButton.current?.focus();
            }}
          />

          <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-6">
            <section aria-labelledby="order-customer" className={`${CARD} px-5 py-4`}>
              <h2 id="order-customer" className={H2}>
                Client
              </h2>
              <dl className="m-0 mt-3 grid gap-3">
                <Field label="Nom">{data.customer.name}</Field>
                <Field label="E-mail">
                  <a
                    href={`mailto:${data.customer.email}`}
                    className="inline-flex min-h-11 items-center font-semibold text-blue-700 [overflow-wrap:anywhere] hover:underline"
                  >
                    {data.customer.email}
                  </a>
                </Field>
                <Field label="Téléphone">
                  <a
                    href={`tel:${data.customer.phone.replace(/\s+/g, '')}`}
                    className="inline-flex min-h-11 items-center font-semibold text-blue-700 hover:underline"
                  >
                    {data.customer.phone}
                  </a>
                </Field>
                <Field label="Adresse de livraison">
                  {data.customer.address}
                  <br />
                  {data.customer.postalCode} {data.customer.city}
                </Field>
                {data.customer.notes && (
                  <Field label="Note du client">
                    <span className="whitespace-pre-line">{data.customer.notes}</span>
                  </Field>
                )}
                <Field label="Compte">
                  {data.customerId ? 'Client avec un compte' : 'Commande sans compte'}
                  {(data.customerId || data.guestKey) && (
                    <>
                      <br />
                      <AdminLink
                        href={context.href(
                          data.customerId
                            ? `/clients/${data.customerId}`
                            : `/clients/sans-compte/${data.guestKey}`,
                        )}
                        className={LINK}
                      >
                        Voir la fiche client
                      </AdminLink>
                    </>
                  )}
                </Field>
              </dl>
            </section>

            <section aria-labelledby="order-history" className={`${CARD} px-5 py-4`}>
              <h2 id="order-history" className={H2}>
                Historique
              </h2>
              <ol className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
                <li className="flex flex-col">
                  <span className="font-semibold text-slate-900">Commande passée</span>
                  <span className="text-xs text-slate-600">{formatDateTime(data.createdAt)}</span>
                </li>
                {data.history.map((event) => (
                  <li key={event.at + event.to} className="flex flex-col">
                    <span className="font-semibold text-slate-900">
                      {ORDER_STATUS_LABELS[event.from]} → {ORDER_STATUS_LABELS[event.to]}
                    </span>
                    <span className="text-xs text-slate-600">{formatDateTime(event.at)}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <section aria-labelledby="order-lines" className={CARD}>
            <h2 id="order-lines" className={`${H2} px-5 pt-5 pb-3`}>
              Articles
            </h2>
            <TableBox label="Articles de la commande" card={false}>
              <table className="w-full min-w-[520px] border-collapse">
                <caption className="sr-only">Articles de la commande</caption>
                <thead className="bg-slate-50">
                  <tr className="border-y border-slate-200">
                    <th scope="col" className={TH}>
                      Produit
                    </th>
                    <th scope="col" className={TH}>
                      Prix unitaire
                    </th>
                    <th scope="col" className={TH}>
                      Quantité
                    </th>
                    <th scope="col" className={TH}>
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item, index) => (
                    <tr key={index} className="border-b border-slate-100">
                      <td className={`${TD} [overflow-wrap:anywhere] text-slate-900`}>
                        {item.name}
                        {item.productId === null && (
                          <span className="block text-xs text-slate-600">
                            Produit supprimé du catalogue
                          </span>
                        )}
                      </td>
                      <td className={`${TD} whitespace-nowrap tabular-nums`}>
                        {formatEur(item.unitPrice)}
                      </td>
                      <td className={`${TD} tabular-nums`}>{item.quantity}</td>
                      <td className={`${TD} font-semibold whitespace-nowrap tabular-nums`}>
                        {formatEur(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" colSpan={3} className={`${TD} text-right text-slate-900`}>
                      Total de la commande TTC
                    </th>
                    <td className={`${TD} font-bold whitespace-nowrap text-slate-900 tabular-nums`}>
                      {formatEur(data.total)}
                    </td>
                  </tr>
                  {/* Step 28 (decision `shop-vat-display`): the VAT per rate, or the 293 B mention. */}
                  {data.vatStatus === 'subject' ? (
                    orderVatShares(data).map((share) => (
                      <tr key={share.rateBp}>
                        <th scope="row" colSpan={3} className={`${TD} text-right text-slate-700`}>
                          {vatShareLabel(share.rateBp)}
                        </th>
                        <td className={`${TD} whitespace-nowrap text-slate-700 tabular-nums`}>
                          {formatEur(share.vat)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className={`${TD} text-right text-xs text-slate-600`}>
                        {VAT_FRANCHISE_MENTION}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableBox>
            <p className="m-0 px-5 py-3 text-xs text-slate-600">
              {data.paymentMethod === 'online'
                ? paymentOnlineNote(data)
                : `${PAYMENT_METHOD_LABELS.in_person} : réglez la commande avec le client au retrait ou à la livraison.`}
            </p>
          </section>
        </>
      )}
    </>
  );
}

/** The order's VAT per rate (euros), highest rate first, from its frozen lines. */
function orderVatShares(order: ManageOrderDetail) {
  const byRate = new Map<number, number>();
  for (const item of order.items) {
    byRate.set(item.vatRateBp, (byRate.get(item.vatRateBp) ?? 0) + Math.round(item.vat * 100));
  }
  return [...byRate]
    .filter(([, cents]) => cents > 0)
    .sort(([a], [b]) => b - a)
    .map(([rateBp, cents]) => ({ rateBp, vat: cents / 100 }));
}

/** The online payment's line under the table (refunds are made in Stripe, decision `shop-refunds`). */
function paymentOnlineNote(order: ManageOrderDetail): string {
  switch (order.paymentStatus) {
    case 'paid':
      return `Payée en ligne par carte${order.paidAt ? ` le ${formatDateTime(order.paidAt)}` : ''}. Le paiement est versé sur votre compte Stripe ; un remboursement se fait depuis votre tableau de bord Stripe.`;
    case 'pending':
      return 'Paiement en ligne en cours : le client est sur la page de paiement. Sans paiement, la commande s’annule d’elle-même et le stock revient.';
    case 'refunded':
      return 'Paiement en ligne remboursé depuis votre tableau de bord Stripe.';
    default:
      return 'Le paiement en ligne n’a pas abouti : la commande a été annulée et le stock remis en vente.';
  }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs font-semibold text-slate-600">{label}</dt>
      <dd className="m-0 [overflow-wrap:anywhere] text-slate-900">{children}</dd>
    </div>
  );
}

function StatusActions({
  order,
  busy,
  confirmCancel,
  cancelButton,
  onChange,
  onAskCancel,
  onKeep,
}: {
  order: ManageOrderDetail;
  busy: boolean;
  confirmCancel: boolean;
  cancelButton: RefObject<HTMLButtonElement | null>;
  onChange: (to: OrderStatus) => void;
  onAskCancel: () => void;
  onKeep: () => void;
}) {
  const next = ORDER_STATUS_TRANSITIONS[order.status];
  if (next.length === 0) {
    return (
      <p className={`${CARD} m-0 px-5 py-4 text-slate-700`}>
        {order.status === 'delivered'
          ? 'Cette commande est livrée : son statut ne change plus.'
          : 'Cette commande est annulée : son statut ne change plus.'}
      </p>
    );
  }
  const forward = next.filter((status) => status !== 'cancelled');
  return (
    <section aria-labelledby="order-status" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
      <h2 id="order-status" className={H2}>
        Changer le statut
      </h2>
      <p className="m-0 text-slate-600">
        Le client voit le nouveau statut dans « Mes commandes » s’il a un compte sur votre boutique.
      </p>
      <div className="flex flex-wrap gap-2">
        {forward.map((status, index) => (
          <button
            key={status}
            type="button"
            disabled={busy}
            onClick={() => onChange(status)}
            className={index === 0 ? BTN_PRIMARY : BTN_OUTLINE}
          >
            {ORDER_STATUS_ACTIONS[status]}
          </button>
        ))}
        {next.includes('cancelled') && (
          <button
            ref={cancelButton}
            type="button"
            disabled={busy}
            aria-expanded={confirmCancel}
            onClick={onAskCancel}
            className={BTN_DANGER_OUTLINE}
          >
            {ORDER_STATUS_ACTIONS.cancelled}
          </button>
        )}
      </div>
      {confirmCancel && (
        <div
          role="group"
          aria-labelledby="cancel-question"
          className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3"
        >
          <p id="cancel-question" className="m-0 font-semibold text-rose-900">
            Annuler la commande {order.reference} ? Les quantités commandées reviennent dans le
            stock de vos produits. Une commande annulée ne peut plus changer de statut.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onChange('cancelled')}
              className={BTN_DANGER}
              // The question appears where the button was: the focus goes to its answer.
              autoFocus
            >
              Oui, annuler la commande
            </button>
            <button type="button" disabled={busy} onClick={onKeep} className={BTN_OUTLINE}>
              Non, la garder
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
