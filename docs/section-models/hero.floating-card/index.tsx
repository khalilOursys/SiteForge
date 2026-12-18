import { useId } from "react";

export interface HeroFloatingCardProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroFloatingCard({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroFloatingCardProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-8 sm:py-12 lg:py-16"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="relative">
          <div className="ml-auto aspect-[16/10] w-full overflow-hidden rounded-[calc(var(--radius)*1.5)] bg-[var(--color-surface)] sm:aspect-[16/9] lg:w-10/12">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="relative h-full w-full bg-[linear-gradient(135deg,var(--color-secondary)_0%,var(--color-primary)_60%,var(--color-accent)_100%)]"
              >
                <div className="absolute right-10 top-10 h-40 w-40 rounded-[9999px] bg-[var(--color-background)] opacity-15 sm:h-56 sm:w-56" />
                <div className="absolute bottom-8 right-1/4 h-24 w-24 rounded-[var(--radius)] bg-[var(--color-accent)] opacity-35" />
              </div>
            )}
          </div>

          <div className="relative z-10 -mt-12 mx-2 rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--color-text)_12%,transparent)] border-t-4 border-t-[var(--color-primary)] bg-[var(--color-surface)] p-6 sm:mx-6 sm:-mt-20 sm:max-w-xl sm:p-8 lg:mx-0 lg:-mt-44 lg:max-w-lg lg:p-10">
            <h1
              id={headingId}
              className="break-words font-[family-name:var(--font-heading)] text-2xl font-bold leading-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
            >
              {title}
            </h1>
            <p className="mt-4 break-words text-base leading-relaxed text-[var(--color-text-muted)]">
              {subtitle}
            </p>
            {ctaLabel && (
              <div className="mt-7">
                <a
                  href={href}
                  className="inline-flex max-w-full items-center justify-center rounded-[var(--radius)] bg-[var(--color-primary)] px-6 py-3 text-center text-base font-semibold leading-snug text-[var(--color-background)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] break-words"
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
