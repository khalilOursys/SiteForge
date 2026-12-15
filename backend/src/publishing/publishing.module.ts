import { Module } from '@nestjs/common';
import { BillingCoreModule } from '../billing/billing-core.module';
import { BillingModule } from '../billing/billing.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { DesignsModule } from '../designs/designs.module';
import { FilesModule } from '../files/files.module';
import { PlansModule } from '../plans/plans.module';
import { SitesModule } from '../sites/sites.module';
import { PublicSiteResolver } from './public-site.resolver';
import {
  DashboardController,
  PublicSiteController,
  PublishingController,
} from './publishing.controller';
import { PublishingService } from './publishing.service';

/**
 * Publishing on a subdomain (step 13): publish / unpublish routes, and the host → site resolver
 * behind `GET /api/public/site`, and the client dashboard `GET /api/dashboard` (step 22).
 */
@Module({
  imports: [
    SitesModule,
    PlansModule,
    FilesModule,
    CatalogueModule,
    DesignsModule,
    BillingModule,
    BillingCoreModule,
  ],
  controllers: [PublishingController, PublicSiteController, DashboardController],
  providers: [PublishingService, PublicSiteResolver],
  // PublishingService: the admin panel's unpublish (step 40).
  exports: [PublicSiteResolver, PublishingService],
})
export class PublishingModule {}
