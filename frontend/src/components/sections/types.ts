import type { SectionContent, SectionType, SectionVariant, SitePalette } from '@siteforge/shared';
import type { SiteThemeTokens } from './themes';

/**
 * Where a section's buttons lead: another section of the page (anchor navigation, decision
 * `page-structure`) or, on a Pack 2 site, the shop routes.
 */
export type SectionNavTarget = SectionType | 'boutique';

/**
 * Props every section component takes. The components are presentational: they render one
 * section's JSON content and never touch storage or the API.
 *
 * Their breakpoints are container queries (`@2xl:` ≈ `sm:`, `@3xl:` ≈ `md:`), so they must be
 * rendered inside an `@container` element: the site root of `GeneratedSiteView`. That way the
 * 375 px mobile preview, a box inside a desktop window, gets the mobile layout.
 */
export interface SectionProps<T extends SectionType> {
  content: SectionContent<T>;
  /** Already sanitized `#rrggbb` colours. */
  palette: SitePalette;
  /** `id` of the `<section>` element, the target of the page's anchor navigation. */
  anchorId?: string;
  /** Layout of the section (step 35): already resolved, see `sectionVariant()` in `shared`. */
  variant: SectionVariant<T>;
  /** The site theme's tokens (fonts and surfaces come from CSS variables on the site root). */
  tokens: SiteThemeTokens;
  /** Seed of the placeholder illustration (the section id). */
  seed?: string;
}
