import { Module } from '@nestjs/common';
import { BillingDeletionService } from './billing-deletion.service';
import { ExtraDesignsService } from './extra-designs.service';
import { StripeGateway } from './stripe.gateway';

/**
 * The part of the billing the sites, auth, deletion and designs modules use (step 45, T093): Stripe and what
 * a deletion does to a subscription. It imports no other module of the app, so there is no cycle
 * with SitesModule, which BillingModule needs.
 */
@Module({
  // ExtraDesignsService (step 47): the designs module charges the extra AI designs through it.
  providers: [StripeGateway, BillingDeletionService, ExtraDesignsService],
  exports: [StripeGateway, BillingDeletionService, ExtraDesignsService],
})
export class BillingCoreModule {}
