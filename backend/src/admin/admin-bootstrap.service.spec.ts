import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { AdminBootstrapService } from './admin-bootstrap.service';

// Decision `admin-accounts`: the first admin comes from ADMIN_EMAIL / ADMIN_PASSWORD at startup
// when the `admin` table is empty, never again afterwards, with no default values.

const PASSWORD = 'un-mot-de-passe-solide';

interface Created {
  data: { email: string; passwordHash: string };
}

function setup(options: {
  count?: number;
  env?: Record<string, string | undefined>;
  create?: (args: Created) => Promise<unknown>;
}) {
  const created: Created[] = [];
  const prisma = {
    admin: {
      count: jest.fn(async () => options.count ?? 0),
      create: jest.fn(async (args: Created) => {
        created.push(args);
        return options.create ? options.create(args) : { id: 'a1' };
      }),
    },
  };
  const config = { get: (key: string) => options.env?.[key] };
  const service = new AdminBootstrapService(
    prisma as unknown as PrismaService,
    config as unknown as ConfigService,
  );
  const lines: string[] = [];
  const record = (...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  };
  jest.spyOn(Logger.prototype, 'log').mockImplementation(record);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(record);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(record);
  return { service, prisma, created, lines };
}

describe('AdminBootstrapService (first admin from backend/.env)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('creates the first admin with an Argon2id hash and logs the email only', async () => {
    const { service, created, lines } = setup({
      env: { ADMIN_EMAIL: '  Patron@Exemple.FR ', ADMIN_PASSWORD: PASSWORD },
    });
    await expect(service.ensureFirstAdmin()).resolves.toBe('created');
    expect(created).toHaveLength(1);
    const { email, passwordHash } = created[0].data;
    expect(email).toBe('patron@exemple.fr');
    expect(passwordHash).toMatch(/^\$argon2id\$/);
    await expect(argon2.verify(passwordHash, PASSWORD)).resolves.toBe(true);
    expect(lines.join('\n')).toContain('patron@exemple.fr');
    expect(lines.join('\n')).not.toContain(PASSWORD);
  });

  it('does nothing once an admin exists, whatever the variables say', async () => {
    const { service, prisma, lines } = setup({
      count: 1,
      env: { ADMIN_EMAIL: 'autre@exemple.fr', ADMIN_PASSWORD: PASSWORD },
    });
    await expect(service.ensureFirstAdmin()).resolves.toBe('exists');
    expect(prisma.admin.create).not.toHaveBeenCalled();
    expect(lines).toEqual([]);
  });

  it.each([
    ['both missing', {}],
    ['the email missing', { ADMIN_PASSWORD: PASSWORD }],
    ['the password missing', { ADMIN_EMAIL: 'patron@exemple.fr' }],
    ['both empty', { ADMIN_EMAIL: '', ADMIN_PASSWORD: '' }],
  ])('warns and creates nothing with %s', async (_case, env) => {
    const { service, prisma, lines } = setup({ env });
    await expect(service.ensureFirstAdmin()).resolves.toBe('missing');
    expect(prisma.admin.create).not.toHaveBeenCalled();
    expect(lines.join('\n')).toMatch(/ADMIN_EMAIL and ADMIN_PASSWORD/);
  });

  it('warns and creates nothing when the password has fewer than 12 characters', async () => {
    const short = 'court-11car';
    const { service, prisma, lines } = setup({
      env: { ADMIN_EMAIL: 'patron@exemple.fr', ADMIN_PASSWORD: short },
    });
    await expect(service.ensureFirstAdmin()).resolves.toBe('invalid');
    expect(prisma.admin.create).not.toHaveBeenCalled();
    expect(lines.join('\n')).toMatch(/fewer than 12 characters/);
    expect(lines.join('\n')).not.toContain(short);
  });

  it('accepts a password of exactly 12 characters', async () => {
    const { service } = setup({
      env: { ADMIN_EMAIL: 'patron@exemple.fr', ADMIN_PASSWORD: 'douze-carac!' },
    });
    await expect(service.ensureFirstAdmin()).resolves.toBe('created');
  });

  it('warns and creates nothing when the email is invalid', async () => {
    const { service, prisma } = setup({
      env: { ADMIN_EMAIL: 'pas-un-email', ADMIN_PASSWORD: PASSWORD },
    });
    await expect(service.ensureFirstAdmin()).resolves.toBe('invalid');
    expect(prisma.admin.create).not.toHaveBeenCalled();
  });

  it('treats a concurrent creation (unique email) as already done', async () => {
    const { service } = setup({
      env: { ADMIN_EMAIL: 'patron@exemple.fr', ADMIN_PASSWORD: PASSWORD },
      create: () =>
        Promise.reject(
          new Prisma.PrismaClientKnownRequestError('Unique constraint', {
            code: 'P2002',
            clientVersion: 'test',
          }),
        ),
    });
    await expect(service.ensureFirstAdmin()).resolves.toBe('exists');
  });

  it('never stops the boot: a database error is logged by class name only', async () => {
    const { service, prisma, lines } = setup({
      env: { ADMIN_EMAIL: 'patron@exemple.fr', ADMIN_PASSWORD: PASSWORD },
    });
    prisma.admin.count.mockRejectedValueOnce(new TypeError(`connect failed ${PASSWORD}`));
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(lines.join('\n')).toMatch(/TypeError/);
    expect(lines.join('\n')).not.toContain(PASSWORD);
  });
});
