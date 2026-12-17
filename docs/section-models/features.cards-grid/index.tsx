import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesCardsGridProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesCardsGrid({
  title,
  subtitle,
  items,
}: FeaturesCardsGridProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center min-w-0">
          <span
            aria-hidden="true"
            className="mx-auto mb-4 block h-1.5 w-12 rounded-[var(--radius)] bg-[var(--color-accent)]"
          />
          <h2
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-2xl font-bold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-4 break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
              {subtitle}
            </p>
          )}
        </div>

        <ul className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {safeItems.map((item, index) => (
            <li
              key={`${item.title}-${index}`}
              className="flex min-w-0 flex-col overflow-hidden rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--color-text)_10%,transparent)] bg-[var(--color-surface)] p-6 sm:p-7"
            >
              {item.imageUrl ? (
                <div className="mb-5 aspect-[16/10] w-full overflow-hidden rounded-[calc(var(--radius)*0.75)] bg-[var(--color-background)]">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div
                  aria-hidden="true"
                  className="mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius)] bg-[color-mix(in_srgb,var(--color-primary)_14%,transparent)] font-[family-name:var(--font-heading)] text-base font-bold text-[var(--color-primary)]"
                >
                  {String(index + 1).padStart(2, "0")}
                </div>
              )}

              <h3 className="break-words font-[family-name:var(--font-heading)] text-lg font-semibold leading-snug text-[var(--color-text)] sm:text-xl">
                {item.title}
              </h3>
              <p className="mt-2.5 break-words text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
