import { useId } from "react";

export interface HeroDiagonalSplitProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroDiagonalSplit({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroDiagonalSplitProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="relative overflow-hidden bg-[var(--color-surface)] text-[var(--color-text)] font-[family-name:var(--font-body)]"
    >
      <div className="mx-auto grid max-w-7xl grid-cols-1 lg:min-h-[36rem] lg:grid-cols-12">
        <div className="relative z-10 flex min-w-0 flex-col justify-center px-4 py-12 sm:px-6 sm:py-16 lg:col-span-6 lg:py-24 lg:pl-8 lg:pr-10">
          <div
            aria-hidden="true"
            className="mb-6 flex items-center gap-2"
          >
            <span className="h-2.5 w-2.5 rounded-[9999px] bg-[var(--color-primary)]" />
            <span className="h-2.5 w-10 rounded-[var(--radius)] bg-[var(--color-accent)]" />
          </div>
          <h1
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-3xl font-extrabold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
          >
            {title}
          </h1>
          <p className="mt-5 max-w-xl break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
            {subtitle}
          </p>
          {ctaLabel && (
            <div className="mt-8">
              <a
                href={href}
                className="inline-flex max-w-full items-center gap-2.5 rounded-[var(--radius)] bg-[var(--color-secondary)] px-6 py-3.5 text-center text-base font-semibold leading-snug text-[var(--color-background)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] break-words"
              >
                <span>{ctaLabel}</span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>
          )}
        </div>

        <div className="relative min-h-[18rem] w-full sm:min-h-[24rem] lg:col-span-6 lg:min-h-full lg:[clip-path:polygon(12%_0,100%_0,100%_100%,0%_100%)]">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="relative flex h-full w-full items-center justify-center bg-[linear-gradient(150deg,var(--color-primary)_0%,var(--color-accent)_100%)]"
            >
              <div className="h-44 w-44 rotate-12 rounded-[calc(var(--radius)*1.5)] border-4 border-[color-mix(in_srgb,var(--color-background)_35%,transparent)] sm:h-56 sm:w-56" />
              <div className="absolute h-24 w-24 -rotate-12 rounded-[var(--radius)] bg-[var(--color-background)] opacity-25" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
