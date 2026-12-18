import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesPlayfulStickersProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesPlayfulStickers({
  title,
  subtitle,
  items,
}: FeaturesPlayfulStickersProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  const badgeColors = [
    "bg-[var(--color-primary)]",
    "bg-[var(--color-secondary)]",
    "bg-[var(--color-accent)]",
  ];

  return (
    <section
      aria-labelledby={headingId}
      className="relative overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-16 top-16 h-44 w-44 rounded-[9999px] bg-[var(--color-accent)] opacity-15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 bottom-12 h-52 w-52 rounded-[calc(var(--radius)*2)] bg-[var(--color-secondary)] opacity-15 rotate-12"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl min-w-0">
          <div
            aria-hidden="true"
            className="mb-4 inline-flex items-center gap-2 rounded-[9999px] border-2 border-[var(--color-text)] bg-[var(--color-surface)] px-3 py-1"
          >
            <span className="h-2.5 w-2.5 rounded-[9999px] bg-[var(--color-primary)]" />
            <span className="h-2.5 w-2.5 rounded-[9999px] bg-[var(--color-accent)]" />
          </div>
          <h2
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-3xl font-extrabold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-4 break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
              {subtitle}
            </p>
          )}
        </div>

        <ul className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
          {safeItems.map((item, index) => (
            <li
              key={`${item.title}-${index}`}
              className="flex min-w-0 flex-col rounded-[calc(var(--radius)*1.25)] border-2 border-[var(--color-text)] bg-[var(--color-surface)] p-6 shadow-[5px_5px_0_0_var(--color-text)] transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5"
            >
              <div className="mb-5 flex items-center justify-between gap-3">
                <span
                  aria-hidden="true"
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[9999px] border-2 border-[var(--color-text)] font-[family-name:var(--font-heading)] text-sm font-extrabold text-[var(--color-background)] ${
                    badgeColors[index % badgeColors.length]
                  }`}
                >
                  {index + 1}
                </span>
                <span
                  aria-hidden="true"
                  className="h-2 w-10 rounded-[9999px] bg-[color-mix(in_srgb,var(--color-text)_15%,transparent)]"
                />
              </div>

              {item.imageUrl && (
                <div className="mb-5 aspect-[16/10] w-full overflow-hidden rounded-[var(--radius)] border-2 border-[var(--color-text)] bg-[var(--color-background)]">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}

              <h3 className="break-words font-[family-name:var(--font-heading)] text-xl font-extrabold leading-snug text-[var(--color-text)]">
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
