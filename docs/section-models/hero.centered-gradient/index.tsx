import { useId } from "react";

export interface HeroCenteredGradientProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroCenteredGradient({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroCenteredGradientProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="relative overflow-hidden bg-[linear-gradient(145deg,var(--color-primary)_0%,var(--color-secondary)_100%)] text-[var(--color-background)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-[9999px] bg-[var(--color-accent)] opacity-25 blur-3xl sm:h-[28rem] sm:w-[28rem]"
      />
      <div className="relative mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl min-w-0">
          <h1
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-3xl font-extrabold leading-tight tracking-tight text-[var(--color-background)] sm:text-5xl lg:text-6xl"
          >
            {title}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl break-words text-base leading-relaxed text-[color-mix(in_srgb,var(--color-background)_88%,transparent)] sm:text-lg lg:text-xl">
            {subtitle}
          </p>
          {ctaLabel && (
            <div className="mt-8 flex justify-center">
              <a
                href={href}
                className="inline-flex max-w-full items-center justify-center rounded-[var(--radius)] bg-[var(--color-background)] px-7 py-3.5 text-center text-base font-semibold leading-snug text-[var(--color-primary)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] break-words"
              >
                {ctaLabel}
              </a>
            </div>
          )}
        </div>

        <div className="mx-auto mt-10 max-w-4xl sm:mt-14">
          <div className="overflow-hidden rounded-[calc(var(--radius)*1.25)] border border-[color-mix(in_srgb,var(--color-background)_28%,transparent)] bg-[color-mix(in_srgb,var(--color-background)_12%,transparent)] p-2 sm:p-3">
            <div className="aspect-[16/9] w-full overflow-hidden rounded-[var(--radius)] bg-[var(--color-surface)]">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="relative flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_30%,var(--color-accent)_0%,var(--color-primary)_55%,var(--color-secondary)_100%)]"
                >
                  <div className="h-32 w-32 rounded-[9999px] border-2 border-[color-mix(in_srgb,var(--color-background)_40%,transparent)] sm:h-48 sm:w-48" />
                  <div className="absolute h-20 w-20 rounded-[var(--radius)] bg-[var(--color-background)] opacity-20 rotate-12 sm:h-28 sm:w-28" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
