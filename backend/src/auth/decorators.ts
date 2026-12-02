import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthClient, AuthRequest } from './auth.types';

export const IS_PUBLIC_KEY = 'isPublic';
export const OPTIONAL_SESSION_KEY = 'optionalSession';

/** Opens a route (or a whole controller) to logged-out clients. Every other route needs a session. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * On a `@Public()` route: when the request carries a valid session cookie, `AuthGuard` still sets
 * `request.client` (read it with `@ViewerClient()`); without one the route runs logged out. Used by
 * the public routes of generated sites, which also serve their owner's preview of a draft (step 13).
 */
export const OptionalSession = () => SetMetadata(OPTIONAL_SESSION_KEY, true);

/** The logged-in client, set by `AuthGuard`. Only use it on routes that aren't `@Public()`. */
export const CurrentClient = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthClient => {
    const client = ctx.switchToHttp().getRequest<AuthRequest>().client;
    if (!client) {
      throw new Error('@CurrentClient() used on a route without a session (is it @Public()?)');
    }
    return client;
  },
);

/** On an `@OptionalSession()` route: the logged-in client, or null for a visitor. */
export const ViewerClient = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthClient | null =>
    ctx.switchToHttp().getRequest<AuthRequest>().client ?? null,
);
