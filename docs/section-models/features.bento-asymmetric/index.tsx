import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesBentoAsymmetricProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesBentoAsymmetric({
  title,
  subtitle,
  items,
}: FeaturesBentoAsymmetricProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  const getSpanClass = (index: number) => {
    const pattern = [
      "lg:col-span-7",
      "lg:col-span-5",
      "lg:col-span-4",
      "lg:col-span-8",
      "lg:col-span-6",
      "lg:col-span-6",
    ];
    return pattern[index % pattern.length];
  };

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl min-w-0">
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

        <ul className="mt-10 grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
          {safeItems.map((item, index) => {
            const isFeatured = index === 0;
            return (
              <li
                key={`${item.title}-${index}`}
                className={`relative flex min-w-0 flex-col justify-between overflow-hidden rounded-[calc(var(--radius)*1.25)] p-6 sm:p-8 ${getSpanClass(
                  index
                )} ${
                  isFeatured
                    ? "bg-[var(--color-primary)] text-[var(--color-background)]"
                    : "border border-[color-mix(in_srgb,var(--color-text)_10%,transparent)] bg-[var(--color-surface)] text-[var(--color-text)]"
                }`}
              >
                <div className="min-w-0">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-[calc(var(--radius)*0.75)] text-xs font-bold ${
                        isFeatured
                          ? "bg-[var(--color-accent)] text-[var(--color-background)]"
                          : "bg-[color-mix(in_srgb,var(--color-secondary)_18%,transparent)] text-[var(--color-secondary)]"
                      }`}
                    >
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-8 rounded-[var(--radius)] ${
                        isFeatured
                          ? "bg-[var(--color-background)] opacity-40"
                          : "bg-[var(--color-accent)] opacity-60"
                      }`}
                    />
                  </div>

                  <h3
                    className={`break-words font-[family-name:var(--font-heading)] text-xl font-bold leading-snug sm:text-2xl ${
                      isFeatured
                        ? "text-[var(--color-background)]"
                        : "text-[var(--color-text)]"
                    }`}
                  >
                    {item.title}
                  </h3>
                  <p
                    className={`mt-3 break-words text-sm leading-relaxed sm:text-base ${
                      isFeatured
                        ? "text-[color-mix(in_srgb,var(--color-background)_86%,transparent)]"
                        : "text-[var(--color-text-muted)]"
                    }`}
                  >
                    {item.description}
                  </p>
                </div>

                {item.imageUrl && (
                  <div className="mt-6 aspect-[16/8] w-full overflow-hidden rounded-[var(--radius)]">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
