import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CUSTOMER_FILTERS,
  CUSTOMER_MESSAGES,
  GUEST_KEY_PATTERN,
  MANAGE_CUSTOMER_ORDERS_LIMIT,
  MANAGE_PAGE_SIZE,
  centsToEuros,
  customersQuerySchema,
  type CustomerFilter,
  type CustomerKind,
  type CustomerSort,
  type ManageCustomerDetail,
  type ManageCustomerList,
  type ManageCustomerRow,
} from '@siteforge/shared';
import { UUID_PATTERN } from '../catalogue/catalogue.service';
import { orderRowSelect, toManageOrderRow } from '../catalogue/manage-orders.service';
import { parseBody } from '../catalogue/parse-body';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** One row of the `people` query below, as PostgreSQL returns it. */
interface PersonRow {
  kind: CustomerKind;
  id: string;
  name: string;
  email: string;
  phone: string;
  created_at: Date;
  order_count: number;
  spent_cents: bigint | number;
  last_order_at: Date | null;
  must_change_password: boolean;
}

/** Fixed SQL only: the sort comes from the validated `CUSTOMER_SORTS`. */
const ORDER_BY: Record<CustomerSort, Prisma.Sql> = {
  newest: Prisma.sql`created_at DESC, id ASC`,
  name: Prisma.sql`lower(name) ASC, created_at DESC, id ASC`,
  orders: Prisma.sql`order_count DESC, created_at DESC, id ASC`,
  spent: Prisma.sql`spent_cents DESC, created_at DESC, id ASC`,
};

/** `text` for `ILIKE '%…%'`, its own `\`, `%` and `_` escaped. */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * The search box of « Clients »: the name, the e-mail or the phone. The phone is compared digits
 * only, so « 0612 » finds « 06 12 34 56 78 ».
 */
function searchSql(q: string): Prisma.Sql {
  if (!q) return Prisma.sql`TRUE`;
  const pattern = likePattern(q);
  const digits = q.replace(/\D/g, '');
  const phone =
    digits.length >= 2
      ? Prisma.sql` OR regexp_replace(phone, '[^0-9]', '', 'g') LIKE ${`%${digits}%`}`
      : Prisma.empty;
  return Prisma.sql`(name ILIKE ${pattern} OR email ILIKE ${pattern}${phone})`;
}

function kindSql(filter: CustomerFilter): Prisma.Sql {
  return filter === 'all' ? Prisma.sql`TRUE` : Prisma.sql`kind = ${filter}`;
}

/**
 * Every customer of a site with their totals, computed in SQL: the accounts with the orders they
 * placed while logged in, and (decision `guest-customers`) one row per e-mail address of the orders
 * without a customer, named after the latest one. Cancelled orders count as orders but not in the
 * total spent.
 */
function peopleCte(siteId: string): Prisma.Sql {
  return Prisma.sql`
    WITH people AS (
      SELECT 'account' AS kind, c.id::text AS id, trim(c.first_name || ' ' || c.last_name) AS name,
        c.email, c.phone, c.created_at, c.must_change_password,
        count(o.id)::int AS order_count,
        coalesce(sum(o.total_cents) FILTER (WHERE o.status <> 'cancelled'), 0)::bigint AS spent_cents,
        max(o.created_at) AS last_order_at
      FROM client_boutique c
      LEFT JOIN commande o ON o.customer_id = c.id AND o.site_id = c.site_id
      WHERE c.site_id = ${siteId}::uuid
      GROUP BY c.id
      UNION ALL
      SELECT 'guest', md5(g.customer_email),
        (array_agg(g.customer_name ORDER BY g.created_at DESC))[1],
        g.customer_email,
        (array_agg(g.customer_phone ORDER BY g.created_at DESC))[1],
        min(g.created_at), FALSE,
        count(*)::int,
        coalesce(sum(g.total_cents) FILTER (WHERE g.status <> 'cancelled'), 0)::bigint,
        max(g.created_at)
      FROM commande g
      WHERE g.site_id = ${siteId}::uuid AND g.customer_id IS NULL
      GROUP BY g.customer_email
    )`;
}

function toRow(row: PersonRow): ManageCustomerRow {
  return {
    kind: row.kind,
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    createdAt: row.created_at.toISOString(),
    orderCount: row.order_count,
    totalSpent: centsToEuros(Number(row.spent_cents)),
    lastOrderAt: row.last_order_at?.toISOString() ?? null,
    mustChangePassword: row.must_change_password,
  };
}

/**
 * The « Clients » pages of the « Gérer » space (step 49, T098): the owner's list and a customer's
 * page, never a password hash. Every method takes a site whose ownership the caller already checked;
 * a customer of another site answers 404.
 */
@Injectable()
export class ManageCustomersService {
  constructor(private readonly prisma: PrismaService) {}

  /** `?q=&type=all|account|guest&sort=newest|name|orders|spent&page=`; 400 on a bad parameter. */
  async list(siteId: string, rawQuery: unknown): Promise<ManageCustomerList> {
    const query = parseBody(customersQuerySchema, rawQuery);
    const people = peopleCte(siteId);
    const search = searchSql(query.q);
    const [rows, grouped] = await Promise.all([
      this.prisma.$queryRaw<PersonRow[]>`
        ${people}
        SELECT * FROM people
        WHERE ${search} AND ${kindSql(query.type)}
        ORDER BY ${ORDER_BY[query.sort]}
        LIMIT ${MANAGE_PAGE_SIZE} OFFSET ${(query.page - 1) * MANAGE_PAGE_SIZE}`,
      this.prisma.$queryRaw<{ kind: CustomerKind; count: number }[]>`
        ${people}
        SELECT kind, count(*)::int AS count FROM people WHERE ${search} GROUP BY kind`,
    ]);
    const counts = Object.fromEntries(CUSTOMER_FILTERS.map((filter) => [filter, 0])) as Record<
      CustomerFilter,
      number
    >;
    for (const group of grouped) {
      counts[group.kind] = group.count;
      counts.all += group.count;
    }
    return {
      items: rows.map(toRow),
      total: counts[query.type],
      page: query.page,
      pageSize: MANAGE_PAGE_SIZE,
      counts,
    };
  }

  /** An account's page: details, saved address, totals and orders; 404 for another site's. */
  async account(siteId: string, customerId: string): Promise<ManageCustomerDetail> {
    const customer = UUID_PATTERN.test(customerId)
      ? await this.prisma.shopCustomer.findFirst({
          where: { id: customerId, siteId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            address: true,
            postalCode: true,
            city: true,
            mustChangePassword: true,
            createdAt: true,
          },
        })
      : null;
    if (!customer) throw new NotFoundException(CUSTOMER_MESSAGES.customerNotFound);
    const { address, postalCode, city } = customer;
    return {
      kind: 'account',
      id: customer.id,
      name: `${customer.firstName} ${customer.lastName}`.trim(),
      email: customer.email,
      phone: customer.phone,
      createdAt: customer.createdAt.toISOString(),
      mustChangePassword: customer.mustChangePassword,
      address:
        address !== null && postalCode !== null && city !== null
          ? { address, postalCode, city }
          : null,
      ...(await this.ordersOf({ siteId, customerId: customer.id })),
    };
  }

  /**
   * A « Client sans compte » page (decision `guest-customers`): the orders without a customer whose
   * e-mail has this key, named after the latest one, with its delivery address. 404 when none.
   */
  async guest(siteId: string, key: string): Promise<ManageCustomerDetail> {
    const found = GUEST_KEY_PATTERN.test(key)
      ? await this.prisma.$queryRaw<{ email: string }[]>`
          SELECT customer_email AS email FROM commande
          WHERE site_id = ${siteId}::uuid AND customer_id IS NULL AND md5(customer_email) = ${key}
          LIMIT 1`
      : [];
    if (found.length === 0) throw new NotFoundException(CUSTOMER_MESSAGES.customerNotFound);
    const where = { siteId, customerId: null, customerEmail: found[0].email };
    const [latest, first] = await Promise.all([
      this.prisma.order.findFirstOrThrow({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: {
          customerName: true,
          customerPhone: true,
          customerAddress: true,
          customerPostalCode: true,
          customerCity: true,
        },
      }),
      this.prisma.order.findFirstOrThrow({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { createdAt: true },
      }),
    ]);
    return {
      kind: 'guest',
      id: key,
      name: latest.customerName,
      email: found[0].email,
      phone: latest.customerPhone,
      createdAt: first.createdAt.toISOString(),
      mustChangePassword: false,
      address: {
        address: latest.customerAddress,
        postalCode: latest.customerPostalCode,
        city: latest.customerCity,
      },
      ...(await this.ordersOf(where)),
    };
  }

  /** The totals and the latest orders of one customer. */
  private async ordersOf(
    where: Prisma.OrderWhereInput,
  ): Promise<Pick<ManageCustomerDetail, 'orderCount' | 'totalSpent' | 'lastOrderAt' | 'orders'>> {
    const [orderCount, spent, orders] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.aggregate({
        where: { AND: [where, { status: { not: 'cancelled' } }] },
        _sum: { totalCents: true },
      }),
      this.prisma.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: MANAGE_CUSTOMER_ORDERS_LIMIT,
        select: orderRowSelect,
      }),
    ]);
    return {
      orderCount,
      totalSpent: centsToEuros(spent._sum.totalCents ?? 0),
      lastOrderAt: orders[0]?.createdAt.toISOString() ?? null,
      orders: orders.map(toManageOrderRow),
    };
  }
}
