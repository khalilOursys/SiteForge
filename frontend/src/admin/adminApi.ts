import type {
  AdminAccount,
  AdminActionKind,
  AdminActionList,
  AdminClientFilter,
  AdminClientList,
  AdminClientPage,
  AdminClientSite,
  AdminOrderDetail,
  AdminOrderFilter,
  AdminOrderRow,
  AdminOverview,
  AdminPage,
  AdminSiteFilter,
  AdminSiteList,
  SiteExportSource,
} from '@siteforge/shared';
import { ApiError, apiDownload, apiRequest, type ApiDownload } from '../lib/api';

/**
 * Client of the admin API (step 40, T075; backend `src/admin/`). The admin session is the
 * httpOnly `sf_admin` cookie, scoped to /api/admin by the API: the page never sees it. When a call
 * answers 401 (session over 8 hours, or ended elsewhere), `onAdminSessionLost` tells the panel to
 * show the login again.
 */

let sessionLost: (() => void) | null = null;

/** The panel registers what to do when the admin session is gone. */
export function onAdminSessionLost(handler: (() => void) | null): void {
  sessionLost = handler;
}

async function adminRequest<T>(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
): Promise<T> {
  try {
    return await apiRequest<T>(method, `/admin${path}`, body);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) sessionLost?.();
    throw error;
  }
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

/** The login answers 401 for wrong credentials: that is not a lost session. */
export function adminLogin(email: string, password: string): Promise<AdminAccount> {
  return apiRequest<AdminAccount>('POST', '/admin/auth/login', { email, password });
}

export function adminLogout(): Promise<void> {
  return apiRequest<void>('POST', '/admin/auth/logout');
}

/** The logged-in admin, or null without a session (no « session lost » signal on first load). */
export async function fetchAdmin(): Promise<AdminAccount | null> {
  try {
    return await apiRequest<AdminAccount>('GET', '/admin/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<AdminAccount> {
  return adminRequest('PUT', '/auth/password', { currentPassword, newPassword });
}

export function fetchOverview(): Promise<AdminOverview> {
  return adminRequest('GET', '/overview');
}

export function fetchClients(params: {
  q?: string;
  state?: AdminClientFilter;
  page?: number;
}): Promise<AdminClientList> {
  return adminRequest('GET', `/clients${query(params)}`);
}

/** Opening a client page writes `client.view` in the log, on the server. */
export function fetchClientPage(clientId: string): Promise<AdminClientPage> {
  return adminRequest('GET', `/clients/${encodeURIComponent(clientId)}`);
}

/** Each page read, with its status filter (step 49), is logged as a view of the client's orders. */
export function fetchClientOrders(
  clientId: string,
  page: number,
  status: AdminOrderFilter = 'all',
): Promise<AdminPage<AdminOrderRow>> {
  return adminRequest(
    'GET',
    `/clients/${encodeURIComponent(clientId)}/orders${query({ page, status: status === 'all' ? undefined : status })}`,
  );
}

/** One order's detail, read-only (step 49); logged as a view on the server. */
export function fetchClientOrder(clientId: string, orderId: string): Promise<AdminOrderDetail> {
  return adminRequest(
    'GET',
    `/clients/${encodeURIComponent(clientId)}/orders/${encodeURIComponent(orderId)}`,
  );
}

export function restoreClient(
  clientId: string,
  reason: string,
): Promise<AdminClientPage['client']> {
  return adminRequest('POST', `/clients/${encodeURIComponent(clientId)}/restore`, { reason });
}

/** The client's GDPR export (the same document as their own « Télécharger mes données »). */
export function exportClient(clientId: string, reason: string): Promise<unknown> {
  return adminRequest('POST', `/clients/${encodeURIComponent(clientId)}/export`, { reason });
}

/**
 * « Exporter en projet React » / « Exporter la boutique » (step 31): the zip and its name. A shop
 * is always exported from its published version, whatever `source` says.
 */
export async function exportSite(
  siteId: string,
  reason: string,
  source: SiteExportSource,
): Promise<ApiDownload> {
  try {
    return await apiDownload('POST', `/admin/sites/${encodeURIComponent(siteId)}/export`, {
      reason,
      source,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) sessionLost?.();
    throw error;
  }
}

export function fetchSites(params: {
  q?: string;
  status?: AdminSiteFilter;
  page?: number;
}): Promise<AdminSiteList> {
  return adminRequest('GET', `/sites${query(params)}`);
}

export function unpublishSite(siteId: string, reason: string): Promise<AdminClientSite> {
  return adminRequest('POST', `/sites/${encodeURIComponent(siteId)}/unpublish`, { reason });
}

export function restoreSite(siteId: string, reason: string): Promise<AdminClientSite> {
  return adminRequest('POST', `/sites/${encodeURIComponent(siteId)}/restore`, { reason });
}

/** « Prolonger l'essai » (step 45): `days` from now, or from the trial's end if later. */
export function extendTrial(
  siteId: string,
  days: number,
  reason: string,
): Promise<AdminClientSite> {
  return adminRequest('POST', `/sites/${encodeURIComponent(siteId)}/extend-trial`, {
    days,
    reason,
  });
}

export function fetchActions(params: {
  action?: AdminActionKind;
  adminId?: string;
  target?: string;
  page?: number;
}): Promise<AdminActionList> {
  return adminRequest('GET', `/actions${query(params)}`);
}
