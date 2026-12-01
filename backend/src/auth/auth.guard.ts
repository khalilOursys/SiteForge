import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import type { AuthRequest } from './auth.types';
import { IS_PUBLIC_KEY } from './decorators';
import { readSessionCookie, setSessionCookie } from './session-cookie';
import { SessionsService } from './sessions.service';

export const NOT_LOGGED_IN_MESSAGE = 'Vous devez être connecté pour accéder à cette page.';

/**
 * Global guard (APP_GUARD): every route needs a valid session cookie unless it's `@Public()`.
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
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<AuthRequest>();
    const token = readSessionCookie(request.cookies);
    const session = token ? await this.sessions.validate(token) : null;
    if (!token || !session) throw new UnauthorizedException(NOT_LOGGED_IN_MESSAGE);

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
