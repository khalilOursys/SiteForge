import { posix } from 'node:path';
import type { SiteDesignFiles, SitePlanV2, SiteSocials } from '@siteforge/shared';
import { FILES_URL_PREFIX } from '../files/files.service';
import { engineFiles, templateFiles, type ExportFile } from './export-sources';

/** What a Pack 1 export holds of a site (step 31, T061): the published page's inputs. */
export interface Pack1ExportSite {
  /** The project's name (`package.json`): the subdomain. */
  name: string;
  plan: SitePlanV2;
  /** `/api/files/…`, or null. */
  logoUrl: string | null;
  logoAlt: string | null;
  domain: string | null;
  socials?: SiteSocials;
  templateId: string;
  design: SiteDesignFiles | null;
  /** The site's address, for Open Graph; null lets the client fill it in. */
  origin: string | null;
}

/** Reads a stored file by its path under DATA_DIR (`images/<siteId>/<uuid>.png`); null if gone. */
export type ReadDataFile = (dataPath: string) => Promise<Buffer | null>;

/**
 * Where the exported project keeps the site's pictures: `public/api/files/images/`, served at
 * `/api/files/images/<name>`. The engine shows only pictures under `/api/` or on https
 * (`safeUrl()`, the platform's rule against injected addresses), so the copy keeps that prefix.
 */
export const EXPORT_IMAGES_URL = `${FILES_URL_PREFIX}images/`;

/**
 * Every `/api/files/…` string inside `value` (plan, logo), replaced by `EXPORT_IMAGES_URL<name>`
 * (one flat folder, without the platform's site ids), with the files to copy. A file that can't be read any more becomes '' (the section shows its drawing),
 * as on the published site where its URL would answer 404.
 */
export async function rewriteFileUrls<T>(
  value: T,
  readDataFile: ReadDataFile,
): Promise<{ value: T; files: ExportFile[] }> {
  const urls = new Set<string>();
  const collect = (node: unknown): void => {
    if (typeof node === 'string') {
      if (node.startsWith(FILES_URL_PREFIX)) urls.add(node);
    } else if (Array.isArray(node)) {
      node.forEach(collect);
    } else if (node && typeof node === 'object') {
      Object.values(node).forEach(collect);
    }
  };
  collect(value);

  const replacement = new Map<string, string>();
  const files: ExportFile[] = [];
  const taken = new Set<string>();
  for (const url of [...urls].sort()) {
    const dataPath = url.slice(FILES_URL_PREFIX.length);
    const content = await readDataFile(dataPath);
    if (!content) {
      replacement.set(url, '');
      continue;
    }
    const base = posix.basename(dataPath);
    let name = base;
    for (let n = 2; taken.has(name); n += 1) name = `${n}-${base}`;
    taken.add(name);
    replacement.set(url, `${EXPORT_IMAGES_URL}${name}`);
    files.push({ path: `public${EXPORT_IMAGES_URL}${name}`, content });
  }
  const rewritten = JSON.parse(JSON.stringify(value), (_key, node: unknown) =>
    typeof node === 'string' && replacement.has(node) ? replacement.get(node) : node,
  ) as T;
  return { value: rewritten, files };
}

/** A valid npm package name from the subdomain (`les-bles-dor` → `les-bles-dor-site`). */
export function exportPackageName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'mon'}-site`;
}

const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);

/**
 * Every file of a Pack 1 export (decision `export-pack1-render`): the React template, the engine
 * copied from the repository, `src/site.json`, the custom design's files in `src/design/` when
 * there is one, and the pictures in `public/api/files/images/`. Paths are relative to the project's folder.
 */
export async function pack1ExportFiles(
  sourceDir: string,
  site: Pack1ExportSite,
  readDataFile: ReadDataFile,
): Promise<ExportFile[]> {
  const [template, engine] = await Promise.all([
    templateFiles(sourceDir, 'pack1'),
    engineFiles(sourceDir),
  ]);
  const data = await rewriteFileUrls(
    { plan: site.plan, logoUrl: site.logoUrl ?? null },
    readDataFile,
  );
  const files = template.map((file) => {
    if (file.path !== 'package.json') return file;
    const manifest = JSON.parse(file.content.toString('utf8')) as Record<string, unknown>;
    return { path: file.path, content: json({ ...manifest, name: exportPackageName(site.name) }) };
  });
  files.push(...engine, ...data.files);
  files.push({
    path: 'src/site.json',
    content: json({
      plan: data.value.plan,
      logoUrl: data.value.logoUrl || null,
      logoAlt: site.logoAlt,
      domain: site.domain,
      ...(site.socials ? { socials: site.socials } : {}),
      templateId: site.templateId,
      origin: site.origin,
    }),
  });
  if (site.design) {
    files.push(
      { path: 'src/design/index.html', content: Buffer.from(site.design.html) },
      { path: 'src/design/style.css', content: Buffer.from(site.design.css) },
    );
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}
