import { MotionBlock } from '../MotionBlock';
import { EditorialSvg } from './EditorialSvg';
import type { SectionProps } from './types';

/** Story and picture side by side, then the « Nos valeurs » cards (when there are any). */
export function AboutSection({ content, palette, anchorId }: SectionProps<'about'>) {
  const { primary, secondary, accent } = palette;
  const imageAlt = content.imageAlt || content.title;

  return (
    <section id={anchorId} aria-label={content.title} className="mx-auto max-w-5xl px-6 py-10">
      <div className="mb-10 grid grid-cols-1 items-center gap-8 @3xl:grid-cols-2">
        <MotionBlock variant="slide-left" className="space-y-4">
          <h2 className="text-3xl font-bold break-words" style={{ color: secondary }}>
            {content.title}
          </h2>
          <p className="whitespace-pre-line text-base leading-relaxed text-slate-600">
            {content.story}
          </p>
        </MotionBlock>

        <MotionBlock variant="slide-right" delay={0.1}>
          <div className="aspect-[16/10] overflow-hidden rounded-xl border border-slate-900/10 bg-white shadow-sm">
            {content.image ? (
              <img src={content.image} alt={imageAlt} className="h-full w-full object-cover" />
            ) : (
              <EditorialSvg title={imageAlt} primary={primary} accent={accent} variant="about" />
            )}
          </div>
        </MotionBlock>
      </div>

      {content.values.length > 0 && (
        <>
          <h3 className="mb-5 text-2xl font-bold" style={{ color: secondary }}>
            Nos valeurs
          </h3>
          <div className="grid grid-cols-1 gap-5 @2xl:grid-cols-3">
            {content.values.map((value, idx) => (
              <MotionBlock
                key={`${value.title}-${idx}`}
                variant="card"
                interactive
                delay={idx * 0.07}
                className="rounded-xl border border-slate-900/10 bg-white p-5 shadow-xs"
              >
                <div className="mb-3 h-1 w-8 rounded-full" style={{ backgroundColor: accent }} />
                <h4 className="mb-1 text-base font-bold" style={{ color: secondary }}>
                  {value.title}
                </h4>
                <p className="text-sm text-slate-600">{value.text}</p>
              </MotionBlock>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
