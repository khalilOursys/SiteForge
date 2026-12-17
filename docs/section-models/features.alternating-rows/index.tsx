import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesAlternatingRowsProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesAlternatingRows({
  title,
  subtitle,
  items,
}: FeaturesAlternatingRowsProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center min-w-0">
          <h2
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-3xl font-bold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-4 break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
              {subtitle}
            </p>
          )}
        </div>

        <ul className="mt-14 space-y-14 sm:space-y-20">
          {safeItems.map((item, index) => {
            const isReversed = index % 2 === 1;
            return (
              <li
                key={`${item.title}-${index}`}
                className={`flex flex-col items-center gap-8 md:gap-12 ${
                  isReversed ? "md:flex-row-reverse" : "md:flex-row"
                }`}
              >
                <div className="w-full min-w-0 md:w-1/2">
                  <div className="aspect-[4/3] w-full overflow-hidden rounded-[calc(var(--radius)*1.25)] border border-[color-mix(in_srgb,var(--color-text)_10%,transparent)] bg-[var(--color-surface)]">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className={`relative flex h-full w-full items-center justify-center ${
                          isReversed
                            ? "bg-[linear-gradient(145deg,var(--color-secondary)_0%,var(--color-accent)_100%)]"
                            : "bg-[linear-gradient(145deg,var(--color-primary)_0%,var(--color-secondary)_100%)]"
                        }`}
                      >
                        <div className="h-28 w-28 rounded-[var(--radius)] border-2 border-[color-mix(in_srgb,var(--color-background)_40%,transparent)] rotate-6" />
                        <span className="absolute font-[family-name:var(--font-heading)] text-4xl font-bold text-[var(--color-background)] opacity-85">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="w-full min-w-0 md:w-1/2">
                  <span
                    aria-hidden="true"
                    className="inline-block rounded-[var(--radius)] bg-[color-mix(in_srgb,var(--color-accent)_16%,transparent)] px-3 py-1 font-[family-name:var(--font-heading)] text-xs font-bold tracking-widest text-[var(--color-primary)]"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-4 break-words font-[family-name:var(--font-heading)] text-2xl font-bold leading-snug text-[var(--color-text)] sm:text-3xl">
                    {item.title}
                  </h3>
                  <p className="mt-4 break-words text-base leading-relaxed text-[var(--color-text-muted)]">
                    {item.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
