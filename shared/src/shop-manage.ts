// The shop management space « Gérer » (step 49, T098 and T054; decision `shop-management-panel`):
// one space per Pack 2 site, for its owner, with the builder's login. This file holds the order
// workflow (decision `order-statuses`), the list queries and what the routes return. Dates are ISO
// strings, amounts in euros. Messages are French.
import { z } from 'zod';
import { ORDER_STATUSES, type OrderStatus, type ShopOrder } from './catalogue.js';
import type { PaymentMethod, PaymentStatus } from './shop-payment.js';

/** Rows per page of the space's lists. */
export const MANAGE_PAGE_SIZE = 25;
/** Longest search text the lists accept. */
export const MANAGE_SEARCH_MAX_LENGTH = 100;
/** The overview's « 30 derniers jours ». */
export const MANAGE_OVERVIEW_DAYS = 30;
/** Latest orders shown on the overview. */
export const MANAGE_OVERVIEW_RECENT_ORDERS = 5;

// ---------------------------------------------------------------------------------------------
// Order workflow (decision `order-statuses`): nouvelle → confirmée → expédiée → livrée, plus
// « annulée » from any status before « livrée ». A step may be skipped forward (a shop that hands
// the order over at once goes from « nouvelle » to « livrée »); it never goes back.

/** What the owner and the admin panel show. */
export const ORDER_STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  new: 'Nouvelle',
  confirmed: 'Confirmée',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  cancelled: 'Annulée',
};

/** The statuses an order can move to from each status. */
export const ORDER_STATUS_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  new: ['confirmed', 'shipped', 'delivered', 'cancelled'],
  confirmed: ['shipped', 'delivered', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

/** The verb of the button that moves an order to a status. */
export const ORDER_STATUS_ACTIONS: Readonly<Record<OrderStatus, string>> = {
  new: 'Remettre en nouvelle',
  confirmed: 'Confirmer',
  shipped: 'Marquer expédiée',
  delivered: 'Marquer livrée',
  cancelled: 'Annuler la commande',
};

/** Statuses that still need the owner: not delivered nor cancelled. */
export const ORDER_STATUSES_TO_HANDLE: readonly OrderStatus[] = ['new', 'confirmed', 'shipped'];

export function canChangeOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from].includes(to);
}

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && (ORDER_STATUSES as readonly string[]).includes(value);
}

export const MANAGE_MESSAGES = {
  invalidStatus: 'Statut de commande inconnu.',
  invalidTransition: (from: OrderStatus, to: OrderStatus) =>
    `Une commande « ${ORDER_STATUS_LABELS[from].toLowerCase()} » ne peut pas passer à « ${ORDER_STATUS_LABELS[to].toLowerCase()} ».`,
  statusChanged:
    'Le statut de cette commande a changé entre-temps. Rechargez la page pour voir son statut actuel.',
  orderNotFound: 'Commande introuvable.',
  invalidPage: 'Numéro de page invalide.',
  invalidFilter: 'Filtre invalide.',
  invalidSort: 'Tri invalide.',
  searchTooLong: `La recherche ne doit pas dépasser ${MANAGE_SEARCH_MAX_LENGTH} caractères.`,
} as const;

// ---------------------------------------------------------------------------------------------
// Requests

/** `PATCH /api/sites/:id/orders/:orderId/status`: `from` is the status the owner saw. */
export const orderStatusChangeSchema = z.object({
  status: z.enum(ORDER_STATUSES, { error: MANAGE_MESSAGES.invalidStatus }),
  from: z.enum(ORDER_STATUSES, { error: MANAGE_MESSAGES.invalidStatus }),
});
export type OrderStatusChange = z.infer<typeof orderStatusChangeSchema>;

export const ORDER_FILTERS = ['all', 'to-handle', ...ORDER_STATUSES] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];
export const ORDER_SORTS = ['newest', 'oldest', 'total-desc', 'total-asc'] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];

export const ORDER_FILTER_LABELS: Readonly<Record<OrderFilter, string>> = {
  all: 'Toutes',
  'to-handle': 'À traiter',
  ...ORDER_STATUS_LABELS,
};
export const ORDER_SORT_LABELS: Readonly<Record<OrderSort, string>> = {
  newest: 'Plus récentes',
  oldest: 'Plus anciennes',
  'total-desc': 'Montant décroissant',
  'total-asc': 'Montant croissant',
};

const pageSchema = z.coerce
  .number({ error: MANAGE_MESSAGES.invalidPage })
  .int({ error: MANAGE_MESSAGES.invalidPage })
  .min(1, { error: MANAGE_MESSAGES.invalidPage })
  .max(100_000, { error: MANAGE_MESSAGES.invalidPage })
  .default(1);
const searchSchema = z
  .string()
  .trim()
  .max(MANAGE_SEARCH_MAX_LENGTH, { error: MANAGE_MESSAGES.searchTooLong })
  .default('');

/** `GET /api/sites/:id/orders?q=&status=&sort=&page=` (the URL of « Commandes » too). */
export const ordersQuerySchema = z.object({
  q: searchSchema,
  status: z.enum(ORDER_FILTERS, { error: MANAGE_MESSAGES.invalidFilter }).default('all'),
  sort: z.enum(ORDER_SORTS, { error: MANAGE_MESSAGES.invalidSort }).default('newest'),
  page: pageSchema,
});
export type OrdersQuery = z.infer<typeof ordersQuerySchema>;

// ---------------------------------------------------------------------------------------------
// Responses

export interface ManagePage<T> {
  items: T[];
  /** Rows matching the search and filter, across every page. */
  total: number;
  page: number;
  pageSize: number;
}

/** A row of « Commandes ». */
export interface ManageOrderRow {
  id: string;
  reference: string;
  status: OrderStatus;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  /** Placed by a logged-in customer whose account still exists. */
  customerId: string | null;
  /** Sum of the lines' quantities. */
  itemCount: number;
  /** Euros. */
  total: number;
  /** Step 28: how the customer pays and where the payment stands (separate from `status`). */
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
}

export interface ManageOrderList extends ManagePage<ManageOrderRow> {
  /** One count per filter chip, with the search applied. */
  counts: Record<OrderFilter, number>;
}

/** A status change made by the owner, oldest first. */
export interface OrderStatusEvent {
  from: OrderStatus;
  to: OrderStatus;
  at: string;
}

/** An order's page in the space (and the admin panel's order detail, read-only). */
export interface ManageOrderDetail extends ShopOrder {
  customerId: string | null;
  /** For an order without a customer, the key of its « Client sans compte » page. */
  guestKey: string | null;
  updatedAt: string;
  history: OrderStatusEvent[];
}

/** « Vue d'ensemble ». */
export interface ManageOverview {
  /** Orders per status, every date. */
  statusCounts: Record<OrderStatus, number>;
  /** Over the last `MANAGE_OVERVIEW_DAYS` days. */
  last30Days: {
    orders: number;
    /** Euros, cancelled orders left out. */
    revenue: number;
    /** Customer accounts created. */
    newCustomers: number;
  };
  /** Every customer account of the shop. */
  customerCount: number;
  /** The catalogue's size, for the « Produits » and « Catégories » links. */
  productCount: number;
  categoryCount: number;
  recentOrders: ManageOrderRow[];
}

// ---------------------------------------------------------------------------------------------
// Customers (T098): the accounts of the shop and, per decision `guest-customers`, the buyers
// without an account grouped by e-mail address (« Client sans compte »). An account's orders are
// the ones placed while logged in; a guest's are the orders without a customer with that e-mail
// (including those of a deleted account, which stay without a customer).

export const CUSTOMER_KINDS = ['account', 'guest'] as const;
export type CustomerKind = (typeof CUSTOMER_KINDS)[number];

export const CUSTOMER_FILTERS = ['all', ...CUSTOMER_KINDS] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];
/** Decision `customer-sort-default`: newest first. */
export const CUSTOMER_SORTS = ['newest', 'name', 'orders', 'spent'] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

export const CUSTOMER_FILTER_LABELS: Readonly<Record<CustomerFilter, string>> = {
  all: 'Tous',
  account: 'Avec compte',
  guest: 'Sans compte',
};
export const CUSTOMER_SORT_LABELS: Readonly<Record<CustomerSort, string>> = {
  newest: 'Plus récents',
  name: 'Nom (A → Z)',
  orders: 'Nombre de commandes',
  spent: 'Total dépensé',
};
export const CUSTOMER_KIND_LABELS: Readonly<Record<CustomerKind, string>> = {
  account: 'Compte client',
  guest: 'Client sans compte',
};

/** A guest's key: 32 lowercase hex characters (the MD5 of the lowercased e-mail). */
export const GUEST_KEY_PATTERN = /^[0-9a-f]{32}$/;

/** `GET /api/sites/:id/customers?q=&type=&sort=&page=` (the URL of « Clients » too). */
export const customersQuerySchema = z.object({
  q: searchSchema,
  type: z.enum(CUSTOMER_FILTERS, { error: MANAGE_MESSAGES.invalidFilter }).default('all'),
  sort: z.enum(CUSTOMER_SORTS, { error: MANAGE_MESSAGES.invalidSort }).default('newest'),
  page: pageSchema,
});
export type CustomersQuery = z.infer<typeof customersQuerySchema>;

/** A row of « Clients ». */
export interface ManageCustomerRow {
  kind: CustomerKind;
  /** The account's id, or the guest's key (`GUEST_KEY_PATTERN`). */
  id: string;
  /** For a guest, the name of their latest order. */
  name: string;
  email: string;
  phone: string;
  /** The sign-up date, or a guest's first order. */
  createdAt: string;
  orderCount: number;
  /** Euros, cancelled orders left out. */
  totalSpent: number;
  lastOrderAt: string | null;
  /** An account whose temporary password hasn't been changed yet; always false for a guest. */
  mustChangePassword: boolean;
}

export interface ManageCustomerList extends ManagePage<ManageCustomerRow> {
  /** One count per filter chip, with the search applied. */
  counts: Record<CustomerFilter, number>;
}

/** A customer's page: never a password hash. */
export interface ManageCustomerDetail extends ManageCustomerRow {
  /** An account's saved address, or the address of a guest's latest order; null when none. */
  address: { address: string; postalCode: string; city: string } | null;
  /** Newest first, at most `MANAGE_CUSTOMER_ORDERS_LIMIT`. */
  orders: ManageOrderRow[];
}

/** Orders shown on a customer's page (the rest are in « Commandes », searched by e-mail). */
export const MANAGE_CUSTOMER_ORDERS_LIMIT = 100;
