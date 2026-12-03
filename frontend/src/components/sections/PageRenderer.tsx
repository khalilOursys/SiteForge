import { Fragment, type ReactNode } from 'react';
import type {
  ContactMessageInput,
  PlanPage,
  PlanSection,
  SitePalette,
  SitePlanV2,
} from '@siteforge/shared';
import { findSection, sectionVariant } from '@siteforge/shared';
import { AboutSection } from './AboutSection';
import { ContactSection } from './ContactSection';
import { FooterSection, type FooterLink } from './FooterSection';
import { HeroSection } from './HeroSection';
import { ServicesSection } from './ServicesSection';
import type { SiteThemeTokens } from './themes';
import type { SectionNavTarget } from './types';

interface PageRendererProps {
  plan: SitePlanV2;
  page: PlanPage;
  /** Sanitized palette (the plan's colours, with fallbacks). */
  palette: SitePalette;
  /** The site theme's tokens (step 35). */
  tokens: SiteThemeTokens;
  /** The site's navigation, repeated in the `columns` footer. */
  footerLinks?: FooterLink[];
  /** Prefix of the sections' anchor ids, unique per rendered site (see `sectionAnchorId`). */
  anchorPrefix: string;
  /** Called by the sections' buttons: scroll to a section, or open the shop (Pack 2). */
  onNavigate: (target: SectionNavTarget) => void;
  /** Target of the hero's main button (`services`, or `boutique` on a Pack 2 site). */
  ctaTarget?: SectionNavTarget;
  /** Shown in the footer. */
  domain: string;
  footerLogo?: { src: string; alt: string };
  /** Sends the contact form; left out, the form is a preview (see `ContactSection`). */
  onSendContact?: (message: ContactMessageInput) => Promise<void>;
  /** Extra content after a section, e.g. the shop selection after the hero of a Pack 2 site. */
  afterSection?: (section: PlanSection) => ReactNode;
}

/** `id` of a section's element: the anchor the site navigation scrolls to. */
export function sectionAnchorId(prefix: string, section: Pick<PlanSection, 'id'>): string {
  return `${prefix}-${section.id}`;
}

/**
 * Renders one page of a site plan v2 (step 06, T012): each section, in order, with the
 * component of its `type`. A type this version doesn't know renders nothing (with a warning in
 * development), so a plan from a newer generator still shows its other sections.
 * Must sit inside an `@container` element (the sections use container breakpoints).
 */
export function PageRenderer({
  plan,
  page,
  palette,
  tokens,
  footerLinks,
  anchorPrefix,
  onNavigate,
  ctaTarget = 'services',
  domain,
  footerLogo,
  onSendContact,
  afterSection,
}: PageRendererProps) {
  const renderSection = (section: PlanSection): ReactNode => {
    const common = {
      palette,
      tokens,
      anchorId: sectionAnchorId(anchorPrefix, section),
      seed: section.id,
    };
    switch (section.type) {
      case 'hero':
        return (
          <HeroSection
            {...common}
            variant={sectionVariant(section)}
            content={section.content}
            businessName={plan.businessName}
            tagline={plan.tagline}
            ctaTarget={ctaTarget}
            onNavigate={onNavigate}
          />
        );
      case 'about':
        return (
          <AboutSection {...common} variant={sectionVariant(section)} content={section.content} />
        );
      case 'services':
        return (
          <ServicesSection
            {...common}
            variant={sectionVariant(section)}
            content={section.content}
            onNavigate={onNavigate}
          />
        );
      case 'contact':
        return (
          <ContactSection
            {...common}
            variant={sectionVariant(section)}
            content={section.content}
            onSend={onSendContact}
          />
        );
      case 'footer':
        return (
          <FooterSection
            {...common}
            variant={sectionVariant(section)}
            content={section.content}
            links={footerLinks}
            onNavigate={onNavigate}
            contact={findSection(plan, 'contact')?.content}
            businessName={plan.businessName}
            domain={domain}
            logo={footerLogo}
          />
        );
      default: {
        if (import.meta.env.DEV) {
          const unknown = section as { id?: string; type?: string };
          console.warn(
            `PageRenderer: section type "${unknown.type}" (id ${unknown.id}) is not supported; it is not shown.`,
          );
        }
        return null;
      }
    }
  };

  return (
    <>
      {page.sections.map((section) => (
        <Fragment key={section.id}>
          {renderSection(section)}
          {afterSection?.(section)}
        </Fragment>
      ))}
    </>
  );
}
