import { Module } from '@nestjs/common';
import { CustomerSessionsModule } from '../customers/customer-sessions.module';
import { FilesModule } from '../files/files.module';
import { SitesModule } from '../sites/sites.module';
import { CatalogueController } from './catalogue.controller';
import { CatalogueService } from './catalogue.service';
import { ManageOrdersService } from './manage-orders.service';
import { ManageController } from './manage.controller';
import { OrdersService } from './orders.service';
import { ShopController } from './shop.controller';

/** Pack 2 catalogue, storefront and orders (step 12, T028), and the « Gérer » space's orders (step 49). */
@Module({
  imports: [SitesModule, FilesModule, CustomerSessionsModule],
  controllers: [CatalogueController, ShopController, ManageController],
  providers: [CatalogueService, OrdersService, ManageOrdersService],
  exports: [CatalogueService, OrdersService],
})
export class CatalogueModule {}
