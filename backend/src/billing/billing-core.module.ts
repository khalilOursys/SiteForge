import { Module } from '@nestjs/common';
import { BillingDeletionService } from './billing-deletion.service';
import { StripeGateway } from './stripe.gateway';

/**
 * The part of the billing the sites, auth and deletion modules use (step 45, T093): Stripe and what
 * a deletion does to a subscription. It imports no other module of the app, so there is no cycle
 * with SitesModule, which BillingModule needs.
 */
@Module({
  providers: [StripeGateway, BillingDeletionService],
  exports: [StripeGateway, BillingDeletionService],
})
export class BillingCoreModule {}
