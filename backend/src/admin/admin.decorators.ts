import {
  applyDecorators,
  Controller,
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { AdminRequest, AuthAdmin } from './admin.types';

export const ADMIN_ROUTE_KEY = 'adminRoute';
export const ADMIN_PUBLIC_KEY = 'adminPublic';

/**
 * The only way to declare admin routes: `@AdminController('clients')` serves `/api/admin/clients`.
 * On these routes `AuthGuard` ignores the client session entirely, and `AdminSessionGuard`
 * requires a valid admin session unless the route is `@AdminPublic()`. A route under /api/admin
 * declared any other way is refused by `AdminSessionGuard` (fail closed).
 */
export const AdminController = (path = '') =>
  applyDecorators(Controller(path ? `admin/${path}` : 'admin'), SetMetadata(ADMIN_ROUTE_KEY, true));

/** An admin route open without an admin session: only login and logout. */
export const AdminPublic = () => SetMetadata(ADMIN_PUBLIC_KEY, true);

/** The logged-in admin, set by `AdminSessionGuard`. */
export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthAdmin => {
    const admin = ctx.switchToHttp().getRequest<AdminRequest>().admin;
    if (!admin) {
      throw new Error('@CurrentAdmin() used on a route without an admin session (@AdminPublic()?)');
    }
    return admin;
  },
);
