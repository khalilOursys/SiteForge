import { useId } from "react";

export interface HeroArchShowcaseProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroArchShowcase({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroArchShowcaseProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-surface)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-12 sm:py-16 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="mx-auto w-full max-w-sm min-w-0 lg:col-span-5 lg:max-w-none">
            <div className="relative p-3 sm:p-4">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-t-[9999px] rounded-b-[var(--radius)] border border-[var(--color-accent)] opacity-60"
              />
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-t-[9999px] rounded-b-[var(--radius)] bg-[var(--color-background)]">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="relative flex h-full w-full flex-col items-center justify-end bg-[linear-gradient(180deg,var(--color-accent)_0%,var(--color-secondary)_55%,var(--color-primary)_100%)] pb-10"
                  >
                    <div className="h-28 w-28 rounded-[9999px] bg-[var(--color-background)] opacity-25" />
                    <div className="mt-6 h-1.5 w-16 rounded-[var(--radius)] bg-[var(--color-background)] opacity-50" />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="min-w-0 text-center lg:col-span-7 lg:text-left">
            <h1
              id={headingId}
              className="break-words font-[family-name:var(--font-heading)] text-3xl font-semibold leading-tight tracking-tight text-[var(--color-text)] sm:text-5xl lg:text-6xl"
            >
              {title}
            </h1>
            <div
              aria-hidden="true"
              className="mx-auto my-6 h-px w-20 bg-[var(--color-accent)] lg:mx-0"
            />
            <p className="mx-auto max-w-xl break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg lg:mx-0">
              {subtitle}
            </p>
            {ctaLabel && (
              <div className="mt-8 flex justify-center lg:justify-start">
                <a
                  href={href}
                  className="inline-flex max-w-full items-center justify-center rounded-[var(--radius)] bg-[var(--color-primary)] px-7 py-3.5 text-center text-base font-medium leading-snug text-[var(--color-background)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] break-words"
                >
                  {ctaLabel}
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
