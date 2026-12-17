import {
  IN_PERSON_MEAN_LABELS,
  PAYMENT_METHOD_LABELS,
  VAT_FRANCHISE_MENTION,
  centsToEuros,
  formatEuros,
  inPersonMeansFor,
  vatBreakdown,
  vatShareLabel,
  type InPersonMean,
  type PaymentMethod,
  type VatStatus,
} from '@siteforge/shared';
import { renderEmail, type EmailBlock, type RenderedEmail } from './email-layout';

/**
 * The French e-mails of a Pack 2 shop and of a site's contact form (step 28, T058). Pure
 * functions of the data `ShopEmailsService` reads, so the wording is tested without a database.
 */

export interface ShopEmailShop {
  name: string;
  /** The published site's address, null when it isn't online. */
  url: string | null;
  /** The shop's public contact details (Step 2), shown to the customer. */
  email: string | null;
  phone: string | null;
  inPersonMeans: InPersonMean[];
}

export interface ShopEmailOrder {
  id: string;
  reference: string;
  createdAt: Date;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  customerPostalCode: string;
  customerCity: string;
  customerNotes: string | null;
  totalCents: number;
  vatStatus: VatStatus;
  paymentMethod: PaymentMethod;
  paidAt: Date | null;
  /** The owner already cancelled it (a payment that came after it expired, for instance). */
  cancelled: boolean;
  items: {
    name: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
    vatRateBp: number;
  }[];
}

const euros = (cents: number) => formatEuros(centsToEuros(cents));

const DATE_FORMAT = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});

/** « Bonjour Marie Dupont, » */
const hello = (name: string) => ({ kind: 'p', text: `Bonjour ${name.trim()},` }) as const;

/** The lines, the total and the VAT, or the franchise mention (decision `shop-vat-display`). */
function summaryBlocks(order: ShopEmailOrder): EmailBlock[] {
  const rows: { label: string; value: string; strong?: boolean }[] = order.items.map((item) => ({
    label: `${item.name} × ${item.quantity}`,
    value: euros(item.lineTotalCents),
  }));
  const subject = order.vatStatus === 'subject';
  rows.push({
    label: subject ? 'Total TTC' : 'Total',
    value: euros(order.totalCents),
    strong: true,
  });
  if (subject) {
    for (const share of vatBreakdown(order.items)) {
      rows.push({ label: vatShareLabel(share.rateBp), value: euros(share.vatCents) });
    }
  }
  const blocks: EmailBlock[] = [
    { kind: 'h', text: `Commande ${order.reference}` },
    { kind: 'rows', rows },
  ];
  if (!subject) blocks.push({ kind: 'small', text: VAT_FRANCHISE_MENTION });
  return blocks;
}

function deliveryBlocks(order: ShopEmailOrder): EmailBlock[] {
  return [
    { kind: 'h', text: 'Coordonnées' },
    {
      kind: 'p',
      text: [
        order.customerName,
        order.customerAddress,
        `${order.customerPostalCode} ${order.customerCity}`,
        order.customerPhone,
        order.customerEmail,
      ].join('\n'),
    },
    ...(order.customerNotes?.trim()
      ? [{ kind: 'p', text: `Remarques : ${order.customerNotes.trim()}` } as const]
      : []),
  ];
}

/** « Espèces, Carte bancaire » (no cash above the legal cap), or « à convenir avec la boutique ». */
function inPersonMeansText(shop: ShopEmailShop, totalCents: number): string {
  const means = inPersonMeansFor(shop.inPersonMeans, totalCents);
  return means.length > 0
    ? means.map((mean) => IN_PERSON_MEAN_LABELS[mean]).join(', ')
    : 'à convenir avec la boutique';
}

/** How the customer reaches the shop: its e-mail (also the reply address) and phone. */
function shopContactBlock(shop: ShopEmailShop): EmailBlock {
  const ways = [
    shop.email ? `par e-mail à ${shop.email}` : null,
    shop.phone ? `par téléphone au ${shop.phone}` : null,
  ].filter((way): way is string => way !== null);
  return {
    kind: 'p',
    text:
      ways.length > 0
        ? `Une question ? Contactez ${shop.name} ${ways.join(' ou ')}.`
        : `Une question ? Contactez ${shop.name} depuis son site.`,
  };
}

function footer(shop: ShopEmailShop): EmailBlock {
  return {
    kind: 'small',
    text: `Cet e-mail vous est envoyé par ${shop.name}${shop.url ? ` (${shop.url})` : ''} à la suite de votre commande, par l’intermédiaire de SiteForge.`,
  };
}

/** To the customer, at once for an order paid in person (online orders wait for the payment). */
export function orderConfirmationEmail(shop: ShopEmailShop, order: ShopEmailOrder): RenderedEmail {
  return renderEmail(`Votre commande ${order.reference} chez ${shop.name}`, [
    hello(order.customerName),
    {
      kind: 'p',
      text: `Merci pour votre commande chez ${shop.name}. Nous l’avons bien reçue le ${DATE_FORMAT.format(order.createdAt)}.`,
    },
    ...summaryBlocks(order),
    { kind: 'h', text: 'Paiement' },
    {
      kind: 'p',
      text: `${PAYMENT_METHOD_LABELS.in_person} : ${inPersonMeansText(shop, order.totalCents)}. La boutique vous contactera pour convenir de la livraison ou du retrait.`,
    },
    ...deliveryBlocks(order),
    shopContactBlock(shop),
    ...(shop.url
      ? [{ kind: 'button', label: 'Retourner sur la boutique', url: shop.url } as const]
      : []),
    footer(shop),
  ]);
}

/** To the customer, when Stripe confirms an online payment. */
export function paymentReceivedEmail(shop: ShopEmailShop, order: ShopEmailOrder): RenderedEmail {
  const intro: EmailBlock[] = order.cancelled
    ? [
        {
          kind: 'p',
          text: `Nous avons bien reçu votre paiement de ${euros(order.totalCents)} pour la commande ${order.reference}.`,
        },
        {
          kind: 'note',
          text: `Cette commande avait été annulée avant l’arrivée du paiement. ${shop.name} va vous rembourser ; contactez la boutique si vous souhaitez tout de même ces articles.`,
        },
      ]
    : [
        {
          kind: 'p',
          text: `Nous avons bien reçu votre paiement de ${euros(order.totalCents)}. Votre commande chez ${shop.name} est confirmée.`,
        },
      ];
  return renderEmail(`Paiement reçu : commande ${order.reference}`, [
    hello(order.customerName),
    ...intro,
    ...summaryBlocks(order),
    { kind: 'h', text: 'Paiement' },
    {
      kind: 'p',
      text: `${PAYMENT_METHOD_LABELS.online} : payé le ${DATE_FORMAT.format(order.paidAt ?? new Date())}.`,
    },
    ...deliveryBlocks(order),
    shopContactBlock(shop),
    ...(shop.url
      ? [{ kind: 'button', label: 'Retourner sur la boutique', url: shop.url } as const]
      : []),
    footer(shop),
  ]);
}

/** To the merchant: a new order to prepare (in person at once, online once paid). */
export function merchantNewOrderEmail(
  shop: ShopEmailShop,
  order: ShopEmailOrder,
  manageUrl: string,
): RenderedEmail {
  const online = order.paymentMethod === 'online';
  const payment = online
    ? `Payée en ligne par carte (${euros(order.totalCents)}), sur votre compte Stripe.`
    : `À régler à la livraison ou au retrait : ${inPersonMeansText(shop, order.totalCents)}.`;
  return renderEmail(
    `${online ? 'Nouvelle commande payée' : 'Nouvelle commande'} ${order.reference} (${euros(order.totalCents)})`,
    [
      { kind: 'p', text: 'Bonjour,' },
      {
        kind: 'p',
        text: `${shop.name} a reçu une nouvelle commande de ${order.customerName}.`,
      },
      ...(online && order.cancelled
        ? [
            {
              kind: 'note',
              text: 'Le paiement est arrivé après l’annulation de cette commande : remboursez-le depuis votre tableau de bord Stripe, ou rouvrez la commande avec le client.',
            } as const,
          ]
        : []),
      ...summaryBlocks(order),
      { kind: 'h', text: 'Paiement' },
      { kind: 'p', text: payment },
      ...deliveryBlocks(order),
      { kind: 'button', label: 'Voir la commande', url: manageUrl },
      {
        kind: 'small',
        text: 'Vous recevez cet e-mail parce que vous gérez cette boutique sur SiteForge. Répondre à cet e-mail écrit au client.',
      },
    ],
  );
}

/**
 * To the customer, when the owner cancels a confirmed order in « Gérer ». `paidOnline`: the
 * payment went through, so the shop refunds it (in its Stripe Dashboard, decision `shop-refunds`).
 */
export function orderCancelledEmail(
  shop: ShopEmailShop,
  order: ShopEmailOrder,
  payment: 'none' | 'paid' | 'refunded',
): RenderedEmail {
  const money: EmailBlock[] =
    payment === 'paid'
      ? [
          {
            kind: 'p',
            text: `Votre paiement de ${euros(order.totalCents)} vous sera remboursé par ${shop.name} sur la carte utilisée. Un e-mail vous le confirmera.`,
          },
        ]
      : payment === 'refunded'
        ? [{ kind: 'p', text: `Votre paiement de ${euros(order.totalCents)} a été remboursé.` }]
        : [];
  return renderEmail(`Votre commande ${order.reference} a été annulée`, [
    hello(order.customerName),
    { kind: 'p', text: `${shop.name} a annulé votre commande ${order.reference}.` },
    ...money,
    ...summaryBlocks(order),
    shopContactBlock(shop),
    footer(shop),
  ]);
}

/** To the customer, when the full payment was refunded (`charge.refunded`). */
export function orderRefundedEmail(shop: ShopEmailShop, order: ShopEmailOrder): RenderedEmail {
  return renderEmail(`Remboursement de votre commande ${order.reference}`, [
    hello(order.customerName),
    {
      kind: 'p',
      text: `${shop.name} vous a remboursé ${euros(order.totalCents)} pour la commande ${order.reference}. Selon votre banque, le montant apparaît sur votre compte sous 5 à 10 jours.`,
    },
    ...summaryBlocks(order),
    shopContactBlock(shop),
    footer(shop),
  ]);
}

/** To a shop customer who asked for a new password (« Mot de passe oublié ? »). */
export function passwordResetEmail(
  shop: { name: string; url: string | null },
  customerName: string,
  resetUrl: string,
  validMinutes: number,
): RenderedEmail {
  return renderEmail(`Nouveau mot de passe pour votre compte ${shop.name}`, [
    hello(customerName),
    {
      kind: 'p',
      text: `Vous avez demandé à choisir un nouveau mot de passe pour votre compte client sur ${shop.name}. Ce lien est valable ${validMinutes} minutes et ne sert qu’une fois :`,
    },
    { kind: 'button', label: 'Choisir un nouveau mot de passe', url: resetUrl },
    {
      kind: 'p',
      text: 'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe actuel reste valable.',
    },
    {
      kind: 'small',
      text: `Cet e-mail vous est envoyé par ${shop.name}${shop.url ? ` (${shop.url})` : ''} par l’intermédiaire de SiteForge.`,
    },
  ]);
}

/** To the site's owner: a visitor wrote through the contact form (decision `contact-form-action`). */
export function contactMessageEmail(
  site: { name: string },
  message: { name: string; email: string; message: string; createdAt: Date },
): RenderedEmail {
  return renderEmail(`Nouveau message de ${message.name} sur ${site.name}`, [
    { kind: 'p', text: 'Bonjour,' },
    {
      kind: 'p',
      text: `${message.name} (${message.email}) vous a écrit depuis le formulaire de contact de ${site.name}, le ${DATE_FORMAT.format(message.createdAt)} :`,
    },
    { kind: 'note', text: message.message },
    { kind: 'p', text: 'Répondez directement à cet e-mail pour lui écrire.' },
    {
      kind: 'small',
      text: 'Vous recevez cet e-mail parce que vous gérez ce site sur SiteForge.',
    },
  ]);
}
