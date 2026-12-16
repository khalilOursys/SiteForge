import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
  type RawBodyRequest,
} from '@nestjs/common';
import {
  BILLING_MESSAGES,
  type BillingCheckoutResponse,
  type BillingCheckoutStatusResponse,
  type BillingRedirectResponse,
  type SiteBillingResponse,
} from '@siteforge/shared';
import type { Request } from 'express';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient, Public } from '../auth/decorators';
import { RateLimit } from '../rate-limit/rate-limit';
import { BillingService } from './billing.service';
import { BillingNotConfiguredError, InvalidSignatureError, StripeGateway } from './stripe.gateway';

/** A site's subscription, for its owner (step 45, T091–T092). */
@Controller('sites/:id/billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  /**
   * `GET /api/sites/:id/billing`: state (`none`, `trial`, `active`, `past_due`, `canceled`,
   * `blocked`), trial end, paid period, the pack's two prices read from Stripe. 200; 404.
   */
  @Get()
  get(@CurrentClient() client: AuthClient, @Param('id') id: string): Promise<SiteBillingResponse> {
    return this.billing.get(client.id, id);
  }

  /**
   * `POST /api/sites/:id/billing/checkout` `{ interval: 'month' | 'year', ui?: 'elements' | 'hosted' }`
   * (step 50): a Checkout session. 200 `{ ui: 'elements', clientSecret, publishableKey, interval,
   * lines, totalCents, currency }` for SiteForge's payment form (default), or `{ ui: 'hosted', url }`
   * for Stripe's page (the fallback); the site's earlier open session is expired. 400 no period,
   * unknown `ui` or never published; 404; 409 a subscription already runs, or the earlier session
   * was paid and its webhook hasn't come; 503 Stripe not configured or not answering; 429.
   */
  @RateLimit('billing')
  @Post('checkout')
  @HttpCode(HttpStatus.OK)
  checkout(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<BillingCheckoutResponse> {
    return this.billing.checkout(client.id, id, body);
  }

  /**
   * `GET /api/sites/:id/billing/checkout` (step 50): the status of the site's last « Payer »
   * session (`none`, `open`, `complete`, `expired`), read from Stripe; Step 8 asks after a bank's
   * 3-D Secure page. 200; 404; 503; 429.
   */
  @RateLimit('billing')
  @Get('checkout')
  checkoutState(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<BillingCheckoutStatusResponse> {
    return this.billing.checkoutState(client.id, id);
  }

  /**
   * `POST /api/sites/:id/billing/portal`: the Stripe customer portal. 200 `{ url }`; 404; 409 no
   * subscription to manage; 503; 429.
   */
  @RateLimit('billing')
  @Post('portal')
  @HttpCode(HttpStatus.OK)
  portal(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<BillingRedirectResponse> {
    return this.billing.portal(client.id, id);
  }
}

/** Stripe's webhooks (step 45, T092): signed, handled once, answered fast. */
@Public()
@Controller('webhooks')
export class BillingWebhookController {
  constructor(
    private readonly billing: BillingService,
    private readonly stripe: StripeGateway,
  ) {}

  /**
   * `POST /api/webhooks/billing`: the raw body is checked against `Stripe-Signature`
   * (`STRIPE_WEBHOOK_SECRET`). 200 `{ received: true, duplicate }`; 400 bad signature; 503 no
   * webhook secret; 500 when handling fails (Stripe retries).
   */
  @Post('billing')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
  ): Promise<{ received: true; duplicate: boolean }> {
    let event;
    try {
      event = this.stripe.parseWebhook(req.rawBody ?? Buffer.alloc(0), signature);
    } catch (error) {
      if (error instanceof InvalidSignatureError) {
        throw new BadRequestException(BILLING_MESSAGES.invalidSignature);
      }
      if (error instanceof BillingNotConfiguredError) {
        throw new ServiceUnavailableException(BILLING_MESSAGES.notConfigured);
      }
      throw error;
    }
    const handled = await this.billing.handleEvent(event);
    return { received: true, duplicate: !handled };
  }
}
