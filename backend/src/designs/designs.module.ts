import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { SitesModule } from '../sites/sites.module';
import { designGeneratorProvider } from './design-generator.provider';
import { DesignsController } from './designs.controller';
import { DesignsService } from './designs.service';

/**
 * The custom designs written by the AI for a site (step 37, T071): their generation (Gemini or the
 * stub, `DESIGN_GENERATOR`), the choice of the one in use, their files for the preview and the
 * published page.
 */
@Module({
  imports: [SitesModule, FilesModule],
  controllers: [DesignsController],
  providers: [designGeneratorProvider, DesignsService],
  // DesignsService: the publishing snapshot and the published page (PublishingModule).
  exports: [DesignsService],
})
export class DesignsModule {}
