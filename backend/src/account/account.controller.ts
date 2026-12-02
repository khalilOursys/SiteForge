import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthClient } from '../auth/auth.types';
import { CurrentClient } from '../auth/decorators';
import { AccountService, type AccountExport } from './account.service';

/** The logged-in client's own account (step 12: the GDPR export). */
@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  /**
   * `GET /api/me/export`: 200 JSON with the account, every site (plan, catalogue, orders, contact
   * messages), as a download (« Télécharger mes données »). No password hash, no sessions. 401
   * without a session.
   */
  @Get('export')
  async export(
    @CurrentClient() client: AuthClient,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccountExport> {
    const day = new Date().toISOString().slice(0, 10);
    res.set({
      'Content-Disposition': `attachment; filename="siteforge-mes-donnees-${day}.json"`,
      'Cache-Control': 'no-store',
    });
    return this.account.export(client.id);
  }
}
