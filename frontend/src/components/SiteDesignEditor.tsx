import { useEffect, useMemo, type CSSProperties } from 'react';
import {
  DEFAULT_TEMPLATE,
  SECTION_VARIANTS,
  SECTOR_LABELS,
  SITE_THEMES,
  sectionVariant,
  siteTemplate,
  templateThemeCard,
  type PlanSection,
  type SectionType,
  type SitePlanV2,
  type SiteTheme,
} from '@siteforge/shared';
import { linkSiteFonts } from '../lib/sitePreview';
import { SECTION_LABELS } from './SectionContentEditor';

/** French labels of the layouts (step 35), in the order of `SECTION_VARIANTS`. */
export const VARIANT_LABELS: {
  [T in SectionType]: Record<(typeof SECTION_VARIANTS)[T][number], string>;
} = {
  // Step 51 (T102): the section models' names, proposed in `docs/steps/site-design-plan.md`.
  hero: {
    centered: 'Bandeau',
    'arch-showcase': 'Arche',
    'bento-mosaic': 'Mosaïque bento',
    'centered-gradient': 'Dégradé centré',
    'diagonal-split': 'Diagonale',
    'editorial-framed': 'Éditorial encadré',
    'floating-card': 'Carte flottante',
    'fullbleed-overlay': 'Plein écran voilé',
    'playful-blobs': 'Formes ludiques',
    'split-image': 'Image à droite',
    'typo-minimal': 'Typographie',
  },
  about: { split: 'Côte à côte', stacked: 'Empilé' },
  services: {
    cards: 'Cartes',
    list: 'Liste',
    'alternating-rows': 'Rangées alternées',
    'arch-gallery': 'Galerie en arches',
    'bento-asymmetric': 'Bento asymétrique',
    'cards-grid': 'Grille de cartes',
    'gradient-showcase': 'Vitrine dégradée',
    'horizontal-carousel': 'Carrousel horizontal',
    'minimal-table': 'Tableau épuré',
    'numbered-steps': 'Étapes numérotées',
    'playful-stickers': 'Stickers ludiques',
    'sticky-split': 'Colonne fixe',
  },
  gallery: { grid: 'Grille', mosaic: 'Mosaïque' },
  hours: { table: 'Tableau', cards: 'Cartes' },
  map: { card: 'Carte', band: 'Bandeau' },
  contact: { split: 'Côte à côte', stacked: 'Empilé' },
  footer: { simple: 'Simple', columns: 'Colonnes' },
};

interface SiteDesignEditorProps {
  plan: SitePlanV2;
  onThemeChange: (theme: SiteTheme) => void;
  onVariantChange: (sectionId: string, variant: string) => void;
}

/**
 * Step 6 « Design » tab (step 35, T070; step 38, T072): the site theme (10, the sector's own marked
 * « Recommandé ») and the layout of each section that has a choice (not the hero). Each tile is drawn from the template's theme
 * (`templateThemeCard`: `themes/<theme>.json` for the name and fonts, the CSS for the look). Changes
 * go through the plan, so the preview follows at once and the autosave sends them
 * (`PATCH …/theme`, `PATCH …/sections/:id`).
 */
export function SiteDesignEditor({ plan, onThemeChange, onVariantChange }: SiteDesignEditorProps) {
  const sector = plan.sector ?? 'general';
  const current = plan.theme ?? sector;
  // A type with one layout has no choice: the hero, Lina's banner since decision `lina-hero-banner`.
  const sections = plan.pages
    .flatMap((page) => page.sections)
    .filter((section) => SECTION_VARIANTS[section.type].length > 1);

  const cards = useMemo(() => {
    const template = siteTemplate(DEFAULT_TEMPLATE);
    return SITE_THEMES.map((theme) => templateThemeCard(template, theme));
  }, []);

  // The tiles show each theme's heading font: link them while this tab is open.
  useEffect(() => {
    for (const theme of SITE_THEMES) linkSiteFonts(theme);
  }, []);

  return (
    <div className="space-y-6">
      <fieldset className="space-y-3">
        <legend className="text-sm font-bold text-slate-900">Thème du site</legend>
        <p className="text-xs text-slate-600">
          Polices, arrondis, espacements et fonds. Vos couleurs restent celles de l’onglet «
          Couleurs ».
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          {cards.map((card) => {
            const { theme } = card;
            const selected = theme === current;
            const sample: CSSProperties = {
              backgroundColor: card.surfaceAlt,
              borderColor: card.border,
              borderRadius: card.radius,
              color: card.ink,
              fontFamily: card.fontHeading,
              fontWeight: Number(card.headingWeight) || 600,
              textTransform: card.headingCase === 'uppercase' ? 'uppercase' : 'none',
            };
            return (
              <label
                key={theme}
                className={`relative flex min-h-11 cursor-pointer flex-col gap-2 rounded-lg border p-2.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sky-700 ${
                  selected
                    ? 'border-blue-700 bg-blue-50 ring-1 ring-blue-700'
                    : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <input
                  type="radio"
                  name="site-theme"
                  value={theme}
                  checked={selected}
                  onChange={() => onThemeChange(theme)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className="flex h-14 items-center justify-between gap-2 border px-3"
                  style={sample}
                >
                  <span className="text-xl leading-none">Aa</span>
                  <span className="flex items-center gap-1">
                    <span
                      className="h-3 w-3 rounded-full border border-black/10"
                      style={{ backgroundColor: card.surface }}
                    />
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: card.band }} />
                    <span
                      className="h-3 w-6 border"
                      style={{ borderColor: card.ink, borderRadius: card.radiusButton }}
                    />
                  </span>
                </span>
                <span className="text-xs font-semibold leading-snug text-slate-900">
                  {SECTOR_LABELS[theme]}
                </span>
                {(card.name || card.fonts.length > 0) && (
                  <span className="text-xs leading-snug text-slate-600">
                    {[card.name, card.fonts.join(' · ')].filter(Boolean).join(' — ')}
                  </span>
                )}
                {theme === sector && (
                  <span className="self-start rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-900">
                    Recommandé
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Mise en page des sections</h2>
        {sections.map((section) => (
          <VariantPicker key={section.id} section={section} onChange={onVariantChange} />
        ))}
      </div>
    </div>
  );
}

function VariantPicker({
  section,
  onChange,
}: {
  section: PlanSection;
  onChange: (sectionId: string, variant: string) => void;
}) {
  const variants: readonly string[] = SECTION_VARIANTS[section.type];
  const labels = VARIANT_LABELS[section.type] as Record<string, string>;
  const current = sectionVariant(section);
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-semibold text-slate-800">
        {SECTION_LABELS[section.type] ?? section.type}
      </legend>
      <div className="inline-flex w-full rounded-lg border border-slate-200 bg-slate-100 p-1">
        {variants.map((variant) => (
          <label
            key={variant}
            className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md px-2 text-xs font-semibold transition-all has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sky-700 ${
              variant === current
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            <input
              type="radio"
              name={`variant-${section.id}`}
              value={variant}
              checked={variant === current}
              onChange={() => onChange(section.id, variant)}
              className="sr-only"
            />
            {labels[variant] ?? variant}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
