import { randomBytes, randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  CATALOGUE_LIMITS,
  CATALOGUE_MESSAGES,
  SHOP_PAYMENT_MESSAGES,
  checkoutSettingsOf,
  orderRequestSchema,
  vatOfLine,
  type OrderRequest,
  type PlacedShopOrder,
  type ShopOrder,
  type VatStatus,
} from '@siteforge/shared';
import { Prisma } from '../generated/prisma/client';
import { SiteEmailsService } from '../email/site-emails.service';
import { PrismaService } from '../prisma/prisma.service';
import { toShopOrder } from './catalogue.mappers';
import { CatalogueService } from './catalogue.service';
import { CHECKOUT_HOLD_MS, OrderPaymentsService } from './order-payments.service';
import { parseBody } from './parse-body';

/** The account export and a customer's « Mes commandes » return at most this many orders. */
export const ORDERS_LIST_LIMIT = 500;

export const ORDER_MESSAGES = {
  unavailable: 'Un article de votre panier n’est plus disponible. Actualisez la page et réessayez.',
  unavailableNamed: (name: string) =>
    `« ${name} » n’est plus disponible. Retirez-le de votre panier pour continuer.`,
  outOfStock: (name: string) =>
    `« ${name} » est en rupture de stock. Retirez-le de votre panier pour continuer.`,
  notEnoughStock: (name: string, stock: number) =>
    `Stock insuffisant pour « ${name} » : ${stock} disponible${stock > 1 ? 's' : ''}.`,
} as const;

/** Unambiguous characters (no 0/O, 1/I): 32 symbols, 5 bits each. */
const REFERENCE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** « CMD- » and 8 random characters (40 bits), unique per site (checked by the database). */
export function newOrderReference(): string {
  const bytes = randomBytes(8);
  let code = '';
  for (const byte of bytes) code += REFERENCE_ALPHABET[byte % 32];
  return `CMD-${code}`;
}

interface PricedLine {
  productId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  vatRateBp: number;
  /** 0 under the franchise. */
  vatCents: number;
}

/**
 * Orders of a Pack 2 shop (step 12); since step 28 paid in person or online (`OrderPaymentsService`). The visitor's cart stays in the browser
 * (decision `cart-storage`); the order only carries product ids and quantities, and the server
 * reads names, prices and stock from the database.
 */
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogue: CatalogueService,
    private readonly payments: OrderPaymentsService,
    private readonly emails: SiteEmailsService,
  ) {}

  /** A site's orders, newest first, for the account export (site ownership already checked). */
  async list(siteId: string): Promise<ShopOrder[]> {
    const orders = await this.prisma.order.findMany({
      where: { siteId },
      include: { items: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: ORDERS_LIST_LIMIT,
    });
    return orders.map(toShopOrder);
  }

  /**
   * `POST /api/public/sites/:id/orders`. 404 unknown site, not published (unless `viewerClientId`
   * owns it: the builder's preview) or not a shop; 400 invalid details or
   * cart; 409 when a product is gone, not on sale, or short of stock (every line's message).
   * In one transaction: prices recomputed from the database, stock decremented only where enough
   * is left (so two visitors can't both buy the last unit), order saved with status `new`.
   * A filled honeypot gets the same answer without anything being saved. `customerId` is the
   * logged-in shop customer (checked by the caller on this shop), null for a guest.
   */
  async place(
    siteId: string,
    body: unknown,
    viewerClientId: string | null,
    customerId: string | null = null,
  ): Promise<PlacedShopOrder> {
    const shop = await this.catalogue.findShop(siteId, viewerClientId);
    const input = parseBody(orderRequestSchema, body);
    const quantities = this.mergeLines(input.items);
    const vatStatus = shop.payment.vatStatus;

    if (input.website?.trim()) {
      const lines = await this.priceLines(this.prisma, shop.id, quantities, vatStatus);
      return { ...this.receipt(lines, input.customer, vatStatus), checkoutUrl: null };
    }

    // Step 28: only a method the shop offers right now (decision `shop-payment-modes`).
    const offered = checkoutSettingsOf(shop.payment);
    const online = input.paymentMethod === 'online';
    if (online ? !offered.online : !offered.inPerson) {
      throw new ConflictException([SHOP_PAYMENT_MESSAGES.methodUnavailable]);
    }
    if (online && !this.payments.canTakeOnline(shop)) {
      throw new ConflictException([SHOP_PAYMENT_MESSAGES.onlineUnavailable]);
    }

    for (let attempt = 1; ; attempt++) {
      try {
        const order = await this.prisma.$transaction(async (tx) => {
          const lines = await this.priceLines(tx, shop.id, quantities, vatStatus);
          for (const line of lines) {
            const { count } = await tx.product.updateMany({
              where: { id: line.productId, stock: { gte: line.quantity } },
              data: { stock: { decrement: line.quantity } },
            });
            // Another order took the stock between the read and this write.
            if (count === 0) throw new ConflictException([ORDER_MESSAGES.outOfStock(line.name)]);
          }
          return tx.order.create({
            data: {
              siteId: shop.id,
              // Only a session's customer (step 38, T080): never matched by e-mail afterwards.
              customerId,
              reference: newOrderReference(),
              customerName: input.customer.name,
              customerEmail: input.customer.email,
              customerPhone: input.customer.phone,
              customerAddress: input.customer.address,
              customerPostalCode: input.customer.postalCode,
              customerCity: input.customer.city,
              customerNotes: input.customer.notes,
              totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
              vatStatus,
              vatTotalCents: lines.reduce((sum, line) => sum + line.vatCents, 0),
              paymentMethod: input.paymentMethod,
              // Online: the stock is held while the Checkout session is open.
              ...(online
                ? {
                    paymentStatus: 'pending' as const,
                    paymentExpiresAt: new Date(Date.now() + CHECKOUT_HOLD_MS),
                  }
                : { paymentStatus: 'unpaid' as const }),
              items: {
                create: lines.map((line, position) => ({
                  productId: line.productId,
                  productName: line.name,
                  unitPriceCents: line.unitPriceCents,
                  quantity: line.quantity,
                  lineTotalCents: line.lineTotalCents,
                  vatRateBp: line.vatRateBp,
                  vatCents: line.vatCents,
                  position,
                })),
              },
            },
            include: { items: true },
          });
        });
        const checkoutUrl = online ? await this.payments.startCheckout(shop, order) : null;
        // In person: confirmed now (an online order's e-mails wait for its payment). Never throws.
        if (!online) await this.emails.orderPlaced(order.id);
        return { ...toShopOrder(order), checkoutUrl };
      } catch (error) {
        // A reference already used on this site (40 random bits: very rare): try a new one.
        const duplicate =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!duplicate || attempt >= 3) throw error;
        this.logger.warn(`Order reference collision on site ${shop.id}, retrying`);
      }
    }
  }

  /** One line per product: quantities of a product listed twice are added up. */
  private mergeLines(items: OrderRequest['items']): Map<string, number> {
    const quantities = new Map<string, number>();
    for (const item of items) {
      const id = item.productId.toLowerCase();
      quantities.set(id, (quantities.get(id) ?? 0) + item.quantity);
    }
    for (const quantity of quantities.values()) {
      if (quantity > CATALOGUE_LIMITS.orderQuantityMax) {
        throw new BadRequestException([CATALOGUE_MESSAGES.invalidQuantity]);
      }
    }
    return quantities;
  }

  /**
   * The order lines priced from the database, in cart order. A product must belong to the shop,
   * be on sale on the storefront (active, in a visible category whose parent, if any, is visible
   * too) and have enough stock; otherwise 409 with one message per problem.
   */
  private async priceLines(
    db: Prisma.TransactionClient,
    siteId: string,
    quantities: Map<string, number>,
    vatStatus: VatStatus,
  ): Promise<PricedLine[]> {
    const products = await db.product.findMany({
      where: { siteId, id: { in: [...quantities.keys()] } },
      include: { category: { include: { parent: true } } },
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    const problems: string[] = [];
    const lines: PricedLine[] = [];
    for (const [productId, quantity] of quantities) {
      const product = byId.get(productId);
      if (!product) {
        problems.push(ORDER_MESSAGES.unavailable);
        continue;
      }
      const { category } = product;
      const onSale =
        product.status === 'active' &&
        category.visible &&
        (category.parent === null || category.parent.visible);
      if (!onSale) problems.push(ORDER_MESSAGES.unavailableNamed(product.name));
      else if (product.stock <= 0) problems.push(ORDER_MESSAGES.outOfStock(product.name));
      else if (product.stock < quantity) {
        problems.push(ORDER_MESSAGES.notEnoughStock(product.name, product.stock));
      } else {
        const lineTotalCents = product.priceCents * quantity;
        lines.push({
          productId: product.id,
          name: product.name,
          unitPriceCents: product.priceCents,
          quantity,
          lineTotalCents,
          vatRateBp: product.vatRateBp,
          // VAT per line from the TTC amount (spec § 4.6); none under the franchise.
          vatCents: vatStatus === 'subject' ? vatOfLine(lineTotalCents, product.vatRateBp) : 0,
        });
      }
    }
    if (problems.length > 0) throw new ConflictException([...new Set(problems)]);
    return lines;
  }

  /** The honeypot's answer: looks like a saved order, but nothing was written. */
  private receipt(
    lines: PricedLine[],
    customer: OrderRequest['customer'],
    vatStatus: VatStatus,
  ): ShopOrder {
    return toShopOrder({
      id: randomUUID(),
      siteId: '',
      reference: newOrderReference(),
      status: 'new',
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      customerAddress: customer.address,
      customerPostalCode: customer.postalCode,
      customerCity: customer.city,
      customerNotes: customer.notes,
      customerId: null,
      totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
      paymentMethod: 'in_person',
      paymentStatus: 'unpaid',
      vatStatus,
      vatTotalCents: lines.reduce((sum, line) => sum + line.vatCents, 0),
      stripeCheckoutSessionId: null,
      stripePaymentIntentId: null,
      paymentExpiresAt: null,
      paidAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      items: lines.map((line, position) => ({
        id: '',
        orderId: '',
        productId: line.productId,
        productName: line.name,
        unitPriceCents: line.unitPriceCents,
        quantity: line.quantity,
        lineTotalCents: line.lineTotalCents,
        vatRateBp: line.vatRateBp,
        vatCents: line.vatCents,
        position,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    });
  }
}
