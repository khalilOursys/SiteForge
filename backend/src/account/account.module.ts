import { Module } from '@nestjs/common';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { PlansModule } from '../plans/plans.module';
import { SitesModule } from '../sites/sites.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';

/** The client's own account: GDPR export (step 12). */
@Module({
  imports: [PlansModule, CatalogueModule, SitesModule],
  controllers: [AccountController],
  providers: [AccountService],
  // The admin panel's GDPR export of a client (step 40).
  exports: [AccountService],
})
export class AccountModule {}
