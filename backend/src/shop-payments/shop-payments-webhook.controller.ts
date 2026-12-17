import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  ServiceUnavailableException,
  type RawBodyRequest,
} from '@nestjs/common';
import { SHOP_PAYMENT_MESSAGES } from '@siteforge/shared';
import type { Request } from 'express';
import { Public } from '../auth/decorators';
import {
  ShopPaymentsWebhookVerifier,
  ShopWebhookNotConfiguredError,
  ShopWebhookSignatureError,
} from './shop-payments-webhook';
import { ShopPaymentsWebhookService } from './shop-payments-webhook.service';

/** Stripe Connect's webhooks for the shops' payments (step 28, T058): signed, handled once. */
@Public()
@Controller('webhooks')
export class ShopPaymentsWebhookController {
  constructor(
    private readonly verifier: ShopPaymentsWebhookVerifier,
    private readonly webhooks: ShopPaymentsWebhookService,
  ) {}

  /**
   * `POST /api/webhooks/shop-payments`: events from the connected accounts, the raw body checked
   * against `Stripe-Signature` (`STRIPE_CONNECT_WEBHOOK_SECRET`). 200 `{ received: true,
   * duplicate }`; 400 bad signature; 503 no webhook secret; 500 when handling fails (Stripe retries).
   */
  @Post('shop-payments')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string | undefined,
  ): Promise<{ received: true; duplicate: boolean }> {
    let event;
    try {
      event = this.verifier.parse(req.rawBody ?? Buffer.alloc(0), signature);
    } catch (error) {
      if (error instanceof ShopWebhookSignatureError) {
        throw new BadRequestException(SHOP_PAYMENT_MESSAGES.invalidSignature);
      }
      if (error instanceof ShopWebhookNotConfiguredError) {
        throw new ServiceUnavailableException(SHOP_PAYMENT_MESSAGES.webhookNotConfigured);
      }
      throw error;
    }
    const handled = await this.webhooks.handleEvent(event);
    return { received: true, duplicate: !handled };
  }
}
