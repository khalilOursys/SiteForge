// Publishing on a subdomain (step 13, T021–T023): subdomain rules and the public site's shape.
import type { ShopCatalogue } from './catalogue.js';
import type { SiteDesignFiles } from './design-files.js';
import type { SitePlanV2 } from './plan.js';
import type { SiteSocials } from './socials.js';

/**
 * Words that are never given to a site as its subdomain (decision `subdomain-naming`): the
 * platform's own hosts and usual service names. A site whose slug is one of them gets `-2`.
 */
export const RESERVED_SUBDOMAINS: readonly string[] = [
  'www',
  'api',
  'admin',
  'app',
  'mail',
  'webmail',
  'smtp',
  'imap',
  'pop',
  'ftp',
  'mx',
  'ns',
  'ns1',
  'ns2',
  'dns',
  'static',
  'assets',
  'cdn',
  'files',
  'media',
  'dev',
  'test',
  'staging',
  'preview',
  'demo',
  'beta',
  'status',
  'support',
  'help',
  'aide',
  'docs',
  'blog',
  'login',
  'auth',
  'account',
  'compte',
  'dashboard',
  'billing',
  'siteforge',
];

/** A DNS label is at most 63 characters; the slug keeps room for a `-NNN` collision suffix. */
export const SUBDOMAIN_MAX_LENGTH = 63;
export const SUBDOMAIN_SLUG_MAX_LENGTH = 50;
/** Slug used when the source holds no letter or digit at all. */
export const SUBDOMAIN_FALLBACK = 'site';

/**
 * `Boulangerie Lefèvre & Fils` → `boulangerie-lefevre-et-fils`: lowercase ASCII letters, digits
 * and single inner hyphens, at most `SUBDOMAIN_SLUG_MAX_LENGTH` characters. Empty when nothing is
 * left (the caller then uses `SUBDOMAIN_FALLBACK`).
 */
export function subdomainSlug(source: string): string {
  return String(source || '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, '-et-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, SUBDOMAIN_SLUG_MAX_LENGTH)
    .replace(/-+$/, '');
}

export function isReservedSubdomain(value: string): boolean {
  return RESERVED_SUBDOMAINS.includes(value);
}

/**
 * A subdomain the platform can give a site: 1–63 of a-z, 0-9 and single inner hyphens (no `--`,
 * so no `xn--` either), not reserved.
 */
export function isValidSubdomain(value: string): boolean {
  return (
    value.length <= SUBDOMAIN_MAX_LENGTH &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) &&
    !isReservedSubdomain(value)
  );
}

/** `base`, `base-2`, `base-3`…: the `n`-th candidate (n ≥ 1) for a slug. */
export function subdomainCandidate(base: string, n: number): string {
  return n <= 1 ? base : `${base}-${n}`;
}

/**
 * The subdomain a request's host names under `baseDomain`, or null: `boulangerie.localhost:3000`
 * with base `localhost` → `boulangerie`. Case and the port are ignored; only one label is accepted
 * (`a.b.localhost` → null), and it must be a valid, non-reserved subdomain.
 */
export function subdomainFromHost(host: string | undefined, baseDomain: string): string | null {
  if (!host || !baseDomain) return null;
  const hostname = host.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const base = baseDomain.trim().toLowerCase().replace(/\.$/, '');
  if (!hostname.endsWith(`.${base}`)) return null;
  const sub = hostname.slice(0, -(base.length + 1));
  return isValidSubdomain(sub) ? sub : null;
}

/** French messages of the publishing routes. */
export const PUBLISH_MESSAGES = {
  planRequired: 'Générez le site (étape 5) avant de le publier.',
  siteNotFound: 'Site introuvable.',
  imageAltRequired:
    'Ajoutez un texte alternatif à chaque image du site (étape 6, onglet « Images ») avant de le publier.',
  logoAltRequired: 'Ajoutez un texte alternatif au logo (étape 4) avant de publier le site.',
  siteSuspended: 'Ce site est momentanément indisponible.',
} as const;

/**
 * What `GET /api/public/site` returns for a published site (decision `publish-model`): the
 * snapshot taken at the last publication (plan, logo, domain), plus the live public catalogue of a
 * Pack 2 shop (`visibleCatalogue()`), since products, prices and stock are never snapshotted.
 */
export interface PublicSite {
  id: string;
  pack: 'showcase' | 'ecommerce';
  subdomain: string;
  /** The domain chosen in the builder (`label.tld`), or null. Not where the site is served yet. */
  domain: string | null;
  plan: SitePlanV2;
  logo: { url: string; alt: string } | null;
  /** ISO date of the publication the snapshot comes from. */
  publishedAt: string;
  /** Pack 2 only; null for a showcase site. */
  catalogue: ShopCatalogue | null;
  /** The business's social links (step 38, T082); null when none or in an older snapshot. */
  socials: SiteSocials | null;
  /**
   * The custom design it was published with (step 37, T071): its cleaned files, for the Vite dev
   * server's page (`frontend/vite.public-site.ts`); null for the standard template.
   */
  design: SiteDesignFiles | null;
}

/**
 * Why a `<sub>.<base>` address shows no site: nothing published there, a server problem, or a site
 * blocked for its unpaid subscription (`suspended`, step 45, T093).
 */
export type PublicSitePageKind = 'not-found' | 'unavailable' | 'suspended';

/** The HTTP status that goes with each status page. */
export const PUBLIC_SITE_PAGE_STATUS: Record<PublicSitePageKind, number> = {
  'not-found': 404,
  unavailable: 503,
  suspended: 503,
};

/**
 * `Retry-After` of a blocked site's page, in seconds (decision `billing-block-page`): search
 * engines come back a day later instead of dropping the site.
 */
export const SUSPENDED_RETRY_AFTER_SECONDS = 86_400;

/**
 * `code` of the 503 `GET /api/public/site` answers for a blocked site: neutral, since visitors can
 * read it.
 */
export const SITE_SUSPENDED_CODE = 'site-unavailable';

/** That 503's body: the Vite dev server renders the page from it. */
export interface SiteSuspendedBody {
  statusCode: 503;
  error: string;
  message: string;
  code: typeof SITE_SUSPENDED_CODE;
  /** The builder's Step 8 of the site, behind the login. */
  ownerUrl: string;
}

const PUBLIC_SITE_PAGE_TEXT: Record<PublicSitePageKind, { title: string; message: string }> = {
  // Same page for a draft, an unpublished site and an unknown address (T022–T023).
  'not-found': {
    title: 'Site introuvable',
    message: 'Aucun site n’est publié à cette adresse. Vérifiez l’adresse saisie.',
  },
  unavailable: {
    title: 'Site momentanément indisponible',
    message:
      'Ce site ne peut pas être affiché pour le moment. Veuillez réessayer dans quelques instants.',
  },
  // Neutral (decision `billing-block-page`): visitors never learn about the client's billing.
  suspended: {
    title: 'Ce site est momentanément indisponible',
    message: 'Veuillez revenir un peu plus tard.',
  },
};

const STATUS_PAGE_STYLE = `
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
        box-sizing: border-box; background: #f7f8fa; color: #0f172a;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
      main { max-width: 32rem; text-align: center; }
      p.code { margin: 0; font: 600 0.875rem/1 ui-monospace, monospace; color: #64748b; }
      h1 { margin: 12px 0 8px; font-size: 1.75rem; }
      p { margin: 0; line-height: 1.6; color: #475569; }
      p.owner { margin-top: 32px; font-size: 0.875rem; }
      p.owner a { display: inline-flex; align-items: center; min-height: 44px; color: #1d4ed8; }
      p.owner a:focus-visible { outline: 3px solid #1d4ed8; outline-offset: 2px; }
    `;

/** The status pages' only inline `<style>`, for the hash in their Content-Security-Policy. */
export const PUBLIC_SITE_STATUS_STYLES: readonly string[] = [STATUS_PAGE_STYLE];

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The French page a visitor of `<sub>.<base>` gets instead of a site (step 13): a standalone HTML
 * document with inline styles and no external resource, served with `PUBLIC_SITE_PAGE_STATUS`.
 * The backend sends it in production, the Vite dev server in dev. `ownerUrl` (a `suspended` site)
 * adds the small link to the builder's payment step, behind the login.
 */
export function publicSiteStatusPage(kind: PublicSitePageKind, ownerUrl?: string): string {
  const { title, message } = PUBLIC_SITE_PAGE_TEXT[kind];
  // The HTTP status means nothing to a blocked site's visitors.
  const code =
    kind === 'suspended' ? '' : `<p class="code">${PUBLIC_SITE_PAGE_STATUS[kind]}</p>\n      `;
  const owner = ownerUrl
    ? `\n      <p class="owner">Vous êtes le propriétaire ? <a href="${escapeAttribute(ownerUrl)}">Réactiver le site</a></p>`
    : '';
  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <title>${title}</title>
    <style>${STATUS_PAGE_STYLE}</style>
  </head>
  <body>
    <main>
      ${code}<h1>${title}</h1>
      <p>${message}</p>${owner}
    </main>
  </body>
</html>
`;
}
