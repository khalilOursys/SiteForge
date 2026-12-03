import { MotionBlock } from '../MotionBlock';
import { SectionPicture } from './SectionPicture';
import type { SectionNavTarget, SectionProps } from './types';

interface HeroSectionProps extends SectionProps<'hero'> {
  businessName: string;
  tagline: string;
  /** Target of the main button: the services section, or the shop on a Pack 2 site. */
  ctaTarget?: SectionNavTarget;
  onNavigate: (target: SectionNavTarget) => void;
}

/**
 * Opening section and its highlights (step 35 variants): `split` puts the text beside the picture
 * and the highlights in cards under them; `centered` puts the text over a full-width picture (or
 * the tinted surface, or the theme's band) and the highlights in a strip.
 */
export function HeroSection({
  content,
  palette,
  anchorId,
  variant,
  tokens,
  seed,
  businessName,
  tagline,
  ctaTarget = 'services',
  onNavigate,
}: HeroSectionProps) {
  const imageAlt = content.imageAlt || content.title;
  const buttons = (onDark: boolean) => (
    <div className={`flex flex-wrap gap-3 ${variant === 'centered' ? 'justify-center' : ''}`}>
      <button
        type="button"
        onClick={() => onNavigate(ctaTarget)}
        className="site-btn site-btn-primary"
      >
        {content.ctaLabel || 'Découvrir'}
      </button>
      <button
        type="button"
        onClick={() => onNavigate('contact')}
        className={
          onDark
            ? 'site-btn border border-white/60 text-white hover:bg-white/10'
            : 'site-btn site-btn-ghost'
        }
      >
        Nous contacter
      </button>
    </div>
  );

  if (variant === 'centered') {
    const withImage = Boolean(content.image);
    const onBand = !withImage && tokens.bandFooter;
    const onDark = withImage || onBand;
    return (
      <section id={anchorId} aria-label={content.title}>
        <div
          className={`relative isolate overflow-hidden ${onBand ? 'site-band' : withImage ? '' : 'site-alt'}`}
        >
          {withImage && (
            <>
              <img
                src={content.image}
                alt={imageAlt}
                className="absolute inset-0 -z-20 h-full w-full object-cover"
              />
              {/* Keeps white text at 4.5:1 or more over any photo. */}
              <div
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-gradient-to-b from-black/60 via-black/65 to-black/75"
              />
            </>
          )}
          <MotionBlock
            variant="hero"
            className="site-section mx-auto flex min-h-[460px] max-w-3xl flex-col items-center justify-center px-6 text-center @3xl:min-h-[560px]"
          >
            {tagline && (
              <p className={`site-eyebrow mb-4 ${onDark ? '!text-white/90' : ''}`}>{tagline}</p>
            )}
            <h1
              className="mb-5 text-4xl break-words @3xl:text-6xl"
              style={{ color: onDark ? '#ffffff' : palette.secondary }}
            >
              {content.title}
            </h1>
            {content.subtitle && (
              <p className={`mb-8 max-w-prose text-lg ${onDark ? 'text-white/90' : 'site-muted'}`}>
                {content.subtitle}
              </p>
            )}
            {buttons(onDark)}
          </MotionBlock>
        </div>

        {content.highlights.length > 0 && (
          <div className="site-rule border-b">
            <h2 className="sr-only">Nos engagements</h2>
            <ul className="mx-auto grid max-w-6xl grid-cols-1 @2xl:grid-cols-3">
              {content.highlights.map((item, idx) => (
                <li
                  key={`${item.title}-${idx}`}
                  className="site-rule border-t px-6 py-8 @2xl:border-t-0 @2xl:border-l @2xl:first:border-l-0"
                >
                  <MotionBlock variant="card" delay={idx * 0.07}>
                    <h3 className="mb-2 text-lg" style={{ color: palette.secondary }}>
                      {item.title}
                    </h3>
                    {item.text && <p className="site-muted text-[0.9375rem]">{item.text}</p>}
                  </MotionBlock>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );
  }

  return (
    <section id={anchorId} aria-label={content.title} className="site-section">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-6 @3xl:grid-cols-12 @3xl:gap-14">
        <MotionBlock variant="hero" className="@3xl:col-span-6">
          {tagline && <p className="site-eyebrow mb-4">{tagline}</p>}
          <h1
            className="mb-5 text-4xl break-words @3xl:text-[3.5rem]"
            style={{ color: palette.secondary }}
          >
            {content.title}
          </h1>
          {content.subtitle && (
            <p className="site-muted mb-8 max-w-prose text-lg">{content.subtitle}</p>
          )}
          {buttons(false)}
        </MotionBlock>

        <MotionBlock variant="scale" delay={0.12} className="@3xl:col-span-6">
          <SectionPicture
            src={content.image}
            alt={imageAlt}
            palette={palette}
            tokens={tokens}
            seed={seed ?? businessName}
            className="aspect-[4/3] @3xl:aspect-[5/4]"
          />
        </MotionBlock>
      </div>

      {content.highlights.length > 0 && (
        <div className="mx-auto mt-16 max-w-6xl px-6">
          <h2 className="sr-only">Nos engagements</h2>
          <ul className="grid grid-cols-1 gap-5 @2xl:grid-cols-3">
            {content.highlights.map((item, idx) => (
              <MotionBlock
                as="li"
                key={`${item.title}-${idx}`}
                variant="card"
                delay={idx * 0.07}
                className="site-card p-6"
              >
                <span className="site-mark mb-4" aria-hidden="true" />
                <h3 className="mb-2 text-lg" style={{ color: palette.secondary }}>
                  {item.title}
                </h3>
                {item.text && <p className="site-muted text-[0.9375rem]">{item.text}</p>}
              </MotionBlock>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
