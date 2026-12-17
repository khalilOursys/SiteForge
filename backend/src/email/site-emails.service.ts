import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { builderUrlOf } from '../billing/builder-url';
import { inPersonMeansOf } from '../catalogue/shop-payment-config';
import { PrismaService } from '../prisma/prisma.service';
import { SitesUrlService } from '../sites/sites-url.service';
import { EmailOutboxService } from './email-outbox.service';
import {
  contactMessageEmail,
  merchantNewOrderEmail,
  orderCancelledEmail,
  orderConfirmationEmail,
  orderRefundedEmail,
  passwordResetEmail,
  paymentReceivedEmail,
  type ShopEmailOrder,
  type ShopEmailShop,
} from './shop-email-templates';

const ORDER_INCLUDE = {
  items: { orderBy: { position: 'asc' } },
  site: {
    select: {
      id: true,
      name: true,
      status: true,
      subdomain: true,
      email: true,
      phone: true,
      paymentInPersonMeans: true,
      client: { select: { email: true, name: true } },
    },
  },
} as const;

/**
 * Which e-mail goes when (step 28, T058, decision `email-provider`). Every method reads what it
 * needs, renders the French template and queues it in the outbox under a key that makes it
 * once-only. None of them throws: an order, a webhook or a sign-up never fails for an e-mail.
 *
 * - An order paid in person: the confirmation to the customer and « Nouvelle commande » to the
 *   owner, at once (`orderPlaced`).
 * - An online order: nothing while it is pending (it may never be paid); once paid, « Paiement
 *   reçu » to the customer and « Nouvelle commande payée » to the owner (`orderPaid`).
 * - Cancelled by the owner: to the customer, only when the order had been confirmed to them (in
 *   person, or paid online) (`orderCancelled`). A refund: to the customer (`orderRefunded`).
 * - A contact form message: to the owner, the visitor as reply-to (`contactMessage`).
 */
@Injectable()
export class SiteEmailsService {
  private readonly logger = new Logger(SiteEmailsService.name);
  private readonly builderUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: EmailOutboxService,
    private readonly urls: SitesUrlService,
    config: ConfigService,
  ) {
    this.builderUrl = builderUrlOf(config);
  }

  async orderPlaced(orderId: string): Promise<void> {
    await this.safely('order-placed', orderId, async () => {
      const loaded = await this.loadOrder(orderId);
      if (!loaded || loaded.order.paymentMethod !== 'in_person') return;
      const { shop, order, site } = loaded;
      await this.toCustomer(
        site.id,
        'order-confirmation',
        order,
        shop,
        orderConfirmationEmail(shop, order),
      );
      await this.toOwner(loaded, 'order-new');
    });
  }

  async orderPaid(orderId: string): Promise<void> {
    await this.safely('order-paid', orderId, async () => {
      const loaded = await this.loadOrder(orderId);
      if (!loaded || loaded.paymentStatus !== 'paid') return;
      const { shop, order, site } = loaded;
      await this.toCustomer(site.id, 'order-paid', order, shop, paymentReceivedEmail(shop, order));
      await this.toOwner(loaded, 'order-new');
    });
  }

  async orderCancelled(orderId: string): Promise<void> {
    await this.safely('order-cancelled', orderId, async () => {
      const loaded = await this.loadOrder(orderId);
      if (!loaded || !loaded.order.cancelled) return;
      const { shop, order, site, paymentStatus } = loaded;
      let payment: 'none' | 'paid' | 'refunded';
      if (order.paymentMethod === 'in_person') payment = 'none';
      else if (paymentStatus === 'paid' || paymentStatus === 'refunded') payment = paymentStatus;
      // An online order never paid was never confirmed to the customer.
      else return;
      await this.toCustomer(
        site.id,
        'order-cancelled',
        order,
        shop,
        orderCancelledEmail(shop, order, payment),
      );
    });
  }

  async orderRefunded(orderId: string): Promise<void> {
    await this.safely('order-refunded', orderId, async () => {
      const loaded = await this.loadOrder(orderId);
      if (!loaded || loaded.paymentStatus !== 'refunded') return;
      const { shop, order, site } = loaded;
      await this.toCustomer(
        site.id,
        'order-refunded',
        order,
        shop,
        orderRefundedEmail(shop, order),
      );
    });
  }

  async contactMessage(messageId: string): Promise<void> {
    await this.safely('contact-message', messageId, async () => {
      const message = await this.prisma.contactMessage.findUnique({
        where: { id: messageId },
        select: {
          id: true,
          name: true,
          email: true,
          message: true,
          createdAt: true,
          site: {
            select: { id: true, name: true, client: { select: { email: true, name: true } } },
          },
        },
      });
      if (!message) return;
      await this.outbox.enqueue({
        siteId: message.site.id,
        kind: 'contact-message',
        dedupeKey: `contact-message:${message.id}`,
        to: { email: message.site.client.email, name: message.site.client.name },
        fromName: message.site.name,
        replyTo: message.email,
        email: contactMessageEmail(message.site, message),
      });
    });
  }

  /** The reset link (`resetUrl` holds the raw token); `requestId` keeps each request apart. */
  async passwordReset(input: {
    siteId: string;
    shopName: string;
    shopUrl: string | null;
    customer: { id: string; email: string; name: string };
    resetUrl: string;
    validMinutes: number;
    requestId: string;
  }): Promise<void> {
    await this.safely('password-reset', input.customer.id, async () => {
      await this.outbox.enqueue({
        siteId: input.siteId,
        kind: 'password-reset',
        dedupeKey: `password-reset:${input.customer.id}:${input.requestId}`,
        to: { email: input.customer.email, name: input.customer.name },
        fromName: input.shopName,
        email: passwordResetEmail(
          { name: input.shopName, url: input.shopUrl },
          input.customer.name,
          input.resetUrl,
          input.validMinutes,
        ),
      });
    });
  }

  private async toCustomer(
    siteId: string,
    kind: string,
    order: ShopEmailOrder,
    shop: ShopEmailShop,
    email: ReturnType<typeof orderConfirmationEmail>,
  ): Promise<void> {
    await this.outbox.enqueue({
      siteId,
      kind,
      dedupeKey: `${kind}:${order.id}`,
      to: { email: order.customerEmail, name: order.customerName },
      fromName: shop.name,
      // The customer's reply reaches the shop, never SiteForge.
      replyTo: shop.email,
      email,
    });
  }

  /** « Nouvelle commande » to the site's owner (their account e-mail), the customer as reply-to. */
  private async toOwner(
    loaded: NonNullable<Awaited<ReturnType<SiteEmailsService['loadOrder']>>>,
    kind: string,
  ): Promise<void> {
    const { site, shop, order } = loaded;
    await this.outbox.enqueue({
      siteId: site.id,
      kind,
      dedupeKey: `${kind}:${order.id}`,
      to: { email: site.client.email, name: site.client.name },
      fromName: shop.name,
      replyTo: order.customerEmail,
      email: merchantNewOrderEmail(
        shop,
        order,
        `${this.builderUrl}/sites/${site.id}/gerer/commandes/${order.id}`,
      ),
    });
  }

  private async loadOrder(orderId: string) {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_INCLUDE,
    });
    if (!row) return null;
    const site = row.site;
    const shop: ShopEmailShop = {
      name: site.name,
      url: site.status === 'published' ? this.urls.publicUrl(site.subdomain) : null,
      email: site.email,
      phone: site.phone,
      inPersonMeans: inPersonMeansOf(site.paymentInPersonMeans),
    };
    const order: ShopEmailOrder = {
      id: row.id,
      reference: row.reference,
      createdAt: row.createdAt,
      customerName: row.customerName,
      customerEmail: row.customerEmail,
      customerPhone: row.customerPhone,
      customerAddress: row.customerAddress,
      customerPostalCode: row.customerPostalCode,
      customerCity: row.customerCity,
      customerNotes: row.customerNotes,
      totalCents: row.totalCents,
      vatStatus: row.vatStatus,
      paymentMethod: row.paymentMethod,
      paidAt: row.paidAt,
      cancelled: row.status === 'cancelled',
      items: row.items.map((item) => ({
        name: item.productName,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        lineTotalCents: item.lineTotalCents,
        vatRateBp: item.vatRateBp,
      })),
    };
    return { site, shop, order, paymentStatus: row.paymentStatus };
  }

  private async safely(what: string, id: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      this.logger.error(
        `E-mail ${what} for ${id} not queued: ${error instanceof Error ? error.constructor.name : typeof error}`,
      );
    }
  }
}
