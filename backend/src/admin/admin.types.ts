import type { Request } from 'express';

/** The admin as the guard and services pass it around: never the password hash. */
export interface AuthAdmin {
  id: string;
  email: string;
  createdAt: Date;
  passwordChangedAt: Date | null;
}

/** An Express request after `AdminSessionGuard` has accepted its `sf_admin` cookie. */
export interface AdminRequest extends Request {
  admin?: AuthAdmin;
  adminSessionId?: string;
  adminSessionExpiresAt?: Date;
}
