import { Body, Get, HttpCode, HttpStatus, Post, Put, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AdminAccount } from '@siteforge/shared';
import type { Response } from 'express';
import { RateLimit } from '../rate-limit/rate-limit';
import { AdminAuditService } from './admin-audit.service';
import { AdminAuthService } from './admin-auth.service';
import {
  clearAdminSessionCookie,
  readAdminSessionCookie,
  setAdminSessionCookie,
} from './admin-cookie';
import { AdminController, AdminPublic, CurrentAdmin } from './admin.decorators';
import type { AdminRequest, AuthAdmin } from './admin.types';
import { AdminSessionsService } from './admin-sessions.service';
import { AdminLoginDto, AdminPasswordDto } from './dto';

export function toAdminAccount(admin: AuthAdmin, sessionExpiresAt: Date): AdminAccount {
  return {
    id: admin.id,
    email: admin.email,
    createdAt: admin.createdAt.toISOString(),
    passwordChangedAt: admin.passwordChangedAt?.toISOString() ?? null,
    sessionExpiresAt: sessionExpiresAt.toISOString(),
  };
}

/** `/api/admin/auth`: the admin's login, logout, session and password (step 40, T075). */
@AdminController('auth')
export class AdminAuthController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly sessions: AdminSessionsService,
    private readonly audit: AdminAuditService,
    private readonly config: ConfigService,
  ) {}

  /**
   * `{ email, password }` → 200 `AdminAccount` and the `sf_admin` cookie (8 hours), logged as
   * `admin.login`. 401 with one generic message; 429 past `admin-auth` (5 per 15 minutes per IP
   * and email, 10 per 15 minutes per IP).
   */
  @AdminPublic()
  @RateLimit('admin-auth')
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: AdminLoginDto,
    @Req() req: AdminRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminAccount> {
    const admin = await this.auth.login(dto.email, dto.password);
    // A previous admin session on this browser ends here.
    const previous = readAdminSessionCookie(req.cookies);
    if (previous) await this.sessions.revoke(previous);
    const { token, expiresAt } = await this.sessions.create(admin.id, {
      userAgent: req.get('user-agent'),
      ip: req.ip,
    });
    setAdminSessionCookie(res, token, expiresAt, this.secureCookies());
    await this.audit.log({ adminId: admin.id, action: 'admin.login', ip: req.ip });
    return toAdminAccount(admin, expiresAt);
  }

  /** 204, the session ended and the cookie cleared. Open, so an expired cookie still gets cleared. */
  @AdminPublic()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: AdminRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    const token = readAdminSessionCookie(req.cookies);
    if (token) await this.sessions.revoke(token);
    clearAdminSessionCookie(res, this.secureCookies());
  }

  /** 200 with the logged-in admin, or 401. */
  @Get('me')
  me(@CurrentAdmin() admin: AuthAdmin, @Req() req: AdminRequest): AdminAccount {
    return toAdminAccount(admin, req.adminSessionExpiresAt!);
  }

  /**
   * « Changer mon mot de passe » `{ currentPassword, newPassword }` → 200 `AdminAccount`; the
   * admin's other sessions end, this one stays. 403 wrong current password, 400 new one under 12
   * characters or unchanged, 429 past `admin-password` (5 per 15 minutes per admin). Logged as
   * `admin.password`.
   */
  @RateLimit('admin-password')
  @Put('password')
  async changePassword(
    @CurrentAdmin() admin: AuthAdmin,
    @Body() dto: AdminPasswordDto,
    @Req() req: AdminRequest,
  ): Promise<AdminAccount> {
    const updated = await this.auth.changePassword(admin.id, dto.currentPassword, dto.newPassword);
    await this.sessions.revokeOthers(admin.id, req.adminSessionId!);
    await this.audit.log({ adminId: admin.id, action: 'admin.password', ip: req.ip });
    return toAdminAccount(updated, req.adminSessionExpiresAt!);
  }

  private secureCookies(): boolean {
    return this.config.get<string>('NODE_ENV') === 'production';
  }
}
