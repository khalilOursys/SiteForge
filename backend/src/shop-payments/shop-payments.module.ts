import { Module } from '@nestjs/common';
import { SitesModule } from '../sites/sites.module';
import { ShopPaymentsCoreModule } from './shop-payments-core.module';
import { ShopPaymentsController } from './shop-payments.controller';
import { ShopPaymentsService } from './shop-payments.service';

/** A shop's payment settings and Stripe connected account (step 28, T057). */
@Module({
  imports: [SitesModule, ShopPaymentsCoreModule],
  controllers: [ShopPaymentsController],
  providers: [ShopPaymentsService],
  exports: [ShopPaymentsService],
})
export class ShopPaymentsModule {}
