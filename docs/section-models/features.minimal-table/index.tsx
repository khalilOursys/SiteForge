import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesMinimalTableProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesMinimalTable({
  title,
  subtitle,
  items,
}: FeaturesMinimalTableProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-background)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-28"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 pb-10 lg:grid-cols-12 lg:items-end">
          <h2
            id={headingId}
            className="min-w-0 break-words font-[family-name:var(--font-heading)] text-3xl font-normal leading-tight tracking-tight text-[var(--color-text)] sm:text-5xl lg:col-span-7"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="min-w-0 break-words text-base leading-relaxed text-[var(--color-text-muted)] lg:col-span-5">
              {subtitle}
            </p>
          )}
        </div>

        <ul className="divide-y divide-[color-mix(in_srgb,var(--color-text)_18%,transparent)] border-y border-[color-mix(in_srgb,var(--color-text)_18%,transparent)]">
          {safeItems.map((item, index) => (
            <li
              key={`${item.title}-${index}`}
              className="grid grid-cols-1 gap-4 py-7 sm:py-9 lg:grid-cols-12 lg:items-center lg:gap-8"
            >
              <div className="flex items-center gap-4 lg:col-span-2">
                <span
                  aria-hidden="true"
                  className="font-[family-name:var(--font-heading)] text-sm font-semibold tracking-widest text-[var(--color-accent)]"
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                {item.imageUrl && (
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-[var(--radius)] bg-[var(--color-surface)]">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </div>

              <h3 className="min-w-0 break-words font-[family-name:var(--font-heading)] text-xl font-medium leading-snug text-[var(--color-text)] sm:text-2xl lg:col-span-4">
                {item.title}
              </h3>

              <p className="min-w-0 break-words text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base lg:col-span-6">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
