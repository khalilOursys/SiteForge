import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, Res } from '@nestjs/common';
import type { PlacedShopOrder, PublicShopCatalogue, ShopOrder } from '@siteforge/shared';
import type { Request, Response } from 'express';
import type { AuthClient } from '../auth/auth.types';
import { OptionalSession, Public, ViewerClient } from '../auth/decorators';
import { CustomerSessionsService } from '../customers/customer-sessions.service';
import { RateLimit } from '../rate-limit/rate-limit';
import { CatalogueService } from './catalogue.service';
import { OrderPaymentsService } from './order-payments.service';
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
    private readonly payments: OrderPaymentsService,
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
  ): Promise<PublicShopCatalogue> {
    return this.catalogue.getPublicCatalogue(id, viewer?.id ?? null);
  }

  /**
   * `POST /api/public/sites/:id/orders` `{ customer, items: [{ productId, quantity }],
   * paymentMethod?: 'in_person' | 'online', website? }`. 201 with the saved order (status `new`,
   * prices and VAT from the database) and `checkoutUrl`: for an online payment (step 28) Stripe's
   * page to go to (the order is `pending` and holds its stock), else null. 400 invalid details;
   * 404 unknown site, not published or not a shop; 409 product unavailable or short of stock, or a
   * payment method the shop doesn't offer now; 503 Stripe refused to open the payment (the order is
   * cancelled);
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
  ): Promise<PlacedShopOrder> {
    const session = await this.customerSessions.fromRequest(id, req, res);
    return this.orders.place(id, body, viewer?.id ?? null, session?.customer.id ?? null);
  }

  /**
   * `GET /api/public/sites/:id/checkout/:sessionId` (step 28): the order of a Checkout session, for
   * the shop's page Stripe sends the customer back to; a still pending payment is read from Stripe
   * first. 200; 404 unknown site or session; 429 `catalogue`.
   */
  @RateLimit('catalogue')
  @Get(':id/checkout/:sessionId')
  checkout(
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
    @ViewerClient() viewer: AuthClient | null,
  ): Promise<ShopOrder> {
    return this.payments.confirm(id, sessionId, viewer?.id ?? null);
  }

  /**
   * `POST /api/public/sites/:id/orders/:orderId/cancel-payment` (step 28): the customer came back
   * from Stripe to the cart; the open session is expired, the order cancelled and its stock put
   * back (a payment made meanwhile is kept). 200 the order; 404 unknown or not paid online;
   * 409 already paid; 503 Stripe not answering; 429 `catalogue`.
   */
  @RateLimit('catalogue')
  @Post(':id/orders/:orderId/cancel-payment')
  @HttpCode(HttpStatus.OK)
  cancelPayment(
    @Param('id') id: string,
    @Param('orderId') orderId: string,
    @ViewerClient() viewer: AuthClient | null,
  ): Promise<ShopOrder> {
    return this.payments.cancelCheckout(id, orderId, viewer?.id ?? null);
  }
}
