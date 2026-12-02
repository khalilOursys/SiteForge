// Illustration drawn in the palette colours, shown when a section or product has no image.
export function EditorialSvg({
  title,
  primary,
  accent,
  variant,
}: {
  title: string;
  primary: string;
  accent: string;
  variant: 'hero' | 'about' | 'product';
}) {
  if (variant === 'product') {
    return (
      <svg viewBox="0 0 400 300" role="img" aria-label={title} className="h-full w-full block">
        <rect width="400" height="300" fill="#f1f5f9" />
        <rect x="36" y="34" width="328" height="232" rx="12" fill="#ffffff" stroke="#e2e8f0" />
        <circle cx="200" cy="132" r="46" fill={primary} opacity="0.14" />
        <rect x="168" y="102" width="64" height="64" rx="10" fill={accent} opacity="0.88" />
        <rect x="120" y="196" width="160" height="10" rx="5" fill="#cbd5e1" />
        <rect x="150" y="216" width="100" height="8" rx="4" fill="#e2e8f0" />
      </svg>
    );
  }
  if (variant === 'about') {
    return (
      <svg viewBox="0 0 640 400" role="img" aria-label={title} className="h-full w-full block">
        <rect width="640" height="400" fill="#f8fafc" />
        <rect x="44" y="44" width="260" height="312" rx="14" fill={primary} opacity="0.12" />
        <rect x="332" y="44" width="264" height="144" rx="14" fill={accent} opacity="0.18" />
        <rect x="332" y="212" width="264" height="144" rx="14" fill="#e2e8f0" opacity="0.7" />
        <circle cx="174" cy="176" r="54" fill={primary} opacity="0.85" />
        <rect x="114" y="252" width="120" height="14" rx="7" fill={primary} opacity="0.35" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 640 400" role="img" aria-label={title} className="h-full w-full block">
      <rect width="640" height="400" fill="#f8fafc" />
      <path d="M0 320 L220 190 L410 280 L640 120 L640 400 L0 400 Z" fill={primary} opacity="0.10" />
      <rect
        x="56"
        y="64"
        width="320"
        height="220"
        rx="16"
        fill="#ffffff"
        stroke="#e2e8f0"
        strokeWidth="2"
      />
      <rect x="84" y="96" width="140" height="16" rx="6" fill={primary} />
      <rect x="84" y="128" width="248" height="10" rx="5" fill="#cbd5e1" />
      <rect x="84" y="148" width="210" height="10" rx="5" fill="#e2e8f0" />
      <rect x="84" y="190" width="112" height="36" rx="8" fill={accent} />
      <circle cx="494" cy="176" r="78" fill={primary} opacity="0.14" />
      <circle cx="494" cy="176" r="42" fill={accent} opacity="0.85" />
    </svg>
  );
}
