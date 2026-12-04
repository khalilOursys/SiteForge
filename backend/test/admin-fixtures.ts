import { randomUUID } from 'node:crypto';
import type request from 'supertest';
import { ADMIN_SESSION_COOKIE } from '../src/admin/admin-cookie';
import { hashAdminPassword } from '../src/admin/admin-auth.service';
import type { PrismaService } from '../src/prisma/prisma.service';

export const ADMIN_PASSWORD = 'admin-mot-de-passe-solide';

/**
 * An admin written straight to the database (no route creates one), with a unique
 * `admin-…@siteforge.test` email. Remove it with `removeTestAdmins()`.
 */
export async function createTestAdmin(
  prisma: PrismaService,
  password = ADMIN_PASSWORD,
): Promise<{ id: string; email: string; password: string }> {
  const email = `admin-${randomUUID()}@siteforge.test`;
  const admin = await prisma.admin.create({
    data: { email, passwordHash: await hashAdminPassword(password) },
  });
  return { id: admin.id, email, password };
}

/** Deletes test admins with their log entries (the `admin_action` FK is Restrict on purpose). */
export async function removeTestAdmins(prisma: PrismaService, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await prisma.adminAction.deleteMany({ where: { adminId: { in: ids } } });
  await prisma.admin.deleteMany({ where: { id: { in: ids } } });
}

/** The raw `Set-Cookie` line of the admin cookie, if the response set one. */
export function adminSetCookie(res: request.Response): string | undefined {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header?.find((c) => c.startsWith(`${ADMIN_SESSION_COOKIE}=`));
}

/** The `sf_admin=<token>` pair from a response, for the next request's Cookie header. */
export function adminCookie(res: request.Response): string {
  const cookie = adminSetCookie(res);
  if (!cookie) throw new Error('No admin cookie in the response');
  return cookie.split(';')[0];
}
