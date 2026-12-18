import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesGradientShowcaseProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesGradientShowcase({
  title,
  subtitle,
  items,
}: FeaturesGradientShowcaseProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby={headingId}
      className="relative overflow-hidden bg-[linear-gradient(135deg,var(--color-primary)_0%,var(--color-secondary)_100%)] text-[var(--color-background)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-0 h-80 w-80 rounded-[9999px] bg-[var(--color-accent)] opacity-25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-[9999px] bg-[var(--color-background)] opacity-10 blur-3xl"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center min-w-0">
          <h2
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-3xl font-extrabold leading-tight tracking-tight text-[var(--color-background)] sm:text-4xl lg:text-5xl"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="mt-4 break-words text-base leading-relaxed text-[color-mix(in_srgb,var(--color-background)_86%,transparent)] sm:text-lg">
              {subtitle}
            </p>
          )}
        </div>

        <ul className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {safeItems.map((item, index) => (
            <li
              key={`${item.title}-${index}`}
              className="flex min-w-0 flex-col rounded-[calc(var(--radius)*1.25)] border border-[color-mix(in_srgb,var(--color-background)_22%,transparent)] bg-[color-mix(in_srgb,var(--color-background)_12%,transparent)] p-6 sm:p-7"
            >
              {item.imageUrl ? (
                <div className="mb-5 aspect-[16/9] w-full overflow-hidden rounded-[var(--radius)]">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <span
                  aria-hidden="true"
                  className="mb-5 inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius)] bg-[var(--color-accent)] font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--color-background)]"
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
              )}

              <h3 className="break-words font-[family-name:var(--font-heading)] text-xl font-bold leading-snug text-[var(--color-background)]">
                {item.title}
              </h3>
              <p className="mt-3 break-words text-sm leading-relaxed text-[color-mix(in_srgb,var(--color-background)_85%,transparent)] sm:text-base">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
