import type { ConfigService } from '@nestjs/config';

/** Where the builder lives (`BUILDER_URL`). Default: the dev Vite server. */
export const DEFAULT_BUILDER_URL = 'http://localhost:3000';

export function builderUrlOf(config: ConfigService): string {
  return (config.get<string>('BUILDER_URL')?.trim() || DEFAULT_BUILDER_URL).replace(/\/+$/, '');
}

/**
 * Step 8 of a site in the builder (`/?site=<id>`, login first): where Stripe's pages come back to,
 * and where a blocked site's « Réactiver le site » leads.
 */
export function siteBillingUrl(
  builderUrl: string,
  siteId: string,
  params: Record<string, string> = {},
): string {
  const url = new URL(`${builderUrl}/`);
  url.searchParams.set('site', siteId);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url.toString();
}
