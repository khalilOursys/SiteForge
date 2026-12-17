import { useId } from "react";

export interface HeroSplitImageProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroSplitImage({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroSplitImageProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="relative overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-12 sm:py-16 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="min-w-0 lg:col-span-7">
            <span
              aria-hidden="true"
              className="mb-5 block h-1.5 w-14 rounded-[var(--radius)] bg-[var(--color-accent)]"
            />
            <h1
              id={headingId}
              className="break-words font-[family-name:var(--font-heading)] text-3xl font-bold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl xl:text-6xl"
            >
              {title}
            </h1>
            <p className="mt-5 max-w-2xl break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
              {subtitle}
            </p>
            {ctaLabel && (
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <a
                  href={href}
                  className="inline-flex max-w-full items-center justify-center rounded-[var(--radius)] bg-[var(--color-primary)] px-6 py-3.5 text-center text-base font-semibold leading-snug text-[var(--color-background)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] break-words"
                >
                  {ctaLabel}
                </a>
              </div>
            )}
          </div>

          <div className="relative min-w-0 lg:col-span-5">
            <div
              aria-hidden="true"
              className="absolute -bottom-3 -right-3 h-full w-full rounded-[var(--radius)] bg-[var(--color-secondary)] opacity-25 sm:-bottom-4 sm:-right-4"
            />
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--color-text)_12%,transparent)] bg-[var(--color-surface)] sm:aspect-[4/4] lg:aspect-[4/5]">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="relative h-full w-full bg-[linear-gradient(135deg,var(--color-primary)_0%,var(--color-secondary)_55%,var(--color-accent)_100%)]"
                >
                  <div className="absolute inset-6 rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--color-background)_35%,transparent)]" />
                  <div className="absolute bottom-8 left-8 h-20 w-20 rounded-[var(--radius)] bg-[var(--color-background)] opacity-20" />
                  <div className="absolute right-8 top-8 h-12 w-12 rounded-[9999px] bg-[var(--color-accent)] opacity-60" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
