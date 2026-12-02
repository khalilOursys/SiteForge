import { MotionBlock } from '../MotionBlock';
import { EditorialSvg } from './EditorialSvg';
import type { SectionNavTarget, SectionProps } from './types';

interface HeroSectionProps extends SectionProps<'hero'> {
  businessName: string;
  tagline: string;
  /** Target of the main button: the services section, or the shop on a Pack 2 site. */
  ctaTarget?: SectionNavTarget;
  onNavigate: (target: SectionNavTarget) => void;
}

/** Opening band (title, subtitle, buttons, picture) followed by the « Nos engagements » cards. */
export function HeroSection({
  content,
  palette,
  anchorId,
  businessName,
  tagline,
  ctaTarget = 'services',
  onNavigate,
}: HeroSectionProps) {
  const { primary, secondary, accent } = palette;
  const imageAlt = content.imageAlt || content.title;

  return (
    <section id={anchorId} aria-label={content.title}>
      <div className="border-b border-slate-900/10 bg-gradient-to-b from-slate-50 to-white">
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-8 px-6 py-12 @3xl:grid-cols-12">
          <MotionBlock variant="hero" className="@3xl:col-span-7">
            {tagline && <p className="mb-2 font-mono text-xs text-slate-500">{tagline}</p>}
            <h1
              className="mb-4 text-3xl font-bold leading-tight break-words @3xl:text-4xl"
              style={{ color: secondary }}
            >
              {content.title}
            </h1>
            {content.subtitle && (
              <p className="mb-6 max-w-prose text-base text-slate-600">{content.subtitle}</p>
            )}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate(ctaTarget)}
                className="min-h-[44px] rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5 cursor-pointer"
                style={{ backgroundColor: primary }}
              >
                {content.ctaLabel || 'Découvrir'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-slate-50 cursor-pointer"
                style={{ color: secondary }}
              >
                Nous contacter
              </button>
            </div>
          </MotionBlock>

          <MotionBlock variant="scale" delay={0.12} className="@3xl:col-span-5">
            <div className="aspect-[16/10] overflow-hidden rounded-xl border border-slate-900/10 bg-white shadow-sm">
              {content.image ? (
                <img src={content.image} alt={imageAlt} className="h-full w-full object-cover" />
              ) : (
                <EditorialSvg
                  title={content.imageAlt || businessName}
                  primary={primary}
                  accent={accent}
                  variant="hero"
                />
              )}
            </div>
          </MotionBlock>
        </div>
      </div>

      {content.highlights.length > 0 && (
        <div className="mx-auto max-w-5xl px-6 py-10">
          <MotionBlock variant="subtle">
            <h2 className="mb-5 text-2xl font-bold" style={{ color: secondary }}>
              Nos engagements
            </h2>
          </MotionBlock>
          <div className="grid grid-cols-1 gap-5 @2xl:grid-cols-3">
            {content.highlights.map((item, idx) => (
              <MotionBlock
                key={`${item.title}-${idx}`}
                variant="card"
                interactive
                delay={idx * 0.07}
                className="rounded-xl border border-slate-900/10 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm"
              >
                <div className="mb-3 h-1 w-8 rounded-full" style={{ backgroundColor: accent }} />
                <h3 className="mb-1.5 text-base font-bold" style={{ color: secondary }}>
                  {item.title}
                </h3>
                <p className="text-sm text-slate-600">{item.text}</p>
              </MotionBlock>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
