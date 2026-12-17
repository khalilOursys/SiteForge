import {
  ADMIN_ACTION_LABELS,
  type AdminActionKind,
  type AdminActionRow,
  type BillingState,
  type OrderStatus,
  PAYMENT_STATUS_LABELS,
  type PaymentMethod,
  type PaymentStatus,
} from '@siteforge/shared';

/** French display helpers of the admin panel. */

const DAY_MS = 24 * 60 * 60 * 1000;

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const shortDateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const longDateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const headerDateFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** « 1 déc. » → « 1er déc. », as written in French. */
const firstOfMonth = (text: string) => text.replace(/^1(?=\s)/, '1er');

/** « 4 déc. 2026 ». */
export const formatDate = (iso: string) => firstOfMonth(dateFormat.format(new Date(iso)));
/** « 4 déc. ». */
export const formatShortDate = (iso: string) => firstOfMonth(shortDateFormat.format(new Date(iso)));
/** « 4 décembre 2026 ». */
export const formatLongDate = (iso: string) => firstOfMonth(longDateFormat.format(new Date(iso)));
/** « 10:42 ». */
export const formatTime = (iso: string) => timeFormat.format(new Date(iso));
/** « 4 déc. 2026, 08:40 ». */
export const formatDateTime = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;

/** « Jeudi 4 décembre 2026 », the overview's header. */
export function formatToday(now = new Date()): string {
  const text = headerDateFormat.format(now).replace(/ 1 /, ' 1er ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function dayDiff(iso: string, now = new Date()): number {
  const day = new Date(iso);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((start(now) - start(day)) / DAY_MS);
}

/** « aujourd'hui », « hier » or « 4 déc. ». */
export function formatDay(iso: string, now = new Date()): string {
  const diff = dayDiff(iso, now);
  if (diff === 0) return 'aujourd’hui';
  if (diff === 1) return 'hier';
  return formatShortDate(iso);
}

/** « 10:42 », « hier 17:58 » or « 3 déc. ». */
export function formatWhen(iso: string, now = new Date()): string {
  const diff = dayDiff(iso, now);
  if (diff === 0) return formatTime(iso);
  if (diff === 1) return `hier ${formatTime(iso)}`;
  return formatShortDate(iso);
}

/** Whole days until `iso` (0 on the day itself). */
export function daysUntil(iso: string, now = new Date()): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now.getTime()) / DAY_MS));
}

/** « Purge le 20 déc. ». */
export const purgeLabel = (purgeAt: string) => `Purge le ${formatShortDate(purgeAt)}`;

/** « CD » for « Claire Dupont », « C » for a single name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => w.charAt(0).toUpperCase()).join('') || '?';
}

/** « 3f1c…9a2e ». */
export const shortId = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;

/** « 1 site », « 3 sites », « Aucun site ». */
export function plural(count: number, one: string, many: string, none?: string): string {
  if (count === 0 && none) return none;
  return `${count} ${count > 1 ? many : one}`;
}

export const PACK_LABELS = { showcase: 'Vitrine', ecommerce: 'E-commerce' } as const;

export type BadgeTone = 'green' | 'slate' | 'rose' | 'amber' | 'blue';

/** Badge colors of the log, per action (design: « Badges »). */
export const ACTION_TONES: Record<AdminActionKind, BadgeTone> = {
  'admin.login': 'slate',
  'admin.password': 'slate',
  'client.view': 'slate',
  'client.export': 'blue',
  'client.restore': 'green',
  'site.unpublish': 'rose',
  'site.restore': 'green',
  'site.extend-trial': 'blue',
  'site.export': 'blue',
};

/** Badge colors of a site's subscription (step 45). */
export const BILLING_TONES: Record<BillingState, BadgeTone> = {
  none: 'slate',
  trial: 'blue',
  active: 'green',
  past_due: 'amber',
  canceled: 'amber',
  blocked: 'rose',
};

export const actionLabel = (action: AdminActionKind) => ADMIN_ACTION_LABELS[action] ?? action;

/** The target of a log entry: what it is and who, or « Client purgé » with the short id. */
export function actionTarget(entry: AdminActionRow): { main: string; note: string } {
  if (entry.siteId) {
    if (entry.site) {
      return {
        main: entry.site.subdomain ?? entry.site.name,
        note: entry.client ? `${entry.site.name} · ${entry.client.email}` : entry.site.name,
      };
    }
    if (!entry.client)
      return { main: 'Client purgé', note: `Identifiant ${shortId(entry.siteId)}` };
    return { main: 'Site purgé', note: entry.client.email };
  }
  if (entry.clientId) {
    if (entry.client) return { main: entry.client.email, note: entry.client.name };
    return { main: 'Client purgé', note: `Identifiant ${shortId(entry.clientId)}` };
  }
  return { main: entry.admin.email, note: '' };
}

/** The details column: the reason, the days added, the orders page read, the export's size. */
export function actionDetails(entry: AdminActionRow): string {
  const parts: string[] = [];
  const details = entry.details;
  if (details?.reason) parts.push(`Motif : ${details.reason}`);
  if (entry.action === 'site.extend-trial' && details?.days) {
    const until = details.trialEndsAt ? `, jusqu’au ${formatDateTime(details.trialEndsAt)}` : '';
    parts.unshift(`${plural(details.days, 'jour', 'jours')} de plus${until}`);
  }
  if (details?.part === 'orders') parts.push(`Commandes, page ${details.page ?? 1}`);
  if (entry.action === 'site.export' && details?.pack) {
    parts.unshift(
      details.pack === 'pack2'
        ? 'Boutique complète'
        : `Projet React, ${details.source === 'draft' ? 'brouillon' : 'version publiée'}`,
    );
  }
  if (entry.action === 'client.export' && typeof details?.sites === 'number') {
    parts.push(plural(details.sites, 'site exporté', 'sites exportés', 'Aucun site exporté'));
  }
  return parts.join(' · ') || '—';
}

/** An order's payment status's badge colour (step 28), in the admin panel and « Gérer ». */
export const PAYMENT_STATUS_TONES: Record<PaymentStatus, BadgeTone> = {
  unpaid: 'slate',
  pending: 'amber',
  paid: 'green',
  refunded: 'blue',
  failed: 'rose',
};

/** « Payée », « À régler (à la livraison ou au retrait) »… */
export function paymentSummary(order: {
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
}): string {
  const status = PAYMENT_STATUS_LABELS[order.paymentStatus];
  return order.paymentMethod === 'online' ? `${status} (en ligne)` : `${status} (en personne)`;
}

/** An order status's badge colour (step 49), in the admin panel and the « Gérer » space. */
export const ORDER_STATUS_TONES: Record<OrderStatus, BadgeTone> = {
  new: 'blue',
  confirmed: 'amber',
  shipped: 'slate',
  delivered: 'green',
  cancelled: 'rose',
};
