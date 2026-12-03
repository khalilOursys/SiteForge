import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { FILE_CSP } from '../src/files/files.controller';
import { FILE_NOT_FOUND_MESSAGE } from '../src/files/files.service';
import { LOGO_MAX_BYTES, LOGO_MESSAGES } from '../src/files/logo-file';
import { PrismaService } from '../src/prisma/prisma.service';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { INVALID_UPLOAD_MESSAGE } from '../src/files/image-upload.filter';
import { SITE_NOT_FOUND_MESSAGE } from '../src/sites/sites.service';
import { TERMS } from './auth-fixtures';

// Runs against the local PostgreSQL 16 (DATABASE_URL in backend/.env), with DATA_DIR pointed at a
// temporary folder (process.env wins over .env) that is removed afterwards.

/** A real 1×1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
/** A JPEG signature is all the type check reads. */
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const EVIL_SVG = Buffer.from(
  '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script><image href="https://evil.example/x.png"/><circle cx="5" cy="5" r="4" fill="#8a4b2a"/></svg>',
);

describe('Logo upload (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let dataDir: string;
  const previousDataDir = process.env.DATA_DIR;
  const emails: string[] = [];

  async function newClient(): Promise<string> {
    const email = `logo-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client logo', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    return header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
  }

  async function newSite(cookie: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Boulangerie Martin', pack: 'showcase' })
      .expect(201);
    return res.body.id as string;
  }

  const upload = (cookie: string, siteId: string) =>
    request(app.getHttpServer()).post(`/api/sites/${siteId}/logo`).set('Cookie', cookie);

  /** The file on disk behind a `/api/files/…` URL. */
  const diskPath = (logoUrl: string) => join(dataDir, logoUrl.replace(/^\/api\/files\//, ''));

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-data-'));
    process.env.DATA_DIR = dataDir;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
  });

  it('stores a PNG under DATA_DIR, saves its path and alt text, and serves it publicly', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);
    const res = await upload(cookie, siteId)
      .field('alt', 'Logo de la Boulangerie Martin')
      .attach('file', PNG, { filename: 'logo.png', contentType: 'image/png' })
      .expect(200);

    expect(res.body.logoUrl).toMatch(
      new RegExp(`^/api/files/logos/${siteId}/[0-9a-f-]{36}\\.png$`),
    );
    expect(res.body.logoAlt).toBe('Logo de la Boulangerie Martin');
    expect(readFileSync(diskPath(res.body.logoUrl)).equals(PNG)).toBe(true);
    const stored = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect(`/api/files/${stored.logoPath}`).toBe(res.body.logoUrl);

    // No cookie: logos show on published sites.
    const file = await request(app.getHttpServer()).get(res.body.logoUrl).expect(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['content-security-policy']).toBe(FILE_CSP);
    expect(Buffer.from(file.body as Buffer).equals(PNG)).toBe(true);
  });

  it('replaces the logo and deletes the previous file', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);
    const first = await upload(cookie, siteId).attach('file', PNG, 'logo.png').expect(200);
    const second = await upload(cookie, siteId).attach('file', JPG, 'logo.jpg').expect(200);

    expect(second.body.logoUrl).toMatch(/\.jpg$/);
    expect(existsSync(diskPath(first.body.logoUrl))).toBe(false);
    expect(existsSync(diskPath(second.body.logoUrl))).toBe(true);
    // Alt text defaults to the site name and is kept on replacement.
    expect(second.body.logoAlt).toBe('Logo de Boulangerie Martin');
    const served = await request(app.getHttpServer()).get(second.body.logoUrl).expect(200);
    expect(served.headers['content-type']).toBe('image/jpeg');
  });

  it('refuses a file over 2 MB with 413 and a French message, keeping the old logo', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);
    const first = await upload(cookie, siteId).attach('file', PNG, 'logo.png').expect(200);
    const big = Buffer.concat([PNG, Buffer.alloc(LOGO_MAX_BYTES)]);
    const res = await upload(cookie, siteId).attach('file', big, 'grand.png').expect(413);
    expect(res.body.message).toBe(LOGO_MESSAGES.tooLarge);

    const stored = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect(`/api/files/${stored.logoPath}`).toBe(first.body.logoUrl);
  });

  it('refuses a .png that is really text, whatever its name and MIME header', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);
    const res = await upload(cookie, siteId)
      .attach('file', Buffer.from('Ceci n’est pas une image'), {
        filename: 'logo.png',
        contentType: 'image/png',
      })
      .expect(415);
    expect(res.body.message).toBe(LOGO_MESSAGES.unsupportedType);
    const stored = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect(stored.logoPath).toBeNull();
  });

  it('sanitizes an SVG carrying a script and serves it with a locked-down CSP', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);
    const res = await upload(cookie, siteId)
      .attach('file', EVIL_SVG, { filename: 'logo.svg', contentType: 'image/svg+xml' })
      .expect(200);
    expect(res.body.logoUrl).toMatch(/\.svg$/);

    const onDisk = readFileSync(diskPath(res.body.logoUrl), 'utf8');
    expect(onDisk).not.toMatch(/script|alert|onload|evil\.example/i);
    expect(onDisk).toContain('<circle');

    const served = await request(app.getHttpServer())
      .get(res.body.logoUrl)
      .buffer(true)
      .parse((r, done) => {
        let text = '';
        r.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
        r.on('end', () => done(null, text));
      })
      .expect(200);
    expect(served.headers['content-type']).toMatch(/^image\/svg\+xml/);
    expect(served.headers['content-security-policy']).toBe(FILE_CSP);
    expect(served.body).toBe(onDisk);
  });

  it('answers in French without a file, with the wrong field, and for an SVG with nothing left', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);

    const none = await upload(cookie, siteId).field('alt', 'Logo').expect(400);
    expect(none.body.message).toBe(LOGO_MESSAGES.missingFile);

    const wrongField = await upload(cookie, siteId).attach('image', PNG, 'logo.png').expect(400);
    expect(wrongField.body.message).toBe(INVALID_UPLOAD_MESSAGE);

    // Starts like an SVG, but the tag never closes: nothing survives sanitizing.
    const broken = await upload(cookie, siteId)
      .attach('file', Buffer.from('<svg onload="alert(1)"'), 'casse.svg')
      .expect(400);
    expect(broken.body.message).toBe(LOGO_MESSAGES.invalidSvg);
    const stored = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect(stored.logoPath).toBeNull();
  });

  it("refuses another client's site (404) and a logged-out upload (401)", async () => {
    const owner = await newClient();
    const other = await newClient();
    const siteId = await newSite(owner);
    const res = await upload(other, siteId).attach('file', PNG, 'logo.png').expect(404);
    expect(res.body.message).toBe(SITE_NOT_FOUND_MESSAGE);
    await request(app.getHttpServer())
      .post(`/api/sites/${siteId}/logo`)
      .attach('file', PNG, 'logo.png')
      .expect(401);
    const stored = await prisma.site.findUniqueOrThrow({ where: { id: siteId } });
    expect(stored.logoPath).toBeNull();
  });

  it('removes the logo and its file', async () => {
    const cookie = await newClient();
    const siteId = await newSite(cookie);
    const up = await upload(cookie, siteId).attach('file', PNG, 'logo.png').expect(200);
    const res = await request(app.getHttpServer())
      .delete(`/api/sites/${siteId}/logo`)
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body).toMatchObject({ logoUrl: null, logoAlt: null });
    expect(existsSync(diskPath(up.body.logoUrl))).toBe(false);
    await request(app.getHttpServer()).get(up.body.logoUrl).expect(404);
  });

  it('serves only well-formed logo paths (no traversal)', async () => {
    const server = app.getHttpServer();
    for (const path of [
      '/api/files/..%2F..%2Fpackage.json',
      '/api/files/logos/..%2F..%2F.env',
      '/api/files/logos/%2e%2e/%2e%2e/.env',
      `/api/files/logos/${randomUUID()}/${randomUUID()}.png`,
      `/api/files/logos/${randomUUID()}/${randomUUID()}.html`,
    ]) {
      // Each one reaches FilesController and is refused by its path check.
      const res = await request(server).get(path).expect(404);
      expect(res.body.message).toBe(FILE_NOT_FOUND_MESSAGE);
    }
  });
});
