import { Module } from '@nestjs/common';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { ShopPaymentsWebhookVerifier } from './shop-payments-webhook';
import { ShopPaymentsWebhookController } from './shop-payments-webhook.controller';
import { ShopPaymentsWebhookService } from './shop-payments-webhook.service';
import { ShopPaymentsModule } from './shop-payments.module';

/** Stripe Connect's webhooks for the shops (step 28, T058): accounts, payments, refunds. */
@Module({
  imports: [ShopPaymentsModule, CatalogueModule],
  controllers: [ShopPaymentsWebhookController],
  providers: [ShopPaymentsWebhookVerifier, ShopPaymentsWebhookService],
})
export class ShopPaymentsWebhookModule {}
