import express from 'express';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { builderApp, serveBuilderEnabled } from './builder-app';

describe('builderApp (step 14)', () => {
  let dir: string;
  let app: express.Express;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sf-builder-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Atelier</title>');
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets', 'main-abc123.js'), 'console.log(1);');
    mkdirSync(join(dir, '.vite'));
    writeFileSync(join(dir, '.vite', 'manifest.json'), '{}');
    app = express();
    app.use(builderApp(dir));
    app.use('/api/health', (_req, res) => {
      res.json({ status: 'ok' });
    });
    app.use((_req, res) => {
      res.status(418).send('next');
    });
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('serves index.html at the root, uncached', async () => {
    const res = await request(app).get('/').expect(200);
    expect(res.text).toContain('<title>Atelier</title>');
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('serves index.html for the app screens (admin, « Gérer »)', async () => {
    for (const path of ['/admin', '/admin/clients', '/sites/1b2c/gerer/commandes']) {
      const res = await request(app).get(path).expect(200);
      expect(res.text).toContain('<title>Atelier</title>');
    }
  });

  it('serves the hashed assets with a one-year immutable cache', async () => {
    const res = await request(app).get('/assets/main-abc123.js').expect(200);
    expect(res.headers['cache-control']).toContain('immutable');
    expect(res.headers['cache-control']).toContain('max-age=31536000');
  });

  it('answers 404 for a missing file with an extension and never serves dotfiles', async () => {
    await request(app).get('/assets/missing.js').expect(404);
    await request(app).get('/.vite/manifest.json').expect(404);
  });

  it('never stands in front of the API or other methods', async () => {
    await request(app).get('/api/health').expect(200, { status: 'ok' });
    await request(app).get('/api/unknown').expect(418);
    await request(app).post('/admin').expect(418);
  });

  it('is on in production unless SERVE_BUILDER says otherwise', () => {
    expect(serveBuilderEnabled(undefined, 'production')).toBe(true);
    expect(serveBuilderEnabled(undefined, undefined)).toBe(false);
    expect(serveBuilderEnabled('false', 'production')).toBe(false);
    expect(serveBuilderEnabled(' TRUE ', 'development')).toBe(true);
  });
});
