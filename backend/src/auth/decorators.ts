import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthClient, AuthRequest } from './auth.types';

export const IS_PUBLIC_KEY = 'isPublic';

/** Opens a route (or a whole controller) to logged-out clients. Every other route needs a session. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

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
