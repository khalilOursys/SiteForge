import { Module } from '@nestjs/common';
import { SitesModule } from '../sites/sites.module';
import { BillingController, BillingWebhookController } from './billing.controller';
import { BillingService } from './billing.service';
import { StripeGateway } from './stripe.gateway';

/**
 * SiteForge's subscription billing (step 45, T091–T093, spec docs/spec/abonnement.md): the trial
 * at the first publication, Stripe Checkout and portal, the signed webhooks.
 */
@Module({
  imports: [SitesModule],
  controllers: [BillingController, BillingWebhookController],
  providers: [BillingService, StripeGateway],
  // BillingService: the trial at publication, the dashboard's summary (PublishingModule).
  exports: [BillingService],
})
export class BillingModule {}
