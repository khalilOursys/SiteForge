import type { SitePalette } from '@siteforge/shared';
import { SiteIllustration } from './SiteIllustration';
import type { SiteThemeTokens } from './themes';

interface SectionPictureProps {
  src?: string;
  alt: string;
  palette: SitePalette;
  tokens: SiteThemeTokens;
  seed?: string;
  /** Size and ratio classes, e.g. `aspect-[4/3]`. */
  className?: string;
}

/**
 * A section's picture in the theme's shape (rounded, square, arch or cut corner), or the theme's
 * abstract illustration when there is none (decision `site-placeholder`).
 */
export function SectionPicture({
  src,
  alt,
  palette,
  tokens,
  seed,
  className = '',
}: SectionPictureProps) {
  return (
    <div
      className={`site-image ${className}`}
      data-shape={tokens.imageShape}
      style={{ boxShadow: tokens.shadow }}
    >
      {src ? (
        <img src={src} alt={alt} className="h-full w-full object-cover" />
      ) : (
        <SiteIllustration
          motif={tokens.motif}
          primary={palette.primary}
          accent={palette.accent}
          seed={seed}
        />
      )}
    </div>
  );
}
