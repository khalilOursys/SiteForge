import { useEffect } from 'react';
import {
  SECTION_VARIANTS,
  SECTOR_LABELS,
  SITE_THEMES,
  sectionVariant,
  type PlanSection,
  type SectionType,
  type SitePlanV2,
  type SiteTheme,
} from '@siteforge/shared';
import { SECTION_LABELS } from './SectionContentEditor';
import { loadThemeFonts, themeTokens } from './sections/themes';

/** French labels of the layouts (step 35), in the order of `SECTION_VARIANTS`. */
export const VARIANT_LABELS: {
  [T in SectionType]: Record<(typeof SECTION_VARIANTS)[T][number], string>;
} = {
  hero: { split: 'Image à côté', centered: 'Centré' },
  about: { split: 'Côte à côte', stacked: 'Empilé' },
  services: { cards: 'Cartes', list: 'Liste' },
  contact: { split: 'Côte à côte', stacked: 'Empilé' },
  footer: { simple: 'Simple', columns: 'Colonnes' },
};

interface SiteDesignEditorProps {
  plan: SitePlanV2;
  onThemeChange: (theme: SiteTheme) => void;
  onVariantChange: (sectionId: string, variant: string) => void;
}

/**
 * Step 6 « Design » tab (step 35, T070): the site theme (10, the sector's own marked
 * « Recommandé ») and the layout of each section. Changes go through the plan, so the preview
 * follows at once and the autosave sends them (`PATCH …/theme`, `PATCH …/sections/:id`).
 */
export function SiteDesignEditor({ plan, onThemeChange, onVariantChange }: SiteDesignEditorProps) {
  const sector = plan.sector ?? 'general';
  const current = plan.theme ?? sector;
  const sections = plan.pages.flatMap((page) => page.sections);

  // The tiles show each theme's heading font: load them while this tab is open.
  useEffect(() => {
    for (const theme of SITE_THEMES) void loadThemeFonts(theme);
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
          {SITE_THEMES.map((theme) => {
            const tokens = themeTokens(theme);
            const selected = theme === current;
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
                  className="flex h-12 items-center justify-center border text-xl"
                  style={{
                    backgroundColor: tokens.surfaceAlt,
                    borderColor: tokens.border,
                    borderRadius: tokens.radius,
                    color: tokens.ink,
                    fontFamily: tokens.fontHeading,
                    fontWeight: tokens.headingWeight,
                    textTransform: tokens.headingCase,
                  }}
                >
                  Aa
                </span>
                <span className="text-xs font-semibold leading-snug text-slate-900">
                  {SECTOR_LABELS[theme]}
                </span>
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
