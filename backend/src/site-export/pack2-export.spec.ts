import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { DEFAULT_EXPORT_SOURCE_DIR } from './export-sources';
import { pack2ExportFiles, type Pack2ExportSite } from './pack2-export';
import { SITE_DATA_VERSION, type SiteData } from './site-data';

// Step 31 (T062): the files of a Pack 2 export, from the repository itself (no database).

const SITE_ID = '00000000-0000-4000-8000-000000000032';
const IMAGE = `products/${SITE_ID}/11111111-1111-4111-8111-111111111111.png`;
const GONE = `images/${SITE_ID}/22222222-2222-4222-8222-222222222222.png`;

const data = {
  version: SITE_DATA_VERSION,
  exportedAt: '2026-12-16T10:00:00.000Z',
  site: { id: SITE_ID, name: 'Fleurs « Lilas »', subdomain: 'fleurs-lilas', logoPath: null },
  pages: [],
  sections: [{ id: 's', content: { image: `/api/files/${GONE}` } }],
  designs: [],
  categories: [],
  products: [],
  productImages: [{ id: 'i', path: IMAGE }],
  customers: [],
  orders: [],
  orderItems: [],
  orderStatusChanges: [],
} as unknown as SiteData;

const site: Pack2ExportSite = { subdomain: 'fleurs-lilas', data };
const sourceDir = join(process.cwd(), DEFAULT_EXPORT_SOURCE_DIR);

describe('Pack 2 export files (step 31)', () => {
  let files: Map<string, Buffer>;
  const text = (path: string) => {
    const file = files.get(path);
    if (!file) throw new Error(`${path} is not in the export`);
    return file.toString('utf8');
  };

  beforeAll(async () => {
    const list = await pack2ExportFiles(sourceDir, site, (path) =>
      Promise.resolve(path === IMAGE ? Buffer.from('png') : null),
    );
    files = new Map(list.map((file) => [file.path, file.content]));
    expect(files.size).toBe(list.length);
  });

  it('holds the template with the shop filled in', () => {
    const manifest = JSON.parse(text('package.json')) as { name: string; workspaces: string[] };
    expect(manifest.name).toBe('fleurs-lilas-boutique');
    const repoManifest = JSON.parse(readFileSync(join(sourceDir, 'package.json'), 'utf8')) as {
      workspaces: string[];
    };
    expect([...manifest.workspaces].sort()).toEqual([...repoManifest.workspaces].sort());
    expect(text('.env.example')).toContain('SINGLE_SITE_SUBDOMAIN=fleurs-lilas\n');
    expect(text('README.md')).toContain('« Fleurs « Lilas » »');
    expect(text('README.md') + text('.env.example')).not.toMatch(/{{[A-Z_]+}}/);
    for (const path of ['LICENCE.md', 'scripts/start.mjs', '.gitignore'])
      expect(files.has(path)).toBe(true);
    const lock = JSON.parse(text('package-lock.json')) as {
      name: string;
      packages: Record<string, { name?: string; version?: string }>;
    };
    expect(lock.name).toBe('fleurs-lilas-boutique');
    expect(lock.packages[''].name).toBe('fleurs-lilas-boutique');
    expect(lock.packages['node_modules/@nestjs/core'].version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('copies the three workspaces without tests, builds, data or secrets', () => {
    for (const path of files.keys()) {
      expect(path).not.toMatch(/(^|\/)(node_modules|dist|\.vite)\//);
      expect(path).not.toMatch(/\.spec\.ts$|\.tsbuildinfo$|CLAUDE\.md$/);
      expect(path).not.toMatch(
        /^(backend\/(data|test|src\/generated)|shared\/(test|src\/generated)|frontend\/vanilla)\//,
      );
      if (/(^|\/)\.env/.test(path))
        expect(['.env.example', 'frontend/.env.production']).toContain(path);
    }
    expect(text('frontend/.env.production')).toBe('VITE_SINGLE_SITE=true\n');
    for (const path of [
      'shared/package.json',
      'shared/scripts/build-templates.mjs',
      'shared/templates/classic/site.html',
      'backend/package.json',
      'backend/nest-cli.json',
      'backend/prisma.config.ts',
      'backend/prisma/schema.prisma',
      'backend/scripts/import-site.ts',
      'backend/src/main.ts',
      'frontend/index.html',
      'frontend/vite.config.ts',
      'frontend/src/manage/ManageApp.tsx',
      'frontend/src/site-runtime/index.ts',
    ]) {
      expect(files.has(path)).toBe(true);
    }
    expect(JSON.parse(text('backend/package.json')).scripts['site:import']).toBe(
      'tsx scripts/import-site.ts',
    );
    for (const path of ['backend/prisma/seed.ts', 'backend/scripts/eval-generation.ts']) {
      expect(files.has(path)).toBe(false);
    }
    expect([...files.keys()].some((path) => path.startsWith('backend/prisma/migrations/'))).toBe(
      true,
    );
  });

  it('leaves out nothing the copied code imports', () => {
    const missing: string[] = [];
    for (const [path, content] of files) {
      if (!/^(backend\/(src|scripts)|frontend\/src|shared\/src)\/.*\.tsx?$/.test(path)) continue;
      // Code lines only: doc comments quote imports as examples.
      const code = content
        .toString('utf8')
        .split('\n')
        .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
        .join('\n');
      for (const match of code.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
        const target = posix.normalize(posix.join(posix.dirname(path), match[1]));
        // The Prisma client and the shared templates are generated by the export's build.
        if (/\/generated(\/|$)/.test(target)) continue;
        const base = target.replace(/\.js$/, '');
        const candidates = [target, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`];
        if (!candidates.some((candidate) => files.has(candidate)))
          missing.push(`${path} → ${match[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('carries the seed and the files it points to', () => {
    expect(JSON.parse(text('seed/site.json'))).toEqual(data);
    expect(text(`storage/${IMAGE}`)).toBe('png');
    // A file gone from the platform is left out (the page shows its drawing, as published).
    expect(files.has(`storage/${GONE}`)).toBe(false);
  });
});
