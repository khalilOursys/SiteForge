import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesStickySplitProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesStickySplit({
  title,
  subtitle,
  items,
}: FeaturesStickySplitProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby={headingId}
      className="bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="min-w-0 lg:sticky lg:top-12 lg:col-span-5">
            <h2
              id={headingId}
              className="break-words font-[family-name:var(--font-heading)] text-3xl font-bold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-5 break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
                {subtitle}
              </p>
            )}
            <div
              aria-hidden="true"
              className="mt-8 h-1 w-20 rounded-[var(--radius)] bg-[linear-gradient(90deg,var(--color-primary)_0%,var(--color-accent)_100%)]"
            />
          </div>

          <ul className="min-w-0 divide-y divide-[color-mix(in_srgb,var(--color-text)_14%,transparent)] border-y border-[color-mix(in_srgb,var(--color-text)_14%,transparent)] lg:col-span-7">
            {safeItems.map((item, index) => (
              <li
                key={`${item.title}-${index}`}
                className="flex flex-col gap-4 py-7 sm:flex-row sm:items-start sm:gap-6 sm:py-8"
              >
                <div className="shrink-0">
                  {item.imageUrl ? (
                    <div className="h-16 w-16 overflow-hidden rounded-[var(--radius)] bg-[var(--color-surface)] sm:h-20 sm:w-20">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="block font-[family-name:var(--font-heading)] text-2xl font-light tracking-tight text-[var(--color-primary)] sm:text-3xl"
                    >
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="break-words font-[family-name:var(--font-heading)] text-xl font-semibold leading-snug text-[var(--color-text)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 break-words text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base">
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
