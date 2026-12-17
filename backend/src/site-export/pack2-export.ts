import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { repositoryFiles, templateFiles, type ExportFile } from './export-sources';
import { exportPackageName, type ReadDataFile } from './pack1-export';
import { siteDataFiles, type SiteData } from './site-data';

/**
 * A Pack 2 export (step 31, T062; decisions `pack2-export-backend`, `pack2-export-db`,
 * `pack2-export-data`, `pack2-export-admin`): the SiteForge monorepo trimmed to what one shop
 * runs, locked to it by `SINGLE_SITE_SUBDOMAIN`, with its rows and files.
 *
 * - `export-templates/pack2/`: the root `package.json` (workspaces, `npm start`), `scripts/start.mjs`,
 *   `.env.example`, `README.md`, `LICENCE.md`, `.gitignore`;
 * - `shared/`, `backend/`, `frontend/` copied from the repository (decision
 *   `export-components-source`), without tests, builds, local data, `.env` files nor the dev-only
 *   scripts (`PACK2_SKIP`), and the repository's `package-lock.json`, so `npm install` gets the
 *   app's exact versions;
 * - `frontend/.env.production`: `VITE_SINGLE_SITE=true` (the « Gérer » space's own login);
 * - `seed/site.json` (`collectSiteData()`) and the files it points to in `storage/` (DATA_DIR).
 */
export interface Pack2ExportSite {
  /** The site's subdomain: `SINGLE_SITE_SUBDOMAIN` and the project's name. */
  subdomain: string;
  data: SiteData;
}

/** What each copied folder leaves out (relative to it). */
export const PACK2_SKIP: Record<'shared' | 'backend' | 'frontend', readonly string[]> = {
  shared: ['node_modules', 'dist', 'test', 'src/generated'],
  backend: [
    'node_modules',
    'dist',
    'data',
    'test',
    'src/generated',
    'CLAUDE.md',
    'prisma/seed.ts',
    'scripts/eval-generation.ts',
    'scripts/export-sample.ts',
    'scripts/fixtures',
  ],
  frontend: ['node_modules', 'dist', 'vanilla', 'CLAUDE.md', 'README.md', 'metadata.json'],
};

/** The placeholders of the template's `.env.example` and `README.md`. */
function fillPlaceholders(text: string, site: Pack2ExportSite): string {
  return text
    .replaceAll('{{SUBDOMAIN}}', site.subdomain)
    .replaceAll('{{SHOP_NAME}}', site.data.site.name.replace(/[\r\n]+/g, ' '));
}

const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

/** Every file of a Pack 2 export (see `Pack2ExportSite`), paths relative to the project's folder. */
export async function pack2ExportFiles(
  sourceDir: string,
  site: Pack2ExportSite,
  readDataFile: ReadDataFile,
): Promise<ExportFile[]> {
  const [template, shared, backend, frontend, lock] = await Promise.all([
    templateFiles(sourceDir, 'pack2'),
    repositoryFiles(sourceDir, 'shared', PACK2_SKIP.shared),
    repositoryFiles(sourceDir, 'backend', PACK2_SKIP.backend),
    repositoryFiles(sourceDir, 'frontend', PACK2_SKIP.frontend),
    readFile(join(sourceDir, 'package-lock.json')),
  ]);
  const name = exportPackageName(site.subdomain).replace(/-site$/, '-boutique');
  const files = template.map((file) => {
    if (file.path === 'package.json') {
      const manifest = JSON.parse(file.content.toString('utf8')) as Record<string, unknown>;
      return { path: file.path, content: json({ ...manifest, name }) };
    }
    if (file.path === '.env.example' || file.path === 'README.md') {
      return {
        path: file.path,
        content: Buffer.from(fillPlaceholders(file.content.toString('utf8'), site)),
      };
    }
    return file;
  });
  // The lock's own name follows the project's, so `npm install` keeps it as it is.
  const lockfile = JSON.parse(lock.toString('utf8')) as {
    name?: string;
    packages?: Record<string, { name?: string }>;
  };
  lockfile.name = name;
  if (lockfile.packages?.['']) lockfile.packages[''].name = name;
  files.push(...shared, ...backend, ...frontend);
  files.push(
    { path: 'package-lock.json', content: json(lockfile) },
    { path: 'frontend/.env.production', content: Buffer.from('VITE_SINGLE_SITE=true\n') },
    { path: 'seed/site.json', content: json(site.data) },
  );
  for (const path of siteDataFiles(site.data)) {
    const content = await readDataFile(path);
    if (content) files.push({ path: `storage/${path}`, content });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}
