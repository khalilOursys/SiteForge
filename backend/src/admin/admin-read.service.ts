import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ADMIN_ACTION_MESSAGES,
  ADMIN_CLIENT_PAGE_ACTIONS,
  ADMIN_CLIENT_PAGE_ORDERS,
  ADMIN_PAGE_SIZE,
  MANAGE_MESSAGES,
  centsToEuros,
  isRestorable,
  purgeCutoff,
  purgeDateOf,
  stripeAccountStateOf,
  type AdminActionDetails,
  type ExtraDesignsSummary,
  type AdminActionKind,
  type AdminActionList,
  type AdminActionRow,
  type AdminClientFilter,
  type AdminClientList,
  type AdminClientPage,
  type AdminClientSite,
  type AdminShopPayments,
  type AdminLastSiteAction,
  type AdminOrderDetail,
  type AdminOrderFilter,
  type AdminOrderRow,
  type AdminOverview,
  type AdminPage,
  type AdminPurgeRow,
  type AdminSiteFilter,
  type AdminSiteList,
} from '@siteforge/shared';
import { Prisma } from '../generated/prisma/client';
import {
  adminBillingOf,
  adminBillingSelect,
  billingStateSelect,
  billingSummaryOf,
} from '../billing/billing-row';
import { ExtraDesignsService } from '../billing/extra-designs.service';
import { PrismaService } from '../prisma/prisma.service';
import { SitesUrlService } from '../sites/sites-url.service';
import { toManageOrderDetail } from '../catalogue/manage-orders.service';
import { AdminAuditService } from './admin-audit.service';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A log search that looks like the start of an id (the panel shows 8 characters). */
const ID_PREFIX_PATTERN = /^[0-9a-f-]{4,35}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Ids matched by a log text search, at most (a search this broad is narrowed by the admin). */
const TARGET_MATCH_LIMIT = 500;

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => (date ? date.toISOString() : null);
const purgeAtOf = (deletedAt: Date | null) => (deletedAt ? iso(purgeDateOf(deletedAt)) : null);
const insensitive = (q: string) => ({ contains: q, mode: Prisma.QueryMode.insensitive });

const CLIENT_FILTER_WHERE: Record<AdminClientFilter, Prisma.ClientWhereInput> = {
  all: {},
  active: { deletedAt: null },
  deleted: { deletedAt: { not: null } },
};

const SITE_FILTER_WHERE: Record<AdminSiteFilter, Prisma.SiteWhereInput> = {
  all: {},
  published: { status: 'published', deletedAt: null },
  draft: { status: 'draft', deletedAt: null },
  deleted: { deletedAt: { not: null } },
};

const actionInclude = { admin: { select: { id: true, email: true } } } as const;
type ActionWithAdmin = Prisma.AdminActionGetPayload<{ include: typeof actionInclude }>;

const orderSelect = {
  id: true,
  siteId: true,
  reference: true,
  createdAt: true,
  customerName: true,
  totalCents: true,
  status: true,
  paymentMethod: true,
  paymentStatus: true,
  site: { select: { name: true } },
  items: { select: { quantity: true } },
} as const;
type OrderForRow = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;

const clientSiteSelect = {
  id: true,
  name: true,
  pack: true,
  status: true,
  subdomain: true,
  createdAt: true,
  lastPublishedAt: true,
  fullDomain: true,
  deletedAt: true,
  customDesignCount: true,
  activeDesign: { select: { number: true } },
  subscription: { select: adminBillingSelect },
  _count: { select: { orders: true } },
  // Step 28: the shop's payments, read-only.
  vatStatus: true,
  paymentOnlineEnabled: true,
  paymentInPersonEnabled: true,
  stripeAccountId: true,
  stripeChargesEnabled: true,
  stripePayoutsEnabled: true,
  stripeDetailsSubmitted: true,
} as const;
type SiteForCard = Prisma.SiteGetPayload<{ select: typeof clientSiteSelect }>;

function pageOf(page: number | undefined): { page: number; skip: number; take: number } {
  const current = page ?? 1;
  return { page: current, skip: (current - 1) * ADMIN_PAGE_SIZE, take: ADMIN_PAGE_SIZE };
}

function toOrderRow(order: OrderForRow): AdminOrderRow {
  return {
    id: order.id,
    siteId: order.siteId,
    siteName: order.site.name,
    reference: order.reference,
    createdAt: iso(order.createdAt),
    customerName: order.customerName,
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    total: centsToEuros(order.totalCents),
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
  };
}

function shopPaymentsOf(site: SiteForCard): AdminShopPayments {
  return {
    onlineEnabled: site.paymentOnlineEnabled,
    inPersonEnabled: site.paymentInPersonEnabled,
    vatStatus: site.vatStatus,
    stripe: {
      state: stripeAccountStateOf({
        accountId: site.stripeAccountId,
        detailsSubmitted: site.stripeDetailsSubmitted,
        chargesEnabled: site.stripeChargesEnabled,
      }),
      accountReference: site.stripeAccountId,
      chargesEnabled: site.stripeChargesEnabled,
      payoutsEnabled: site.stripePayoutsEnabled,
      detailsSubmitted: site.stripeDetailsSubmitted,
    },
  };
}

/**
 * What the admin panel reads (step 40, T075): the existing tables, field by field, so a password
 * hash, a token or a session never leaves. The client page writes its `client.view` entry before
 * it reads anything.
 */
@Injectable()
export class AdminReadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AdminAuditService,
    private readonly urls: SitesUrlService,
    private readonly extra: ExtraDesignsService,
  ) {}

  /** « Clients »: newest sign-up first, 25 per page, with a count per chip (search applied). */
  async listClients(query: {
    q?: string;
    state?: AdminClientFilter;
    page?: number;
  }): Promise<AdminClientList> {
    const state = query.state ?? 'all';
    const { page, skip, take } = pageOf(query.page);
    const search: Prisma.ClientWhereInput = query.q
      ? { OR: [{ email: insensitive(query.q) }, { name: insensitive(query.q) }] }
      : {};
    const countOf = (filter: AdminClientFilter) =>
      this.prisma.client.count({ where: { AND: [search, CLIENT_FILTER_WHERE[filter]] } });
    const [rows, all, active, deleted] = await Promise.all([
      this.prisma.client.findMany({
        where: { AND: [search, CLIENT_FILTER_WHERE[state]] },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          deletedAt: true,
          _count: { select: { sites: { where: { deletedAt: null } } } },
        },
      }),
      countOf('all'),
      countOf('active'),
      countOf('deleted'),
    ]);
    const counts = { all, active, deleted };
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        createdAt: iso(row.createdAt),
        siteCount: row._count.sites,
        deletedAt: isoOrNull(row.deletedAt),
        purgeAt: purgeAtOf(row.deletedAt),
      })),
      total: counts[state],
      page,
      pageSize: ADMIN_PAGE_SIZE,
      counts,
    };
  }

  /** « Sites »: most recently updated first, 25 per page, with a count per chip (search applied). */
  async listSites(query: {
    q?: string;
    status?: AdminSiteFilter;
    page?: number;
  }): Promise<AdminSiteList> {
    const status = query.status ?? 'all';
    const { page, skip, take } = pageOf(query.page);
    const search: Prisma.SiteWhereInput = query.q
      ? { OR: [{ name: insensitive(query.q) }, { subdomain: insensitive(query.q) }] }
      : {};
    const countOf = (filter: AdminSiteFilter) =>
      this.prisma.site.count({ where: { AND: [search, SITE_FILTER_WHERE[filter]] } });
    const [rows, all, published, draft, deleted] = await Promise.all([
      this.prisma.site.findMany({
        where: { AND: [search, SITE_FILTER_WHERE[status]] },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        select: {
          id: true,
          name: true,
          subdomain: true,
          pack: true,
          status: true,
          lastPublishedAt: true,
          deletedAt: true,
          clientId: true,
          client: { select: { email: true } },
          subscription: { select: billingStateSelect },
        },
      }),
      countOf('all'),
      countOf('published'),
      countOf('draft'),
      countOf('deleted'),
    ]);
    const lastActions = await this.lastSiteActions(rows.map((row) => row.id));
    const counts = { all, published, draft, deleted };
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        subdomain: row.subdomain,
        pack: row.pack,
        status: row.status,
        lastPublishedAt: isoOrNull(row.lastPublishedAt),
        deletedAt: isoOrNull(row.deletedAt),
        purgeAt: purgeAtOf(row.deletedAt),
        clientId: row.clientId,
        ownerEmail: row.client.email,
        lastAdminAction: lastActions.get(row.id) ?? null,
        billingState: billingSummaryOf(row.subscription).state,
      })),
      total: counts[status],
      page,
      pageSize: ADMIN_PAGE_SIZE,
      counts,
    };
  }

  /** 404 « Client introuvable. » unless the client exists (also for a malformed id). */
  async assertClient(clientId: string): Promise<void> {
    const found =
      UUID_PATTERN.test(clientId) &&
      (await this.prisma.client.findUnique({ where: { id: clientId }, select: { id: true } }));
    if (!found) throw new NotFoundException(ADMIN_ACTION_MESSAGES.clientNotFound);
  }

  /**
   * « Fiche client »: logs `client.view` first (so nothing is shown unlogged), then the client,
   * every site (deleted ones too, with their dates), the newest orders, and this client's log.
   */
  async clientPage(adminId: string, clientId: string, ip?: string): Promise<AdminClientPage> {
    await this.assertClient(clientId);
    const view = await this.audit.log({ adminId, action: 'client.view', clientId, ip });

    const orderWhere = { site: { clientId } } satisfies Prisma.OrderWhereInput;
    const [client, sites, orders, orderStats, actions] = await Promise.all([
      this.clientSummary(clientId),
      this.prisma.site.findMany({
        where: { clientId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: clientSiteSelect,
      }),
      this.prisma.order.findMany({
        where: orderWhere,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: ADMIN_CLIENT_PAGE_ORDERS,
        select: orderSelect,
      }),
      this.prisma.order.aggregate({
        where: orderWhere,
        _count: { _all: true },
        _sum: { totalCents: true },
      }),
      this.prisma.adminAction.findMany({
        where: { clientId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: ADMIN_CLIENT_PAGE_ACTIONS,
        include: actionInclude,
      }),
    ]);
    const extra = await this.extra.summaries(sites.map((site) => site.id));
    return {
      client,
      viewedAt: iso(view.createdAt),
      sites: sites.map((site) => this.toClientSite(site, extra.get(site.id))),
      orders: {
        items: orders.map(toOrderRow),
        total: orderStats._count._all,
        totalAmount: centsToEuros(orderStats._sum.totalCents ?? 0),
      },
      actions: await this.toActionRows(actions),
    };
  }

  /**
   * Every order of the client's sites, newest first, 25 per page (« Afficher les N autres »).
   * Buyers' details are the client's data too, so each page read is logged as a `client.view`.
   */
  async clientOrders(
    adminId: string,
    clientId: string,
    page: number | undefined,
    status: AdminOrderFilter,
    ip?: string,
  ): Promise<AdminPage<AdminOrderRow>> {
    await this.assertClient(clientId);
    const paging = pageOf(page);
    await this.audit.log({
      adminId,
      action: 'client.view',
      clientId,
      details: {
        part: 'orders',
        page: paging.page,
        ...(status === 'all' ? {} : { status }),
      },
      ip,
    });
    const where = {
      site: { clientId },
      ...(status === 'all' ? {} : { status }),
    } satisfies Prisma.OrderWhereInput;
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: paging.skip,
        take: paging.take,
        select: orderSelect,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items: orders.map(toOrderRow), total, page: paging.page, pageSize: ADMIN_PAGE_SIZE };
  }

  /**
   * One order of the client's sites (step 49): the buyer's details, lines and status history,
   * read-only. 404 when it isn't one of this client's; logged (`part: 'order'`) before it is read.
   */
  async clientOrder(
    adminId: string,
    clientId: string,
    orderId: string,
    ip?: string,
  ): Promise<AdminOrderDetail> {
    await this.assertClient(clientId);
    const found =
      UUID_PATTERN.test(orderId) &&
      (await this.prisma.order.findFirst({
        where: { id: orderId, site: { clientId } },
        select: { reference: true },
      }));
    if (!found) throw new NotFoundException(MANAGE_MESSAGES.orderNotFound);
    await this.audit.log({
      adminId,
      action: 'client.view',
      clientId,
      details: { part: 'order', reference: found.reference },
      ip,
    });
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, statusChanges: true, site: { select: { name: true } } },
    });
    return {
      ...toManageOrderDetail(order),
      siteId: order.siteId,
      siteName: order.site.name,
      paymentReference: order.paymentMethod === 'online' ? order.stripePaymentIntentId : null,
    };
  }

  /** The client header of the client page (also returned by « Restaurer le compte »). */
  async clientSummary(clientId: string): Promise<AdminClientPage['client']> {
    const client = await this.prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      // Field by field: never passwordHash.
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        termsAcceptedAt: true,
        termsVersion: true,
        deletedAt: true,
      },
    });
    return {
      id: client.id,
      name: client.name,
      email: client.email,
      createdAt: iso(client.createdAt),
      termsAcceptedAt: isoOrNull(client.termsAcceptedAt),
      termsVersion: client.termsVersion,
      deletedAt: isoOrNull(client.deletedAt),
      purgeAt: purgeAtOf(client.deletedAt),
      restorable: client.deletedAt ? isRestorable(client.deletedAt) : false,
    };
  }

  /** One site card of the client page (also returned by unpublish and restore). */
  async clientSite(siteId: string): Promise<AdminClientSite> {
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: clientSiteSelect,
    });
    return this.toClientSite(site, await this.extra.summaryOf(site.id));
  }

  /** « Vue d'ensemble » (decision `admin-ui-design`). */
  async overview(now = new Date()): Promise<AdminOverview> {
    const cutoff = purgeCutoff(now);
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
    const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const live = { deletedAt: null };
    const pending = { deletedAt: { gt: cutoff } };

    const [
      clients,
      newClients,
      sites,
      published,
      drafts,
      ordersMonth,
      ordersToday,
      shops,
      pendingSites,
      pendingAccounts,
      purgeSites,
      purgeAccounts,
      actions,
      signups,
      publications,
    ] = await Promise.all([
      this.prisma.client.count({ where: live }),
      this.prisma.client.count({ where: { ...live, createdAt: { gte: weekAgo } } }),
      this.prisma.site.count({ where: live }),
      this.prisma.site.count({ where: { ...live, status: 'published' } }),
      this.prisma.site.count({ where: { ...live, status: 'draft' } }),
      this.prisma.order.count({ where: { createdAt: { gte: monthAgo } } }),
      this.prisma.order.count({ where: { createdAt: { gte: todayStart } } }),
      this.prisma.site.count({ where: { ...live, pack: 'ecommerce' } }),
      this.prisma.site.count({ where: pending }),
      this.prisma.client.count({ where: pending }),
      this.prisma.site.findMany({
        where: pending,
        orderBy: [{ deletedAt: 'asc' }, { id: 'asc' }],
        take: 5,
        select: {
          id: true,
          name: true,
          subdomain: true,
          clientId: true,
          deletedAt: true,
          client: { select: { email: true } },
        },
      }),
      this.prisma.client.findMany({
        where: pending,
        orderBy: [{ deletedAt: 'asc' }, { id: 'asc' }],
        take: 5,
        select: {
          id: true,
          name: true,
          email: true,
          deletedAt: true,
          _count: { select: { sites: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.adminAction.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 5,
        include: actionInclude,
      }),
      this.prisma.client.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 4,
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          _count: { select: { sites: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.site.findMany({
        where: { ...live, status: 'published', lastPublishedAt: { not: null } },
        orderBy: [{ lastPublishedAt: 'desc' }, { id: 'asc' }],
        take: 4,
        select: {
          id: true,
          name: true,
          subdomain: true,
          pack: true,
          lastPublishedAt: true,
          clientId: true,
          client: { select: { email: true } },
        },
      }),
    ]);

    const purges: AdminPurgeRow[] = [
      ...purgeSites.map((site) => ({
        kind: 'site' as const,
        id: site.id,
        clientId: site.clientId,
        name: site.name,
        email: site.client.email,
        subdomain: site.subdomain,
        siteCount: null,
        deletedAt: site.deletedAt!,
      })),
      ...purgeAccounts.map((client) => ({
        kind: 'account' as const,
        id: client.id,
        clientId: client.id,
        name: client.name,
        email: client.email,
        subdomain: null,
        siteCount: client._count.sites,
        deletedAt: client.deletedAt!,
      })),
    ]
      .sort((a, b) => a.deletedAt.getTime() - b.deletedAt.getTime())
      .slice(0, 5)
      .map((row) => ({
        ...row,
        deletedAt: iso(row.deletedAt),
        purgeAt: purgeAtOf(row.deletedAt)!,
      }));

    return {
      figures: {
        clients: { total: clients, newLast7Days: newClients },
        sites: { published, total: sites, drafts },
        orders: { last30Days: ordersMonth, shops, today: ordersToday },
        pendingPurge: { sites: pendingSites, accounts: pendingAccounts },
      },
      purges,
      actions: await this.toActionRows(actions),
      signups: signups.map((client) => ({
        id: client.id,
        name: client.name,
        email: client.email,
        createdAt: iso(client.createdAt),
        siteCount: client._count.sites,
      })),
      publications: publications.map((site) => ({
        id: site.id,
        name: site.name,
        subdomain: site.subdomain,
        pack: site.pack,
        lastPublishedAt: iso(site.lastPublishedAt!),
        clientId: site.clientId,
        ownerEmail: site.client.email,
      })),
    };
  }

  /** « Journal des actions »: newest first, 25 per page, filtered by action, admin and target. */
  async listActions(query: {
    action?: AdminActionKind;
    adminId?: string;
    target?: string;
    page?: number;
  }): Promise<AdminActionList> {
    const { page, skip, take } = pageOf(query.page);
    const filters: Prisma.AdminActionWhereInput[] = [];
    if (query.action) filters.push({ action: query.action });
    if (query.adminId) filters.push({ adminId: query.adminId });
    if (query.target) filters.push(await this.targetWhere(query.target));
    const where: Prisma.AdminActionWhereInput = { AND: filters };

    const [rows, total, admins] = await Promise.all([
      this.prisma.adminAction.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip,
        take,
        include: actionInclude,
      }),
      this.prisma.adminAction.count({ where }),
      this.prisma.admin.findMany({
        orderBy: { email: 'asc' },
        select: { id: true, email: true },
      }),
    ]);
    return {
      items: await this.toActionRows(rows),
      total,
      page,
      pageSize: ADMIN_PAGE_SIZE,
      admins,
    };
  }

  /**
   * The log entries a target search means: a full id; the first characters of an id (a purged
   * client shows only its short id); a client's email or name; a site's name or subdomain.
   */
  private async targetWhere(target: string): Promise<Prisma.AdminActionWhereInput> {
    if (UUID_PATTERN.test(target)) {
      const id = target.toLowerCase();
      return { OR: [{ clientId: id }, { siteId: id }] };
    }
    const [clients, sites, prefixed] = await Promise.all([
      this.prisma.client.findMany({
        where: { OR: [{ email: insensitive(target) }, { name: insensitive(target) }] },
        select: { id: true },
        take: TARGET_MATCH_LIMIT,
      }),
      this.prisma.site.findMany({
        where: { OR: [{ name: insensitive(target) }, { subdomain: insensitive(target) }] },
        select: { id: true },
        take: TARGET_MATCH_LIMIT,
      }),
      ID_PREFIX_PATTERN.test(target) ? this.idsByPrefix(target.toLowerCase()) : null,
    ]);
    return {
      OR: [
        { clientId: { in: [...clients.map((c) => c.id), ...(prefixed?.clientIds ?? [])] } },
        { siteId: { in: [...sites.map((s) => s.id), ...(prefixed?.siteIds ?? [])] } },
      ],
    };
  }

  /** Client and site ids in the log that start with `prefix` (only hex digits and hyphens). */
  private async idsByPrefix(prefix: string): Promise<{ clientIds: string[]; siteIds: string[] }> {
    const pattern = `${prefix}%`;
    const [clients, sites] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT DISTINCT client_id::text AS id FROM admin_action
        WHERE client_id::text LIKE ${pattern} LIMIT ${TARGET_MATCH_LIMIT}`,
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT DISTINCT site_id::text AS id FROM admin_action
        WHERE site_id::text LIKE ${pattern} LIMIT ${TARGET_MATCH_LIMIT}`,
    ]);
    return { clientIds: clients.map((r) => r.id), siteIds: sites.map((r) => r.id) };
  }

  /** Resolves each entry's client and site as they are now: null once purged. */
  private async toActionRows(rows: ActionWithAdmin[]): Promise<AdminActionRow[]> {
    const clientIds = [...new Set(rows.flatMap((row) => (row.clientId ? [row.clientId] : [])))];
    const siteIds = [...new Set(rows.flatMap((row) => (row.siteId ? [row.siteId] : [])))];
    const [clients, sites] = await Promise.all([
      clientIds.length
        ? this.prisma.client.findMany({
            where: { id: { in: clientIds } },
            select: { id: true, name: true, email: true },
          })
        : [],
      siteIds.length
        ? this.prisma.site.findMany({
            where: { id: { in: siteIds } },
            select: { id: true, name: true, subdomain: true },
          })
        : [],
    ]);
    const clientById = new Map(clients.map((c) => [c.id, { name: c.name, email: c.email }]));
    const siteById = new Map(sites.map((s) => [s.id, { name: s.name, subdomain: s.subdomain }]));
    return rows.map((row) => ({
      id: row.id,
      createdAt: iso(row.createdAt),
      action: row.action as AdminActionKind,
      admin: row.admin,
      clientId: row.clientId,
      client: row.clientId ? (clientById.get(row.clientId) ?? null) : null,
      siteId: row.siteId,
      site: row.siteId ? (siteById.get(row.siteId) ?? null) : null,
      details: (row.details as AdminActionDetails | null) ?? null,
    }));
  }

  /** The newest `site.unpublish` / `site.restore` entry of each site (the note under a row). */
  private async lastSiteActions(siteIds: string[]): Promise<Map<string, AdminLastSiteAction>> {
    if (siteIds.length === 0) return new Map();
    const rows = await this.prisma.adminAction.findMany({
      where: { siteId: { in: siteIds }, action: { in: ['site.unpublish', 'site.restore'] } },
      orderBy: [{ siteId: 'asc' }, { createdAt: 'desc' }],
      distinct: ['siteId'],
      select: { siteId: true, action: true, createdAt: true },
    });
    return new Map(
      rows.map((row) => [
        row.siteId!,
        {
          action: row.action as AdminLastSiteAction['action'],
          createdAt: iso(row.createdAt),
        },
      ]),
    );
  }

  private toClientSite(site: SiteForCard, extraDesigns?: ExtraDesignsSummary): AdminClientSite {
    const online = site.status === 'published' && !site.deletedAt && site.subdomain;
    return {
      id: site.id,
      name: site.name,
      pack: site.pack,
      status: site.status,
      subdomain: site.subdomain,
      publicUrl: online ? this.urls.publicUrl(site.subdomain) : null,
      createdAt: iso(site.createdAt),
      lastPublishedAt: isoOrNull(site.lastPublishedAt),
      domain: site.fullDomain,
      orderCount: site._count.orders,
      activeDesignNumber: site.activeDesign?.number ?? null,
      customDesignCount: site.customDesignCount,
      // The extra AI designs billed and to bill, read-only (step 47, decision `paid-design-admin`).
      billing: adminBillingOf(site.subscription, new Date(), extraDesigns),
      shopPayments: site.pack === 'ecommerce' ? shopPaymentsOf(site) : null,
      deletedAt: isoOrNull(site.deletedAt),
      purgeAt: purgeAtOf(site.deletedAt),
      restorable: site.deletedAt ? isRestorable(site.deletedAt) : false,
    };
  }
}
