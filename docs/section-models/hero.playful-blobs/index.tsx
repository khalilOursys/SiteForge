import { useId } from "react";

export interface HeroPlayfulBlobsProps {
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTarget?: string;
  imageUrl?: string;
}

export default function HeroPlayfulBlobs({
  title,
  subtitle,
  ctaLabel,
  ctaTarget,
  imageUrl,
}: HeroPlayfulBlobsProps) {
  const headingId = useId();
  const href = ctaTarget?.trim() || "#suite";

  return (
    <section
      aria-labelledby={headingId}
      className="relative overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-12 sm:py-16 lg:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-16 top-10 h-52 w-52 rounded-[9999px] bg-[var(--color-accent)] opacity-20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 right-6 h-64 w-64 rounded-[9999px] bg-[var(--color-secondary)] opacity-15"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="relative order-2 mx-auto w-full max-w-md min-w-0 lg:order-1 lg:col-span-5 lg:max-w-none">
            <div
              aria-hidden="true"
              className="absolute -left-3 -top-3 h-16 w-16 rounded-[9999px] bg-[var(--color-accent)] opacity-85"
            />
            <div
              aria-hidden="true"
              className="absolute -bottom-4 -right-2 h-20 w-20 rounded-[calc(var(--radius)*1.5)] bg-[var(--color-primary)] opacity-80 rotate-12"
            />
            <div className="relative rotate-[-2deg] rounded-[calc(var(--radius)*1.5)] border-2 border-[var(--color-text)] bg-[var(--color-surface)] p-3 transition-transform hover:rotate-0">
              <div className="aspect-square w-full overflow-hidden rounded-[var(--radius)]">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="relative flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_30%,var(--color-accent)_0%,var(--color-secondary)_55%,var(--color-primary)_100%)]"
                  >
                    <div className="h-24 w-24 rounded-[9999px] bg-[var(--color-background)] opacity-35" />
                    <div className="absolute bottom-6 right-6 h-16 w-16 rounded-[var(--radius)] bg-[var(--color-background)] opacity-45 rotate-12" />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="order-1 min-w-0 lg:order-2 lg:col-span-7 lg:pl-6">
            <div
              aria-hidden="true"
              className="mb-5 inline-flex items-center gap-2 rounded-[9999px] border-2 border-[var(--color-text)] bg-[var(--color-surface)] px-3.5 py-1.5"
            >
              <span className="h-2.5 w-2.5 rounded-[9999px] bg-[var(--color-primary)]" />
              <span className="h-2.5 w-2.5 rounded-[9999px] bg-[var(--color-secondary)]" />
              <span className="h-2.5 w-2.5 rounded-[9999px] bg-[var(--color-accent)]" />
            </div>

            <h1
              id={headingId}
              className="break-words font-[family-name:var(--font-heading)] text-3xl font-extrabold leading-tight tracking-tight text-[var(--color-text)] sm:text-5xl lg:text-6xl"
            >
              {title}
            </h1>
            <p className="mt-5 max-w-2xl break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
              {subtitle}
            </p>
            {ctaLabel && (
              <div className="mt-8">
                <a
                  href={href}
                  className="inline-flex max-w-full items-center justify-center rounded-[var(--radius)] border-2 border-[var(--color-text)] bg-[var(--color-accent)] px-7 py-3.5 text-center text-base font-bold leading-snug text-[var(--color-background)] shadow-[4px_4px_0_0_var(--color-text)] transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-primary)] break-words"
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
