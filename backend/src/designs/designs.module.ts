import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { SitesModule } from '../sites/sites.module';
import { DesignsController } from './designs.controller';
import { DesignsService } from './designs.service';

/**
 * The custom designs written by the AI for a site (step 37, T071): their files for the preview
 * and the published page; their generation comes in part C.
 */
@Module({
  imports: [SitesModule, FilesModule],
  controllers: [DesignsController],
  providers: [DesignsService],
  // DesignsService: the publishing snapshot and the published page (PublishingModule).
  exports: [DesignsService],
})
export class DesignsModule {}
