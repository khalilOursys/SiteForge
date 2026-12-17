import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { CUSTOMER_MESSAGES, type ShopCustomerAccount, type ShopOrder } from '@siteforge/shared';
import type { Request, Response } from 'express';
import type { AuthClient } from '../auth/auth.types';
import { OptionalSession, Public, ViewerClient } from '../auth/decorators';
import { CatalogueService } from '../catalogue/catalogue.service';
import { RateLimit } from '../rate-limit/rate-limit';
import { CustomerSessionsService, type CustomerSession } from './customer-sessions.service';
import { ShopCustomersService } from './shop-customers.service';

/**
 * A shop customer's account (step 38, T080), called by the shop site's runtime on the site's own
 * host. Each route first finds the shop like the other public routes (404 unknown, not published
 * unless its owner previews it, or not a shop), then the customer of the `sf_customer` cookie on
 * that shop (401 without one). After the owner's temporary password, only `me`, `password`,
 * `logout` and the account deletion answer; the rest is 403 `passwordChangeRequired`.
 * Bodies are parsed with the shared Zod schemas (400 `message: string[]` in French).
 */
@Public()
@OptionalSession()
@Controller('public/sites/:id/account')
export class ShopAccountController {
  constructor(
    private readonly catalogue: CatalogueService,
    private readonly customers: ShopCustomersService,
    private readonly sessions: CustomerSessionsService,
  ) {}

  /**
   * `POST …/account/signup` `{ firstName, lastName, email, phone, password, acceptPrivacy: true,
   * privacyVersion }` → 201 account, logged in at once. 409 e-mail already used on this shop.
   */
  @RateLimit('customer-auth')
  @Post('signup')
  async signup(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopCustomerAccount> {
    const shop = await this.catalogue.findShop(id, viewer?.id ?? null);
    const customer = await this.customers.signup(shop.id, body);
    await this.sessions.revoke(req);
    await this.sessions.open(res, customer.id);
    return this.customers.toAccount(customer);
  }

  /** `POST …/account/login` `{ email, password }` → 200 account; 401 one generic message. */
  @RateLimit('customer-auth')
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopCustomerAccount> {
    const shop = await this.catalogue.findShop(id, viewer?.id ?? null);
    const customer = await this.customers.login(shop.id, body);
    await this.sessions.revoke(req);
    await this.sessions.open(res, customer.id);
    return this.customers.toAccount(customer);
  }

  /**
   * `POST …/account/logout` → 204, also without a session (the cookie is cleared anyway); 404 like
   * the other routes when the shop isn't reachable.
   */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Param('id') id: string,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.catalogue.findShop(id, viewer?.id ?? null);
    await this.sessions.close(req, res);
  }

  /** `GET …/account/me` → 200 account, or 401. */
  @Get('me')
  async me(
    @Param('id') id: string,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopCustomerAccount> {
    const { customer } = await this.session(id, viewer, req, res, { temporary: true });
    return this.customers.toAccount(customer);
  }

  /** `GET …/account/orders` → the customer's own orders, newest first. */
  @Get('orders')
  async orders(
    @Param('id') id: string,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopOrder[]> {
    const { customer } = await this.session(id, viewer, req, res);
    return this.customers.orders(customer);
  }

  /** `GET …/account/orders/:orderId` → 200, or 404 when it isn't one of the customer's. */
  @Get('orders/:orderId')
  async order(
    @Param('id') id: string,
    @Param('orderId') orderId: string,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopOrder> {
    const { customer } = await this.session(id, viewer, req, res);
    return this.customers.order(customer, orderId);
  }

  /** `PUT …/account/address` `{ address, postalCode, city }` → 200 account. */
  @Put('address')
  async updateAddress(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopCustomerAccount> {
    const { customer } = await this.session(id, viewer, req, res);
    return this.customers.toAccount(await this.customers.updateAddress(customer, body));
  }

  /**
   * `PATCH …/account/details` `{ firstName, lastName, email, phone, currentPassword? }` → 200
   * account; a new e-mail needs `currentPassword` (400 / 403), 409 when taken on this shop.
   */
  @RateLimit('customer-auth')
  @Patch('details')
  async updateDetails(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopCustomerAccount> {
    const { customer } = await this.session(id, viewer, req, res);
    return this.customers.toAccount(await this.customers.updateDetails(customer, body));
  }

  /**
   * `PUT …/account/password` `{ currentPassword, newPassword }` → 200 account; 403 wrong current
   * password. Ends the customer's other sessions and lifts `mustChangePassword`.
   */
  @RateLimit('customer-auth')
  @Put('password')
  async changePassword(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ShopCustomerAccount> {
    const session = await this.session(id, viewer, req, res, { temporary: true });
    const customer = await this.customers.changePassword(session.customer, body);
    await this.sessions.endAll(customer.id, session.sessionId);
    return this.customers.toAccount(customer);
  }

  /** `DELETE …/account` `{ password }` → 204 and the cookie cleared; 403 wrong password. */
  @RateLimit('customer-auth')
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAccount(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const { customer } = await this.session(id, viewer, req, res, { temporary: true });
    await this.customers.deleteAccount(customer, body);
    this.sessions.clearCookie(res);
  }

  /**
   * `POST …/account/password-reset` `{ email }` → 202 with the same message whether an account
   * uses the address or not (step 28); the link goes by e-mail. 400 for a malformed address.
   */
  @RateLimit('customer-reset')
  @Post('password-reset')
  @HttpCode(HttpStatus.ACCEPTED)
  async requestPasswordReset(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
  ): Promise<{ message: string }> {
    const shop = await this.catalogue.findShop(id, viewer?.id ?? null);
    await this.customers.requestPasswordReset(shop, body);
    return { message: CUSTOMER_MESSAGES.resetSent };
  }

  /**
   * `POST …/account/password-reset/confirm` `{ token, password }` → 204; 400 `resetInvalid` for a
   * link that no longer works. Every session of the customer ends; they log in with the new one.
   */
  @RateLimit('customer-auth')
  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
  ): Promise<void> {
    const shop = await this.catalogue.findShop(id, viewer?.id ?? null);
    await this.customers.resetPassword(shop.id, body);
  }

  /**
   * The shop (404 rules of the public routes), then the customer of the cookie on it: 401 without
   * one, 403 while the password is temporary unless the route allows it.
   */
  private async session(
    siteId: string,
    viewer: AuthClient | null,
    req: Request,
    res: Response,
    options: { temporary?: boolean } = {},
  ): Promise<CustomerSession> {
    const shop = await this.catalogue.findShop(siteId, viewer?.id ?? null);
    const session = await this.sessions.fromRequest(shop.id, req, res);
    if (!session) throw new UnauthorizedException(CUSTOMER_MESSAGES.notLoggedIn);
    if (session.customer.mustChangePassword && !options.temporary) {
      throw new ForbiddenException(CUSTOMER_MESSAGES.passwordChangeRequired);
    }
    return session;
  }
}
