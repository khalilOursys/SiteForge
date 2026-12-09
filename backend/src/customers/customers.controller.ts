import { Controller, Get, Param, Post } from '@nestjs/common';
import type { ShopCustomerSummary, ShopCustomerTemporaryPassword } from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { SitesService } from '../sites/sites.service';
import { ShopCustomersService } from './shop-customers.service';

/**
 * The shop owner's « Clients » (step 38, T080), with the builder's session. Another client's
 * site answers 404 « Site introuvable. » (`findOwned()`); a showcase site has no customers.
 */
@Controller('sites/:id/customers')
export class CustomersController {
  constructor(
    private readonly sites: SitesService,
    private readonly customers: ShopCustomersService,
  ) {}

  /** `GET /api/sites/:id/customers` → the shop's customers, newest first (never a hash). */
  @Get()
  async list(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
  ): Promise<ShopCustomerSummary[]> {
    const site = await this.sites.findOwned(client.id, id);
    return this.customers.list(site.id);
  }

  /**
   * `POST /api/sites/:id/customers/:customerId/temporary-password` → 201
   * `{ temporaryPassword }`, shown once (decision `customer-password-reset`); the customer's
   * sessions end and they must change it at the next login. 404 unknown customer.
   */
  @Post(':customerId/temporary-password')
  async temporaryPassword(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('customerId') customerId: string,
  ): Promise<ShopCustomerTemporaryPassword> {
    const site = await this.sites.findOwned(client.id, id);
    return { temporaryPassword: await this.customers.setTemporaryPassword(site.id, customerId) };
  }
}
