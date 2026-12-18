import { useId } from "react";

export interface HeroBentoMosaicProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroBentoMosaic({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroBentoMosaicProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-8 sm:py-12 lg:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7 lg:gap-5">
            <div className="min-w-0 rounded-[calc(var(--radius)*1.25)] border border-[color-mix(in_srgb,var(--color-text)_10%,transparent)] bg-[var(--color-surface)] p-6 sm:col-span-2 sm:p-8 lg:p-10">
              <h1
                id={headingId}
                className="break-words font-[family-name:var(--font-heading)] text-3xl font-bold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
              >
                {title}
              </h1>
              <p className="mt-4 max-w-2xl break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
                {subtitle}
              </p>
            </div>

            {ctaLabel ? (
              <>
                <div className="flex min-w-0 flex-col justify-between rounded-[calc(var(--radius)*1.25)] bg-[var(--color-primary)] p-6 text-[var(--color-background)]">
                  <span
                    aria-hidden="true"
                    className="h-2 w-10 rounded-[var(--radius)] bg-[var(--color-accent)]"
                  />
                  <a
                    href={href}
                    className="mt-6 inline-flex w-full items-center justify-between gap-3 rounded-[var(--radius)] bg-[var(--color-background)] px-5 py-3 text-left text-base font-semibold leading-snug text-[var(--color-primary)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] break-words"
                  >
                    <span className="min-w-0 break-words">{ctaLabel}</span>
                    <span aria-hidden="true" className="shrink-0">→</span>
                  </a>
                </div>

                <div
                  aria-hidden="true"
                  className="relative flex min-h-[8rem] items-center justify-center overflow-hidden rounded-[calc(var(--radius)*1.25)] bg-[linear-gradient(135deg,var(--color-secondary)_0%,var(--color-accent)_100%)] p-6"
                >
                  <div className="grid grid-cols-3 gap-2.5">
                    <span className="h-5 w-5 rounded-[calc(var(--radius)*0.5)] bg-[var(--color-background)] opacity-80" />
                    <span className="h-5 w-5 rounded-[9999px] bg-[var(--color-background)] opacity-45" />
                    <span className="h-5 w-5 rounded-[calc(var(--radius)*0.5)] bg-[var(--color-background)] opacity-80" />
                    <span className="h-5 w-5 rounded-[9999px] bg-[var(--color-background)] opacity-45" />
                    <span className="h-5 w-5 rounded-[calc(var(--radius)*0.5)] bg-[var(--color-background)] opacity-90" />
                    <span className="h-5 w-5 rounded-[9999px] bg-[var(--color-background)] opacity-45" />
                  </div>
                </div>
              </>
            ) : (
              <div
                aria-hidden="true"
                className="flex min-h-[6rem] items-center justify-between overflow-hidden rounded-[calc(var(--radius)*1.25)] bg-[linear-gradient(90deg,var(--color-primary)_0%,var(--color-secondary)_55%,var(--color-accent)_100%)] p-6 sm:col-span-2"
              >
                <span className="h-3 w-16 rounded-[var(--radius)] bg-[var(--color-background)] opacity-75" />
                <span className="h-8 w-8 rounded-[9999px] border-2 border-[var(--color-background)] opacity-75" />
              </div>
            )}
          </div>

          <div className="min-w-0 lg:col-span-5">
            <div className="aspect-[4/3] h-full w-full overflow-hidden rounded-[calc(var(--radius)*1.25)] border border-[color-mix(in_srgb,var(--color-text)_10%,transparent)] bg-[var(--color-surface)] lg:aspect-auto lg:min-h-[26rem]">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="relative flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_70%_25%,var(--color-accent)_0%,var(--color-primary)_50%,var(--color-secondary)_100%)]"
                >
                  <div className="h-36 w-36 rounded-[var(--radius)] border-2 border-[color-mix(in_srgb,var(--color-background)_45%,transparent)]" />
                  <div className="absolute bottom-6 left-6 h-14 w-14 rounded-[9999px] bg-[var(--color-background)] opacity-25" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
