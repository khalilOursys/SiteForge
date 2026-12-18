import { useId } from "react";

export interface HeroFullbleedOverlayProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroFullbleedOverlay({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroFullbleedOverlayProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="relative flex min-h-[72vh] w-full items-end overflow-hidden bg-[var(--color-text)] text-[var(--color-background)] font-[family-name:var(--font-body)]"
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={title}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(125deg,var(--color-primary)_0%,var(--color-secondary)_50%,var(--color-text)_100%)]"
        >
          <div className="absolute -right-20 -top-20 h-96 w-96 rounded-[9999px] bg-[var(--color-accent)] opacity-30 blur-2xl" />
          <div className="absolute bottom-1/4 left-1/3 h-64 w-64 rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--color-background)_25%,transparent)] rotate-45" />
        </div>
      )}

      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(to_top,var(--color-text)_0%,color-mix(in_srgb,var(--color-text)_72%,transparent)_45%,color-mix(in_srgb,var(--color-text)_25%,transparent)_100%)]"
      />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-12 pt-28 sm:px-6 sm:pb-16 lg:px-8 lg:pb-20">
        <div className="max-w-3xl min-w-0 border-l-4 border-[var(--color-accent)] pl-5 sm:pl-7">
          <h1
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-3xl font-bold leading-tight tracking-tight text-[var(--color-background)] sm:text-5xl lg:text-6xl"
          >
            {title}
          </h1>
          <p className="mt-4 max-w-2xl break-words text-base leading-relaxed text-[color-mix(in_srgb,var(--color-background)_88%,transparent)] sm:text-lg">
            {subtitle}
          </p>
          {ctaLabel && (
            <div className="mt-8">
              <a
                href={href}
                className="inline-flex max-w-full items-center justify-center rounded-[var(--radius)] bg-[var(--color-accent)] px-6 py-3.5 text-center text-base font-semibold leading-snug text-[var(--color-background)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-background)] break-words"
              >
                {ctaLabel}
              </a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
