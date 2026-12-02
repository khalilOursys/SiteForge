import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { SitesModule } from '../sites/sites.module';
import { PlanService } from './plan.service';
import { PlansController } from './plans.controller';

/**
 * Site plan storage (step 06), and the routes that read it and edit its sections (step 08).
 * Generation saves plans through `PlanService` (step 07).
 */
@Module({
  imports: [SitesModule, FilesModule],
  controllers: [PlansController],
  providers: [PlanService],
  exports: [PlanService],
})
export class PlansModule {}
