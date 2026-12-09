import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import type { FaqItem } from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { RateLimit } from '../rate-limit/rate-limit';
import { GenerateSiteDto } from './dto';
import { GenerationService, type GenerationResult } from './generation.service';

@Controller()
export class GenerationController {
  constructor(private readonly generation: GenerationService) {}

  /**
   * `POST /api/generate-site` `{ siteId, simulate? }`: generates, validates and saves the plan of
   * the client's site. 200 `{ plan, attempts, generationCount }`; 400 incomplete business info;
   * 404 not their site; 429 over the `generation` limit (10/hour); 502 « La génération n'a pas
   * abouti… » after the retry failed.
   */
  @RateLimit('generation')
  @Post('generate-site')
  @HttpCode(HttpStatus.OK)
  generate(
    @CurrentClient() client: AuthClient,
    @Body() dto: GenerateSiteDto,
  ): Promise<GenerationResult> {
    return this.generation.generateForSite(client.id, dto.siteId, { simulate: dto.simulate });
  }

  /**
   * `POST /api/sites/:id/faq/draft` (step 38, T081): 4–6 FAQ questions written by the generator
   * from the business info, for Step 6's « Proposer des questions ». Not saved (the editor's
   * autosave does it). 200 `{ faq }`; 400 incomplete business info; 404 not their site; 429 over
   * the `generation` limit (shared with `generate-site`); 502 after the retry failed.
   */
  @RateLimit('generation')
  @Post('sites/:id/faq/draft')
  @HttpCode(HttpStatus.OK)
  draftFaq(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<{ faq: FaqItem[] }> {
    return this.generation.draftFaq(client.id, id);
  }
}
