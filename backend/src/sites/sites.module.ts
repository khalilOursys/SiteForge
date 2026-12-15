import { Module } from '@nestjs/common';
import { BillingCoreModule } from '../billing/billing-core.module';
import { FilesModule } from '../files/files.module';
import { SitesUrlService } from './sites-url.service';
import { SitesController } from './sites.controller';
import { SitesService } from './sites.service';

@Module({
  imports: [FilesModule, BillingCoreModule],
  controllers: [SitesController],
  providers: [SitesService, SitesUrlService],
  exports: [SitesService, SitesUrlService],
})
export class SitesModule {}
