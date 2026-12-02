import { Module } from '@nestjs/common';
import { PlanService } from './plan.service';

/** Site plan storage (step 06). Routes come with generation (step 07) and the API wiring (step 12). */
@Module({
  providers: [PlanService],
  exports: [PlanService],
})
export class PlansModule {}
