import { MotionBlock } from '../MotionBlock';
import { SectionPicture } from './SectionPicture';
import type { SectionProps } from './types';

/**
 * Story, picture and values (step 35 variants): `split` puts the picture beside the story and the
 * values in a list under it; `stacked` centers the story, then a wide picture, then value cards.
 */
export function AboutSection({
  content,
  palette,
  anchorId,
  variant,
  tokens,
  seed,
}: SectionProps<'about'>) {
  const imageAlt = content.imageAlt || content.title;
  const picture = (className: string) => (
    <SectionPicture
      src={content.image}
      alt={imageAlt}
      palette={palette}
      tokens={tokens}
      seed={seed}
      className={className}
    />
  );

  if (variant === 'stacked') {
    return (
      <section id={anchorId} aria-label={content.title} className="site-section site-alt">
        <div className="mx-auto max-w-6xl px-6">
          <MotionBlock variant="hero" className="mx-auto max-w-2xl text-center">
            <h2
              className="mb-6 text-3xl break-words @3xl:text-5xl"
              style={{ color: palette.secondary }}
            >
              {content.title}
            </h2>
            {content.story && (
              <p className="site-muted whitespace-pre-line text-lg leading-relaxed">
                {content.story}
              </p>
            )}
          </MotionBlock>
          <MotionBlock variant="scale" delay={0.1} className="mt-12">
            {picture('aspect-[4/3] @3xl:aspect-[21/9]')}
          </MotionBlock>
          {content.values.length > 0 && (
            <>
              <h3 className="sr-only">Nos valeurs</h3>
              <ul className="mt-12 grid grid-cols-1 gap-5 @2xl:grid-cols-3">
                {content.values.map((value, idx) => (
                  <MotionBlock
                    as="li"
                    key={`${value.title}-${idx}`}
                    variant="card"
                    delay={idx * 0.07}
                    className="site-card p-6"
                  >
                    <span className="site-mark mb-4" aria-hidden="true" />
                    <h4 className="mb-2 text-lg" style={{ color: palette.secondary }}>
                      {value.title}
                    </h4>
                    {value.text && <p className="site-muted text-[0.9375rem]">{value.text}</p>}
                  </MotionBlock>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
    );
  }

  return (
    <section id={anchorId} aria-label={content.title} className="site-section site-alt">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-6 @3xl:grid-cols-2 @3xl:gap-16">
        <MotionBlock variant="slide-left" className="@3xl:order-2">
          <h2
            className="mb-6 text-3xl break-words @3xl:text-[2.75rem]"
            style={{ color: palette.secondary }}
          >
            {content.title}
          </h2>
          {content.story && (
            <p className="site-muted whitespace-pre-line text-lg leading-relaxed">
              {content.story}
            </p>
          )}
          {content.values.length > 0 && (
            <>
              <h3 className="sr-only">Nos valeurs</h3>
              <ul className="mt-8 space-y-5">
                {content.values.map((value, idx) => (
                  <li key={`${value.title}-${idx}`} className="flex gap-4">
                    <span
                      className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: palette.accent }}
                      aria-hidden="true"
                    />
                    <div>
                      <h4 className="mb-1 text-base" style={{ color: palette.secondary }}>
                        {value.title}
                      </h4>
                      {value.text && <p className="site-muted text-[0.9375rem]">{value.text}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </MotionBlock>

        <MotionBlock variant="slide-right" delay={0.1} className="@3xl:order-1">
          {picture('aspect-[4/3] @3xl:aspect-[4/5]')}
        </MotionBlock>
      </div>
    </section>
  );
}
