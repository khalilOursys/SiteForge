import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { RateLimit } from '../rate-limit/rate-limit';
import { AuthService } from './auth.service';
import type { AuthClient } from './auth.types';
import { CurrentClient, Public } from './decorators';
import { DeleteAccountDto, LoginDto, RegisterDto } from './dto';
import { clearSessionCookie, readSessionCookie, setSessionCookie } from './session-cookie';
import { SessionsService } from './sessions.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly config: ConfigService,
  ) {}

  /** 201 with the new client, logged in at once. 409 when the email is taken. 429 when throttled. */
  @Public()
  @RateLimit('auth')
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthClient> {
    const client = await this.auth.register(dto);
    await this.startSession(client.id, req, res);
    return client;
  }

  /** 200 with the client, or 401 with a generic message. 429 when throttled. */
  @Public()
  @RateLimit('auth')
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthClient> {
    const client = await this.auth.login(dto);
    await this.startSession(client.id, req, res);
    return client;
  }

  /**
   * « Restaurer mon compte » (step 22): `{ email, password }` as for a login. 200 with the client,
   * logged in, the account and its sites back (sites as drafts); 401 generic (also past the
   * recovery window); 429 when throttled (same `auth` limits as login).
   */
  @Public()
  @RateLimit('auth')
  @Post('restore')
  @HttpCode(HttpStatus.OK)
  async restore(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthClient> {
    const client = await this.auth.restore(dto);
    await this.startSession(client.id, req, res);
    return client;
  }

  /**
   * « Supprimer mon compte » (step 22): `{ password }`. 204, logged out, every site offline,
   * restorable for `RECOVERY_DAYS` through `POST /api/auth/restore`; 403 « Mot de passe
   * incorrect. »; 400 without a password.
   */
  @RateLimit('auth')
  @Delete('account')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAccount(
    @CurrentClient() client: AuthClient,
    @Body() dto: DeleteAccountDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.deleteAccount(client.id, dto.password);
    clearSessionCookie(res, this.secureCookies());
  }

  /** 204. Public, so an expired or unknown cookie still gets cleared. */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const token = readSessionCookie(req.cookies);
    if (token) await this.sessions.revoke(token);
    clearSessionCookie(res, this.secureCookies());
  }

  /** 200 with the logged-in client, or 401. */
  @Get('me')
  me(@CurrentClient() client: AuthClient): AuthClient {
    return client;
  }

  private async startSession(clientId: string, req: Request, res: Response): Promise<void> {
    // A previous session on this browser (e.g. another account) ends here.
    const previous = readSessionCookie(req.cookies);
    if (previous) await this.sessions.revoke(previous);
    const token = await this.sessions.create(clientId, {
      userAgent: req.get('user-agent'),
      ip: req.ip,
    });
    setSessionCookie(res, token, this.secureCookies());
  }

  private secureCookies(): boolean {
    return this.config.get<string>('NODE_ENV') === 'production';
  }
}
