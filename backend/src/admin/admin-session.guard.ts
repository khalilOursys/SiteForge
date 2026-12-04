import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ADMIN_MESSAGES } from '@siteforge/shared';
import type { Response } from 'express';
import { isAdminApiPath, readAdminSessionCookie } from './admin-cookie';
import { ADMIN_PUBLIC_KEY, ADMIN_ROUTE_KEY } from './admin.decorators';
import type { AdminRequest } from './admin.types';
import { AdminSessionsService } from './admin-sessions.service';

/**
 * Global guard (APP_GUARD, after AuthGuard and before RateLimitGuard). Routes declared with
 * `@AdminController()` need a valid `sf_admin` session unless `@AdminPublic()`; it sets
 * `request.admin` and `Cache-Control: no-store`. A client session never opens them: AuthGuard ignores it there, and this guard
 * reads only the admin cookie. Any other route passes, except one whose path is under /api/admin,
 * which is refused (fail closed: an admin route declared without `@AdminController()`).
 */
@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: AdminSessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const isAdminRoute = this.reflector.getAllAndOverride<boolean>(ADMIN_ROUTE_KEY, targets);
    if (!isAdminRoute) {
      if (isAdminApiPath(request.originalUrl)) {
        throw new UnauthorizedException(ADMIN_MESSAGES.notLoggedIn);
      }
      return true;
    }
    // Clients' data and the log: never kept in a browser or proxy cache.
    context.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'no-store');
    if (this.reflector.getAllAndOverride<boolean>(ADMIN_PUBLIC_KEY, targets)) return true;

    const token = readAdminSessionCookie(request.cookies);
    const session = token ? await this.sessions.validate(token) : null;
    if (!session) throw new UnauthorizedException(ADMIN_MESSAGES.notLoggedIn);
    request.admin = session.admin;
    request.adminSessionId = session.sessionId;
    request.adminSessionExpiresAt = session.expiresAt;
    return true;
  }
}
