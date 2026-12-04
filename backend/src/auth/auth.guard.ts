import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { ADMIN_ROUTE_KEY } from '../admin/admin.decorators';
import type { AuthRequest } from './auth.types';
import { IS_PUBLIC_KEY, OPTIONAL_SESSION_KEY } from './decorators';
import { readSessionCookie, setSessionCookie } from './session-cookie';
import { SessionsService } from './sessions.service';

export const NOT_LOGGED_IN_MESSAGE = 'Vous devez être connecté pour accéder à cette page.';

/**
 * Global guard (APP_GUARD): every route needs a valid session cookie unless it's `@Public()` or an
 * admin route (`@AdminController()`, which only an admin session opens).
 * Sets `request.client` and `request.sessionId`, and re-sends the cookie when the expiry slides.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    // The admin API (step 40) never looks at the client session: AdminSessionGuard decides there.
    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ROUTE_KEY, targets)) return true;
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets);
    if (isPublic) {
      // `@OptionalSession()`: a public route that still recognizes a logged-in client.
      if (this.reflector.getAllAndOverride<boolean>(OPTIONAL_SESSION_KEY, targets)) {
        await this.attachSession(context);
      }
      return true;
    }

    if (!(await this.attachSession(context))) {
      throw new UnauthorizedException(NOT_LOGGED_IN_MESSAGE);
    }
    return true;
  }

  /**
   * Validates the session cookie, if any, and sets `request.client` and `request.sessionId`
   * (re-sending the cookie when the expiry slides). False when there is no valid session.
   */
  private async attachSession(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthRequest>();
    const token = readSessionCookie(request.cookies);
    const session = token ? await this.sessions.validate(token) : null;
    if (!token || !session) return false;

    request.client = session.client;
    request.sessionId = session.sessionId;
    if (session.refreshed) {
      setSessionCookie(http.getResponse<Response>(), token, this.secureCookies());
    }
    return true;
  }

  private secureCookies(): boolean {
    return this.config.get<string>('NODE_ENV') === 'production';
  }
}
