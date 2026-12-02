import { MotionBlock } from '../MotionBlock';
import type { SectionNavTarget, SectionProps } from './types';

interface ServicesSectionProps extends SectionProps<'services'> {
  onNavigate: (target: SectionNavTarget) => void;
}

/**
 * Title, intro and one card per service. The price line shows only when the service has a price
 * hint (decision `empty-price-display`): the AI must not invent prices, so it often leaves it empty.
 */
export function ServicesSection({ content, palette, anchorId, onNavigate }: ServicesSectionProps) {
  const { primary, secondary, accent } = palette;

  return (
    <section id={anchorId} aria-label={content.title} className="mx-auto max-w-5xl px-6 py-10">
      <MotionBlock variant="hero" className="mb-8 space-y-2">
        <h2 className="text-3xl font-bold break-words" style={{ color: secondary }}>
          {content.title}
        </h2>
        {content.intro && <p className="max-w-2xl text-base text-slate-600">{content.intro}</p>}
      </MotionBlock>

      <div className="grid grid-cols-1 gap-5 @3xl:grid-cols-3">
        {content.items.map((item, idx) => (
          <MotionBlock
            key={`${item.title}-${idx}`}
            variant="card"
            interactive
            delay={idx * 0.07}
            className="flex flex-col rounded-xl border border-slate-900/10 bg-white p-5 shadow-xs"
          >
            <div className="mb-3 h-1 w-8 rounded-full" style={{ backgroundColor: accent }} />
            <h3 className="mb-2 text-lg font-bold" style={{ color: secondary }}>
              {item.title}
            </h3>
            <p className="flex-1 text-sm text-slate-600">{item.description}</p>
            {item.priceHint?.trim() && (
              <div
                className="mt-4 border-t border-slate-900/10 pt-3 text-sm font-semibold tabular-nums"
                style={{ color: secondary }}
              >
                {item.priceHint}
              </div>
            )}
          </MotionBlock>
        ))}
      </div>

      <MotionBlock variant="subtle" delay={0.2} className="mt-8">
        <button
          type="button"
          onClick={() => onNavigate('contact')}
          className="min-h-[44px] rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
          style={{ backgroundColor: primary }}
        >
          Demander un renseignement
        </button>
      </MotionBlock>
    </section>
  );
}
