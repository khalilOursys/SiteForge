import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MANAGE_MESSAGES,
  MANAGE_OVERVIEW_DAYS,
  MANAGE_OVERVIEW_RECENT_ORDERS,
  MANAGE_PAGE_SIZE,
  ORDER_FILTERS,
  ORDER_STATUSES,
  ORDER_STATUSES_TO_HANDLE,
  canChangeOrderStatus,
  centsToEuros,
  orderStatusChangeSchema,
  ordersQuerySchema,
  type ManageOrderDetail,
  type ManageOrderList,
  type ManageOrderRow,
  type ManageOverview,
  type OrderFilter,
  type OrderSort,
  type OrderStatus,
} from '@siteforge/shared';
import { createHash } from 'node:crypto';
import { SiteEmailsService } from '../email/site-emails.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toShopOrder } from './catalogue.mappers';
import { OrderPaymentsService } from './order-payments.service';
import { UUID_PATTERN } from './catalogue.service';
import { parseBody } from './parse-body';

const DAY_MS = 24 * 60 * 60 * 1000;

export const orderRowSelect = {
  id: true,
  reference: true,
  status: true,
  createdAt: true,
  customerName: true,
  customerEmail: true,
  customerId: true,
  totalCents: true,
  paymentMethod: true,
  paymentStatus: true,
  items: { select: { quantity: true } },
} satisfies Prisma.OrderSelect;

type RowSource = Prisma.OrderGetPayload<{ select: typeof orderRowSelect }>;

export function toManageOrderRow(row: RowSource): ManageOrderRow {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    customerId: row.customerId,
    itemCount: row.items.reduce((sum, item) => sum + item.quantity, 0),
    total: centsToEuros(row.totalCents),
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
  };
}

const ORDER_BY: Record<OrderSort, Prisma.OrderOrderByWithRelationInput[]> = {
  newest: [{ createdAt: 'desc' }, { id: 'asc' }],
  oldest: [{ createdAt: 'asc' }, { id: 'asc' }],
  'total-desc': [{ totalCents: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
  'total-asc': [{ totalCents: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
};

function statusWhere(filter: OrderFilter): Prisma.OrderWhereInput {
  if (filter === 'all') return {};
  if (filter === 'to-handle') return { status: { in: [...ORDER_STATUSES_TO_HANDLE] } };
  return { status: filter };
}

/** The search box of « Commandes »: the reference, the customer's name or e-mail. */
function searchWhere(q: string): Prisma.OrderWhereInput {
  if (!q) return {};
  return {
    OR: [
      { reference: { contains: q, mode: 'insensitive' } },
      { customerName: { contains: q, mode: 'insensitive' } },
      { customerEmail: { contains: q, mode: 'insensitive' } },
    ],
  };
}

/**
 * The key of a « Client sans compte » page (decision `guest-customers`): the MD5 of the order's
 * lowercased e-mail, the same as PostgreSQL's `md5(customer_email)` in `ManageCustomersService`.
 * Not a secret, only a short opaque id that keeps the e-mail out of the URL.
 */
export function guestKeyOf(email: string): string {
  return createHash('md5').update(email, 'utf8').digest('hex');
}

/** Same detail as the order page, from a row with its items and history. */
type DetailSource = Prisma.OrderGetPayload<{ include: { items: true; statusChanges: true } }>;

export function toManageOrderDetail(row: DetailSource): ManageOrderDetail {
  return {
    ...toShopOrder(row),
    customerId: row.customerId,
    guestKey: row.customerId === null ? guestKeyOf(row.customerEmail) : null,
    updatedAt: row.updatedAt.toISOString(),
    history: [...row.statusChanges]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((change) => ({
        from: change.fromStatus,
        to: change.toStatus,
        at: change.createdAt.toISOString(),
      })),
  };
}

/**
 * The orders of the « Gérer » space (step 49, T054): the owner's list, an order's page, its status
 * changes (decision `order-statuses`, stock put back on cancel per `cancel-restock`) and the
 * overview. Every method takes a site whose ownership the caller already checked.
 */
@Injectable()
export class ManageOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: OrderPaymentsService,
    private readonly emails: SiteEmailsService,
  ) {}

  /** `?q=&status=&sort=&page=`; 400 with a French message on a bad parameter. */
  async list(siteId: string, rawQuery: unknown): Promise<ManageOrderList> {
    const query = parseBody(ordersQuerySchema, rawQuery);
    const base: Prisma.OrderWhereInput = { siteId, ...searchWhere(query.q) };
    const where: Prisma.OrderWhereInput = { AND: [base, statusWhere(query.status)] };
    const [rows, total, grouped] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: ORDER_BY[query.sort],
        skip: (query.page - 1) * MANAGE_PAGE_SIZE,
        take: MANAGE_PAGE_SIZE,
        select: orderRowSelect,
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
    ]);
    const perStatus = new Map(grouped.map((group) => [group.status, group._count._all]));
    const counts = Object.fromEntries(ORDER_FILTERS.map((filter) => [filter, 0])) as Record<
      OrderFilter,
      number
    >;
    for (const status of ORDER_STATUSES) {
      const count = perStatus.get(status) ?? 0;
      counts[status] = count;
      counts.all += count;
      if (ORDER_STATUSES_TO_HANDLE.includes(status)) counts['to-handle'] += count;
    }
    return {
      items: rows.map(toManageOrderRow),
      total,
      page: query.page,
      pageSize: MANAGE_PAGE_SIZE,
      counts,
    };
  }

  /** 404 « Commande introuvable. » when the order isn't one of this site's. */
  async detail(siteId: string, orderId: string): Promise<ManageOrderDetail> {
    if (!UUID_PATTERN.test(orderId)) throw new NotFoundException(MANAGE_MESSAGES.orderNotFound);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, siteId },
      include: { items: true, statusChanges: true },
    });
    if (!order) throw new NotFoundException(MANAGE_MESSAGES.orderNotFound);
    return toManageOrderDetail(order);
  }

  /**
   * `{ status, from }`: 400 for a change the workflow doesn't allow, 409 when the order is no longer
   * in `from` (changed in another tab). In one transaction: the status, its history line and, for
   * « annulée », each line's quantity back on its product's stock (a deleted product is skipped).
   */
  async changeStatus(siteId: string, orderId: string, body: unknown): Promise<ManageOrderDetail> {
    if (!UUID_PATTERN.test(orderId)) throw new NotFoundException(MANAGE_MESSAGES.orderNotFound);
    const { status: to, from } = parseBody(orderStatusChangeSchema, body);
    if (!canChangeOrderStatus(from, to)) {
      throw new BadRequestException([MANAGE_MESSAGES.invalidTransition(from, to)]);
    }
    const detail = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, siteId },
        include: { items: true },
      });
      if (!order) throw new NotFoundException(MANAGE_MESSAGES.orderNotFound);
      // Only from the status the owner saw: two tabs can't both cancel (and restock) one order.
      const { count } = await tx.order.updateMany({
        where: { id: order.id, status: from },
        data: { status: to },
      });
      if (count === 0) throw new ConflictException([MANAGE_MESSAGES.statusChanged]);
      await tx.orderStatusChange.create({
        data: { orderId: order.id, fromStatus: from, toStatus: to },
      });
      if (to === 'cancelled') await this.restock(tx, siteId, order.items);
      const updated = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true, statusChanges: true },
      });
      return toManageOrderDetail(updated);
    });
    if (to !== 'cancelled') return detail;
    // An online order still waiting for its payment: its Checkout session can't be paid any more.
    // Never confirmed to the customer, so no cancellation e-mail (a payment that slips in
    // meanwhile sends « Paiement reçu » with the cancellation note instead).
    if (detail.paymentMethod === 'online' && detail.paymentStatus === 'pending') {
      await this.payments.afterOwnerCancel(detail.id);
      return this.detail(siteId, detail.id);
    }
    await this.emails.orderCancelled(detail.id);
    return detail;
  }

  /** Decision `cancel-restock`: the ordered quantities go back on the products still in the shop. */
  private async restock(
    tx: Prisma.TransactionClient,
    siteId: string,
    items: { productId: string | null; quantity: number }[],
  ): Promise<void> {
    for (const item of items) {
      if (!item.productId) continue;
      await tx.product.updateMany({
        where: { id: item.productId, siteId },
        data: { stock: { increment: item.quantity } },
      });
    }
  }

  /** « Vue d'ensemble ». */
  async overview(siteId: string, now = new Date()): Promise<ManageOverview> {
    const since = new Date(now.getTime() - MANAGE_OVERVIEW_DAYS * DAY_MS);
    const recentWhere = { siteId, createdAt: { gte: since } } satisfies Prisma.OrderWhereInput;
    const [
      grouped,
      orders30,
      revenue30,
      newCustomers,
      customerCount,
      products,
      categories,
      recent,
    ] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], where: { siteId }, _count: { _all: true } }),
      this.prisma.order.count({ where: recentWhere }),
      this.prisma.order.aggregate({
        where: { ...recentWhere, status: { not: 'cancelled' } },
        _sum: { totalCents: true },
      }),
      this.prisma.shopCustomer.count({ where: { siteId, createdAt: { gte: since } } }),
      this.prisma.shopCustomer.count({ where: { siteId } }),
      this.prisma.product.count({ where: { siteId } }),
      this.prisma.category.count({ where: { siteId } }),
      this.prisma.order.findMany({
        where: { siteId },
        orderBy: ORDER_BY.newest,
        take: MANAGE_OVERVIEW_RECENT_ORDERS,
        select: orderRowSelect,
      }),
    ]);
    const statusCounts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<
      OrderStatus,
      number
    >;
    for (const group of grouped) statusCounts[group.status] = group._count._all;
    return {
      statusCounts,
      last30Days: {
        orders: orders30,
        revenue: centsToEuros(revenue30._sum.totalCents ?? 0),
        newCustomers,
      },
      customerCount,
      productCount: products,
      categoryCount: categories,
      recentOrders: recent.map(toManageOrderRow),
    };
  }
}
