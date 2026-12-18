import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesHorizontalCarouselProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesHorizontalCarousel({
  title,
  subtitle,
  items,
}: FeaturesHorizontalCarouselProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-surface)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl min-w-0">
            <h2
              id={headingId}
              className="break-words font-[family-name:var(--font-heading)] text-3xl font-bold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-3 break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
                {subtitle}
              </p>
            )}
          </div>
          <div
            aria-hidden="true"
            className="hidden items-center gap-2 md:flex"
          >
            <span className="h-2 w-10 rounded-[var(--radius)] bg-[var(--color-primary)]" />
            <span className="h-2 w-4 rounded-[var(--radius)] bg-[var(--color-accent)] opacity-70" />
            <span className="h-2 w-2 rounded-[9999px] bg-[var(--color-secondary)] opacity-50" />
          </div>
        </div>

        <div
          role="region"
          aria-label={title}
          tabIndex={0}
          className="mt-10 -mx-4 overflow-x-auto px-4 pb-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
        >
          <ul className="flex snap-x snap-mandatory gap-5 sm:gap-6">
            {safeItems.map((item, index) => (
              <li
                key={`${item.title}-${index}`}
                className="flex w-[82vw] max-w-[22rem] shrink-0 snap-start flex-col overflow-hidden rounded-[calc(var(--radius)*1.25)] border border-[color-mix(in_srgb,var(--color-text)_10%,transparent)] bg-[var(--color-background)] sm:w-[21rem] lg:w-[23rem]"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-[var(--color-surface)]">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="relative flex h-full w-full items-end justify-between bg-[linear-gradient(135deg,var(--color-primary)_0%,var(--color-secondary)_65%,var(--color-accent)_100%)] p-5"
                    >
                      <span className="font-[family-name:var(--font-heading)] text-3xl font-bold text-[var(--color-background)] opacity-85">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="h-10 w-10 rounded-[9999px] border-2 border-[color-mix(in_srgb,var(--color-background)_45%,transparent)]" />
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col p-6 min-w-0">
                  <h3 className="break-words font-[family-name:var(--font-heading)] text-lg font-semibold leading-snug text-[var(--color-text)] sm:text-xl">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 break-words text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base">
                    {item.description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
