import type { SectionContent } from '@siteforge/shared';
import type { SectionNavTarget, SectionProps } from './types';

export interface FooterLink {
  label: string;
  target: SectionNavTarget;
}

interface FooterSectionProps extends SectionProps<'footer'> {
  businessName: string;
  /** Domain shown at the bottom, e.g. `boulangerie-martin.fr`. */
  domain: string;
  /** Optional small logo before the business name. */
  logo?: { src: string; alt: string };
  /** The page's sections (`columns` variant). */
  links?: FooterLink[];
  onNavigate?: (target: SectionNavTarget) => void;
  /** The contact section's details (`columns` variant). */
  contact?: SectionContent<'contact'>;
}

/**
 * Business name, footer line and domain (step 35 variants): `simple` in one block; `columns` adds
 * the page's sections and the contact details in columns. On the sport and auto themes the footer
 * sits on the theme's dark band.
 */
export function FooterSection({
  content,
  anchorId,
  variant,
  tokens,
  businessName,
  domain,
  logo,
  links = [],
  onNavigate,
  contact,
}: FooterSectionProps) {
  const onBand = tokens.bandFooter;
  const muted = onBand ? 'opacity-90' : 'site-muted';
  const year = new Date().getFullYear();
  const brand = (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      {logo && (
        <img
          src={logo.src}
          alt={logo.alt}
          className={`h-8 w-auto max-w-[96px] object-contain ${onBand ? 'rounded bg-white p-1' : ''}`}
        />
      )}
      <strong className="site-heading text-lg">{businessName}</strong>
    </div>
  );
  const bottom = (
    <div
      className={`mt-8 flex flex-wrap items-center justify-between gap-2 border-t pt-6 text-sm ${muted} ${onBand ? 'border-white/20' : 'site-rule'}`}
    >
      <span>
        © {year} {businessName}
      </span>
      <span className="break-all">{domain}</span>
    </div>
  );
  const contactLines = contact
    ? [contact.address, contact.phone, contact.email].filter((line) => line?.trim())
    : [];

  return (
    <footer
      id={anchorId}
      className={`px-6 py-12 ${onBand ? 'site-band' : 'site-alt site-rule border-t'}`}
    >
      <div className="mx-auto max-w-6xl">
        {variant === 'columns' ? (
          <div className="grid grid-cols-1 gap-10 @2xl:grid-cols-3">
            <div>
              {brand}
              {content.text && <p className={`mt-3 text-[0.9375rem] ${muted}`}>{content.text}</p>}
            </div>
            {links.length > 0 && onNavigate && (
              <nav aria-label="Plan du site">
                <h2 className="site-heading mb-2 text-base">Navigation</h2>
                <ul>
                  {links.map((link) => (
                    <li key={link.target}>
                      <button
                        type="button"
                        onClick={() => onNavigate(link.target)}
                        className={`inline-flex min-h-11 min-w-11 items-center text-[0.9375rem] underline-offset-4 hover:underline cursor-pointer ${muted}`}
                      >
                        {link.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            {contactLines.length > 0 && (
              <div>
                <h2 className="site-heading mb-3 text-base">Contact</h2>
                <ul className={`space-y-2 text-[0.9375rem] break-words ${muted}`}>
                  {contactLines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
            {brand}
            {content.text && <p className={`text-[0.9375rem] ${muted}`}>{content.text}</p>}
          </div>
        )}
        {bottom}
      </div>
    </footer>
  );
}
