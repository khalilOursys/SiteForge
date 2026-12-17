import { useMemo } from 'react';
import {
  designFontThemes,
  parseSitePath,
  renderSitePage,
  type SiteRoute,
  type SiteTheme,
} from '@siteforge/shared';
import { SitePage } from './SitePage';
import { loadSite, siteDesign } from './site';

// Each theme's self-hosted fonts (`@fontsource`), loaded on demand.
const fontSheets = import.meta.glob('./engine/runtime/fonts/*.css');

// An address the site has no page for: a shop page, which a showcase site doesn't have, so the
// engine renders its own « Page introuvable ».
const NOT_FOUND: SiteRoute = { page: 'catalogue' };

/**
 * The site: the page of the address (`/`, `/a-propos`, `/contact`…), rendered from `site.json` by
 * the same engine as the site published by SiteForge. Its links are ordinary links: each one
 * loads its page, as on the published site.
 */
export function App() {
  const load = useMemo(loadSite, []);
  const html = useMemo(() => {
    if (!load.ok) return null;
    const { site } = load;
    const design = siteDesign();
    const theme = (site.plan.theme ?? 'general') as SiteTheme;
    for (const name of designFontThemes(theme, design?.css)) {
      void fontSheets[`./engine/runtime/fonts/${name}.css`]?.();
    }
    return renderSitePage({
      plan: site.plan,
      logoUrl: site.logoUrl,
      logoAlt: site.logoAlt,
      domain: site.domain,
      socials: site.socials,
      templateId: site.templateId,
      design,
      origin: site.origin,
      hasShop: false,
      route: parseSitePath(window.location.pathname) ?? NOT_FOUND,
    }).html;
  }, [load]);

  if (!load.ok) {
    return (
      <main className="site-error">
        <h1>Le fichier src/site.json contient des erreurs</h1>
        <p>Corrigez ces points, puis enregistrez : la page se met à jour toute seule.</p>
        <ul>
          {load.errors.map((error) => (
            <li key={error}>
              <code>{error}</code>
            </li>
          ))}
        </ul>
      </main>
    );
  }
  return <SitePage html={html ?? ''} />;
}
