import { Module } from '@nestjs/common';
import { PlansModule } from '../plans/plans.module';
import { SitesModule } from '../sites/sites.module';
import { GenerationController } from './generation.controller';
import { siteGeneratorProvider } from './generation.provider';
import { GenerationService } from './generation.service';

/** Site plan generation (step 07): Gemini when `GEMINI_API_KEY` is set, else the stub. */
@Module({
  imports: [SitesModule, PlansModule],
  controllers: [GenerationController],
  providers: [siteGeneratorProvider, GenerationService],
})
export class GenerationModule {}
