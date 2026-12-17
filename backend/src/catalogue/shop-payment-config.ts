import { IN_PERSON_MEANS, type InPersonMean, type ShopPaymentConfig } from '@siteforge/shared';
import type { VatStatus } from '../generated/prisma/client';

/** The site columns that say how a shop takes payment (step 28, spec § 5). */
export const PAYMENT_SELECT = {
  subdomain: true,
  vatStatus: true,
  paymentOnlineEnabled: true,
  paymentInPersonEnabled: true,
  paymentInPersonMeans: true,
  stripeAccountId: true,
  stripeChargesEnabled: true,
} as const;

interface PaymentColumns {
  vatStatus: VatStatus;
  paymentOnlineEnabled: boolean;
  paymentInPersonEnabled: boolean;
  paymentInPersonMeans: string[];
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
}

/** Only the means the shared list knows, in its order (the column is free text). */
export function inPersonMeansOf(stored: readonly string[]): InPersonMean[] {
  return IN_PERSON_MEANS.filter((mean) => stored.includes(mean));
}

export function paymentConfigOf(site: PaymentColumns): ShopPaymentConfig {
  return {
    vatStatus: site.vatStatus,
    onlineEnabled: site.paymentOnlineEnabled,
    inPersonEnabled: site.paymentInPersonEnabled,
    inPersonMeans: inPersonMeansOf(site.paymentInPersonMeans),
    // No account, no charges, whatever the stored flag says.
    chargesEnabled: site.stripeAccountId !== null && site.stripeChargesEnabled,
  };
}

/** A shop a public route may serve (`CatalogueService.findShop()`), with how it takes payment. */
export interface PublicShop {
  id: string;
  name: string;
  /** Its published address's subdomain (the payment's return urls), null in a never-published draft. */
  subdomain: string | null;
  stripeAccountId: string | null;
  payment: ShopPaymentConfig;
}
