import { Body, Controller, Get, NotFoundException, Param, Patch, Query } from '@nestjs/common';
import type { ManageOrderDetail, ManageOrderList, ManageOverview } from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { SitesService } from '../sites/sites.service';
import { SHOP_NOT_FOUND_MESSAGE } from './catalogue.service';
import { ManageOrdersService } from './manage-orders.service';

/**
 * The « Gérer » space of a Pack 2 site (step 49, T098 and T054; decision `shop-management-panel`):
 * the builder's session, the site's owner only. Another client's site (or a deleted one) answers
 * 404 « Site introuvable. » through `findOwned()`; an admin session opens nothing here.
 */
@Controller('sites/:id')
export class ManageController {
  constructor(
    private readonly sites: SitesService,
    private readonly orders: ManageOrdersService,
  ) {}

  /** « Vue d'ensemble »; 404 « Boutique introuvable. » for a showcase site. */
  @Get('manage/overview')
  async overview(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<ManageOverview> {
    const site = await this.sites.findOwned(client.id, id);
    if (site.pack !== 'ecommerce') throw new NotFoundException(SHOP_NOT_FOUND_MESSAGE);
    return this.orders.overview(site.id);
  }

  /** `?q=&status=all|to-handle|<status>&sort=newest|oldest|total-desc|total-asc&page=`. */
  @Get('orders')
  async listOrders(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<ManageOrderList> {
    const site = await this.sites.findOwned(client.id, id);
    return this.orders.list(site.id, query);
  }

  @Get('orders/:orderId')
  async order(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('orderId') orderId: string,
  ): Promise<ManageOrderDetail> {
    const site = await this.sites.findOwned(client.id, id);
    return this.orders.detail(site.id, orderId);
  }

  /** `{ status, from }` → 200 the order; 400 a change the workflow refuses, 409 changed meanwhile. */
  @Patch('orders/:orderId/status')
  async changeStatus(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('orderId') orderId: string,
    @Body() body: unknown,
  ): Promise<ManageOrderDetail> {
    const site = await this.sites.findOwned(client.id, id);
    return this.orders.changeStatus(site.id, orderId, body);
  }
}
