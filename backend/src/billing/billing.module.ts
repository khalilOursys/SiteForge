import { Module } from '@nestjs/common';
import { SitesModule } from '../sites/sites.module';
import { BillingCoreModule } from './billing-core.module';
import { BillingController, BillingWebhookController } from './billing.controller';
import { BillingService } from './billing.service';

/**
 * SiteForge's subscription billing (step 45, T091–T093, spec docs/spec/abonnement.md): the trial
 * at the first publication, Stripe Checkout and portal, the signed webhooks. What a deletion does to
 * a subscription is in BillingCoreModule.
 */
@Module({
  imports: [SitesModule, BillingCoreModule],
  controllers: [BillingController, BillingWebhookController],
  providers: [BillingService],
  // BillingService: the trial at publication (PublishingModule), the admin panel's extension.
  exports: [BillingService],
})
export class BillingModule {}
