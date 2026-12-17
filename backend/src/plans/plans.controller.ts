import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import type {
  FaqItem,
  SiteBrand,
  PlanSection,
  ReassuranceItem,
  SiteLegalInfo,
  SitePlanV2,
  SiteTheme,
} from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { SitesService } from '../sites/sites.service';
import {
  AddSectionDto,
  ReorderSectionsDto,
  UpdateBrandsDto,
  UpdateFaqDto,
  UpdateLegalDto,
  UpdateReassuranceDto,
  UpdateSectionDto,
  UpdateThemeDto,
} from './dto';
import { INVALID_SECTION_MESSAGE, PlanService } from './plan.service';

/**
 * The plan of one of the logged-in client's sites (step 08): read it, and edit a section's content
 * and layout variant, or the site's theme (step 35) and reassurance strip (step 38), from the Step 6 editor. Another client's site answers 404, as in `SitesController`.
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
   * `{ content?, variant?, model? }`, at least one: the content is checked against the schema of
   * the section's type (T015), the variant against `SECTION_VARIANTS` of that type (step 35), the
   * model against `SECTION_MODEL_VARIANTS` (step 51: hero and services, what a custom design draws
   * them with). 200 with the section `{ id, type, variant, model?, content }`; 400 invalid content,
   * variant or model (French message first); 404 site or section.
   */
  @Patch('sections/:sectionId')
  async updateSection(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
    @Body() dto: UpdateSectionDto,
  ): Promise<PlanSection> {
    const site = await this.sites.findOwned(client.id, id);
    if (dto.content === undefined && dto.variant === undefined && dto.model === undefined) {
      throw new BadRequestException([INVALID_SECTION_MESSAGE]);
    }
    return this.plans.updateSection(site.id, sectionId, {
      content: dto.content,
      variant: dto.variant,
      model: dto.model,
    });
  }

  /**
   * `{ type }` (step 21, T043): adds a section of that type with its French starting content, at
   * the end before the footer. 201 with the section `{ id, type, variant, content }`; 400 unknown
   * type, the footer, a type the site already has (decision `section-one-per-type`) or no plan
   * yet; 404 site.
   */
  @Post('sections')
  async addSection(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: AddSectionDto,
  ): Promise<PlanSection> {
    const site = await this.sites.findOwned(client.id, id);
    return this.plans.addSection(site.id, dto.type);
  }

  /**
   * `{ order }` (step 21, T043, decision `section-order`): every section id once in the new
   * order, the footer last. 200 `{ order }`; 400 a list that doesn't match the site's sections or
   * moves the footer; 404 site. Declared before `sections/:sectionId`.
   */
  @Put('sections/order')
  async reorderSections(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: ReorderSectionsDto,
  ): Promise<{ order: string[] }> {
    const site = await this.sites.findOwned(client.id, id);
    return { order: await this.plans.reorderSections(site.id, dto.order) };
  }

  /**
   * Deletes a section (step 21, T043). 204; 400 the footer or the last section besides it; 404
   * site or section.
   */
  @Delete('sections/:sectionId')
  @HttpCode(204)
  async deleteSection(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('sectionId') sectionId: string,
  ): Promise<void> {
    const site = await this.sites.findOwned(client.id, id);
    await this.plans.deleteSection(site.id, sectionId);
  }

  /**
   * `{ theme }` (step 35): one of `SITE_THEMES`, or null for the sector's own theme. Saved in the
   * draft (published sites change at the next « Republier »). 200 `{ theme }`, the theme now in
   * effect; 400 unknown theme; 404 site.
   */
  @Patch('theme')
  async updateTheme(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: UpdateThemeDto,
  ): Promise<{ theme: SiteTheme }> {
    const site = await this.sites.findOwned(client.id, id);
    return { theme: await this.plans.updateTheme(site.id, dto.theme) };
  }

  /**
   * `{ reassurance }` (step 38, T082): the strip's 3–4 items `{ icon, title, text }`, or null for
   * the sector's fixed set. Saved in the draft. 200 `{ reassurance }` as saved; 400 invalid strip
   * (French message first); 404 site.
   */
  @Patch('reassurance')
  async updateReassurance(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: UpdateReassuranceDto,
  ): Promise<{ reassurance: ReassuranceItem[] | null }> {
    const site = await this.sites.findOwned(client.id, id);
    return { reassurance: await this.plans.updateReassurance(site.id, dto.reassurance) };
  }

  /**
   * `{ faq }` (step 38, T081): the FAQ's 1–12 questions `{ topic, question, answer }`, or null to
   * remove the FAQ page. Saved in the draft. 200 `{ faq }` as saved; 400 invalid FAQ (French
   * message first); 404 site.
   */
  @Patch('faq')
  async updateFaq(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: UpdateFaqDto,
  ): Promise<{ faq: FaqItem[] | null }> {
    const site = await this.sites.findOwned(client.id, id);
    return { faq: await this.plans.updateFaq(site.id, dto.faq) };
  }

  /**
   * `{ legal }` (step 38, T081): the legal page's company details `{ legalForm, siret,
   * registration, vatNumber, director, registeredAddress }` (strings, each optional, empty for
   * « à compléter »), or null to clear them. Saved in the draft. 200 `{ legal }` as saved
   * (normalised, empty fields left out, null when none); 400 one French message per bad field;
   * 404 site.
   */
  @Patch('legal')
  async updateLegal(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: UpdateLegalDto,
  ): Promise<{ legal: SiteLegalInfo | null }> {
    const site = await this.sites.findOwned(client.id, id);
    return { legal: await this.plans.updateLegal(site.id, dto.legal) };
  }

  /**
   * `{ brands }` (step 38, decision `lina-home-blocks`): the partner brands of a shop's home page,
   * 1–10 `{ name, text, place, image, imageAlt }` (`image` uploaded through `POST
   * /api/sites/:id/images`, or ''), or null for none. Saved in the draft. 200 `{ brands }` as
   * saved; 400 invalid brands (French message first); 404 site.
   */
  @Patch('brands')
  async updateBrands(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: UpdateBrandsDto,
  ): Promise<{ brands: SiteBrand[] | null }> {
    const site = await this.sites.findOwned(client.id, id);
    return { brands: await this.plans.updateBrands(site.id, dto.brands) };
  }
}
