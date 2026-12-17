// The view a site template is filled with (step 38, T072): built from the plan by one shared
// function, so the server and the Step 6 preview fill the same values. The French labels the
// template shows (navigation, section eyebrows) are here, not in the template, so every template
// and step 37's custom designs say the same thing. Everything in it is plain data; the template
// engine escapes it.
import { brandInitials } from './brands.js';
import { faqGroups } from './faq.js';
import {
  dayHoursText,
  frenchRange,
  groupedWeek,
  hasOpenDay,
  isClosedDay,
  mapLinks,
  todayIndex,
  WEEK_DAYS,
} from './hours.js';
import {
  GALLERY_TEASER_IMAGES,
  heroSlides,
  resolvePlanDesign,
  sectionModel,
  type PlanSection,
  type SectionType,
  type SitePlanV2,
} from './plan.js';
import { DEFAULT_REASSURANCE } from './reassurance.js';
import { LEGAL_PAGE_PATH } from './site-legal.js';
import { legalSections } from './site-legal-text.js';
import { socialLinks, type SiteSocials, whatsappLink } from './socials.js';
import type { SiteTheme } from './sector.js';
import {
  INFO_PATHS,
  SHOP_PATH,
  SHOWCASE_PAGES,
  SHOWCASE_PATHS,
  type ArrivalsTabView,
  type CategoryCardView,
  type InfoPage,
  type ProductCardView,
  type ShopMenuItem,
  type ShowcasePage,
} from './shop-view.js';

/** The template every site uses until step 42 adds a choice (decision `template-folders`). */
export const DEFAULT_TEMPLATE = 'classic';

/** Navigation label of each section type (the hero is « Accueil », the footer is not listed). */
export const SECTION_NAV_LABELS: Record<SectionType, string> = {
  hero: 'Accueil',
  about: 'À propos',
  services: 'Services',
  gallery: 'Galerie',
  hours: '',
  map: '',
  contact: 'Contact',
  footer: '',
};

/** The small uppercase line above each section's title. */
export const SECTION_EYEBROWS: Record<SectionType, string> = {
  hero: '',
  about: 'Notre histoire',
  services: 'Nos prestations',
  gallery: 'En images',
  hours: 'Quand venir',
  map: 'Nous trouver',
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
/** The home page's call-to-action band (Lina's « Prête à composer votre vestiaire idéal ? »). */
const CTA_SECTION = { id: 'cta', type: 'cta', anchor: 's-cta', eyebrow: 'Parlons-en' };
/**
 * Pack 2's « Nouveautés par rayon » (Lina's 7.5, decision `lina-home-blocks`): in place of the
 * home page's about teaser, one tab per level-1 category with its newest products.
 */
const ARRIVALS_SECTION = {
  id: 'arrivals',
  type: 'arrivals',
  anchor: 's-arrivals',
  eyebrow: 'Nouveautés récentes',
  title: 'Les dernières arrivées par rayon',
};
/**
 * Pack 2's partner brands carousel (Lina's 7.8 « Nos maisons partenaires »): in place of the home
 * page's call-to-action band, when the owner entered brands in Step 6.
 */
const BRANDS_SECTION = {
  id: 'brands',
  type: 'brands',
  anchor: 's-brands',
  eyebrow: 'Nos maisons partenaires',
  title: 'Les marques que nous avons choisies',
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
  /**
   * Pack 2, home page: the category cards, the « Nos essentiels » products and the « Nouveautés par
   * rayon » tabs (each empty: no block).
   */
  shopHome?: {
    categories: readonly CategoryCardView[];
    products: readonly ProductCardView[];
    arrivals?: readonly ArrivalsTabView[];
  };
  /** Pack 2: the level-1 categories of the header's « Boutique » menu and the footer. */
  shopMenu?: readonly ShopMenuItem[];
  /**
   * A showcase page (`/a-propos`, `/services`, `/contact`, decision `showcase-pages`): Lina's page
   * band, then the plan's section of that type in full. Ignored when the plan has no such section
   * (`renderSitePage()` shows « Page introuvable » instead).
   */
  page?: ShowcasePage | null;
  /**
   * An information page (`/mentions-legales`, `/faq`, decision `lina-extra-pages`): its page band,
   * then the legal text or the questions. The FAQ is ignored when the plan has no questions.
   */
  infoPage?: InfoPage | null;
  /**
   * The shop has customer accounts (every Pack 2 site since step 38, T080): the privacy policy
   * covers them.
   */
  hasAccounts?: boolean;
  /**
   * A shop page's section (`shopPageView()`) or the « Page introuvable » one (`notFoundSection()`):
   * the page shows it instead of the plan's sections.
   */
  pageSection?: Record<string, unknown>;
  /** The copyright year (the current one by default; fixed in tests). */
  year?: number;
  /** The business's social links (round buttons in the footer, a WhatsApp card on the contact page). */
  socials?: SiteSocials | null;
  /** The time today's opening hours are highlighted at (tests); now by default. */
  now?: Date;
  /**
   * Under a custom design (step 51, decision `section-models-design`): the hero and the services
   * render in their section model (`sectionModel()`, picked by `siteId` when they name none), the
   * variant of the platform's model blocks (`templates/section-models.html`).
   */
  sectionModels?: { siteId?: string } | null;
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

/** How many services the home page lists before « Voir toutes nos prestations ». */
export const HOME_SERVICES = 3;

/** The page band of each showcase page (Lina's `about.html`): its title, the crumb is the nav label. */
const PAGE_TITLES: Record<ShowcasePage, string> = {
  about: 'Notre histoire',
  services: 'Nos prestations',
  gallery: 'Galerie photos',
  contact: 'Contactez-nous',
};

/** The eyebrow of a section on its own page, under a band that already has its usual line. */
const PAGE_EYEBROWS: Partial<Record<SectionType, string>> = {
  about: 'Qui sommes-nous',
  services: 'Notre savoir-faire',
  gallery: 'Nos photos',
};

/** The page band of each information page. */
const INFO_BANDS: Record<InfoPage, { label: string; title: string }> = {
  legal: { label: 'Mentions légales', title: 'Informations légales' },
  faq: { label: 'FAQ', title: 'Questions fréquentes' },
};

function infoIntro(page: InfoPage, hasShop: boolean): string {
  if (page === 'faq') return 'Les réponses aux questions que l’on nous pose le plus souvent.';
  return hasShop
    ? 'Mentions légales, protection de vos données, conditions de vente, livraison et retours.'
    : 'Mentions légales et protection de vos données personnelles.';
}

/** The band's line under the title, for a business `name`. */
function pageIntro(page: ShowcasePage, name: string, tagline: string): string {
  switch (page) {
    case 'about':
      return tagline || `Découvrez l’histoire de ${name}.`;
    case 'services':
      return `Tout ce que ${name} vous propose.`;
    case 'gallery':
      return `Découvrez ${name} en images.`;
    case 'contact':
      return 'Une question, une demande ? Écrivez-nous ou appelez-nous : nous vous répondons rapidement.';
  }
}

const isShowcaseType = (type: SectionType): type is ShowcasePage =>
  (SHOWCASE_PAGES as readonly string[]).includes(type);

/**
 * A section that has something to show (step 21): a gallery needs a photo, opening hours an open
 * day. The others always have.
 */
function showsSomething(section: PlanSection): boolean {
  if (section.type === 'gallery') return section.content.images.length > 0;
  if (section.type === 'hours') return hasOpenDay(section.content.days);
  return true;
}

/**
 * The section a showcase page shows (`/a-propos`, `/services`, `/galerie`, `/contact`): the plan's
 * first section of that type, if it has something to show; else undefined (no page, no menu link).
 */
export function showcasePageSection(
  plan: Pick<SitePlanV2, 'pages'>,
  page: ShowcasePage,
): PlanSection | undefined {
  const section = (plan.pages[0]?.sections ?? []).find((s) => s.type === page);
  return section && showsSomething(section) ? section : undefined;
}

/**
 * The opening hours and the map link (step 21, decision `section-pages`) are on the Contact page,
 * under the contact details; on the home page when the plan has no contact section.
 */
const CONTACT_EXTRAS: readonly SectionType[] = ['hours', 'map'];

/** The anchor of the reassurance strip, on every page (the Step 6 preview scrolls to it). */
export const REASSURANCE_ANCHOR = 'sf-reassure';

/**
 * The page that shows this section in full, with its anchor, for the Step 6 preview (step 38,
 * decision `showcase-pages`): the first about, services or contact section has its own page, the
 * hero and the footer are on the home page. A section no page shows (a second one of a type) and
 * an unknown id give the home page.
 */
export function sectionPagePath(plan: SitePlanV2, sectionId: string): string {
  const content = plan.pages[0]?.sections ?? [];
  const section = content.find((s) => s.id === sectionId);
  if (!section) return '/';
  if (isShowcaseType(section.type)) {
    return showcasePageSection(plan, section.type) === section
      ? `${SHOWCASE_PATHS[section.type]}#s-${section.id}`
      : '/';
  }
  if (CONTACT_EXTRAS.includes(section.type)) {
    const shown = content.find((s) => s.type === section.type) === section;
    if (!shown || !showsSomething(section)) return '/';
    return showcasePageSection(plan, 'contact')
      ? `${SHOWCASE_PATHS.contact}#s-${section.id}`
      : `/#s-${section.id}`;
  }
  return section.type === 'hero' || section.type === 'footer' ? `/#s-${section.id}` : '/';
}

/** The « Page introuvable » section of a path the site doesn't have (HTTP 404, in the site's look). */
export function notFoundSection(): Record<string, unknown> {
  return {
    id: 'introuvable',
    type: 'notfound',
    anchor: 's-introuvable',
    title: 'Page introuvable',
    intro: 'Cette page n’existe pas ou n’existe plus.',
    breadcrumbs: [{ label: 'Accueil', href: '/' }],
    homeHref: '/',
  };
}

/** The id of hero slide `index` (0-based) in the page: `s-<section id>-<n>`, from 1. */
export function heroSlideAnchor(sectionId: string, index: number): string {
  return `s-${sectionId}-${index + 1}`;
}

/** Links of the plan's pages, for the hero's buttons and the home page's blocks. */
interface PageLinks {
  about?: string;
  services?: string;
  gallery?: string;
  contact?: string;
}

/**
 * The view of a section. `teaser` is the home page's short version of an about or services
 * section (first paragraph, first services, a link to its page); on its own page it is whole.
 */
function sectionView(
  section: PlanSection,
  links: PageLinks,
  teaser = false,
  page = false,
  today = 0,
) {
  const base = {
    id: section.id,
    type: section.type,
    variant: section.variant,
    anchor: `s-${section.id}`,
    // On its own page the band already says « Notre histoire »…: the section gets another line.
    eyebrow: (!teaser && page && PAGE_EYEBROWS[section.type]) || SECTION_EYEBROWS[section.type],
    teaser,
  };
  switch (section.type) {
    case 'hero': {
      const c = section.content;
      const ctaHref = links.contact ?? links.services ?? '';
      // Lina's carousel (decision `lina-hero-slides`): 1 to 3 slides, each with both buttons.
      // Slide 1's title is the page's h1, the others h2.
      const all = heroSlides(c);
      const slides = all.map((slide, index) => ({
        title: slide.title,
        subtitle: slide.subtitle,
        image: slide.image,
        imageAlt: slide.imageAlt,
        ctaLabel: ctaHref ? slide.ctaLabel || 'Nous contacter' : '',
        ctaHref,
        moreLabel: links.about ? 'Découvrir' : '',
        moreHref: links.about ?? '',
        first: index === 0,
        // The Step 6 frame scrolls to the slide being edited (`/#s-<id>-2`).
        anchor: heroSlideAnchor(section.id, index),
        // The first picture is the page's largest one: never lazy.
        loading: index === 0 ? 'eager' : 'lazy',
        label: `Diapositive ${index + 1} sur ${all.length}`,
      }));
      return {
        // Slide 1's fields on the section (the page's description reads its subtitle), under the
        // section's own (its anchor is the section's, not the slide's).
        ...slides[0],
        ...base,
        slides,
        multiple: slides.length > 1,
        highlights: c.highlights,
      };
    }
    case 'about': {
      const c = section.content;
      const all = paragraphs(c.story);
      return {
        ...base,
        title: c.title,
        paragraphs: teaser ? all.slice(0, 1) : all,
        image: c.image,
        imageAlt: c.imageAlt,
        values: teaser ? [] : c.values,
        // The split layout: the first highlight as a quote, the others as value cards.
        quote: teaser ? null : (c.values[0] ?? null),
        cards: teaser ? [] : c.values.slice(1),
        moreHref: teaser ? (links.about ?? '') : '',
      };
    }
    case 'services': {
      const c = section.content;
      const items = teaser ? c.items.slice(0, HOME_SERVICES) : c.items;
      return {
        ...base,
        title: c.title,
        intro: c.intro,
        items: items.map((item) => ({
          title: item.title,
          description: item.description,
          price: item.priceHint,
          // Step 51 (decision `section-models-item-images`): the client's picture, shown by the
          // section models only; below the fold, so always lazy.
          image: item.image?.trim() ?? '',
          imageAlt: item.imageAlt ?? '',
          loading: 'lazy',
        })),
        moreHref: teaser ? (links.services ?? '') : '',
      };
    }
    case 'gallery': {
      const c = section.content;
      const images = teaser ? c.images.slice(0, GALLERY_TEASER_IMAGES) : c.images;
      return {
        ...base,
        title: c.title,
        intro: c.intro,
        images: images.map((image, index) => ({
          image: image.image,
          imageAlt: image.imageAlt,
          caption: image.caption,
          // The first photo of the gallery's own page is large in the mosaic: never lazy there.
          loading: !teaser && index === 0 ? 'eager' : 'lazy',
        })),
        count: c.images.length,
        moreHref: teaser ? (links.gallery ?? '') : '',
      };
    }
    case 'hours': {
      const c = section.content;
      return {
        ...base,
        title: c.title,
        note: c.note,
        days: c.days.map((day, index) => ({
          name: WEEK_DAYS[index],
          closed: isClosedDay(day),
          text: dayHoursText(day),
          ranges: isClosedDay(day)
            ? []
            : day.ranges.map((range) => ({
                open: range.open,
                close: range.close,
                text: frenchRange(range),
              })),
          today: index === today,
          current: index === today ? 'date' : 'false',
        })),
      };
    }
    case 'map': {
      const c = section.content;
      const map = mapLinks(c.address);
      return {
        ...base,
        title: c.title,
        address: c.address,
        label: c.label,
        osmHref: map.osm,
        googleHref: map.google,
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
 * The template view of a page of a site (decision `showcase-pages`): the site's name, logo and
 * palette, the announcement bar, the navigation (Accueil, Boutique on Pack 2, then a page per
 * about, services and contact section, the current one marked), the page's sections, the
 * reassurance strip and the footer. The home page has the hero, Pack 2's shop blocks, the about
 * and services teasers and a call-to-action band; a showcase page has Lina's page band and its
 * section in full; a shop page has its own section. The sections come from the plan's first page
 * with their variant resolved (plans saved before step 35 have none). Old plans of every v2 shape
 * go through.
 */
/** The plan with each hero and services section's variant set to its section model (step 51). */
function withSectionModels<P extends SitePlanV2>(plan: P, siteId = ''): P {
  return {
    ...plan,
    pages: plan.pages.map((page) => ({
      ...page,
      sections: page.sections.map((section): PlanSection => {
        if (section.type === 'hero') return { ...section, variant: sectionModel(section, siteId) };
        if (section.type === 'services') {
          return { ...section, variant: sectionModel(section, siteId) };
        }
        return section;
      }),
    })),
  };
}

export function planToTemplateView(input: SiteViewInput, pageSlug?: string) {
  const resolved = resolvePlanDesign(input.plan);
  const plan = input.sectionModels
    ? withSectionModels(resolved, input.sectionModels.siteId)
    : resolved;
  const planPage = plan.pages.find((p) => p.slug === pageSlug) ?? plan.pages[0];
  const content = planPage.sections.filter((s) => s.type !== 'footer');
  // The first section of each showcase type has its page (a gallery once it has a photo).
  const pageSections = new Map<ShowcasePage, PlanSection>();
  for (const section of content) {
    if (
      isShowcaseType(section.type) &&
      !pageSections.has(section.type) &&
      showcasePageSection({ pages: [planPage] }, section.type) === section
    ) {
      pageSections.set(section.type, section);
    }
  }
  // The opening hours and the map link: the first of each, when it has something to show.
  const extras = content.filter(
    (section, index) =>
      CONTACT_EXTRAS.includes(section.type) &&
      content.findIndex((s) => s.type === section.type) === index &&
      showsSomething(section),
  );
  const hoursSection = extras.find((s) => s.type === 'hours') as
    Extract<PlanSection, { type: 'hours' }> | undefined;
  const today = todayIndex(input.now);
  const links: PageLinks = {};
  for (const page of pageSections.keys()) links[page] = SHOWCASE_PATHS[page];
  const showcase = !input.pageSection && input.page ? pageSections.get(input.page) : undefined;
  const current: ShowcasePage | null = showcase ? (input.page ?? null) : null;
  const faq = plan.faq ?? [];
  const info: InfoPage | null =
    !input.pageSection && !showcase && input.infoPage && (input.infoPage !== 'faq' || faq.length)
      ? input.infoPage
      : null;
  const home = !input.pageSection && !showcase && !info;
  // `/connexion` and `/compte` (T080) are the customer's, not the shop's: « Boutique » isn't current.
  const accountPage = input.pageSection?.type === 'login' || input.pageSection?.type === 'account';
  const shopPage = Boolean(
    input.pageSection && input.pageSection.type !== 'notfound' && !accountPage,
  );

  const shopMenu = input.hasShop ? [...(input.shopMenu ?? [])] : [];
  const nav: { label: string; href: string; current: string; menu: ShopMenuItem[] }[] = [
    { label: 'Accueil', href: '/', current: home ? 'page' : 'false', menu: [] },
  ];
  if (input.hasShop) {
    nav.push({
      label: 'Boutique',
      href: SHOP_PATH,
      current: shopPage ? 'page' : 'false',
      menu: shopMenu,
    });
  }
  for (const [page] of pageSections) {
    nav.push({
      label: SECTION_NAV_LABELS[page],
      href: SHOWCASE_PATHS[page],
      current: page === current ? 'page' : 'false',
      menu: [],
    });
  }

  const contact = pageSections.get('contact')?.content as
    Extract<PlanSection, { type: 'contact' }>['content'] | undefined;
  const city = contact ? cityOf(contact.address) : '';
  const phone = contact?.phone.trim() ?? '';
  const tagline = plan.tagline?.trim() ?? '';
  const social = socialLinks(input.socials);
  const whatsappHref = input.socials?.whatsapp ? whatsappLink(input.socials.whatsapp) : null;

  let sections: Record<string, unknown>[];
  if (input.pageSection && accountPage) {
    // « Mot de passe oublié ? » and the account's help blocks send the customer to the shop.
    const email = contact?.email.trim() ?? '';
    sections = [
      {
        ...input.pageSection,
        shopName: plan.businessName,
        help: {
          phone,
          phoneHref: phoneHref(phone),
          email,
          contactHref: links.contact ?? '',
        },
      },
    ];
  } else if (input.pageSection) {
    sections = [input.pageSection];
  } else if (info === 'legal') {
    const email = contact?.email.trim() ?? '';
    sections = [
      {
        id: 'legal',
        type: 'legal',
        anchor: 's-legal',
        sections: legalSections({
          name: plan.businessName,
          address: contact?.address,
          phone,
          email,
          legal: plan.legal,
          hasShop: input.hasShop,
          hasAccounts: input.hasAccounts,
        }),
        phone,
        phoneHref: phoneHref(phone),
        email,
      },
    ];
  } else if (info === 'faq') {
    const groups = faqGroups(faq);
    sections = [
      {
        id: 'faq',
        type: 'faq',
        anchor: 's-faq',
        groups: groups.map((group, index) => ({
          title: group.title,
          anchor: `faq-${index + 1}`,
          items: group.items.map((item) => ({
            question: item.question,
            paragraphs: paragraphs(item.answer),
          })),
        })),
        // Lina's topic links, when there is more than one topic.
        topics: groups.length > 1,
        contactHref: links.contact ?? '',
        phone,
        phoneHref: phoneHref(phone),
        whatsappHref: whatsappHref ?? '',
      },
    ];
  } else if (showcase) {
    const shown = sectionView(showcase, links, false, true);
    // The opening hours section replaces the contact's free text (step 21).
    sections = [current === 'contact' && hoursSection ? { ...shown, hours: '' } : shown];
    // The opening hours and the map link under the contact details (decision `section-pages`).
    if (current === 'contact') {
      for (const extra of extras) sections.push(sectionView(extra, links, false, true, today));
    }
  } else {
    sections = [];
    // Pack 2 (decision `lina-home-blocks`): « Nouveautés par rayon » takes the about teaser's place
    // (the teaser stays while no product shows).
    const tabs = (input.hasShop && input.shopHome?.arrivals) || [];
    const arrivals = tabs.length
      ? {
          ...ARRIVALS_SECTION,
          intro: `Les derniers produits arrivés chez ${plan.businessName}, rayon par rayon.`,
          tabs: tabs.length > 1,
          categories: tabs,
        }
      : null;
    for (const section of content) {
      if (section.type === 'hero') sections.push(sectionView(section, links));
      else if (section.type === 'about' && arrivals) {
        if (pageSections.get('about') === section) sections.push(arrivals);
      }
      // Without a contact page, the opening hours and the map link stay on the home page.
      else if (extras.includes(section) && !pageSections.has('contact')) {
        sections.push(sectionView(section, links, false, false, today));
      }
      // The home page has a short about, services and gallery; contact is on its own page.
      else if (
        section.type !== 'contact' &&
        pageSections.get(section.type as ShowcasePage) === section
      ) {
        sections.push(sectionView(section, links, true));
      }
    }
    // A plan without an about section still shows the tabs, after the shop's blocks.
    if (arrivals && !pageSections.has('about')) sections.push(arrivals);
    if (input.hasShop && input.shopHome) {
      const blocks: Record<string, unknown>[] = [];
      if (input.shopHome.categories.length) {
        blocks.push({ ...CATEGORIES_SECTION, categories: input.shopHome.categories });
      }
      if (input.shopHome.products.length) {
        blocks.push({ ...SHOP_SECTION, products: input.shopHome.products });
      }
      const afterHero = sections[0]?.type === 'hero' ? 1 : 0;
      sections.splice(afterHero, 0, ...blocks);
    }
  }

  // Pack 2's home page: the partner brands carousel in the band's place, when there are brands.
  const brands = home && input.hasShop ? (plan.brands ?? []) : [];
  if (brands.length) {
    sections.push({
      ...BRANDS_SECTION,
      intro: `Les créateurs et les maisons que ${plan.businessName} vous fait découvrir.`,
      brands: brands.map((brand) => ({
        name: brand.name,
        text: brand.text,
        place: brand.place,
        image: brand.image,
        imageAlt: brand.imageAlt.trim() || brand.name,
        initials: brandInitials(brand.name),
      })),
    });
  }
  // Lina's dark call-to-action band, on the home, about and services pages (not on contact).
  else if (links.contact && !input.pageSection && !info && current !== 'contact') {
    sections.push({
      ...CTA_SECTION,
      title: 'Un projet, une question ?',
      intro: `${plan.businessName} vous répond avec plaisir.`,
      ctaLabel: 'Nous contacter',
      ctaHref: links.contact,
      moreLabel: input.hasShop
        ? 'Découvrir la boutique'
        : links.services && current !== 'services'
          ? 'Nos prestations'
          : '',
      moreHref: input.hasShop ? SHOP_PATH : (links.services ?? ''),
    });
  }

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
    page: {
      home,
      name:
        current ??
        info ??
        (home ? 'home' : accountPage ? 'account' : shopPage ? 'shop' : 'notfound'),
    },
    /** Lina's page band of a showcase or information page (the shop pages draw their own). */
    pageBand: current
      ? {
          breadcrumbs: [{ label: 'Accueil', href: '/' }],
          label: SECTION_NAV_LABELS[current],
          title: PAGE_TITLES[current],
          intro: pageIntro(current, plan.businessName, tagline),
        }
      : info
        ? {
            breadcrumbs: [{ label: 'Accueil', href: '/' }],
            label: INFO_BANDS[info].label,
            title: INFO_BANDS[info].title,
            intro: infoIntro(info, Boolean(input.hasShop)),
          }
        : null,
    nav,
    shopMenu,
    contact: contact
      ? {
          address: contact.address,
          phone,
          phoneHref: phoneHref(phone),
          email: contact.email,
          // The opening hours section replaces the contact's free text (step 21).
          hours: hoursSection ? '' : contact.hours,
        }
      : null,
    /** The opening hours section's week, grouped for the footer (step 21); null without one. */
    hours: hoursSection
      ? { lines: groupedWeek(hoursSection.content.days), note: hoursSection.content.note }
      : null,
    sections,
    /** Round buttons in the footer (`icon` is the network, drawn by `{{> icon}}`); null when none. */
    socials: social.length
      ? social.map((link) => ({
          icon: link.network,
          label: link.label,
          href: link.href,
          name: `${link.label} de ${plan.businessName} (nouvel onglet)`,
        }))
      : null,
    /** The contact page's WhatsApp card. */
    whatsapp:
      whatsappHref && input.socials?.whatsapp
        ? { href: whatsappHref, number: input.socials.whatsapp.trim() }
        : null,
    /** The footer's links to the FAQ (only with questions) and the legal page's sections. */
    infoLinks: [...(faq.length ? [{ label: 'Questions fréquentes', href: INFO_PATHS.faq }] : [])],
    legalLinks: [
      { label: 'Mentions légales', href: LEGAL_PAGE_PATH },
      { label: 'Confidentialité', href: `${LEGAL_PAGE_PATH}#confidentialite` },
      ...(input.hasShop ? [{ label: 'CGV', href: `${LEGAL_PAGE_PATH}#cgv` }] : []),
    ],
    // The plan's own strip (written by the AI, edited in Step 6), else the sector's fixed set.
    reassurance: [...(plan.reassurance ?? DEFAULT_REASSURANCE[plan.sector])],
    footer: planPage.sections.filter((s) => s.type === 'footer').map((s) => sectionView(s, links)),
  };
}

export type SiteTemplateView = ReturnType<typeof planToTemplateView>;
