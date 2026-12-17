// Platform admin panel (step 40, T075; decisions `admin-panel`, `admin-accounts`, `admin-2fa`,
// `admin-actions`, `admin-ui`, `admin-ui-design`). Admins are a separate table from clients, with
// their own session cookie scoped to /api/admin. Every action and every client page opened is
// written to the `admin_action` log, which the purge of a client leaves alone.

import {
  TRIAL_EXTENSION_MAX_DAYS,
  type BillingInterval,
  type BillingState,
  type SiteBillingSummary,
} from './billing.js';
import { ORDER_STATUSES, type OrderStatus } from './catalogue.js';
import type { ManageOrderDetail } from './shop-manage.js';
import type {
  PaymentMethod,
  PaymentStatus,
  StripeAccountState,
  VatStatus,
} from './shop-payment.js';

/** Minimum admin password length: for the first admin from `backend/.env` and for a new password. */
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
/** Caps the work Argon2 does on a hostile input (same cap as client passwords). */
export const ADMIN_PASSWORD_MAX_LENGTH = 128;
/** Admin sessions last 8 hours from login, without sliding (decision `admin-2fa`). */
export const ADMIN_SESSION_HOURS = 8;
/** The optional « Motif » of an unpublish or a restore, saved in the log entry's details. */
export const ADMIN_REASON_MAX_LENGTH = 500;

/** What an `admin_action` row records. Stored as these strings. */
export const ADMIN_ACTIONS = [
  'admin.login',
  'admin.password',
  'client.view',
  'client.export',
  'client.restore',
  'site.unpublish',
  'site.restore',
  'site.extend-trial',
  'site.export',
] as const;
export type AdminActionKind = (typeof ADMIN_ACTIONS)[number];

/** French badge labels of the log (« Journal des actions »). */
export const ADMIN_ACTION_LABELS: Record<AdminActionKind, string> = {
  'admin.login': 'Connexion',
  'admin.password': 'Mot de passe changé',
  'client.view': 'Fiche consultée',
  'client.export': 'Export RGPD',
  'client.restore': 'Restauration du compte',
  'site.unpublish': 'Site dépublié',
  'site.restore': 'Restauration du site',
  'site.extend-trial': 'Essai prolongé',
  'site.export': 'Export du site',
};

/**
 * The site export (step 31, T061–T062, decision `export-admin-only`): a showcase site becomes a
 * React project (Pack 1), from its published version or its draft; a shop becomes the whole
 * application locked to it (Pack 2), always from its published version.
 */
export const SITE_EXPORT_SOURCES = ['published', 'draft'] as const;
export type SiteExportSource = (typeof SITE_EXPORT_SOURCES)[number];
export type SiteExportPack = 'pack1' | 'pack2';
/** The site card's button (admin client page). */
export const SITE_EXPORT_LABELS: Record<SiteExportPack, string> = {
  pack1: 'Exporter en projet React',
  pack2: 'Exporter la boutique',
};

export function isAdminActionKind(value: unknown): value is AdminActionKind {
  return typeof value === 'string' && (ADMIN_ACTIONS as readonly string[]).includes(value);
}

/** The logged-in admin as the API returns it: never the password hash. */
export interface AdminAccount {
  id: string;
  email: string;
  createdAt: string;
  /** Null until the admin changes the password set from `backend/.env`. */
  passwordChangedAt: string | null;
  /** When the current session ends (8 hours after login). */
  sessionExpiresAt: string;
}

export const ADMIN_MESSAGES = {
  notLoggedIn: 'Connectez-vous à l’espace administrateur pour accéder à cette page.',
  invalidCredentials: 'Adresse e-mail ou mot de passe incorrect.',
  tooManyAttempts: 'Trop de tentatives. Veuillez patienter quelques minutes avant de réessayer.',
  emailInvalid: 'Veuillez saisir une adresse e-mail valide.',
  passwordRequired: 'Le mot de passe est obligatoire.',
  currentPasswordRequired: 'Saisissez votre mot de passe actuel.',
  currentPasswordWrong: 'Mot de passe actuel incorrect.',
  newPasswordTooShort: `Le nouveau mot de passe doit contenir au moins ${ADMIN_PASSWORD_MIN_LENGTH} caractères.`,
  newPasswordTooLong: `Le nouveau mot de passe ne doit pas dépasser ${ADMIN_PASSWORD_MAX_LENGTH} caractères.`,
  newPasswordSame: 'Le nouveau mot de passe doit être différent de l’actuel.',
  reasonRequired: 'Indiquez le motif : il est inscrit dans le journal.',
  extensionDaysInvalid: `Indiquez un nombre de jours entre 1 et ${TRIAL_EXTENSION_MAX_DAYS}.`,
  reasonTooLong: `Le motif ne doit pas dépasser ${ADMIN_REASON_MAX_LENGTH} caractères.`,
} as const;

// ---------------------------------------------------------------------------------------------
// Part B: what the admin routes return, screen by screen (`docs/steps/admin-panel-design.md`).
// Dates are ISO strings, amounts in euros. Never a password hash, a token or a session.

/** Rows per page of the clients, sites, orders and log lists. */
export const ADMIN_PAGE_SIZE = 25;
/** Orders the client page shows before « Afficher les N autres ». */
export const ADMIN_CLIENT_PAGE_ORDERS = 6;
/** Log entries the client page shows in « Journal de ce client ». */
export const ADMIN_CLIENT_PAGE_ACTIONS = 20;
/** Longest search text the lists accept. */
export const ADMIN_SEARCH_MAX_LENGTH = 100;

export const ADMIN_CLIENT_FILTERS = ['all', 'active', 'deleted'] as const;
export type AdminClientFilter = (typeof ADMIN_CLIENT_FILTERS)[number];
export const ADMIN_SITE_FILTERS = ['all', 'published', 'draft', 'deleted'] as const;
export type AdminSiteFilter = (typeof ADMIN_SITE_FILTERS)[number];
/** The client page's orders filter (step 49): every order, or one status. */
export const ADMIN_ORDER_FILTERS = ['all', ...ORDER_STATUSES] as const;
export type AdminOrderFilter = (typeof ADMIN_ORDER_FILTERS)[number];

export interface AdminPage<T> {
  items: T[];
  /** Rows matching the search and filter, across every page. */
  total: number;
  page: number;
  pageSize: number;
}

/** A row of « Clients ». */
export interface AdminClientRow {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  /** Sites not deleted. */
  siteCount: number;
  deletedAt: string | null;
  purgeAt: string | null;
}

export interface AdminClientList extends AdminPage<AdminClientRow> {
  /** One count per chip, with the search applied. */
  counts: Record<AdminClientFilter, number>;
}

/** The latest unpublish or restore an admin did on a site, for the note under a row. */
export interface AdminLastSiteAction {
  action: Extract<AdminActionKind, 'site.unpublish' | 'site.restore'>;
  createdAt: string;
}

/** A row of « Sites ». Each row opens its owner's client page. */
export interface AdminSiteRow {
  id: string;
  name: string;
  subdomain: string | null;
  pack: 'showcase' | 'ecommerce';
  status: 'draft' | 'published';
  lastPublishedAt: string | null;
  deletedAt: string | null;
  purgeAt: string | null;
  clientId: string;
  ownerEmail: string;
  lastAdminAction: AdminLastSiteAction | null;
  /** The site's subscription to SiteForge (step 45). */
  billingState: BillingState;
}

export interface AdminSiteList extends AdminPage<AdminSiteRow> {
  counts: Record<AdminSiteFilter, number>;
}

/** What `admin_action.details` can hold. */
export interface AdminActionDetails {
  /** The optional « Motif ». */
  reason?: string;
  /**
   * `client.view`: which part of the page was read beyond the first view: a page of `orders`
   * (with the status filter, step 49), or one `order`'s detail (its reference).
   */
  part?: 'orders' | 'order';
  page?: number;
  status?: OrderStatus;
  reference?: string;
  /** `client.export`: how many sites the export held. */
  sites?: number;
  /** `site.extend-trial`: days added, and the trial's new end (ISO). */
  days?: number;
  trialEndsAt?: string;
  /** `site.export`: which project, from which version of the site. */
  pack?: SiteExportPack;
  source?: SiteExportSource;
}

/** A log entry, its target resolved now: `client` / `site` are null once purged. */
export interface AdminActionRow {
  id: string;
  createdAt: string;
  action: AdminActionKind;
  admin: { id: string; email: string };
  clientId: string | null;
  client: { name: string; email: string } | null;
  siteId: string | null;
  site: { name: string; subdomain: string | null } | null;
  details: AdminActionDetails | null;
}

export interface AdminActionList extends AdminPage<AdminActionRow> {
  /** Every admin, for the « Administrateur » filter. */
  admins: { id: string; email: string }[];
}

/** An order as the client page lists it (read-only: only the shop's owner changes a status, step 49). */
export interface AdminOrderRow {
  id: string;
  siteId: string;
  siteName: string;
  reference: string;
  createdAt: string;
  customerName: string;
  /** Sum of the lines' quantities. */
  itemCount: number;
  /** Euros. */
  total: number;
  status: OrderStatus;
  /** Step 28: how the customer pays, and the payment's status (separate from `status`). */
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
}

/** One order's detail on the client page (step 49): the buyer's fields, lines and status history. */
export interface AdminOrderDetail extends ManageOrderDetail {
  siteId: string;
  siteName: string;
  /**
   * Step 28: the online payment's Stripe reference (the PaymentIntent `pi_…`, on the shop's own
   * Stripe account), null for a payment in person or one not made. Never card data.
   */
  paymentReference: string | null;
}

/**
 * A shop's payments on the admin panel (step 28, read-only): the methods its owner turned on, its
 * VAT status and its Stripe connected account's onboarding. Never a key nor a secret.
 */
export interface AdminShopPayments {
  onlineEnabled: boolean;
  inPersonEnabled: boolean;
  vatStatus: VatStatus;
  stripe: {
    state: StripeAccountState;
    /** The connected account (`acct_…`), null before the onboarding started. */
    accountReference: string | null;
    chargesEnabled: boolean;
    payoutsEnabled: boolean;
    detailsSubmitted: boolean;
  };
}

/**
 * A site's subscription to SiteForge on the admin panel (step 45, T093): read-only, the state, the
 * dates and Stripe's reference. Never card data, a key nor a secret.
 */
export interface AdminSiteBilling extends SiteBillingSummary {
  interval: BillingInterval | null;
  /** Stripe subscription id (`sub_…`), null before any payment. */
  subscriptionReference: string | null;
}

/** A site card of the client page. */
export interface AdminClientSite {
  id: string;
  name: string;
  pack: 'showcase' | 'ecommerce';
  status: 'draft' | 'published';
  subdomain: string | null;
  /** Only for a published site (« Voir le site »). */
  publicUrl: string | null;
  createdAt: string;
  lastPublishedAt: string | null;
  /** The chosen domain, e.g. `boulangerie-dupont.fr`. */
  domain: string | null;
  orderCount: number;
  /**
   * The custom design the draft uses (« Design IA n° N », step 37): its number, or null for the
   * sector's standard template.
   */
  activeDesignNumber: number | null;
  /** Custom designs made for the site (never decremented, step 37). */
  customDesignCount: number;
  billing: AdminSiteBilling;
  /** A shop's payments (step 28); null for a showcase site. */
  shopPayments: AdminShopPayments | null;
  deletedAt: string | null;
  purgeAt: string | null;
  /** Deleted and still within the recovery window. */
  restorable: boolean;
}

/** `GET /api/admin/clients/:id`: opening it writes a `client.view` entry first. */
export interface AdminClientPage {
  client: {
    id: string;
    name: string;
    email: string;
    createdAt: string;
    termsAcceptedAt: string | null;
    termsVersion: string | null;
    deletedAt: string | null;
    purgeAt: string | null;
    restorable: boolean;
  };
  /** When this visit was logged (« Ouverture de cette fiche inscrite dans le journal… »). */
  viewedAt: string;
  sites: AdminClientSite[];
  orders: {
    /** The newest `ADMIN_CLIENT_PAGE_ORDERS`; the rest from `GET …/orders`. */
    items: AdminOrderRow[];
    total: number;
    /** Euros, every order of the client's sites. */
    totalAmount: number;
  };
  /** The newest `ADMIN_CLIENT_PAGE_ACTIONS` log entries about this client. */
  actions: AdminActionRow[];
}

/** A row of « Suppressions en cours », soonest purge first; only what can still be restored. */
export interface AdminPurgeRow {
  kind: 'site' | 'account';
  /** The site id or the client id. */
  id: string;
  clientId: string;
  /** Site name or account name. */
  name: string;
  /** The account's email, or the site owner's. */
  email: string;
  subdomain: string | null;
  /** Account: its sites not deleted. */
  siteCount: number | null;
  deletedAt: string;
  purgeAt: string;
}

/** `GET /api/admin/overview`: the « Vue d'ensemble ». */
export interface AdminOverview {
  figures: {
    clients: { total: number; newLast7Days: number };
    sites: { published: number; total: number; drafts: number };
    orders: { last30Days: number; shops: number; today: number };
    pendingPurge: { sites: number; accounts: number };
  };
  purges: AdminPurgeRow[];
  actions: AdminActionRow[];
  signups: { id: string; name: string; email: string; createdAt: string; siteCount: number }[];
  publications: {
    id: string;
    name: string;
    subdomain: string | null;
    pack: 'showcase' | 'ecommerce';
    lastPublishedAt: string;
    clientId: string;
    ownerEmail: string;
  }[];
}

export const ADMIN_ACTION_MESSAGES = {
  clientNotFound: 'Client introuvable.',
  siteNotFound: 'Site introuvable.',
  notPublished: 'Ce site n’est pas publié.',
  siteNotDeleted: 'Ce site n’est pas supprimé.',
  siteDeleted: 'Ce site est supprimé : restaurez-le d’abord.',
  noTrialToExtend:
    'L’essai de ce site ne peut pas être prolongé : il n’a jamais été publié, ou un abonnement est en cours.',
  accountNotDeleted: 'Ce compte n’est pas supprimé.',
  accountDeletedFirst:
    'Le compte de ce client est supprimé : restaurez d’abord le compte, puis le site.',
  exportNotPublished: 'Ce site n’est pas publié : exportez son brouillon.',
  exportShopNotPublished:
    'Cette boutique n’est pas publiée : le projet exporté sert sa version publiée. Elle doit être publiée pour être exportée.',
  exportNoContent: 'Ce site n’a pas encore de contenu à exporter.',
  exportSourceInvalid: 'Version à exporter invalide : « published » ou « draft ».',
  invalidFilter: 'Filtre invalide.',
  invalidPage: 'Numéro de page invalide.',
  searchTooLong: `La recherche ne doit pas dépasser ${ADMIN_SEARCH_MAX_LENGTH} caractères.`,
} as const;
