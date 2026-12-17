import { Module } from '@nestjs/common';
import { ShopPaymentsGateway } from './shop-payments.gateway';

/** Stripe Connect for the shops' sales (step 28): the gateway, which the orders also use. */
@Module({
  providers: [ShopPaymentsGateway],
  exports: [ShopPaymentsGateway],
})
export class ShopPaymentsCoreModule {}
