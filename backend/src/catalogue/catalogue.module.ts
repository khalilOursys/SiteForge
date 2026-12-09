import { Module } from '@nestjs/common';
import { CustomerSessionsModule } from '../customers/customer-sessions.module';
import { FilesModule } from '../files/files.module';
import { SitesModule } from '../sites/sites.module';
import { CatalogueController } from './catalogue.controller';
import { CatalogueService } from './catalogue.service';
import { OrdersService } from './orders.service';
import { ShopController } from './shop.controller';

/** Pack 2 catalogue, storefront and orders (step 12, T028). */
@Module({
  imports: [SitesModule, FilesModule, CustomerSessionsModule],
  controllers: [CatalogueController, ShopController],
  providers: [CatalogueService, OrdersService],
  exports: [CatalogueService, OrdersService],
})
export class CatalogueModule {}
