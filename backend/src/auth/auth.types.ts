import type { Request } from 'express';

/** The client as the API returns it: never the password hash. */
export interface AuthClient {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
}

/** An Express request after `AuthGuard` has accepted its session cookie. */
export interface AuthRequest extends Request {
  client?: AuthClient;
  sessionId?: string;
}
