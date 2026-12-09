import {
  DEFAULT_REASSURANCE,
  detectSector,
  HOME_PAGE,
  PLAN_VERSION,
  STYLE_VARIANTS,
  type FaqItem,
  type HeroSlide,
  type SitePlanV2,
} from '@siteforge/shared';
import type { GenerationInput, SiteGenerator } from '../generation.types';
import { type SectorTemplate, sectorTemplate } from './sector-templates';
import { buildStubFaq } from './stub-faq';

export const STUB_SOURCE = 'stub-generator';

/** Cuts `text` to `max` characters, ending with an ellipsis when it was longer. */
function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * Provisional generator (T009): a fixed plan per business sector, filled with the client's own
 * name, description and contact details. Since step 35 it also sets the sector (`detectSector` on
 * the activity and description) and each section's variant (the style's row of `STYLE_VARIANTS`);
 * since step 38 the sector's reassurance strip (`DEFAULT_REASSURANCE`) and a fixed FAQ
 * (`buildStubFaq()`).
 * Used while `GEMINI_API_KEY` is unset. Its output goes through the same validation as Gemini's
 * (`GenerationService`).
 */
export class StubGenerator implements SiteGenerator {
  readonly name = 'stub';

  generate(input: GenerationInput): Promise<SitePlanV2> {
    return Promise.resolve(buildStubPlan(input, new Date()));
  }

  /** The FAQ draft of a site that has none (step 38): the stub's fixed questions. */
  generateFaq(input: GenerationInput): Promise<{ faq: FaqItem[] }> {
    return Promise.resolve({ faq: buildStubFaq(input) });
  }
}

/**
 * The hero's slides 2 and 3 (step 38, decision `lina-hero-slides`), from the sector's template:
 * its first service, then an invitation to get in touch.
 */
function stubExtraSlides(tpl: SectorTemplate, name: string, town: string): HeroSlide[] {
  const service = tpl.services[0];
  const slides: HeroSlide[] = [];
  if (service) {
    slides.push({
      title: clip(service.title, 160),
      subtitle: clip(service.description, 400),
      ctaLabel: tpl.ctaLabel,
      image: '',
      imageAlt: clip(`${service.title} — ${name}`, 250),
    });
  }
  slides.push({
    title: clip(`Une question ? ${name} vous répond`, 160),
    subtitle: `Écrivez-nous ou appelez-nous${town ? ` (${town})` : ''} : nous serons ravis d’échanger avec vous.`,
    ctaLabel: 'Nous contacter',
    image: '',
    imageAlt: clip(`L’accueil de ${name}`, 250),
  });
  return slides;
}

/** The stub plan of a business. Pure, for tests: `now` sets `meta.generatedAt`. */
export function buildStubPlan(input: GenerationInput, now: Date): SitePlanV2 {
  const name = input.businessName.trim();
  const description = input.description.trim();
  const sector = detectSector(`${input.activity} ${description}`);
  const tpl = sectorTemplate(sector, name, input.pack);
  const snippet = clip(description, 180);
  const { contact } = input;
  const town = [contact.postalCode.trim(), contact.city.trim()].filter(Boolean).join(' ');
  const variants = STYLE_VARIANTS[input.style];

  return {
    version: PLAN_VERSION,
    businessName: name,
    tagline: tpl.tagline,
    palette: { ...input.palette },
    sector,
    // The sector's fixed strip (step 38): the stub writes no copy of its own.
    reassurance: DEFAULT_REASSURANCE[sector].map((item) => ({ ...item })),
    faq: buildStubFaq(input),
    meta: {
      generatedAt: now.toISOString(),
      pack: input.pack,
      style: input.style,
      usedLogo: input.hasLogo,
      source: STUB_SOURCE,
    },
    pages: [
      {
        ...HOME_PAGE,
        sections: [
          {
            id: 'hero',
            type: 'hero',
            variant: variants.hero,
            content: {
              title: clip(tpl.heroTitle, 160),
              subtitle: snippet || tpl.heroSubtitle,
              ctaLabel: tpl.ctaLabel,
              image: '',
              imageAlt: clip(`Illustration principale de ${name}`, 250),
              highlights: tpl.highlights,
              extraSlides: stubExtraSlides(tpl, name, town),
            },
          },
          {
            id: 'about',
            type: 'about',
            variant: variants.about,
            content: {
              title: clip(`À propos de ${name}`, 160),
              story: clip([tpl.aboutLead, description].filter(Boolean).join(' '), 3000),
              image: '',
              imageAlt: clip(`Présentation de l’équipe ${name}`, 250),
              values: tpl.values,
            },
          },
          {
            id: 'services',
            type: 'services',
            variant: variants.services,
            content: { title: 'Nos services', intro: tpl.servicesIntro, items: tpl.services },
          },
          {
            id: 'contact',
            type: 'contact',
            variant: variants.contact,
            content: {
              title: 'Nous contacter',
              intro:
                'Une question, un besoin précis ou une demande de devis ? Écrivez-nous ou appelez-nous directement.',
              address: clip([contact.address.trim(), town].filter(Boolean).join(', '), 300),
              phone: contact.phone.trim(),
              email: contact.email.trim().toLowerCase(),
              hours: 'Du lundi au vendredi, 9h00 – 18h30 · Samedi 9h30 – 13h00',
            },
          },
          {
            id: 'footer',
            type: 'footer',
            variant: variants.footer,
            content: { text: tpl.tagline },
          },
        ],
      },
    ],
  };
}
