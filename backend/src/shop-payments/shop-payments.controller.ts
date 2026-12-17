import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { ShopOnboardingLink, ShopPaymentSettings } from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { RateLimit } from '../rate-limit/rate-limit';
import { ShopPaymentsService } from './shop-payments.service';

/** A shop's payment settings and Stripe onboarding, for its owner (step 28, T057). */
@Controller('sites/:id/payments')
export class ShopPaymentsController {
  constructor(private readonly payments: ShopPaymentsService) {}

  /**
   * `GET /api/sites/:id/payments[?refresh=true]`: the VAT status, the payment methods turned on,
   * the in-person means, the Stripe account's state (`none`, `incomplete`, `pending`, `active`)
   * and what the checkout offers. `refresh=true` (back from Stripe's onboarding) reads the account
   * from Stripe first. 200; 404 another client's site or a showcase site.
   */
  @Get()
  get(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Query('refresh') refresh?: string,
  ): Promise<ShopPaymentSettings> {
    return this.payments.get(client.id, id, refresh === 'true');
  }

  /**
   * `PATCH /api/sites/:id/payments` `{ vatStatus?, onlineEnabled?, inPersonEnabled?,
   * inPersonMeans? }`: 200 the settings; 400 invalid value or no payment method left; 404.
   */
  @Patch()
  update(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ShopPaymentSettings> {
    return this.payments.update(client.id, id, body);
  }

  /**
   * `POST /api/sites/:id/payments/onboarding`: creates the shop's Stripe account the first time and
   * answers `{ url }`, Stripe's hosted onboarding (single use, a few minutes). 200; 404; 503 Stripe
   * not configured or not answering; 429 `billing`.
   */
  @RateLimit('billing')
  @Post('onboarding')
  @HttpCode(HttpStatus.OK)
  onboarding(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<ShopOnboardingLink> {
    return this.payments.onboarding(client.id, id);
  }
}
