import { useEffect, useState, type ChangeEvent } from 'react';
import {
  DEFAULT_REASSURANCE,
  DEFAULT_TEMPLATE,
  FAQ_PAGE_PATH,
  findSection,
  heroSlideAnchor,
  heroSlides,
  insertIndexOf,
  LEGAL_PAGE_PATH,
  moveSection,
  parseShopFilters,
  parseSitePath,
  renderSitePage,
  REASSURANCE_ANCHOR,
  customSiteTemplate,
  resolvePlanDesign,
  sectionPagePath,
  siteTemplate,
  themeContrastSurface,
  updateHeroSlide,
  type PlanSection,
  type SectionType,
  type SiteBrand,
  type SiteDesignFiles,
} from '@siteforge/shared';
import { Monitor, Smartphone, Tablet } from 'lucide-react';
import type { SitePalette, SiteProject, StylePreset } from '../types/builder';
import type { ConfirmModalState } from '../App';
import {
  addSiteSection,
  apiErrorMessage,
  deleteSiteSection,
  draftSiteFaq,
  fetchSitePlan,
  reorderSiteSections,
  uploadSectionImage,
} from '../lib/api';
import { sitePreviewAssets } from '../lib/sitePreview';
import { checkImageFile, logoSrc, sanitizeHexColor, STYLE_PALETTES } from '../lib/storage';
import {
  contrastRatio,
  extractPalette,
  PALETTE_MIN_CONTRAST,
  renderablePalette,
  samePalette,
  type PaletteProposal,
} from '../lib/palette';
import { MotionBlock } from './MotionBlock';
import { SECTION_LABELS, SectionContentEditor } from './SectionContentEditor';
import { SectionListEditor } from './SectionListEditor';
import { BrandsEditor } from './BrandsEditor';
import { FaqEditor } from './FaqEditor';
import { LegalInfoEditor } from './LegalInfoEditor';
import { ReassuranceEditor } from './ReassuranceEditor';
import { SiteDesignEditor } from './SiteDesignEditor';
import { SitePreviewFrame } from './SitePreviewFrame';
import {
  loadPreviewDevice,
  PREVIEW_DEVICE_LABELS,
  PREVIEW_LARGE_WIDTH,
  savePreviewDevice,
  type PreviewDevice,
} from '../lib/previewDevice';

/** The preview's tabs, in order (step 48, T096, decision `preview-tab-labels`). */
const PREVIEW_DEVICE_TABS: { device: PreviewDevice; Icon: typeof Monitor }[] = [
  { device: 'large', Icon: Monitor },
  { device: 'tablet', Icon: Tablet },
  { device: 'mobile', Icon: Smartphone },
];
import { SiteCustomDesigns } from './SiteCustomDesigns';
import { useSiteDesigns } from './useSiteDesigns';

const TAB_LABELS = {
  design: 'Design',
  couleurs: 'Couleurs',
  textes: 'Textes',
  images: 'Images',
  legal: 'Mentions légales',
} as const;
type EditorTab = keyof typeof TAB_LABELS;
import { usePlanAutosave, type AutosaveState } from './usePlanAutosave';

/** The section picker's entry for the reassurance strip (step 38): not a section id (UUIDs). */
const REASSURANCE_KEY = 'reassurance';
const REASSURANCE_LABEL = 'Bandeau de réassurance';
/** The picker's entry for the FAQ (step 38, T081). */
const FAQ_KEY = 'faq';
const FAQ_LABEL = 'Questions fréquentes (FAQ)';
/** The picker's entry for a shop's partner brands (step 38, decision `lina-home-blocks`). */
const BRANDS_KEY = 'brands';
const BRANDS_LABEL = 'Marques partenaires';

const STYLE_NAMES: Record<StylePreset, string> = {
  moderne: 'Moderne',
  editorial: 'Éditorial',
  chaleureux: 'Chaleureux',
  minimaliste: 'Minimaliste',
};

const PALETTE_ROLES = [
  { key: 'primary', short: 'Principale', label: 'Couleur principale (boutons, liens)' },
  { key: 'secondary', short: 'Secondaire', label: 'Couleur secondaire (titres, marque)' },
  { key: 'accent', short: 'Accent', label: 'Couleur d’accent (détails, repères)' },
] as const;

/** French sentence under the proposal: where its colors come from. */
function proposalNote(hasLogo: boolean, colorsFromLogo: number, styleName: string): string {
  if (!hasLogo) {
    return 'Ajoutez un logo à l’étape 4 pour obtenir une palette assortie à votre marque.';
  }
  if (colorsFromLogo === 0) {
    return `Votre logo ne contient que des tons neutres : voici la palette du style « ${styleName} ».`;
  }
  if (colorsFromLogo === 1) {
    return `Une couleur tirée du logo, complétée par le style « ${styleName} ».`;
  }
  if (colorsFromLogo === 2) {
    return `Deux couleurs tirées du logo, complétées par le style « ${styleName} ».`;
  }
  return 'Couleurs tirées de votre logo, ajustées pour rester lisibles.';
}

/** `4.5` → `4,5` */
const frNumber = (n: number, digits?: number) =>
  (digits === undefined ? String(n) : n.toFixed(digits)).replace('.', ',');

/** « Enregistré / Enregistrement… / Erreur » next to the title (decision `save-mode`). */
/**
 * Image of the hero or about section, with its text alternative: required once an image is
 * uploaded (T025), since screen readers read it on the published site; Step 8 won't publish
 * without it (`missingImageAlts`).
 */
function SectionImageField({
  idPrefix,
  label,
  sectionName,
  image,
  imageAlt,
  onUpload,
  onChange,
}: {
  idPrefix: string;
  label: string;
  sectionName: string;
  image: string;
  imageAlt: string;
  onUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onChange: (patch: { image?: string; imageAlt?: string }) => void;
}) {
  const altMissing = Boolean(image) && !imageAlt.trim();
  return (
    <div className="space-y-2">
      <label htmlFor={idPrefix} className="block text-xs font-semibold">
        {label}
      </label>
      <input
        id={idPrefix}
        type="file"
        accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
        onChange={onUpload}
        className="min-h-11 w-full rounded-lg border border-slate-300 p-2 text-xs"
      />
      {image && (
        <button
          type="button"
          onClick={() => onChange({ image: '' })}
          className="inline-flex min-h-11 items-center text-xs font-medium text-red-700 underline cursor-pointer"
        >
          Revenir à l’illustration par défaut
        </button>
      )}
      <label htmlFor={`${idPrefix}-alt`} className="block text-xs font-semibold">
        {`Texte alternatif (${sectionName})${image ? ' *' : ''}`}
      </label>
      <input
        id={`${idPrefix}-alt`}
        value={imageAlt}
        required={Boolean(image)}
        aria-invalid={altMissing}
        aria-describedby={altMissing ? `${idPrefix}-alt-error` : undefined}
        onChange={(e) => onChange({ imageAlt: e.target.value })}
        className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
      />
      {altMissing && (
        <p id={`${idPrefix}-alt-error`} className="text-xs font-medium text-red-700">
          Décrivez l’image en une courte phrase : ce texte est obligatoire pour publier le site.
        </p>
      )}
    </div>
  );
}

function SaveStatus({ state }: { state: AutosaveState }) {
  const view = {
    off: { label: 'Non enregistré en ligne', dot: 'bg-slate-400', text: 'text-slate-600' },
    loading: { label: 'Synchronisation…', dot: 'bg-slate-400', text: 'text-slate-600' },
    saving: { label: 'Enregistrement…', dot: 'bg-amber-500', text: 'text-amber-800' },
    saved: { label: 'Enregistré', dot: 'bg-emerald-600', text: 'text-emerald-800' },
    error: { label: 'Erreur d’enregistrement', dot: 'bg-red-600', text: 'text-red-800' },
  }[state.status];
  return (
    <div role="status" aria-live="polite" className="max-w-md space-y-0.5">
      <p className={`inline-flex items-center gap-2 text-xs font-semibold ${view.text}`}>
        <span className={`h-2 w-2 shrink-0 rounded-full ${view.dot}`} aria-hidden="true" />
        {view.label}
      </p>
      {state.message && (state.status === 'error' || state.status === 'off') && (
        <p className="text-xs text-slate-600">{state.message}</p>
      )}
    </div>
  );
}

interface Step6PreviewEditorProps {
  site: SiteProject;
  /** The page of the site the preview shows (`/`, a Pack 2 shop's `/boutique`, `/produit/…`). */
  previewPath: string;
  onPreviewPathChange: (path: string) => void;
  onUpdateSite: (next: SiteProject) => void;
  /**
   * Changes the latest copy of the site (step 21): safe after an `await`, unlike `onUpdateSite`,
   * which would put back the plan of before the request over what was typed meanwhile.
   */
  onPatchSite: (change: (site: SiteProject) => SiteProject) => void;
  onGoToStep: (step: number) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  /** Opens the app's confirmation modal (the 4th custom design, step 37). */
  onConfirm: (modal: ConfirmModalState) => void;
}

export function Step6PreviewEditor({
  site,
  previewPath,
  onPreviewPathChange,
  onUpdateSite,
  onPatchSite,
  onGoToStep,
  onToast,
  onConfirm,
}: Step6PreviewEditorProps) {
  const [editorTab, setEditorTab] = useState<EditorTab>('couleurs');
  // The tab chosen last in this browser (decision `preview-device-memory`).
  const [device, setDeviceState] = useState<PreviewDevice>(loadPreviewDevice);
  const setDevice = (next: PreviewDevice) => {
    setDeviceState(next);
    savePreviewDevice(next);
  };
  const [editedSectionId, setEditedSectionId] = useState<string | null>(null);
  const [showPaletteChoices, setShowPaletteChoices] = useState(false);
  /** A section is being added, deleted or moved (step 21): the list waits. */
  const [sectionsBusy, setSectionsBusy] = useState(false);

  // Palette proposal (T013): from the logo when there is one, else the style's preset. Kept with
  // the logo + style it was computed for, so a stale result is never shown for another logo.
  const logoUrl = logoSrc(site.logo);
  const proposalKey = `${site.style}|${logoUrl}`;
  const [proposal, setProposal] = useState<{ key: string; value: PaletteProposal } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void extractPalette(logoUrl || undefined, STYLE_PALETTES[site.style]).then((value) => {
      if (!cancelled) setProposal({ key: `${site.style}|${logoUrl}`, value });
    });
    return () => {
      cancelled = true;
    };
  }, [logoUrl, site.style]);
  const currentProposal = proposal?.key === proposalKey ? proposal.value : null;

  // Edits change the local plan at once (the preview follows); this mirrors them to the API.
  const autosave = usePlanAutosave(site.id, site.plan, onToast);
  // The site's custom designs (step 37): the « Design » tab lists them, the preview uses the active one.
  const designs = useSiteDesigns(site.id, onToast);
  // A new custom design sets the hero's and services' section models on the server (step 51):
  // read them back into the local plan when Step 6 opens and after each new design, so the picker
  // and the preview show what the published site will.
  const newestDesignId = designs.data?.designs.at(-1)?.id ?? null;
  useEffect(() => {
    if (!newestDesignId) return;
    let cancelled = false;
    void fetchSitePlan(site.id)
      .then((saved) => {
        if (cancelled || !saved) return;
        const models = new Map(
          saved.pages
            .flatMap((page) => page.sections)
            .flatMap((section) =>
              'model' in section && section.model ? [[section.id, section.model] as const] : [],
            ),
        );
        if (models.size === 0) return;
        onPatchSite((current) => {
          if (!current.plan) return current;
          const stale = current.plan.pages.some((page) =>
            page.sections.some(
              (section) =>
                models.has(section.id) &&
                ('model' in section ? section.model : undefined) !== models.get(section.id),
            ),
          );
          if (!stale) return current;
          const plan = structuredClone(current.plan);
          for (const section of plan.pages.flatMap((page) => page.sections)) {
            const model = models.get(section.id);
            if (model) (section as { model?: string }).model = model;
          }
          return { ...current, plan };
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [newestDesignId, site.id, onPatchSite]);

  if (!site.plan) {
    return (
      <MotionBlock className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
        <h1 className="text-2xl font-bold text-slate-950">Aucun site généré pour le moment</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Générez d’abord votre plan de site à l’étape 5 pour accéder à l’aperçu en direct.
        </p>
        <button
          type="button"
          onClick={() => onGoToStep(5)}
          className="mt-5 min-h-11 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
        >
          Aller à l’étape 5 (Génération IA)
        </button>
      </MotionBlock>
    );
  }

  const plan = site.plan;
  const domainUrl = `https://${site.domain?.fullDomain || 'mon-entreprise.fr'}`;

  const updatePlan = (updater: (draft: NonNullable<SiteProject['plan']>) => void) => {
    const cloned = structuredClone(plan);
    updater(cloned);
    onUpdateSite({
      ...site,
      name: cloned.businessName.trim() || site.name,
      plan: cloned,
    });
  };

  const handleColorChange = (key: keyof SitePalette, val: string) => {
    updatePlan((d) => {
      d.palette[key] = val;
    });
  };

  // The site is previewed as the pages the server publishes (step 38): the template's HTML in a
  // frame, a Pack 2 shop's pages with the owner's catalogue (what the storefront may show of it).
  const hasShop = site.pack === 'ecommerce';
  const design = resolvePlanDesign(plan);
  const theme = design.theme;
  // The custom design in use (step 37), once its files are loaded; else the standard template.
  const customDesign = designs.activeFiles;
  let previewTemplate = siteTemplate(DEFAULT_TEMPLATE);
  if (customDesign) {
    try {
      previewTemplate = customSiteTemplate(customDesign);
    } catch (err) {
      console.error('Step 6 preview: the custom design could not be read', err);
    }
  }
  // Palette text colors are checked against the darkest surface the site draws them on.
  const siteSurface = themeContrastSurface(previewTemplate, theme);
  const [pathname, ...query] = previewPath.split('#')[0].split('?');
  // Every page of the site (decision `showcase-pages`); one it doesn't have shows « Page introuvable ».
  const route = parseSitePath(pathname) ?? { page: 'home' as const };
  /** What every page of this site is rendered from: the preview, and the designs' small previews. */
  const pageInput = {
    plan,
    logoUrl: logoUrl || null,
    logoAlt: site.logo?.alt,
    domain: site.domain?.fullDomain || null,
    socials: site.business,
    siteId: site.id,
    preview: true,
    hasShop,
    catalogue: hasShop ? { categories: site.categories, products: site.products } : null,
  };
  /** The home page with a design (null: the standard template), no script: a still picture. */
  const renderDesignThumbnail = (files: SiteDesignFiles | null): string => {
    try {
      const { fontStylesheets } = sitePreviewAssets(theme, files?.css);
      return renderSitePage({
        ...pageInput,
        route: { page: 'home' },
        design: files,
        assets: { fontStylesheets },
      }).html;
    } catch (err) {
      console.error('Step 6: a design preview could not be rendered', err);
      return '';
    }
  };
  /**
   * A section model's miniature under the custom design (step 51): the home page with the hero or
   * services drawn by `model` and placed first, no script.
   */
  const renderModelThumbnail = (sectionId: string, model: string): string => {
    if (!customDesign) return '';
    const thumbPlan = structuredClone(plan);
    const home = thumbPlan.pages[0];
    const target = home?.sections.find((s) => s.id === sectionId);
    if (!home || !target) return '';
    (target as { model?: string }).model = model;
    home.sections = [target, ...home.sections.filter((s) => s !== target && s.type !== 'hero')];
    try {
      const { fontStylesheets } = sitePreviewAssets(theme, customDesign.css);
      return renderSitePage({
        ...pageInput,
        plan: thumbPlan,
        route: { page: 'home' },
        design: customDesign,
        assets: { fontStylesheets },
      }).html;
    } catch (err) {
      console.error('Step 6: a section model miniature could not be rendered', err);
      return '';
    }
  };
  let previewHtml = '';
  try {
    previewHtml = renderSitePage({
      ...pageInput,
      assets: sitePreviewAssets(theme, customDesign?.css),
      design: customDesign,
      route,
      filters:
        route.page === 'category' || route.page === 'catalogue'
          ? parseShopFilters(query.join('?'))
          : undefined,
    }).html;
  } catch (err) {
    console.error('Step 6 preview: the page could not be rendered', err);
  }
  const sections = plan.pages.flatMap((page) => page.sections);
  // The reassurance strip (step 38) is edited from the same picker as the sections.
  const editingReassurance = editedSectionId === REASSURANCE_KEY;
  const editingFaq = editedSectionId === FAQ_KEY;
  const editingBrands = hasShop && editedSectionId === BRANDS_KEY;
  const editedSection = sections.find((s) => s.id === editedSectionId) ?? sections[0];
  const hero = findSection(plan, 'hero');
  const about = findSection(plan, 'about');
  const services = findSection(plan, 'services');

  /** The preview page that shows this section (or the strip), at its anchor (decision `showcase-pages`). */
  const pagePathOf = (id: string) =>
    id === REASSURANCE_KEY
      ? `/#${REASSURANCE_ANCHOR}`
      : id === FAQ_KEY
        ? plan.faq
          ? FAQ_PAGE_PATH
          : '/'
        : id === BRANDS_KEY
          ? plan.brands?.length
            ? '/#s-brands'
            : '/'
          : sectionPagePath(plan, id);

  /** Picking a section in « Section à modifier » opens its page in the frame, scrolled to it. */
  const pickSection = (id: string) => {
    setEditedSectionId(id);
    onPreviewPathChange(pagePathOf(id));
  };

  /** Applies `mutate` to the section with this id in a copy of the plan, then saves it. */
  const updateSection = (id: string, mutate: (draft: PlanSection) => void) => {
    // An edit shows the section's page when another one is open (not on every key: same page),
    // as the edit leaves it: a gallery's first photo opens its page (step 21).
    const edited = structuredClone(plan);
    const section = edited.pages.flatMap((page) => page.sections).find((s) => s.id === id);
    if (section) mutate(section);
    const target = section ? sectionPagePath(edited, id) : pagePathOf(id);
    if (target.split('#')[0] !== pathname) onPreviewPathChange(target);
    updatePlan((d) => {
      const target = d.pages.flatMap((page) => page.sections).find((s) => s.id === id);
      if (target) mutate(target);
    });
  };

  /** The plan's sections live on its first page (the one the site renders). */
  type Plan = NonNullable<SiteProject['plan']>;
  const changeSections = (draft: Plan, change: (list: PlanSection[]) => PlanSection[]) => {
    draft.pages[0].sections = change(draft.pages[0].sections);
  };
  /** Applies a structural change to the latest local plan (step 21). */
  const patchPlan = (change: (draft: Plan) => void) =>
    onPatchSite((latest) => {
      if (!latest.plan) return latest;
      const next = structuredClone(latest.plan);
      change(next);
      return { ...latest, plan: next };
    });

  /**
   * Sends a structural change of the sections (step 21, T043) through the autosave, which holds
   * itself meanwhile; then applies it locally. Shows the API's French message on failure.
   */
  const runSectionChange = async <T,>(
    request: () => Promise<T>,
    apply: (draft: Plan, result: T) => void,
    failure: string,
  ): Promise<T | null> => {
    setSectionsBusy(true);
    try {
      const result = await autosave.runStructural(request, apply);
      patchPlan((draft) => apply(draft, result));
      return result;
    } catch (error) {
      onToast(apiErrorMessage(error, failure), 'error');
      return null;
    } finally {
      setSectionsBusy(false);
    }
  };

  const addSection = async (type: SectionType) => {
    const added = await runSectionChange(
      () => addSiteSection(site.id, type),
      (draft, section) =>
        changeSections(draft, (list) => {
          const next = [...list];
          next.splice(insertIndexOf(list), 0, section);
          return next;
        }),
      'La section n’a pas pu être ajoutée. Veuillez réessayer.',
    );
    if (!added) return;
    onToast(`Section « ${SECTION_LABELS[type]} » ajoutée : complétez ses textes ci-dessous.`);
    // Open it in the editor and show its page (its path needs the new plan: the home page for now).
    setEditedSectionId(added.id);
  };

  const deleteSection = (section: PlanSection) => {
    const label = SECTION_LABELS[section.type] ?? section.type;
    onConfirm({
      title: `Supprimer la section « ${label} » ?`,
      body: 'Ses textes et ses images seront retirés du site. Le site publié ne change qu’à la prochaine publication. Vous pourrez ajouter de nouveau une section de ce type, avec un contenu de départ.',
      confirmLabel: 'Supprimer la section',
      onConfirm: () => {
        void (async () => {
          const page = pagePathOf(section.id).split('#')[0];
          const done = await runSectionChange(
            () => deleteSiteSection(site.id, section.id).then(() => true),
            (draft) => changeSections(draft, (list) => list.filter((s) => s.id !== section.id)),
            'La section n’a pas pu être supprimée. Veuillez réessayer.',
          );
          if (!done) return;
          onToast(`Section « ${label} » supprimée.`);
          if (editedSectionId === section.id) setEditedSectionId(null);
          // Its page no longer exists: show the home page.
          if (page !== '/' && page === pathname) onPreviewPathChange('/');
        })();
      },
    });
  };

  const moveSectionBy = async (index: number, direction: -1 | 1): Promise<boolean> => {
    const moved = moveSection(sections, index, direction);
    if (!moved) return false;
    const order = moved.map((s) => s.id);
    const done = await runSectionChange(
      () => reorderSiteSections(site.id, order),
      (draft) =>
        changeSections(draft, (list) => {
          const byId = new Map(list.map((s) => [s.id, s]));
          return order.map((id) => byId.get(id)).filter((s): s is PlanSection => Boolean(s));
        }),
      'L’ordre des sections n’a pas pu être enregistré. Veuillez réessayer.',
    );
    return done !== null;
  };

  /**
   * Shows the hero's slide `index` in the frame (decision `lina-hero-slides`): its anchor in the
   * carousel, which the frame scrolls to after each reload; the hero's own anchor for slide 1 of a
   * single-slide hero (no carousel, no slide anchors).
   */
  const showHeroSlide = (index: number) => {
    if (!hero) return;
    const single = index === 0 && heroSlides(hero.content).length === 1;
    const path = single ? sectionPagePath(plan, hero.id) : `/#${heroSlideAnchor(hero.id, index)}`;
    if (path !== previewPath) onPreviewPathChange(path);
  };

  /**
   * Image of the hero or about section (the two sections that have one); `slide` is the hero's
   * slide (0: its own fields).
   */
  const setSectionImage = (id: string, patch: { image?: string; imageAlt?: string }, slide = 0) => {
    updateSection(id, (d) => {
      if (d.type === 'hero') updateHeroSlide(d.content, slide, patch);
      else if (d.type === 'about') Object.assign(d.content, patch);
      // A services item's picture (step 51): `slide` is the item's index.
      else if (d.type === 'services' && d.content.items[slide])
        Object.assign(d.content.items[slide], patch);
    });
    if (id === hero?.id) showHeroSlide(slide);
  };

  const handleSectionImageUpload = async (
    sectionId: string,
    e: ChangeEvent<HTMLInputElement>,
    slide = 0,
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const localError = checkImageFile(file);
    if (localError) {
      onToast(localError, 'error');
      input.value = '';
      return;
    }
    try {
      // Stored on the API (step 12); the section then holds its URL, which the autosave sends
      // at once. Until then the indicator says « Enregistrement… » (T069).
      const url = await autosave.trackUpload(uploadSectionImage(site.id, file));
      setSectionImage(sectionId, { image: url }, slide);
      onToast('Image enregistrée et mise à jour dans l’aperçu.', 'success');
    } catch (err) {
      onToast(apiErrorMessage(err, 'Erreur lors de l’envoi de l’image.'), 'error');
    } finally {
      input.value = '';
    }
  };

  /**
   * Uploads a gallery photo (step 21, decision `gallery-limits`): its URL, or null after a toast
   * saying why. Adding it to the section (`updateSection`) then shows the gallery's page.
   */
  const uploadGalleryImage = async (file: File): Promise<string | null> => {
    const localError = checkImageFile(file);
    if (localError) {
      onToast(localError, 'error');
      return null;
    }
    try {
      const url = await autosave.trackUpload(uploadSectionImage(site.id, file));
      onToast('Photo enregistrée et ajoutée à la galerie.', 'success');
      return url;
    } catch (err) {
      onToast(apiErrorMessage(err, 'Erreur lors de l’envoi de la photo.'), 'error');
      return null;
    }
  };

  /** Sets the partner brands (none: removed from the plan), showing the home page. */
  const setBrands = (brands: SiteBrand[]) => {
    const target = brands.length ? '/#s-brands' : '/';
    if (pathname !== '/') onPreviewPathChange(target);
    updatePlan((d) => {
      if (brands.length) d.brands = brands;
      else delete d.brands;
    });
  };

  const handleBrandImageUpload = async (index: number, e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const localError = checkImageFile(file);
    if (localError) {
      onToast(localError, 'error');
      input.value = '';
      return;
    }
    try {
      const url = await autosave.trackUpload(uploadSectionImage(site.id, file));
      updatePlan((d) => {
        const brand = d.brands?.[index];
        if (brand) brand.image = url;
      });
      if (pathname !== '/') onPreviewPathChange('/#s-brands');
      onToast('Photo enregistrée et mise à jour dans l’aperçu.', 'success');
    } catch (err) {
      onToast(apiErrorMessage(err, 'Erreur lors de l’envoi de la photo.'), 'error');
    } finally {
      input.value = '';
    }
  };

  return (
    <div className="space-y-5">
      <MotionBlock variant="hero" className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-slate-500">Étape 6 sur 8 · Aperçu en direct</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950 sm:text-3xl">
            Personnalisez votre site en temps réel
          </h1>
          <div className="mt-2">
            <SaveStatus state={autosave} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onGoToStep(5)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            ← Retour
          </button>
          <button
            type="button"
            onClick={() => onGoToStep(site.pack === 'ecommerce' ? 7 : 8)}
            className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            {site.pack === 'ecommerce'
              ? 'Gérer le catalogue (Étape 7) →'
              : 'Publier le site (Étape 8) →'}
          </button>
        </div>
      </MotionBlock>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* Left Live Editor Panel */}
        <MotionBlock
          variant="slide-left"
          delay={0.06}
          className="studio-surface space-y-4 rounded-2xl p-5 xl:sticky xl:top-20 xl:col-span-4 xl:max-h-[calc(100vh-100px)] xl:overflow-y-auto"
        >
          <div
            className="inline-flex w-full rounded-lg border border-slate-200 bg-slate-100 p-1"
            role="tablist"
          >
            {(Object.keys(TAB_LABELS) as EditorTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={editorTab === tab}
                onClick={() => setEditorTab(tab)}
                className={`min-h-11 flex-1 rounded-md px-1 text-xs leading-tight font-semibold transition-all cursor-pointer ${
                  editorTab === tab
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {TAB_LABELS[tab]}
              </button>
            ))}
          </div>

          {editorTab === 'design' && (
            <SiteCustomDesigns
              state={designs}
              renderThumbnail={renderDesignThumbnail}
              onConfirm={onConfirm}
              onOpenBilling={() => onGoToStep(8)}
            />
          )}

          {editorTab === 'design' && (
            <SiteDesignEditor
              plan={plan}
              onThemeChange={(theme) =>
                updatePlan((d) => {
                  d.theme = theme;
                })
              }
              onVariantChange={(sectionId, variant) =>
                updateSection(sectionId, (d) => {
                  (d as { variant?: string }).variant = variant;
                })
              }
              models={
                customDesign
                  ? {
                      siteId: site.id,
                      designKey: designs.activeId ?? 'design',
                      renderThumbnail: renderModelThumbnail,
                      onChange: (sectionId, model) =>
                        updateSection(sectionId, (d) => {
                          (d as { model?: string }).model = model;
                        }),
                    }
                  : null
              }
            />
          )}

          {editorTab === 'couleurs' && (
            <div className="space-y-4">
              <section
                aria-labelledby="palette-proposal-title"
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <h2 id="palette-proposal-title" className="text-sm font-bold text-slate-900">
                  {logoUrl
                    ? 'Palette proposée à partir du logo'
                    : `Palette proposée pour le style « ${STYLE_NAMES[site.style]} »`}
                </h2>
                {!currentProposal ? (
                  <p className="text-xs text-slate-500" role="status">
                    Analyse des couleurs du logo…
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-slate-600">
                      {proposalNote(
                        Boolean(logoUrl),
                        currentProposal.colorsFromLogo,
                        STYLE_NAMES[site.style],
                      )}
                    </p>
                    <ul className="grid grid-cols-3 gap-2">
                      {PALETTE_ROLES.map(({ key, short }) => (
                        <li key={key} className="space-y-1 text-center">
                          <span
                            className="block h-10 rounded-lg border border-slate-900/10"
                            style={{ backgroundColor: currentProposal.palette[key] }}
                            aria-hidden="true"
                          />
                          <span className="block text-xs font-semibold text-slate-700">
                            {short}
                          </span>
                          <span className="block font-mono text-xs text-slate-500">
                            {currentProposal.palette[key]}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap gap-2">
                      {samePalette(plan.palette, currentProposal.palette) ? (
                        <p
                          className="inline-flex min-h-11 items-center text-xs font-semibold text-emerald-700"
                          role="status"
                        >
                          ✓ Palette appliquée
                        </p>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            updatePlan((d) => {
                              d.palette = { ...currentProposal.palette };
                            })
                          }
                          className="min-h-11 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                        >
                          Accepter
                        </button>
                      )}
                      <button
                        type="button"
                        aria-expanded={showPaletteChoices}
                        aria-controls="palette-choices"
                        onClick={() => setShowPaletteChoices((v) => !v)}
                        className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                      >
                        Choisir une autre palette
                      </button>
                    </div>
                  </>
                )}
              </section>

              {showPaletteChoices && (
                <div id="palette-choices" className="space-y-4">
                  <p className="text-xs text-slate-500">
                    Toute modification de couleur met à jour l’aperçu immédiatement.
                  </p>

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-500">Palettes prédéfinies :</p>
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(STYLE_NAMES) as StylePreset[]).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            updatePlan((d) => {
                              d.palette = { ...STYLE_PALETTES[preset] };
                            })
                          }
                          className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          {STYLE_NAMES[preset]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <p className="text-xs font-medium text-slate-500">Couleurs personnalisées :</p>
                  {PALETTE_ROLES.map(({ key, label }) => {
                    const value = sanitizeHexColor(plan.palette[key], '');
                    const background = siteSurface;
                    const ratio = value ? contrastRatio(value, background) : null;
                    // What the site will actually draw (T025: darkened to stay readable).
                    const rendered = renderablePalette(plan.palette, undefined, siteSurface)[key];
                    return (
                      <div key={key} className="space-y-1.5">
                        <label
                          htmlFor={`color-${key}`}
                          className="text-xs font-semibold text-slate-800"
                        >
                          {label}
                        </label>
                        <div className="flex items-center gap-2.5">
                          <input
                            id={`color-${key}`}
                            type="color"
                            value={value || '#1d4ed8'}
                            onChange={(e) => handleColorChange(key, e.target.value)}
                            className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                          />
                          <input
                            type="text"
                            aria-label={`Code hexadécimal ${label}`}
                            value={plan.palette[key]}
                            onChange={(e) => handleColorChange(key, e.target.value)}
                            className="min-h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                          />
                        </div>
                        {ratio !== null && ratio < PALETTE_MIN_CONTRAST[key] && (
                          <p className="flex items-start gap-2 text-xs text-amber-800">
                            <span
                              aria-hidden="true"
                              className="mt-0.5 inline-block h-3.5 w-3.5 shrink-0 rounded border border-slate-300"
                              style={{ backgroundColor: rendered }}
                            />
                            <span>
                              {`Contraste trop faible sur fond clair (${frNumber(ratio, 1)}:1, minimum ${frNumber(PALETTE_MIN_CONTRAST[key])}:1). Pour rester lisible, le site l’affichera un peu plus foncée (${rendered}).`}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {editorTab === 'textes' && (
            <div className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="ed-biz" className="text-xs font-semibold">
                  Nom de l’entreprise
                </label>
                <input
                  id="ed-biz"
                  value={plan.businessName}
                  onChange={(e) =>
                    updatePlan((d) => {
                      d.businessName = e.target.value;
                    })
                  }
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ed-tag" className="text-xs font-semibold">
                  Slogan
                </label>
                <input
                  id="ed-tag"
                  value={plan.tagline}
                  onChange={(e) =>
                    updatePlan((d) => {
                      d.tagline = e.target.value;
                    })
                  }
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <hr className="border-slate-200" />

              <SectionListEditor
                sections={sections}
                busy={sectionsBusy}
                disabledReason={
                  autosave.status === 'off' || autosave.status === 'loading'
                    ? autosave.status === 'off'
                      ? autosave.message
                      : 'Chargement du plan enregistré…'
                    : null
                }
                onAdd={(type) => void addSection(type)}
                onDelete={deleteSection}
                onMove={moveSectionBy}
              />

              <hr className="border-slate-200" />

              {editedSection && (
                <>
                  <div className="space-y-1">
                    <label htmlFor="ed-section" className="text-xs font-semibold">
                      Section à modifier
                    </label>
                    <select
                      id="ed-section"
                      value={
                        editingReassurance
                          ? REASSURANCE_KEY
                          : editingFaq
                            ? FAQ_KEY
                            : editingBrands
                              ? BRANDS_KEY
                              : editedSection.id
                      }
                      onChange={(e) => pickSection(e.target.value)}
                      className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      {sections.map((section, idx) => (
                        <option key={section.id} value={section.id}>
                          {idx + 1}. {SECTION_LABELS[section.type] ?? section.type}
                        </option>
                      ))}
                      <option value={REASSURANCE_KEY}>
                        {sections.length + 1}. {REASSURANCE_LABEL}
                      </option>
                      <option value={FAQ_KEY}>
                        {sections.length + 2}. {FAQ_LABEL}
                      </option>
                      {hasShop && (
                        <option value={BRANDS_KEY}>
                          {sections.length + 3}. {BRANDS_LABEL}
                        </option>
                      )}
                    </select>
                  </div>
                  {editingBrands ? (
                    <>
                      <h2 className="text-sm font-bold text-slate-900">{BRANDS_LABEL}</h2>
                      <BrandsEditor
                        brands={plan.brands ?? []}
                        onChange={setBrands}
                        onUpload={(index, e) => void handleBrandImageUpload(index, e)}
                      />
                    </>
                  ) : editingFaq ? (
                    <>
                      <h2 className="text-sm font-bold text-slate-900">{FAQ_LABEL}</h2>
                      <FaqEditor
                        items={plan.faq ?? []}
                        onChange={(items) => {
                          // The FAQ page exists only with questions: show it, or the home page.
                          const path = items.length > 0 ? FAQ_PAGE_PATH : '/';
                          if (path !== pathname) onPreviewPathChange(path);
                          updatePlan((d) => {
                            if (items.length > 0) d.faq = items;
                            else delete d.faq;
                          });
                        }}
                        onDraft={async () => {
                          try {
                            return (await draftSiteFaq(site.id)).faq;
                          } catch (error) {
                            throw new Error(
                              apiErrorMessage(
                                error,
                                'Les questions n’ont pas pu être proposées. Veuillez réessayer.',
                              ),
                              { cause: error },
                            );
                          }
                        }}
                      />
                    </>
                  ) : editingReassurance ? (
                    <>
                      <h2 className="text-sm font-bold text-slate-900">{REASSURANCE_LABEL}</h2>
                      <ReassuranceEditor
                        items={plan.reassurance ?? DEFAULT_REASSURANCE[design.sector]}
                        isDefault={!plan.reassurance}
                        onChange={(items) =>
                          updatePlan((d) => {
                            d.reassurance = items;
                          })
                        }
                      />
                    </>
                  ) : (
                    <>
                      <h2 className="text-sm font-bold text-slate-900">
                        Section : {SECTION_LABELS[editedSection.type] ?? editedSection.type}
                      </h2>
                      <SectionContentEditor
                        key={editedSection.id}
                        section={editedSection}
                        onEdit={(mutate) => updateSection(editedSection.id, mutate)}
                        onShowSlide={showHeroSlide}
                        onUploadImage={uploadGalleryImage}
                      />
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {editorTab === 'legal' && (
            <LegalInfoEditor
              legal={plan.legal}
              onChange={(legal) =>
                updatePlan((d) => {
                  if (legal) d.legal = legal;
                  else delete d.legal;
                })
              }
              onShowPage={() => onPreviewPathChange(LEGAL_PAGE_PATH)}
            />
          )}

          {editorTab === 'images' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-500">
                Formats acceptés : PNG, JPG ou SVG (2 Mo max). Ajoutez toujours un texte alternatif.
              </p>
              {/* One picture per slide of the hero (decision `lina-hero-slides`). */}
              {hero &&
                heroSlides(hero.content).map((slide, idx) => (
                  <SectionImageField
                    key={`img-hero-${idx}`}
                    idPrefix={idx === 0 ? 'img-hero' : `img-hero-${idx + 1}`}
                    label={
                      idx === 0
                        ? 'Image principale (Accueil)'
                        : `Image de la diapositive ${idx + 1} (Accueil)`
                    }
                    sectionName={idx === 0 ? 'Accueil' : `Accueil, diapositive ${idx + 1}`}
                    image={slide.image}
                    imageAlt={slide.imageAlt}
                    onUpload={(e) => handleSectionImageUpload(hero.id, e, idx)}
                    onChange={(patch) => setSectionImage(hero.id, patch, idx)}
                  />
                ))}

              {hero && about && <hr className="border-slate-200" />}

              {about && (
                <SectionImageField
                  idPrefix="img-about"
                  label="Image de présentation (À propos)"
                  sectionName="À propos"
                  image={about.content.image}
                  imageAlt={about.content.imageAlt}
                  onUpload={(e) => handleSectionImageUpload(about.id, e)}
                  onChange={(patch) => setSectionImage(about.id, patch)}
                />
              )}

              {/* The services items' pictures (step 51, decision `section-models-item-images`):
                  only the section models of a custom design show them. */}
              {customDesign && services && services.content.items.length > 0 && (
                <>
                  <hr className="border-slate-200" />
                  <p className="text-xs text-slate-600">
                    Photos des services : facultatives, affichées par le modèle de la section
                    Services du design sur mesure (sinon son illustration).
                  </p>
                  {services.content.items.map((item, idx) => (
                    <SectionImageField
                      key={`img-service-${idx}`}
                      idPrefix={`img-service-${idx + 1}`}
                      label={`Photo du service ${idx + 1} (${item.title || 'sans titre'})`}
                      sectionName={`Service ${idx + 1}`}
                      image={item.image ?? ''}
                      imageAlt={item.imageAlt ?? ''}
                      onUpload={(e) => handleSectionImageUpload(services.id, e, idx)}
                      onChange={(patch) => setSectionImage(services.id, patch, idx)}
                    />
                  ))}
                </>
              )}
            </div>
          )}
        </MotionBlock>

        {/* Right Gallery Preview Frame */}
        <MotionBlock
          variant="scale"
          delay={0.12}
          className="studio-surface overflow-hidden rounded-2xl xl:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-4 py-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              </div>
              <div className="truncate rounded-md border border-slate-200 bg-white px-3 py-1 font-mono text-xs text-slate-600">
                {domainUrl}
              </div>
            </div>

            <div
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
              role="group"
              aria-label="Format d'aperçu"
            >
              {PREVIEW_DEVICE_TABS.map(({ device: tab, Icon }) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDevice(tab)}
                  aria-pressed={device === tab}
                  aria-label={PREVIEW_DEVICE_LABELS[tab]}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all cursor-pointer ${
                    device === tab ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {/* At 375 px only the icons show; the label stays the button's name. */}
                  <span className="hidden sm:inline" aria-hidden="true">
                    {PREVIEW_DEVICE_LABELS[tab]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="studio-dot-stage flex min-h-[640px] justify-center p-4 sm:p-5">
            <div
              className={`w-full overflow-hidden rounded-xl border border-slate-900/12 bg-white shadow-xl transition-[max-width] duration-300 ${
                device === 'mobile' ? 'max-w-[390px]' : 'max-w-full'
              }`}
            >
              {previewHtml ? (
                <SitePreviewFrame
                  html={previewHtml}
                  path={previewPath}
                  onNavigate={onPreviewPathChange}
                  renderWidth={device === 'large' ? PREVIEW_LARGE_WIDTH : undefined}
                  title={`Aperçu du site ${plan.businessName}`}
                />
              ) : (
                <p role="alert" className="p-8 text-center text-sm text-red-700">
                  L’aperçu n’a pas pu être affiché. Vos modifications restent enregistrées.
                </p>
              )}
            </div>
          </div>
        </MotionBlock>
      </div>
    </div>
  );
}
