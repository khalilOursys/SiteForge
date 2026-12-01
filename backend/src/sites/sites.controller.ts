import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { CreateSiteDto, UpdateSiteDto } from './dto';
import { SitesService } from './sites.service';
import type { SiteResponse } from './sites.types';

/** The logged-in client's sites. Another client's site answers 404, as if it didn't exist. */
@Controller('sites')
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  /** 201 with a new draft site. */
  @Post()
  create(@CurrentClient() client: AuthClient, @Body() dto: CreateSiteDto): Promise<SiteResponse> {
    return this.sites.create(client.id, dto);
  }

  /** The client's sites, most recently updated first. */
  @Get()
  list(@CurrentClient() client: AuthClient): Promise<SiteResponse[]> {
    return this.sites.list(client.id);
  }

  @Get(':id')
  get(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<SiteResponse> {
    return this.sites.get(client.id, id);
  }

  /** Partial update: business info, name, pack, style, logo alt text. 400 with French messages. */
  @Patch(':id')
  update(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() dto: UpdateSiteDto,
  ): Promise<SiteResponse> {
    return this.sites.update(client.id, id, dto);
  }
}
