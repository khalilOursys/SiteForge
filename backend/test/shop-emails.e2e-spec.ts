import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CUSTOMER_MESSAGES,
  SHOP_PRIVACY_VERSION,
  VAT_FRANCHISE_MENTION,
  type PlacedShopOrder,
} from '@siteforge/shared';
import Stripe from 'stripe';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { CUSTOMER_COOKIE } from '../src/customers/customer-sessions.service';
import { EmailOutboxService } from '../src/email/email-outbox.service';
import { EMAIL_TRANSPORT } from '../src/email/email.transport';
import { PrismaService } from '../src/prisma/prisma.service';
import { ShopPaymentsGateway } from '../src/shop-payments/shop-payments.gateway';
import { TERMS } from './auth-fixtures';
import { FakeEmailTransport } from './fake-email-transport';
import { FakeShopGateway } from './fake-shop-gateway';

// Step 28, part C (T058): which e-mail goes when, through the outbox, with a fake transport in
// place of Brevo. An e-mail never breaks an order; each one goes once, whatever the replays.

const WEBHOOK_SECRET = 'whsec_e2e_shop_emails_secret';

describe('Shop e-mails (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let outbox: EmailOutboxService;
  const gateway = new FakeShopGateway();
  const transport = new FakeEmailTransport();
  const signer = new Stripe('sk_test_signer_only');
  const accounts: string[] = [];
  const eventIds: string[] = [];
  const previousSecret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  let cookie: string;
  let ownerEmail: string;
  let ip = 0;

  const http = () => request(app.getHttpServer());

  const customer = () => ({
    name: 'Camille Durand',
    email: `camille-${randomUUID().slice(0, 8)}@example.fr`,
    phone: '06 12 34 56 78',
    address: '12 rue des Lilas',
    postalCode: '69003',
    city: 'Lyon',
  });

  function webhook(type: string, object: Record<string, unknown>, account: string) {
    const id = `evt_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
    eventIds.push(id);
    const payload = JSON.stringify({
      id,
      object: 'event',
      type,
      account,
      api_version: '2026-11-18.endive',
      created: Math.floor(Date.now() / 1000),
      data: { object },
    });
    const signature = signer.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    return http()
      .post('/api/webhooks/shop-payments')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signature)
      .send(payload)
      .expect(200);
  }

  /** A published shop, its own Stripe account, one product at 10,55 € (stock 5). */
  async function shop(options: { vat?: 'subject'; online?: boolean; email?: string } = {}) {
    const res = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Épicerie Lumière', pack: 'ecommerce' })
      .expect(201);
    const siteId = res.body.id as string;
    const accountId = `acct_fake_${randomUUID().slice(0, 8)}`;
    await prisma.site.update({
      where: { id: siteId },
      data: {
        status: 'published',
        subdomain: `mail-${randomUUID().slice(0, 12)}`,
        email: options.email ?? 'bonjour@epicerie-lumiere.fr',
        phone: '04 78 00 00 00',
        stripeAccountId: accountId,
        stripeChargesEnabled: true,
        paymentOnlineEnabled: options.online ?? false,
        paymentInPersonMeans: ['cash', 'cheque'],
        vatStatus: options.vat ?? 'franchise',
      },
    });
    const category = await http()
      .post(`/api/sites/${siteId}/categories`)
      .set('Cookie', cookie)
      .send({ name: 'Épicerie' })
      .expect(201);
    const product = await http()
      .post(`/api/sites/${siteId}/products`)
      .set('Cookie', cookie)
      .send({ name: 'Confiture <maison>', categoryId: category.body.id, price: 10.55, stock: 5 })
      .expect(201);
    return { siteId, accountId, productId: product.body.id as string };
  }

  async function order(
    target: { siteId: string; productId: string },
    paymentMethod: 'in_person' | 'online' = 'in_person',
  ) {
    const buyer = customer();
    const placed = (
      await http()
        .post(`/api/public/sites/${target.siteId}/orders`)
        .set('X-Forwarded-For', `203.0.113.${++ip}`)
        .send({
          customer: buyer,
          items: [{ productId: target.productId, quantity: 2 }],
          paymentMethod,
        })
        .expect(201)
    ).body as PlacedShopOrder;
    await outbox.drain();
    return { ...placed, buyer };
  }

  /** The e-mails about one order (its reference is in every subject or body). */
  const about = (reference: string) =>
    transport.sent.filter((m) => m.subject.includes(reference) || m.text.includes(reference));

  beforeAll(async () => {
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET = WEBHOOK_SECRET;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ShopPaymentsGateway)
      .useValue(gateway)
      .overrideProvider(EMAIL_TRANSPORT)
      .useValue(transport)
      .compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    outbox = app.get(EmailOutboxService);
    ownerEmail = `emails-${randomUUID()}@siteforge.test`;
    accounts.push(ownerEmail);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Lina Marchand', email: ownerEmail, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    cookie = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  });

  afterAll(async () => {
    await outbox.drain();
    await prisma.shopPaymentEvent.deleteMany({ where: { id: { in: eventIds } } });
    await prisma.client.deleteMany({ where: { email: { in: accounts } } });
    await app.close();
    if (previousSecret === undefined) delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
    else process.env.STRIPE_CONNECT_WEBHOOK_SECRET = previousSecret;
  });

  it('confirms an order paid in person to the customer and tells the owner', async () => {
    const target = await shop();
    const placed = await order(target);
    const mails = about(placed.reference);
    expect(mails).toHaveLength(2);

    const [toCustomer] = transport.to(placed.buyer.email);
    expect(toCustomer).toMatchObject({
      from: { name: 'Épicerie Lumière' },
      to: { email: placed.buyer.email, name: 'Camille Durand' },
      replyTo: 'bonjour@epicerie-lumiere.fr',
      subject: `Votre commande ${placed.reference} chez Épicerie Lumière`,
      tag: 'order-confirmation',
    });
    expect(toCustomer.text).toContain('Confiture <maison> × 2');
    expect(toCustomer.text).toMatch(/Total : 21,10\s€/);
    expect(toCustomer.text).toContain(VAT_FRANCHISE_MENTION);
    expect(toCustomer.text).toContain('Espèces, Chèque');
    expect(toCustomer.text).toContain('04 78 00 00 00');
    // The product's name is escaped in the HTML.
    expect(toCustomer.html).toContain('Confiture &lt;maison&gt; × 2');
    expect(toCustomer.html).not.toContain('<maison>');

    const [toOwner] = transport.to(ownerEmail).filter((m) => m.subject.includes(placed.reference));
    expect(toOwner).toMatchObject({
      to: { email: ownerEmail, name: 'Lina Marchand' },
      replyTo: placed.buyer.email,
      tag: 'order-new',
    });
    expect(toOwner.subject).toMatch(
      new RegExp(`^Nouvelle commande ${placed.reference} \\(21,10\\s€\\)$`),
    );
    expect(toOwner.text).toContain(`/sites/${target.siteId}/gerer/commandes/${placed.id}`);
    expect(toOwner.text).toContain('12 rue des Lilas');

    // Sent rows keep no body; the key makes them once-only.
    const rows = await prisma.outgoingEmail.findMany({ where: { siteId: target.siteId } });
    expect(rows.map((r) => r.dedupeKey).sort()).toEqual(
      [`order-confirmation:${placed.id}`, `order-new:${placed.id}`].sort(),
    );
    for (const row of rows) {
      expect(row).toMatchObject({ status: 'sent', attempts: 1, textBody: '', htmlBody: '' });
      expect(row.providerId).toMatch(/^<fake-/);
    }
  });

  it('shows « TTC » and the VAT per rate for a shop subject to VAT', async () => {
    const placed = await order(await shop({ vat: 'subject' }));
    const [toCustomer] = transport.to(placed.buyer.email);
    expect(toCustomer.text).toMatch(/Total TTC : 21,10\s€/);
    expect(toCustomer.text).toMatch(/dont TVA 20 % : 3,52\s€/);
    expect(toCustomer.text).not.toContain(VAT_FRANCHISE_MENTION);
  });

  it('sends nothing for a pending online order, then « Paiement reçu » once it is paid', async () => {
    const target = await shop({ online: true });
    const placed = await order(target, 'online');
    expect(about(placed.reference)).toHaveLength(0);

    const row = await prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
    const session = {
      id: row.stripeCheckoutSessionId,
      object: 'checkout.session',
      mode: 'payment',
      status: 'complete',
      payment_status: 'paid',
      payment_intent: `pi_${placed.id.slice(0, 8)}`,
      metadata: {},
    };
    await webhook('checkout.session.completed', session, target.accountId);
    await webhook('checkout.session.completed', session, target.accountId); // another event id
    // The success page syncs it again.
    gateway.states.set(row.stripeCheckoutSessionId!, { status: 'complete', paid: true });
    await http()
      .get(`/api/public/sites/${target.siteId}/checkout/${row.stripeCheckoutSessionId}`)
      .expect(200);
    await outbox.drain();

    const mails = about(placed.reference);
    expect(mails.map((m) => m.tag).sort()).toEqual(['order-new', 'order-paid']);
    const paid = mails.find((m) => m.tag === 'order-paid')!;
    expect(paid.subject).toBe(`Paiement reçu : commande ${placed.reference}`);
    expect(paid.text).toContain('Votre commande chez Épicerie Lumière est confirmée.');
    const owner = mails.find((m) => m.tag === 'order-new')!;
    expect(owner.subject).toMatch(/^Nouvelle commande payée /);
    expect(owner.text).toContain('Payée en ligne par carte');

    // A full refund in the merchant's Stripe Dashboard.
    await webhook(
      'charge.refunded',
      { id: 'ch_1', object: 'charge', payment_intent: session.payment_intent, refunded: true },
      target.accountId,
    );
    await outbox.drain();
    const refund = transport.to(placed.buyer.email).filter((m) => m.tag === 'order-refunded');
    expect(refund).toHaveLength(1);
    expect(refund[0].subject).toBe(`Remboursement de votre commande ${placed.reference}`);
  });

  it('tells the customer when the owner cancels a confirmed order, not an unpaid online one', async () => {
    const target = await shop({ online: true });
    const inPerson = await order(target);
    await http()
      .patch(`/api/sites/${target.siteId}/orders/${inPerson.id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'cancelled', from: 'new' })
      .expect(200);
    await outbox.drain();
    const cancelled = transport.to(inPerson.buyer.email).filter((m) => m.tag === 'order-cancelled');
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].subject).toBe(`Votre commande ${inPerson.reference} a été annulée`);
    expect(cancelled[0].text).not.toContain('rembours');

    const online = await order(target, 'online');
    await http()
      .patch(`/api/sites/${target.siteId}/orders/${online.id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'cancelled', from: 'new' })
      .expect(200);
    await outbox.drain();
    expect(about(online.reference)).toHaveLength(0);
  });

  it('never breaks an order: a failed send is retried with a back-off, then given up', async () => {
    const target = await shop();
    transport.failNext = ['transient', 'permanent'];
    const placed = await order(target); // still 201
    const rows = await prisma.outgoingEmail.findMany({
      where: { siteId: target.siteId },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toHaveLength(2);
    const retried = rows.find((r) => r.status === 'pending')!;
    expect(retried).toMatchObject({ attempts: 1, lastError: 'scripted transient' });
    expect(retried.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 50_000);
    expect(retried.textBody).not.toBe('');
    expect(rows.find((r) => r.status === 'failed')).toMatchObject({
      attempts: 1,
      lastError: 'scripted permanent',
    });

    // Not due yet: nothing sent. Two minutes later the cron sends it.
    await outbox.deliverDue(new Date());
    expect(await prisma.outgoingEmail.findUnique({ where: { id: retried.id } })).toMatchObject({
      status: 'pending',
    });
    await outbox.deliverDue(new Date(Date.now() + 2 * 60_000));
    expect(await prisma.outgoingEmail.findUnique({ where: { id: retried.id } })).toMatchObject({
      status: 'sent',
      attempts: 2,
      textBody: '',
    });
    expect(about(placed.reference)).toHaveLength(1);
  });

  it('tells the owner about a contact form message, the visitor as reply-to', async () => {
    const target = await shop();
    const visitor = `visiteur-${randomUUID().slice(0, 8)}@example.fr`;
    await http()
      .post(`/api/public/sites/${target.siteId}/contact`)
      .set('X-Forwarded-For', `203.0.113.${++ip}`)
      .send({ name: 'Paul Martin', email: visitor, message: 'Livrez-vous à Villeurbanne ?' })
      .expect(201);
    await outbox.drain();
    const mail = transport.sent.find((m) => m.replyTo === visitor)!;
    expect(mail).toMatchObject({
      to: { email: ownerEmail },
      subject: 'Nouveau message de Paul Martin sur Épicerie Lumière',
      tag: 'contact-message',
    });
    expect(mail.text).toContain('Livrez-vous à Villeurbanne ?');
  });

  it('deletes rows older than the retention period', async () => {
    const target = await shop();
    await order(target);
    // Backdated rather than a future clock, which would purge the other test files' rows too.
    await prisma.outgoingEmail.updateMany({
      where: { siteId: target.siteId },
      data: { createdAt: new Date(Date.now() - 91 * 24 * 3_600_000) },
    });
    expect(await outbox.purgeOld()).toBeGreaterThanOrEqual(2);
    expect(await prisma.outgoingEmail.count({ where: { siteId: target.siteId } })).toBe(0);
  });
  describe('« Mot de passe oublié ? »', () => {
    const account = (siteId: string) => `/api/public/sites/${siteId}/account`;

    async function customerOf(siteId: string) {
      const email = `client-${randomUUID().slice(0, 8)}@example.fr`;
      const res = await http()
        .post(`${account(siteId)}/signup`)
        .set('X-Forwarded-For', `203.0.113.${++ip}`)
        .send({
          firstName: 'Camille',
          lastName: 'Durand',
          email,
          phone: '06 12 34 56 78',
          password: 'ancien-motdepasse',
          acceptPrivacy: true,
          privacyVersion: SHOP_PRIVACY_VERSION,
        })
        .expect(201);
      const header = res.headers['set-cookie'] as unknown as string[];
      const cookie = header.find((c) => c.startsWith(`${CUSTOMER_COOKIE}=`))!.split(';')[0];
      return { email, cookie };
    }

    async function askLink(siteId: string, email: string) {
      const res = await http()
        .post(`${account(siteId)}/password-reset`)
        .set('X-Forwarded-For', `203.0.113.${++ip}`)
        .send({ email })
        .expect(202);
      expect(res.body).toEqual({ message: CUSTOMER_MESSAGES.resetSent });
      await outbox.drain();
      const mails = transport.to(email.toLowerCase()).filter((m) => m.tag === 'password-reset');
      const last = mails.at(-1);
      const token = last ? /#reinitialiser=([A-Za-z0-9_-]{43})/.exec(last.text)?.[1] : undefined;
      return { mails, token };
    }

    const confirm = (siteId: string, token: string, password = 'nouveau-motdepasse') =>
      http()
        .post(`${account(siteId)}/password-reset/confirm`)
        .set('X-Forwarded-For', `203.0.113.${++ip}`)
        .send({ token, password });

    const login = (siteId: string, email: string, password: string) =>
      http()
        .post(`${account(siteId)}/login`)
        .set('X-Forwarded-For', `203.0.113.${++ip}`)
        .send({ email, password });

    it('e-mails a single-use link and answers the same for an unknown address', async () => {
      const target = await shop();
      const { email, cookie: session } = await customerOf(target.siteId);

      const unknown = await askLink(
        target.siteId,
        `inconnu-${randomUUID().slice(0, 6)}@example.fr`,
      );
      expect(unknown.mails).toHaveLength(0);

      const { mails, token } = await askLink(target.siteId, email.toUpperCase());
      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({
        from: { name: 'Épicerie Lumière' },
        subject: 'Nouveau mot de passe pour votre compte Épicerie Lumière',
      });
      expect(mails[0].text).toMatch(/^Bonjour Camille Durand,/);
      expect(mails[0].text).toMatch(
        /http:\/\/mail-[a-z0-9-]+\.localhost:3000\/connexion#reinitialiser=/,
      );
      expect(token).toBeDefined();
      // Only the hash is stored, and the sent e-mail's body is gone.
      const row = await prisma.shopCustomer.findFirstOrThrow({ where: { email } });
      expect(row.resetTokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.resetTokenHash).not.toContain(token!);
      const sent = await prisma.outgoingEmail.findFirstOrThrow({
        where: { siteId: target.siteId, kind: 'password-reset' },
      });
      expect(sent).toMatchObject({ status: 'sent', textBody: '', htmlBody: '' });

      // A malformed or unknown token, or a password too short.
      await confirm(target.siteId, 'abc').expect(400);
      await confirm(target.siteId, 'A'.repeat(43))
        .expect(400)
        .expect((r) => expect(r.body.message).toEqual([CUSTOMER_MESSAGES.resetInvalid]));
      await confirm(target.siteId, token!, 'court').expect(400);
      // Another shop's link doesn't work here.
      const other = await shop();
      await confirm(other.siteId, token!).expect(400);

      await confirm(target.siteId, token!).expect(204);
      await login(target.siteId, email, 'ancien-motdepasse').expect(401);
      await login(target.siteId, email, 'nouveau-motdepasse').expect(200);
      // Every earlier session ended; the link is used up.
      await http()
        .get(`${account(target.siteId)}/me`)
        .set('Cookie', session)
        .expect(401);
      await confirm(target.siteId, token!, 'troisieme-motdepasse').expect(400);
      expect(await prisma.shopCustomer.findFirstOrThrow({ where: { email } })).toMatchObject({
        resetTokenHash: null,
        resetExpiresAt: null,
        mustChangePassword: false,
      });
    });

    it('refuses an expired link and keeps only the newest one', async () => {
      const target = await shop();
      const { email } = await customerOf(target.siteId);
      const first = await askLink(target.siteId, email);
      const second = await askLink(target.siteId, email);
      expect(second.mails).toHaveLength(2);
      await confirm(target.siteId, first.token!).expect(400);

      await prisma.shopCustomer.updateMany({
        where: { email },
        data: { resetExpiresAt: new Date(Date.now() - 1000) },
      });
      await confirm(target.siteId, second.token!)
        .expect(400)
        .expect((r) => expect(r.body.message).toEqual([CUSTOMER_MESSAGES.resetInvalid]));
    });

    it('limits the requests per address', async () => {
      const target = await shop();
      const email = `limite-${randomUUID().slice(0, 8)}@example.fr`;
      const send = () =>
        http()
          .post(`${account(target.siteId)}/password-reset`)
          .set('X-Forwarded-For', '198.18.0.77')
          .send({ email });
      for (let i = 0; i < 3; i++) await send().expect(202);
      await send().expect(429);
    });
  });
});
