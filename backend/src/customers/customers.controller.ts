import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import type {
  ManageCustomerDetail,
  ManageCustomerList,
  ShopCustomerTemporaryPassword,
} from '@siteforge/shared';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { SitesService } from '../sites/sites.service';
import { ManageCustomersService } from './manage-customers.service';
import { ShopCustomersService } from './shop-customers.service';

/**
 * The shop owner's « Clients » (step 38, T080; the « Gérer » space's pages since step 49, T098),
 * with the builder's session. Another client's site answers 404 « Site introuvable. »
 * (`findOwned()`); a showcase site has no customers.
 */
@Controller('sites/:id/customers')
export class CustomersController {
  constructor(
    private readonly sites: SitesService,
    private readonly customers: ShopCustomersService,
    private readonly manage: ManageCustomersService,
  ) {}

  /**
   * `GET /api/sites/:id/customers?q=&type=all|account|guest&sort=newest|name|orders|spent&page=`
   * → the accounts and the buyers without an account (decision `guest-customers`), with their
   * order count and total spent; never a hash.
   */
  @Get()
  async list(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<ManageCustomerList> {
    const site = await this.sites.findOwned(client.id, id);
    return this.manage.list(site.id, query);
  }

  /** A « Client sans compte » page by its key; 404 `customerNotFound`. */
  @Get('guests/:key')
  async guest(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('key') key: string,
  ): Promise<ManageCustomerDetail> {
    const site = await this.sites.findOwned(client.id, id);
    return this.manage.guest(site.id, key);
  }

  /** An account's page: details, saved address, totals and orders; 404 `customerNotFound`. */
  @Get(':customerId')
  async account(
    @CurrentClient() client: AuthClient,
    @Param('id') id: string,
    @Param('customerId') customerId: string,
  ): Promise<ManageCustomerDetail> {
    const site = await this.sites.findOwned(client.id, id);
    return this.manage.account(site.id, customerId);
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
