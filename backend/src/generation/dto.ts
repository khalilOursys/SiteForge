import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { GENERATION_SIMULATIONS, type GenerationSimulation } from './generation.types';

export const GENERATION_MESSAGES = {
  siteIdRequired: 'Indiquez le site à générer.',
  invalidSimulation: 'Simulation inconnue : invalid-once ou invalid-always.',
} as const;

/** Body of `POST /api/generate-site`. */
export class GenerateSiteDto {
  @IsString({ message: GENERATION_MESSAGES.siteIdRequired })
  @IsNotEmpty({ message: GENERATION_MESSAGES.siteIdRequired })
  siteId!: string;

  /** Dev only (decision `generation-sim`): forces invalid output; ignored in production. */
  @IsOptional()
  @IsIn(GENERATION_SIMULATIONS, { message: GENERATION_MESSAGES.invalidSimulation })
  simulate?: GenerationSimulation;
}
