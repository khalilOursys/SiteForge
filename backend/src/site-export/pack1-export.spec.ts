import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_THEMES, type SitePlanV2 } from '@siteforge/shared';
import {
  DEFAULT_EXPORT_SOURCE_DIR,
  engineFiles,
  engineIndex,
  engineSharedModules,
  templateFiles,
} from './export-sources';
import { exportPackageName, pack1ExportFiles, rewriteFileUrls } from './pack1-export';

// Step 31 (T061): the Pack 1 export's template stays in step with the app (decision
// `export-components-source`). Jest runs from `backend/`, so the repository is `..`.
const root = DEFAULT_EXPORT_SOURCE_DIR;
const text = (content: Buffer) => content.toString('utf8');

/** The version npm installed for a package, from the frontend's folder first (TS 7 is there). */
function installedVersion(name: string): string | null {
  for (const dir of [join(root, 'frontend', 'node_modules'), join(root, 'node_modules')]) {
    const path = join(dir, name, 'package.json');
    if (existsSync(path))
      return (JSON.parse(readFileSync(path, 'utf8')) as { version: string }).version;
  }
  return null;
}

describe('Pack 1 export engine', () => {
  it('copies every shared module the page renderer imports, and nothing it does not', async () => {
    const modules = await engineSharedModules(root);
    expect(modules.has('site-page.ts')).toBe(true);
    expect(modules.has('generated/templates.ts')).toBe(true);
    expect(modules.has('admin.ts')).toBe(false);
    expect(modules.has('billing.ts')).toBe(false);
    // The closure is complete: each relative import of a copied module is copied too.
    for (const [path, code] of modules) {
      for (const match of code.matchAll(/(?:from|import)\s+['"](\.{1,2}\/[^'"]+)\.js['"]/g)) {
        const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
        const target = join(dir, `${match[1]}.ts`).split('\\').join('/');
        expect(modules.has(target)).toBe(true);
      }
    }
  });

  it('keeps only the index lines of the modules it copied', () => {
    const index = engineIndex(
      "// Shared types.\nexport * from './plan.js';\nexport * from './admin.js';\nexport { a } from './faq.js';\n",
      new Map([
        ['plan.ts', ''],
        ['faq.ts', ''],
      ]),
    );
    expect(index).toContain("export * from './plan.js';");
    expect(index).toContain("export { a } from './faq.js';");
    expect(index).not.toContain('admin');
  });

  it("brings the site's script and every theme's fonts", async () => {
    const paths = (await engineFiles(root)).map((file) => file.path);
    expect(paths).toContain('src/engine/runtime/index.ts');
    expect(paths).toContain('src/engine/shared/index.ts');
    for (const theme of SITE_THEMES)
      expect(paths).toContain(`src/engine/runtime/fonts/${theme}.css`);
  });
});

describe('Pack 1 export template', () => {
  const manifest = JSON.parse(
    readFileSync(join(root, 'export-templates', 'pack1', 'package.json'), 'utf8'),
  ) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
  const pinned = { ...manifest.dependencies, ...manifest.devDependencies };

  it('declares exactly the font packages the fonts stylesheets import', async () => {
    const fonts = (await engineFiles(root)).filter((file) => file.path.endsWith('.css'));
    const imported = new Set(
      fonts.flatMap((file) =>
        [...text(file.content).matchAll(/@import\s+'(@fontsource[^/']*\/[^/']+)/g)].map(
          (m) => m[1],
        ),
      ),
    );
    const declared = Object.keys(pinned).filter((name) => name.startsWith('@fontsource'));
    expect(declared.sort()).toEqual([...imported].sort());
  });

  it('pins the versions the app itself runs on', () => {
    for (const [name, version] of Object.entries(pinned)) {
      expect(version).toMatch(/^\d+\.\d+\.\d+$/);
      const installed = installedVersion(name);
      if (installed) expect(`${name}@${version}`).toBe(`${name}@${installed}`);
    }
  });

  it("never copies a developer's local run (node_modules, dist, engine, site data)", async () => {
    const paths = (await templateFiles(root, 'pack1')).map((file) => file.path);
    expect(paths).toEqual(expect.arrayContaining(['package.json', 'README.md', 'LICENCE.md']));
    expect(paths.some((path) => /^(node_modules|dist|src\/engine|src\/design)\//.test(path))).toBe(
      false,
    );
    expect(paths).not.toContain('src/site.json');
  });
});

describe('Pack 1 export files', () => {
  const read = (path: string) =>
    Promise.resolve(path.endsWith('gone.png') ? null : Buffer.from(`bytes of ${path}`));

  it('copies each stored picture once into public/api/files/images and rewrites its URLs', async () => {
    const value = {
      logo: '/api/files/logos/s1/logo.png',
      sections: [
        { image: '/api/files/images/s1/a.png' },
        { image: '/api/files/images/s1/a.png' },
        { image: '/api/files/images/s2/a.png' },
        { image: '/api/files/images/s1/gone.png' },
        { image: 'https://example.com/photo.jpg' },
      ],
    };
    const { value: out, files } = await rewriteFileUrls(value, read);
    expect(out.logo).toBe('/api/files/images/logo.png');
    expect(out.sections.map((s) => s.image)).toEqual([
      '/api/files/images/a.png',
      '/api/files/images/a.png',
      '/api/files/images/2-a.png',
      '',
      'https://example.com/photo.jpg',
    ]);
    expect(files.map((file) => file.path)).toEqual([
      'public/api/files/images/a.png',
      'public/api/files/images/2-a.png',
      'public/api/files/images/logo.png',
    ]);
  });

  it('names the project after the subdomain', () => {
    expect(exportPackageName('les-bles-dor')).toBe('les-bles-dor-site');
    expect(exportPackageName('--')).toBe('mon-site');
  });

  it('writes site.json, the design files and the project name', async () => {
    const plan = {
      businessName: 'Test',
      pages: [{ sections: [{ type: 'hero', content: { image: '/api/files/images/s1/h.png' } }] }],
    } as unknown as SitePlanV2;
    const files = await pack1ExportFiles(
      root,
      {
        name: 'mon-test',
        plan,
        logoUrl: '/api/files/logos/s1/gone.png',
        logoAlt: 'Logo',
        domain: 'test.fr',
        templateId: 'classic',
        design: { html: '<html></html>', css: ':root{}' },
        origin: null,
      },
      read,
    );
    const byPath = new Map(files.map((file) => [file.path, text(file.content)]));
    const site = JSON.parse(byPath.get('src/site.json') ?? '{}') as {
      plan: SitePlanV2;
      logoUrl: string | null;
    };
    expect(site.logoUrl).toBeNull();
    expect(JSON.stringify(site.plan)).toContain('/api/files/images/h.png');
    expect(byPath.get('src/design/index.html')).toBe('<html></html>');
    expect(byPath.get('src/design/style.css')).toBe(':root{}');
    expect(byPath.has('public/api/files/images/h.png')).toBe(true);
    expect((JSON.parse(byPath.get('package.json') ?? '{}') as { name: string }).name).toBe(
      'mon-test-site',
    );
    expect(byPath.has('.env')).toBe(false);
  });
});
