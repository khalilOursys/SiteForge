import { Module } from '@nestjs/common';
import { BillingCoreModule } from '../billing/billing-core.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { FilesModule } from '../files/files.module';
import { PlansModule } from '../plans/plans.module';
import { SitesModule } from '../sites/sites.module';
import { designGeneratorProvider } from './design-generator.provider';
import { DesignsController } from './designs.controller';
import { DesignsService } from './designs.service';
import { DesignQualityService } from './quality/design-quality.service';

/**
 * The custom designs written by the AI for a site (step 37, T071): their generation (Gemini or the
 * stub, `DESIGN_GENERATOR`), the choice of the one in use, their files for the preview and the
 * published page, and their browser checks (`DesignQualityService`, decision `design-checks`).
 */
@Module({
  imports: [SitesModule, FilesModule, PlansModule, CatalogueModule, BillingCoreModule],
  controllers: [DesignsController],
  providers: [designGeneratorProvider, DesignsService, DesignQualityService],
  // DesignsService: the publishing snapshot and the published page (PublishingModule).
  exports: [DesignsService],
})
export class DesignsModule {}
