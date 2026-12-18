import { useId } from "react";

export interface HeroEditorialFramedProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroEditorialFramed({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroEditorialFramedProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-10 sm:py-16 lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="border-y border-[color-mix(in_srgb,var(--color-text)_20%,transparent)] py-8 sm:py-12">
          <h1
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-3xl font-normal leading-[1.08] tracking-tight text-[var(--color-text)] sm:text-5xl lg:text-6xl xl:text-7xl"
          >
            {title}
          </h1>

          <div className="mt-8 grid grid-cols-1 gap-8 border-t border-[color-mix(in_srgb,var(--color-text)_14%,transparent)] pt-8 md:grid-cols-12 md:items-end md:gap-10">
            <div className="flex min-w-0 flex-col justify-between md:col-span-6 lg:col-span-5">
              <p className="break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
                {subtitle}
              </p>
              {ctaLabel && (
                <div className="mt-8">
                  <a
                    href={href}
                    className="inline-flex max-w-full items-center gap-3 rounded-[var(--radius)] border border-[var(--color-text)] bg-transparent px-6 py-3 text-sm font-medium uppercase tracking-wider text-[var(--color-text)] transition-colors hover:bg-[var(--color-text)] hover:text-[var(--color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] break-words"
                  >
                    <span>{ctaLabel}</span>
                    <span aria-hidden="true">→</span>
                  </a>
                </div>
              )}
            </div>

            <div className="min-w-0 md:col-span-6 lg:col-span-7">
              <div className="rounded-[var(--radius)] bg-[var(--color-surface)] p-3 sm:p-4">
                <div className="aspect-[16/10] w-full overflow-hidden rounded-[calc(var(--radius)*0.75)]">
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt={title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="relative h-full w-full bg-[linear-gradient(120deg,var(--color-surface)_0%,var(--color-secondary)_55%,var(--color-primary)_100%)]"
                    >
                      <div className="absolute inset-x-0 top-1/2 h-px bg-[color-mix(in_srgb,var(--color-background)_35%,transparent)]" />
                      <div className="absolute inset-y-0 left-1/2 w-px bg-[color-mix(in_srgb,var(--color-background)_35%,transparent)]" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
