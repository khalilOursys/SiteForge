import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesNumberedStepsProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesNumberedSteps({
  title,
  subtitle,
  items,
}: FeaturesNumberedStepsProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-surface)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl min-w-0">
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

        <ol className="relative mt-12 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3 lg:gap-10">
          {safeItems.map((item, index) => (
            <li
              key={`${item.title}-${index}`}
              className="relative flex min-w-0 gap-5 md:flex-col md:gap-4"
            >
              <div className="relative flex shrink-0 flex-col items-center md:flex-row md:items-center md:w-full">
                <span
                  aria-hidden="true"
                  className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-[9999px] bg-[var(--color-primary)] font-[family-name:var(--font-heading)] text-base font-bold text-[var(--color-background)]"
                >
                  {index + 1}
                </span>
                <span
                  aria-hidden="true"
                  className="mt-2 h-full w-0.5 bg-[color-mix(in_srgb,var(--color-primary)_25%,transparent)] md:ml-4 md:mt-0 md:h-0.5 md:w-full"
                />
              </div>

              <div className="min-w-0 pb-2 md:pt-2">
                {item.imageUrl && (
                  <div className="mb-4 aspect-[16/9] w-full overflow-hidden rounded-[var(--radius)] bg-[var(--color-background)]">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <h3 className="break-words font-[family-name:var(--font-heading)] text-xl font-semibold leading-snug text-[var(--color-text)]">
                  {item.title}
                </h3>
                <p className="mt-2.5 break-words text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base">
                  {item.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
