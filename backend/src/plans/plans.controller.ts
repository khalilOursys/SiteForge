import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import type { PlanSection, SitePlanV2 } from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { SitesService } from '../sites/sites.service';
import { UpdateSectionDto } from './dto';
import { PlanService } from './plan.service';

/**
 * The plan of one of the logged-in client's sites (step 08): read it, and edit a section's content
 * from the Step 6 editor. Another client's site answers 404, as in `SitesController`.
 */
@Controller('sites/:id')
export class PlansController {
  constructor(
    private readonly sites: SitesService,
    private readonly plans: PlanService,
  ) {}

  /** 200 `{ plan }`: the saved plan, or `null` when the site was never generated. */
  @Get('plan')
  async getPlan(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<{ plan: SitePlanV2 | null }> {
    const site = await this.sites.findOwned(client.id, id);
    return { plan: await this.plans.loadPlan(site.id) };
  }

  /**
   * `{ content }`, checked against the schema of the section's type (T015). 200 with the section
   * `{ id, type, content }`; 400 invalid content (French message first); 404 site or section.
   */
  @Patch('sections/:sectionId')
  async updateSection(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
    @Body() dto: UpdateSectionDto,
  ): Promise<PlanSection> {
    const site = await this.sites.findOwned(client.id, id);
    return this.plans.updateSectionContent(site.id, sectionId, dto.content);
  }
}
