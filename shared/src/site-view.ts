// The view a site template is filled with (step 38, T072): built from the plan by one shared
// function, so the server and the Step 6 preview fill the same values. The French labels the
// template shows (navigation, section eyebrows) are here, not in the template, so every template
// and step 37's custom designs say the same thing. Everything in it is plain data; the template
// engine escapes it.
import { resolvePlanDesign, type PlanSection, type SectionType, type SitePlanV2 } from './plan.js';
import type { SiteTheme } from './sector.js';
import {
  SHOP_PATH,
  type CategoryCardView,
  type ProductCardView,
  type ShopMenuItem,
} from './shop-view.js';

/** The template every site uses until step 42 adds a choice (decision `template-folders`). */
export const DEFAULT_TEMPLATE = 'classic';

/** Navigation label of each section type (the hero is « Accueil », the footer is not listed). */
export const SECTION_NAV_LABELS: Record<SectionType, string> = {
  hero: 'Accueil',
  about: 'À propos',
  services: 'Services',
  contact: 'Contact',
  footer: '',
};

/** The small uppercase line above each section's title. */
export const SECTION_EYEBROWS: Record<SectionType, string> = {
  hero: '',
  about: 'Notre histoire',
  services: 'Nos prestations',
  contact: 'Nous trouver',
  footer: '',
};

/**
 * The shop's blocks on the home page (Pack 2), as Lina's `index.html`: pseudo-sections the
 * template defines as `categories` (« Explorez par catégorie ») and `shop` (« Nos essentiels »).
 */
const CATEGORIES_SECTION = {
  id: 'categories',
  type: 'categories',
  anchor: 's-categories',
  eyebrow: 'Nos rayons',
  title: 'Explorez par catégorie',
  href: SHOP_PATH,
};
const SHOP_SECTION = {
  id: 'selection',
  type: 'shop',
  anchor: 's-selection',
  eyebrow: 'Sélection du moment',
  title: 'Nos essentiels',
  intro: 'Nos derniers produits, à commander directement en ligne.',
  href: SHOP_PATH,
};

export interface SiteViewInput {
  plan: SitePlanV2;
  /** The logo's URL (`/api/…`), when the site has one. */
  logoUrl?: string | null;
  logoAlt?: string | null;
  /** Shown at the bottom of the footer, e.g. `les-bles-dor.fr`. */
  domain?: string | null;
  /** Pack 2: the header shows the cart and « Boutique ». */
  hasShop?: boolean;
  /** Pack 2, home page: the category cards and the « Nos essentiels » products (none: no block). */
  shopHome?: { categories: readonly CategoryCardView[]; products: readonly ProductCardView[] };
  /** Pack 2: the level-1 categories of the header's « Boutique » menu and the footer. */
  shopMenu?: readonly ShopMenuItem[];
  /**
   * A shop page's section (`shopPageView()`): the page shows it instead of the plan's sections,
   * and the navigation links back to the home page's sections (`/#s-…`).
   */
  pageSection?: Record<string, unknown>;
  /** The copyright year (the current one by default; fixed in tests). */
  year?: number;
}

/** `04 78 12 34 56` → `+33478123456`-style digits for a `tel:` link. */
function phoneHref(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

/** The town of an address `12 rue X, 69001 Lyon` → `Lyon`. */
export function cityOf(address: string): string {
  const last = address.split(',').pop()?.trim() ?? '';
  return last.replace(/^\d{4,5}\s+/, '').trim();
}

function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n|\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function sectionView(section: PlanSection, anchors: Partial<Record<SectionType, string>>) {
  const base = {
    id: section.id,
    type: section.type,
    variant: section.variant,
    anchor: `s-${section.id}`,
    eyebrow: SECTION_EYEBROWS[section.type],
    navLabel: SECTION_NAV_LABELS[section.type],
  };
  switch (section.type) {
    case 'hero': {
      const c = section.content;
      const ctaAnchor = anchors.contact ?? anchors.services ?? '';
      return {
        ...base,
        title: c.title,
        subtitle: c.subtitle,
        image: c.image,
        imageAlt: c.imageAlt,
        highlights: c.highlights,
        ctaLabel: ctaAnchor ? c.ctaLabel || 'Nous contacter' : '',
        ctaAnchor,
        moreLabel: anchors.about ? 'Découvrir' : '',
        moreAnchor: anchors.about ?? '',
      };
    }
    case 'about': {
      const c = section.content;
      return {
        ...base,
        title: c.title,
        paragraphs: paragraphs(c.story),
        image: c.image,
        imageAlt: c.imageAlt,
        values: c.values,
      };
    }
    case 'services': {
      const c = section.content;
      return {
        ...base,
        title: c.title,
        intro: c.intro,
        items: c.items.map((item) => ({
          title: item.title,
          description: item.description,
          price: item.priceHint,
        })),
      };
    }
    case 'contact': {
      const c = section.content;
      return {
        ...base,
        title: c.title,
        intro: c.intro,
        address: c.address,
        phone: c.phone,
        phoneHref: phoneHref(c.phone),
        email: c.email,
        hours: c.hours,
      };
    }
    case 'footer':
      return { ...base, text: section.content.text };
  }
}

/**
 * The template view of a plan's page (the first page by default): the site's name, logo and
 * palette, the announcement bar, the navigation, and the sections in order with their variant
 * resolved (plans saved before step 35 have none). Old plans of every v2 shape go through.
 */
export function planToTemplateView(input: SiteViewInput, pageSlug?: string) {
  const plan = resolvePlanDesign(input.plan);
  const page = plan.pages.find((p) => p.slug === pageSlug) ?? plan.pages[0];
  const anchors: Partial<Record<SectionType, string>> = {};
  for (const section of page.sections) anchors[section.type] ??= `s-${section.id}`;
  const content = page.sections.filter((s) => s.type !== 'footer');
  const home = !input.pageSection;
  const homeSections: Record<string, unknown>[] = content.map((s) => sectionView(s, anchors));
  // The navigation: one entry per section of the home page, « Boutique » second on a Pack 2 site
  // (its own page, with the categories' menu). On a shop page the home page's entries lead back
  // to it.
  const shopMenu = input.hasShop ? [...(input.shopMenu ?? [])] : [];
  const nav: { label: string; href: string; current: string; menu: ShopMenuItem[] }[] = homeSections
    .filter((s) => typeof s.navLabel === 'string' && s.navLabel)
    .map((s) => ({
      label: s.navLabel as string,
      href: `${home ? '' : '/'}#${s.anchor as string}`,
      current: 'false',
      menu: [],
    }));
  const afterHero = content[0]?.type === 'hero' ? 1 : 0;
  if (input.hasShop) {
    nav.splice(Math.min(afterHero, nav.length), 0, {
      label: 'Boutique',
      href: SHOP_PATH,
      current: home ? 'false' : 'page',
      menu: shopMenu,
    });
  }
  if (home && input.hasShop && input.shopHome) {
    const blocks: Record<string, unknown>[] = [];
    if (input.shopHome.categories.length) {
      blocks.push({ ...CATEGORIES_SECTION, categories: input.shopHome.categories });
    }
    if (input.shopHome.products.length) {
      blocks.push({ ...SHOP_SECTION, products: input.shopHome.products });
    }
    homeSections.splice(afterHero, 0, ...blocks);
  }
  const sections = input.pageSection ? [input.pageSection] : homeSections;
  const contact = page.sections.find((s) => s.type === 'contact')?.content;
  const city = contact ? cityOf(contact.address) : '';
  const phone = contact?.phone.trim() ?? '';

  return {
    lang: 'fr',
    theme: plan.theme as SiteTheme,
    site: {
      name: plan.businessName,
      tagline: plan.tagline,
      logo: input.logoUrl ?? '',
      logoAlt: input.logoAlt || `Logo de ${plan.businessName}`,
      domain: input.domain ?? '',
      year: input.year ?? new Date().getFullYear(),
      shop: Boolean(input.hasShop),
    },
    palette: plan.palette,
    announcement: phone || city ? { city, phone, phoneHref: phoneHref(phone) } : null,
    page: { home },
    nav,
    shopMenu,
    contact: contact
      ? {
          address: contact.address,
          phone,
          phoneHref: phoneHref(phone),
          email: contact.email,
          hours: contact.hours,
        }
      : null,
    sections,
    footer: page.sections.filter((s) => s.type === 'footer').map((s) => sectionView(s, anchors)),
  };
}

export type SiteTemplateView = ReturnType<typeof planToTemplateView>;
