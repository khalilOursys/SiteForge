import type {
  CustomerFilter,
  CustomerKind,
  CustomerSort,
  ManageCustomerDetail,
  ManageCustomerList,
  ManageOrderDetail,
  ManageOrderList,
  ManageOverview,
  OrderFilter,
  OrderSort,
  OrderStatus,
} from '@siteforge/shared';
import { apiRequest, type ApiSite } from '../lib/api';

/** The routes of a shop's « Gérer » space (step 49), on the builder's session. */

const sitePath = (siteId: string) => `/sites/${encodeURIComponent(siteId)}`;

/** `?a=1&b=2` without the empty values and defaults. */
function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function fetchManagedSite(siteId: string) {
  return apiRequest<ApiSite>('GET', sitePath(siteId));
}

export function fetchOverview(siteId: string) {
  return apiRequest<ManageOverview>('GET', `${sitePath(siteId)}/manage/overview`);
}

export function fetchOrders(
  siteId: string,
  params: { q: string; status: OrderFilter; sort: OrderSort; page: number },
) {
  return apiRequest<ManageOrderList>('GET', `${sitePath(siteId)}/orders${query(params)}`);
}

export function fetchOrder(siteId: string, orderId: string) {
  return apiRequest<ManageOrderDetail>(
    'GET',
    `${sitePath(siteId)}/orders/${encodeURIComponent(orderId)}`,
  );
}

/** `from` is the status shown: 409 when another tab changed it meanwhile. */
export function changeOrderStatus(
  siteId: string,
  orderId: string,
  from: OrderStatus,
  status: OrderStatus,
) {
  return apiRequest<ManageOrderDetail>(
    'PATCH',
    `${sitePath(siteId)}/orders/${encodeURIComponent(orderId)}/status`,
    { from, status },
  );
}

export function fetchCustomers(
  siteId: string,
  params: { q: string; type: CustomerFilter; sort: CustomerSort; page: number },
) {
  return apiRequest<ManageCustomerList>('GET', `${sitePath(siteId)}/customers${query(params)}`);
}

/** An account by its id, or a « Client sans compte » by its key (decision `guest-customers`). */
export function fetchCustomer(siteId: string, kind: CustomerKind, id: string) {
  const path = kind === 'guest' ? `guests/${encodeURIComponent(id)}` : encodeURIComponent(id);
  return apiRequest<ManageCustomerDetail>('GET', `${sitePath(siteId)}/customers/${path}`);
}
