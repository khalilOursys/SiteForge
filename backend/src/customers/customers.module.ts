import { Module } from '@nestjs/common';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { EmailModule } from '../email/email.module';
import { SitesModule } from '../sites/sites.module';
import { CustomerSessionsModule } from './customer-sessions.module';
import { CustomersController } from './customers.controller';
import { ShopAccountController } from './shop-account.controller';
import { ManageCustomersService } from './manage-customers.service';
import { ShopCustomersService } from './shop-customers.service';

/** Customer accounts of the Pack 2 shops (step 38, T080). */
@Module({
  imports: [CatalogueModule, SitesModule, CustomerSessionsModule, EmailModule],
  controllers: [ShopAccountController, CustomersController],
  providers: [ShopCustomersService, ManageCustomersService],
  exports: [ShopCustomersService],
})
export class CustomersModule {}
