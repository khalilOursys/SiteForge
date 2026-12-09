import { Module } from '@nestjs/common';
import { CustomerSessionsService } from './customer-sessions.service';

/**
 * The shop customers' sessions on their own (step 38, T080), so the order route
 * (`CatalogueModule`) can link an order to the logged-in customer without importing
 * `CustomersModule`, which itself imports `CatalogueModule`.
 */
@Module({
  providers: [CustomerSessionsService],
  exports: [CustomerSessionsService],
})
export class CustomerSessionsModule {}
