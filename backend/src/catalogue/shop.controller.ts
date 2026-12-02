import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import type { ShopCatalogue, ShopOrder } from '@siteforge/shared';
import { Public } from '../auth/decorators';
import { RateLimit } from '../rate-limit/rate-limit';
import { CatalogueService } from './catalogue.service';
import { OrdersService } from './orders.service';

/** Public routes of a Pack 2 storefront, called by its visitors (no session). */
@Public()
@Controller('public/sites')
export class ShopController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly orders: OrdersService,
  ) {}

  /**
   * `GET /api/public/sites/:id/catalogue`: what the storefront shows (visible categories holding
   * an active product, and those products). 404 unknown site or not a shop; 429 `catalogue`.
   */
  @RateLimit('catalogue')
  @Get(':id/catalogue')
  getCatalogue(@Param('id') id: string): Promise<ShopCatalogue> {
    return this.catalogue.getPublicCatalogue(id);
  }

  /**
   * `POST /api/public/sites/:id/orders` `{ customer, items: [{ productId, quantity }], website? }`.
   * 201 with the saved order (status `new`, prices from the database); 400 invalid details;
   * 404 unknown site or not a shop; 409 product unavailable or short of stock; 429 `order`.
   */
  @RateLimit('order')
  @Post(':id/orders')
  placeOrder(@Param('id') id: string, @Body() body: unknown): Promise<ShopOrder> {
    return this.orders.place(id, body);
  }
}
