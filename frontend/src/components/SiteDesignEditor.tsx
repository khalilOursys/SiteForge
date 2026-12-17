import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  DEFAULT_TEMPLATE,
  SECTION_MODEL_LABELS,
  SECTION_MODEL_VARIANTS,
  SECTION_VARIANTS,
  SECTOR_LABELS,
  SITE_THEMES,
  sectionModel,
  sectionVariant,
  siteTemplate,
  templateThemeCard,
  type PlanSection,
  type SectionModelType,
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
  hero: { centered: 'Bandeau' },
  about: { split: 'Côte à côte', stacked: 'Empilé' },
  services: { cards: 'Cartes', list: 'Liste' },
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
  /**
   * Under a custom design (step 51, decision `section-models-design`): the site id (the default
   * model's hash), a key that changes with the design (the miniatures are drawn once per design),
   * the miniature of one model (the home page with that model, no script) and the model change.
   * Null under the standard design, which keeps the layouts of before step 51.
   */
  models: {
    siteId: string;
    designKey: string;
    renderThumbnail: (sectionId: string, model: string) => string;
    onChange: (sectionId: string, model: string) => void;
  } | null;
}

/** The section models' miniatures: the home page drawn at 1280 px and scaled to the tile. */
const MODEL_THUMB = { width: 1280, height: 720, scale: 0.125 };

/**
 * Step 6 « Design » tab (step 35, T070; step 38, T072): the site theme (10, the sector's own marked
 * « Recommandé ») and the layout of each section that has a choice (not the hero). Each tile is drawn from the template's theme
 * (`templateThemeCard`: `themes/<theme>.json` for the name and fonts, the CSS for the look). Changes
 * go through the plan, so the preview follows at once and the autosave sends them
 * (`PATCH …/theme`, `PATCH …/sections/:id`).
 */
export function SiteDesignEditor({
  plan,
  onThemeChange,
  onVariantChange,
  models,
}: SiteDesignEditorProps) {
  const sector = plan.sector ?? 'general';
  const current = plan.theme ?? sector;
  // A type with one layout has no choice: the hero, Lina's banner since decision `lina-hero-banner`.
  const allSections = plan.pages.flatMap((page) => page.sections);
  // Under a custom design the hero and services are drawn by a section model (step 51).
  const modelSections = models ? allSections.filter((section) => isModelSection(section)) : [];
  const sections = allSections.filter(
    (section) =>
      SECTION_VARIANTS[section.type].length > 1 &&
      !(modelSections as PlanSection[]).includes(section),
  );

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
        {models && modelSections.length > 0 && (
          <p className="text-xs text-slate-600">
            Avec un design sur mesure, l’accueil et les services suivent l’un des modèles
            ci-dessous, dessiné avec les couleurs et les polices du design.
          </p>
        )}
        {models &&
          modelSections.map((section) => (
            <ModelPicker
              key={`${section.id}-${models.designKey}`}
              section={section as PlanSection & { type: SectionModelType }}
              models={models}
            />
          ))}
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

function isModelSection(section: PlanSection): section is PlanSection & { type: SectionModelType } {
  return Object.hasOwn(SECTION_MODEL_VARIANTS, section.type);
}

/**
 * The section models of a hero or services under a custom design (step 51, decision
 * `section-models-picker`): a radio group of tiles (arrow keys move the choice), each a miniature
 * of the home page with that model in the design, with its French name; the current one marked.
 */
function ModelPicker({
  section,
  models,
}: {
  section: PlanSection & { type: SectionModelType };
  models: NonNullable<SiteDesignEditorProps['models']>;
}) {
  const names: readonly string[] = SECTION_MODEL_VARIANTS[section.type];
  const labels = SECTION_MODEL_LABELS[section.type] as Record<string, string>;
  const current = sectionModel(section, models.siteId);
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-semibold text-slate-800">
        {SECTION_LABELS[section.type] ?? section.type} : modèle « {labels[current] ?? current} »
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {names.map((name) => {
          const selected = name === current;
          return (
            <label
              key={name}
              className={`relative flex min-h-11 cursor-pointer flex-col gap-1.5 rounded-lg border p-1.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sky-700 ${
                selected
                  ? 'border-blue-700 bg-blue-50 ring-1 ring-blue-700'
                  : 'border-slate-200 bg-white hover:border-slate-400'
              }`}
            >
              <input
                type="radio"
                name={`model-${section.id}`}
                value={name}
                checked={selected}
                onChange={() => models.onChange(section.id, name)}
                className="sr-only"
              />
              <ModelThumbnail render={() => models.renderThumbnail(section.id, name)} />
              <span className="flex items-center justify-between gap-1 px-0.5 text-xs leading-snug font-semibold text-slate-900">
                {labels[name] ?? name}
                {selected && (
                  <span aria-hidden="true" className="text-blue-700">
                    ✓
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** A model's miniature: rendered once, without script, scaled to the tile's width. */
function ModelThumbnail({ render }: { render: () => string }) {
  const [html] = useState(render);
  const box = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(MODEL_THUMB.scale);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    // `clientWidth`, not `getBoundingClientRect()`: the editor panel scales in on arrival.
    const measure = () => {
      if (element.clientWidth > 0) setScale(element.clientWidth / MODEL_THUMB.width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <span
      ref={box}
      aria-hidden="true"
      className="relative block w-full overflow-hidden rounded border border-slate-200 bg-white"
      style={{ aspectRatio: `${MODEL_THUMB.width} / ${MODEL_THUMB.height}` }}
    >
      <iframe
        title="Miniature du modèle"
        srcDoc={html}
        sandbox="allow-same-origin"
        tabIndex={-1}
        loading="lazy"
        className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
        style={{
          width: MODEL_THUMB.width,
          height: MODEL_THUMB.height,
          transform: `scale(${scale})`,
        }}
      />
    </span>
  );
}
