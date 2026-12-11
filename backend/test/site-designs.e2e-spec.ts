import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { FilesService } from '../src/files/files.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { TERMS } from './auth-fixtures';
import { createReadyDesign, DESIGN_CSS, DESIGN_HTML } from './design-fixtures';

// Step 37 (T071, decision `design-storage`), part A: the custom designs' storage. Files under
// DATA_DIR/designs/<siteId>/<designId>/, never served raw; rows in `site_design`, cascade-deleted
// with the site; `site.active_design_id` set to null when its design row goes. Part B: the owner's
// `GET /api/sites/:id/designs/:designId/source`. Local PostgreSQL 16,
// DATA_DIR pointed at a temporary folder.

describe('Custom design storage (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let files: FilesService;
  let dataDir: string;
  const previousDataDir = process.env.DATA_DIR;
  const emails: string[] = [];

  const http = () => request(app.getHttpServer());

  async function newSite(): Promise<{ cookie: string; siteId: string }> {
    const email = `designs-${randomUUID()}@siteforge.test`;
    emails.push(email);
    const res = await http()
      .post('/api/auth/register')
      .send({ ...TERMS, name: 'Client design', email, password: 'motdepasse-solide' })
      .expect(201);
    const header = res.headers['set-cookie'] as unknown as string[];
    const cookie = header.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0];
    const site = await http()
      .post('/api/sites')
      .set('Cookie', cookie)
      .send({ name: 'Atelier Mona', pack: 'showcase' })
      .expect(201);
    return { cookie, siteId: site.body.id as string };
  }

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'siteforge-designs-'));
    process.env.DATA_DIR = dataDir;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    files = app.get(FilesService);
  });

  afterAll(async () => {
    await prisma.client.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
  });

  it('writes a design once, reads it back, never serves it raw', async () => {
    const { siteId } = await newSite();
    const designId = randomUUID();
    const paths = await files.saveDesign(siteId, designId, '<main>é</main>', 'p{color:red}');
    expect(paths).toEqual({
      htmlPath: `designs/${siteId}/${designId}/index.html`,
      cssPath: `designs/${siteId}/${designId}/style.css`,
    });
    await expect(files.readDesign(paths)).resolves.toEqual({
      html: '<main>é</main>',
      css: 'p{color:red}',
    });

    // Written once: a second write to the same design throws and keeps the first files.
    await expect(files.saveDesign(siteId, designId, 'other', 'other')).rejects.toThrow();
    await expect(files.readDesign(paths)).resolves.toMatchObject({ html: '<main>é</main>' });

    // Never through /api/files, never through the image helpers.
    await http().get(`/api/files/${paths.htmlPath}`).expect(404);
    await http().get(`/api/files/${paths.cssPath}`).expect(404);
    expect(files.absolute(paths.htmlPath)).toBeNull();
    expect(files.pathFromUrl(`/api/files/${paths.htmlPath}`)).toBeNull();
  });

  it('refuses unexpected ids and paths', async () => {
    const siteId = randomUUID();
    expect(files.designPaths('../x', randomUUID())).toBeNull();
    expect(files.designPaths(siteId, 'index')).toBeNull();
    await expect(files.saveDesign(siteId, '../../logos', 'x', 'y')).rejects.toThrow(/Refusing/);
    await expect(
      files.readDesign({
        htmlPath: `designs/${siteId}/../../.env`,
        cssPath: `designs/${siteId}/${siteId}/style.css`,
      }),
    ).rejects.toThrow('Fichier introuvable.');
    await expect(files.readDesign(files.designPaths(siteId, randomUUID())!)).rejects.toThrow(
      'Fichier introuvable.',
    );
  });

  it('removes the designs with the site files; the rows cascade and the active one is set to null', async () => {
    const { siteId } = await newSite();
    const design = await prisma.siteDesign.create({
      data: { siteId, status: 'ready', number: 1, source: 'stub', model: 'stub' },
    });
    const paths = await files.saveDesign(siteId, design.id, '<main></main>', '');
    await prisma.site.update({ where: { id: siteId }, data: { activeDesignId: design.id } });

    // A second ready design can't take the same number.
    await expect(
      prisma.siteDesign.create({
        data: { siteId, status: 'ready', number: 1, source: 'stub', model: 'stub' },
      }),
    ).rejects.toThrow();

    await prisma.siteDesign.delete({ where: { id: design.id } });
    expect((await prisma.site.findUniqueOrThrow({ where: { id: siteId } })).activeDesignId).toBe(
      null,
    );

    await prisma.siteDesign.create({
      data: { siteId, status: 'failed', source: 'stub', model: 'stub' },
    });
    await files.removeSiteFiles(siteId);
    expect(existsSync(join(dataDir, paths.htmlPath))).toBe(false);
    expect(existsSync(join(dataDir, 'designs', siteId))).toBe(false);
    await prisma.site.delete({ where: { id: siteId } });
    expect(await prisma.siteDesign.count({ where: { siteId } })).toBe(0);
  });

  it('gives the owner a ready design’s files as JSON, and 404 to anyone else (part B)', async () => {
    const { cookie, siteId } = await newSite();
    const other = await newSite();
    const designId = await createReadyDesign(prisma, files, siteId, { active: false });
    const source = (id: string, design: string, session = cookie) =>
      http().get(`/api/sites/${id}/designs/${design}/source`).set('Cookie', session);

    const res = await source(siteId, designId).expect(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body).toEqual({ id: designId, html: DESIGN_HTML, css: DESIGN_CSS });
    await source(siteId, designId.toUpperCase()).expect(200);

    // Not logged in; another client; another site of that client; unknown and malformed ids.
    await http().get(`/api/sites/${siteId}/designs/${designId}/source`).expect(401);
    await source(siteId, designId, other.cookie).expect(404);
    await source(other.siteId, designId, other.cookie).expect(404);
    await source(siteId, randomUUID()).expect(404);
    const bad = await source(siteId, 'not-a-uuid').expect(404);
    expect(bad.body.message).toBe('Design introuvable.');

    // A design that is still running or failed has no files to show.
    const running = randomUUID();
    await prisma.siteDesign.create({
      data: { id: running, siteId, status: 'generating', source: 'stub', model: 'stub' },
    });
    await source(siteId, running).expect(404);

    // Files changed on disk behind the server's back: their hash no longer matches.
    const tampered = await createReadyDesign(prisma, files, siteId, { number: 2, active: false });
    writeFileSync(join(dataDir, 'designs', siteId, tampered, 'style.css'), 'body{display:none}');
    await source(siteId, tampered).expect(404);
  });
});
