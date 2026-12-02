import type { SectionProps } from './types';

interface FooterSectionProps extends SectionProps<'footer'> {
  businessName: string;
  /** Domain shown on the right, e.g. `boulangerie-martin.fr`. */
  domain: string;
  /** Optional small logo before the business name. */
  logo?: { src: string; alt: string };
}

/** Business name, footer line and domain. */
export function FooterSection({
  content,
  anchorId,
  businessName,
  domain,
  logo,
}: FooterSectionProps) {
  return (
    <footer
      id={anchorId}
      className="border-t border-slate-900/10 bg-slate-50 px-6 py-5 text-xs text-slate-600"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1">
          {logo && (
            <img
              src={logo.src}
              alt={logo.alt}
              className="mr-1.5 h-5 w-auto max-w-[80px] object-contain"
            />
          )}
          <strong className="text-slate-900">{businessName}</strong>
          {content.text && (
            <>
              <span aria-hidden="true"> · </span>
              <span>{content.text}</span>
            </>
          )}
        </div>
        <span className="font-mono break-all">{domain}</span>
      </div>
    </footer>
  );
}
