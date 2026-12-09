import { Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import type { ShopCatalogue, ShopOrder } from '@siteforge/shared';
import type { Request, Response } from 'express';
import type { AuthClient } from '../auth/auth.types';
import { OptionalSession, Public, ViewerClient } from '../auth/decorators';
import { CustomerSessionsService } from '../customers/customer-sessions.service';
import { RateLimit } from '../rate-limit/rate-limit';
import { CatalogueService } from './catalogue.service';
import { OrdersService } from './orders.service';

/**
 * Public routes of a Pack 2 storefront, called by its visitors (no session). Only a published
 * shop answers; its owner, logged in, also reaches a draft from the builder's preview (step 13).
 */
@Public()
@OptionalSession()
@Controller('public/sites')
export class ShopController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly orders: OrdersService,
    private readonly customerSessions: CustomerSessionsService,
  ) {}

  /**
   * `GET /api/public/sites/:id/catalogue`: what the storefront shows (visible categories holding
   * an active product, and those products). 404 unknown site, not published or not a shop;
   * 429 `catalogue`.
   */
  @RateLimit('catalogue')
  @Get(':id/catalogue')
  getCatalogue(
    @Param('id') id: string,
    @ViewerClient() viewer: AuthClient | null,
  ): Promise<ShopCatalogue> {
    return this.catalogue.getPublicCatalogue(id, viewer?.id ?? null);
  }

  /**
   * `POST /api/public/sites/:id/orders` `{ customer, items: [{ productId, quantity }], website? }`.
   * 201 with the saved order (status `new`, prices from the database); 400 invalid details;
   * 404 unknown site, not published or not a shop; 409 product unavailable or short of stock;
   * 429 `order`. A guest can order (decision `customer-account-optional`); with the cookie of a
   * customer of this shop (step 38, T080), the order is linked to that customer.
   */
  @RateLimit('order')
  @Post(':id/orders')
  async placeOrder(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopOrder> {
    const session = await this.customerSessions.fromRequest(id, req, res);
    return this.orders.place(id, body, viewer?.id ?? null, session?.customer.id ?? null);
  }
}
