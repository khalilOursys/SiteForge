import { Module } from '@nestjs/common';
import { CustomerSessionsModule } from '../customers/customer-sessions.module';
import { EmailModule } from '../email/email.module';
import { FilesModule } from '../files/files.module';
import { ShopPaymentsCoreModule } from '../shop-payments/shop-payments-core.module';
import { SitesModule } from '../sites/sites.module';
import { CatalogueController } from './catalogue.controller';
import { CatalogueService } from './catalogue.service';
import { ManageOrdersService } from './manage-orders.service';
import { ManageController } from './manage.controller';
import { OrderPaymentsService } from './order-payments.service';
import { OrdersService } from './orders.service';
import { ShopController } from './shop.controller';

/** Pack 2 catalogue, storefront and orders (step 12, T028), and the « Gérer » space's orders (step 49). */
@Module({
  imports: [SitesModule, FilesModule, CustomerSessionsModule, ShopPaymentsCoreModule, EmailModule],
  controllers: [CatalogueController, ShopController, ManageController],
  providers: [CatalogueService, OrdersService, ManageOrdersService, OrderPaymentsService],
  exports: [CatalogueService, OrdersService, OrderPaymentsService],
})
export class CatalogueModule {}
