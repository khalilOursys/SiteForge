// Social links of a business (step 38, T082, decision `lina-reassurance-socials`): Facebook,
// Instagram, TikTok and LinkedIn as `https:` addresses on the network's own domain, and WhatsApp as
// a French mobile number turned into a `wa.me` link. Entered in the builder's business info (wizard
// step 4), shown by the generated sites as round buttons in the footer and a card on the contact
// page. The API and the form share these rules and their French messages. No zod: the site
// renderer imports it too.

/** The networks given as a profile address. */
export const SOCIAL_NETWORKS = ['facebook', 'instagram', 'tiktok', 'linkedin'] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

/** Every social field of the business info, in the order the form and the footer show them. */
export const SOCIAL_FIELDS = [...SOCIAL_NETWORKS, 'whatsapp'] as const;
export type SocialField = (typeof SOCIAL_FIELDS)[number];

/** A site's social links, as entered (addresses normalised); a missing or empty field is hidden. */
export type SiteSocials = Partial<Record<SocialField, string>>;

export const SOCIAL_LABELS: Record<SocialField, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  whatsapp: 'WhatsApp',
};

/** The domains each network's profile address may be on (any sub-domain: `www.`, `fr.`, `m.`…). */
export const SOCIAL_DOMAINS: Record<SocialNetwork, readonly string[]> = {
  facebook: ['facebook.com', 'fb.com'],
  instagram: ['instagram.com'],
  tiktok: ['tiktok.com'],
  linkedin: ['linkedin.com'],
};

/** Examples shown in the form's fields. */
export const SOCIAL_PLACEHOLDERS: Record<SocialField, string> = {
  facebook: 'https://www.facebook.com/votre-page',
  instagram: 'https://www.instagram.com/votre-compte',
  tiktok: 'https://www.tiktok.com/@votre-compte',
  linkedin: 'https://www.linkedin.com/company/votre-entreprise',
  whatsapp: '06 12 34 56 78',
};

export const SOCIAL_URL_MAX_LENGTH = 200;
export const WHATSAPP_MAX_LENGTH = 30;

export const SOCIAL_MESSAGES = {
  invalidUrl: (network: SocialNetwork) =>
    `Lien ${SOCIAL_LABELS[network]} invalide : indiquez l’adresse de votre page, par exemple ${SOCIAL_PLACEHOLDERS[network]}.`,
  invalidWhatsapp:
    'Numéro WhatsApp invalide : indiquez un numéro de mobile français (ex. : 06 12 34 56 78).',
} as const;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PATH = String.raw`/[^\s"'<>\\\x00-\x1f]+`;
const DOMAIN_PATTERNS: Record<SocialNetwork, RegExp> = Object.fromEntries(
  SOCIAL_NETWORKS.map((network) => {
    const hosts = SOCIAL_DOMAINS[network].map(escapeRegExp).join('|');
    // `https://` + optional sub-domains + the network's domain + a non-empty path (the profile).
    return [network, new RegExp(String.raw`^https://(?:[a-z0-9-]+\.)*(?:${hosts})${PATH}$`)];
  }),
) as Record<SocialNetwork, RegExp>;

/**
 * The profile address as stored: trimmed, `https://` added when the value starts with the host
 * (`facebook.com/…`, `www.instagram.com/…`), `http://` turned into `https://`, the host lowercased.
 * Not checked: see `socialUrlError()`.
 */
export function normalizeSocialUrl(raw: string): string {
  let value = raw.trim();
  if (!value) return '';
  if (/^http:\/\//i.test(value)) value = `https://${value.slice(7)}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value.replace(/^\/+/, '')}`;
  return value.replace(
    /^https:\/\/([^/?#]*)/i,
    (_all, host: string) => `https://${host.toLowerCase()}`,
  );
}

/** The French message for a wrong profile address, or null (an empty value is fine: no link). */
export function socialUrlError(network: SocialNetwork, raw: string): string | null {
  const value = normalizeSocialUrl(raw);
  if (!value) return null;
  if (value.length > SOCIAL_URL_MAX_LENGTH || !DOMAIN_PATTERNS[network].test(value)) {
    return SOCIAL_MESSAGES.invalidUrl(network);
  }
  return null;
}

/** `06 12 34 56 78`, `+33 6 12 34 56 78`, `0033 (0)7…` → `33612345678`; null when not a French mobile. */
export function whatsappNumber(raw: string): string | null {
  const compact = raw
    .trim()
    .replace(/\(0\)/g, '')
    .replace(/[\s.\-/()]/g, '');
  const match = /^(?:0|(?:\+|00)33)([67]\d{8})$/.exec(compact);
  return match ? `33${match[1]}` : null;
}

/** The French message for a wrong WhatsApp number, or null (an empty value is fine). */
export function whatsappError(raw: string): string | null {
  if (!raw.trim()) return null;
  return raw.trim().length > WHATSAPP_MAX_LENGTH || !whatsappNumber(raw)
    ? SOCIAL_MESSAGES.invalidWhatsapp
    : null;
}

/** The French message for a wrong value in one social field, or null. */
export function socialFieldError(field: SocialField, raw: string): string | null {
  return field === 'whatsapp' ? whatsappError(raw) : socialUrlError(field, raw);
}

/** `https://wa.me/33612345678`, or null when the number is not a French mobile. */
export function whatsappLink(raw: string): string | null {
  const number = whatsappNumber(raw);
  return number ? `https://wa.me/${number}` : null;
}

export interface SocialLink {
  network: SocialField;
  label: string;
  href: string;
}

/**
 * The links a site shows, in `SOCIAL_FIELDS` order: only the valid, non-empty ones (an old or
 * hand-edited value that no longer passes is left out rather than shown broken).
 */
export function socialLinks(socials: SiteSocials | null | undefined): SocialLink[] {
  if (!socials) return [];
  const links: SocialLink[] = [];
  for (const field of SOCIAL_FIELDS) {
    const raw = socials[field];
    if (typeof raw !== 'string' || !raw.trim() || socialFieldError(field, raw)) continue;
    const href = field === 'whatsapp' ? whatsappLink(raw) : normalizeSocialUrl(raw);
    if (href) links.push({ network: field, label: SOCIAL_LABELS[field], href });
  }
  return links;
}

/** The non-empty, valid fields of `value` (an unknown JSON object, e.g. an old snapshot); null if none. */
export function readSocials(value: unknown): SiteSocials | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const socials: SiteSocials = {};
  for (const field of SOCIAL_FIELDS) {
    const raw = record[field];
    if (typeof raw === 'string' && raw.trim() && !socialFieldError(field, raw)) {
      socials[field] = field === 'whatsapp' ? raw.trim() : normalizeSocialUrl(raw);
    }
  }
  return Object.keys(socials).length ? socials : null;
}
