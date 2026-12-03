import { MotionBlock } from '../MotionBlock';
import type { SectionNavTarget, SectionProps } from './types';

interface ServicesSectionProps extends SectionProps<'services'> {
  onNavigate: (target: SectionNavTarget) => void;
}

/**
 * Title, intro and the services (step 35 variants): `cards` in a grid, or `list` as a price list
 * (one row per service, the price on the right). The price shows only when the service has a
 * price hint (decision `empty-price-display`): the AI must not invent prices.
 */
export function ServicesSection({
  content,
  palette,
  anchorId,
  variant,
  onNavigate,
}: ServicesSectionProps) {
  const isList = variant === 'list';

  return (
    <section id={anchorId} aria-label={content.title} className="site-section">
      <div className={`mx-auto px-6 ${isList ? 'max-w-4xl' : 'max-w-6xl'}`}>
        <MotionBlock variant="hero" className={`mb-12 ${isList ? 'text-center' : ''}`}>
          <h2
            className="mb-4 text-3xl break-words @3xl:text-[2.75rem]"
            style={{ color: palette.secondary }}
          >
            {content.title}
          </h2>
          {content.intro && (
            <p className={`site-muted max-w-2xl text-lg ${isList ? 'mx-auto' : ''}`}>
              {content.intro}
            </p>
          )}
        </MotionBlock>

        {isList ? (
          <ul className="site-rule border-t">
            {content.items.map((item, idx) => (
              <MotionBlock
                as="li"
                key={`${item.title}-${idx}`}
                variant="subtle"
                delay={idx * 0.04}
                className="site-rule flex flex-col gap-1 border-b py-6 @2xl:flex-row @2xl:items-baseline @2xl:gap-8"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="mb-1 text-xl" style={{ color: palette.secondary }}>
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="site-muted text-[0.9375rem]">{item.description}</p>
                  )}
                </div>
                {item.priceHint?.trim() && (
                  <div
                    className="shrink-0 text-base font-semibold tabular-nums @2xl:text-right"
                    style={{ color: palette.secondary }}
                  >
                    {item.priceHint}
                  </div>
                )}
              </MotionBlock>
            ))}
          </ul>
        ) : (
          <ul className="grid grid-cols-1 gap-5 @2xl:grid-cols-2 @4xl:grid-cols-3">
            {content.items.map((item, idx) => (
              <MotionBlock
                as="li"
                key={`${item.title}-${idx}`}
                variant="card"
                interactive
                delay={idx * 0.07}
                className="site-card flex flex-col p-6"
              >
                <span className="site-mark mb-4" aria-hidden="true" />
                <h3 className="mb-2 text-xl" style={{ color: palette.secondary }}>
                  {item.title}
                </h3>
                <p className="site-muted flex-1 text-[0.9375rem]">{item.description}</p>
                {item.priceHint?.trim() && (
                  <div
                    className="site-rule mt-5 border-t pt-4 text-[0.9375rem] font-semibold tabular-nums"
                    style={{ color: palette.secondary }}
                  >
                    {item.priceHint}
                  </div>
                )}
              </MotionBlock>
            ))}
          </ul>
        )}

        <MotionBlock
          variant="subtle"
          delay={0.2}
          className={`mt-12 ${isList ? 'text-center' : ''}`}
        >
          <button
            type="button"
            onClick={() => onNavigate('contact')}
            className="site-btn site-btn-primary"
          >
            Demander un renseignement
          </button>
        </MotionBlock>
      </div>
    </section>
  );
}
