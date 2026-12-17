import { useId } from "react";

export interface HeroTypoMinimalProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroTypoMinimal({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroTypoMinimalProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-28"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl min-w-0">
          <h1
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-4xl font-semibold leading-[1.06] tracking-tight text-[var(--color-text)] sm:text-6xl lg:text-7xl"
          >
            {title}
          </h1>
        </div>

        <div className="mt-10 grid grid-cols-1 items-start gap-6 border-t border-[color-mix(in_srgb,var(--color-text)_18%,transparent)] pt-8 md:grid-cols-12 md:items-center">
          <p className="min-w-0 break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg md:col-span-8">
            {subtitle}
          </p>
          {ctaLabel && (
            <div className="flex md:col-span-4 md:justify-end">
              <a
                href={href}
                className="inline-flex max-w-full items-center justify-center rounded-[var(--radius)] bg-[var(--color-text)] px-6 py-3.5 text-center text-sm font-semibold leading-snug text-[var(--color-background)] transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] break-words"
              >
                {ctaLabel}
              </a>
            </div>
          )}
        </div>

        <div className="mt-10 sm:mt-14">
          {imageUrl ? (
            <div className="aspect-[16/7] w-full overflow-hidden rounded-[var(--radius)] bg-[var(--color-surface)] sm:aspect-[21/7]">
              <img
                src={imageUrl}
                alt={title}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="h-3 w-full overflow-hidden rounded-[var(--radius)] bg-[linear-gradient(90deg,var(--color-primary)_0%,var(--color-secondary)_50%,var(--color-accent)_100%)] sm:h-4"
            />
          )}
        </div>
      </div>
    </section>
  );
}
