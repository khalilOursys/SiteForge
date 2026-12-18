import { useId } from "react";

export interface FeatureItem {
  title: string;
  description: string;
  imageUrl?: string;
}

export interface FeaturesArchGalleryProps {
  title: string;
  subtitle?: string;
  items: FeatureItem[];
}

export default function FeaturesArchGallery({
  title,
  subtitle,
  items,
}: FeaturesArchGalleryProps) {
  const headingId = useId();
  const safeItems = (items ?? []).slice(0, 6);

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden bg-[var(--color-surface)] text-[var(--color-text)] font-[family-name:var(--font-body)] py-14 sm:py-20 lg:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center min-w-0">
          <h2
            id={headingId}
            className="break-words font-[family-name:var(--font-heading)] text-3xl font-semibold leading-tight tracking-tight text-[var(--color-text)] sm:text-4xl lg:text-5xl"
          >
            {title}
          </h2>
          <div
            aria-hidden="true"
            className="mx-auto my-5 h-px w-16 bg-[var(--color-accent)]"
          />
          {subtitle && (
            <p className="break-words text-base leading-relaxed text-[var(--color-text-muted)] sm:text-lg">
              {subtitle}
            </p>
          )}
        </div>

        <ul className="mt-12 grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-3 lg:gap-12">
          {safeItems.map((item, index) => (
            <li
              key={`${item.title}-${index}`}
              className="flex min-w-0 flex-col items-center text-center"
            >
              <div className="w-full max-w-[16rem] p-2">
                <div className="aspect-[4/5] w-full overflow-hidden rounded-t-[9999px] rounded-b-[var(--radius)] border border-[color-mix(in_srgb,var(--color-accent)_50%,transparent)] bg-[var(--color-background)] p-1.5">
                  <div className="h-full w-full overflow-hidden rounded-t-[9999px] rounded-b-[calc(var(--radius)*0.75)]">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex h-full w-full flex-col items-center justify-end bg-[linear-gradient(180deg,var(--color-accent)_0%,var(--color-secondary)_60%,var(--color-primary)_100%)] pb-8"
                      >
                        <span className="font-[family-name:var(--font-heading)] text-2xl font-light text-[var(--color-background)] opacity-90">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <h3 className="mt-5 break-words font-[family-name:var(--font-heading)] text-xl font-semibold leading-snug text-[var(--color-text)]">
                {item.title}
              </h3>
              <p className="mt-2.5 max-w-xs break-words text-sm leading-relaxed text-[var(--color-text-muted)] sm:text-base">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
