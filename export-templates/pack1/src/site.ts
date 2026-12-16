// The site's data: `site.json` (texts, colours, sections, images) and, when the site uses a
// custom design, its two files in `src/design/`. Edit them, and the page shows the change.
import {
  sitePlanSchema,
  type SiteDesignFiles,
  type SitePlanV2,
  type SiteSocials,
} from '@siteforge/shared';
import data from './site.json';

export interface SiteData {
  /** The plan: business name, colours, sections and their texts (`SitePlanV2`). */
  plan: SitePlanV2;
  /** The logo (`/api/files/images/…`, in `public/api/files/images/`), or null. */
  logoUrl: string | null;
  logoAlt: string | null;
  /** The domain shown in the footer (`exemple.fr`), or null. */
  domain: string | null;
  socials?: SiteSocials;
  /** The standard template (`classic`). Ignored when `src/design/` holds a custom design. */
  templateId: string;
  /** The site's address once online (`https://www.exemple.fr`), for links shared on social media. */
  origin: string | null;
}

const designFiles = import.meta.glob<string>('./design/*.{html,css}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The custom design (`src/design/index.html` + `style.css`), or null for the standard template. */
export function siteDesign(): SiteDesignFiles | null {
  const html = designFiles['./design/index.html'];
  const css = designFiles['./design/style.css'];
  return html !== undefined && css !== undefined ? { html, css } : null;
}

export type SiteLoad = { ok: true; site: SiteData } | { ok: false; errors: string[] };

/** `site.json`, its plan checked with the same rules as SiteForge's editor. */
export function loadSite(): SiteLoad {
  const raw = data as unknown as SiteData;
  const parsed = sitePlanSchema.safeParse(raw.plan);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) => `plan.${issue.path.join('.') || '(racine)'} : ${issue.message}`,
      ),
    };
  }
  return { ok: true, site: { ...raw, plan: parsed.data } };
}
