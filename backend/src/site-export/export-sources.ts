import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, normalize, posix, relative, sep } from 'node:path';

/**
 * Where the export's sources are (step 31): the repository's root, from the backend workspace.
 * The templates are in `export-templates/<pack>/`; the engine is copied from `shared/src/` and
 * `frontend/src/site-runtime/` when each export is built (decision `export-components-source`),
 * so an export always renders like the published site. `EXPORT_SOURCE_DIR` overrides it.
 */
export const DEFAULT_EXPORT_SOURCE_DIR = '..';

/** A file of an exported project: its path (`/`-separated, relative to the project) and bytes. */
export interface ExportFile {
  path: string;
  content: Buffer;
}

export type ExportPack = 'pack1' | 'pack2';

/** The shared modules a generated site's page needs: the engine's entry points. */
const ENGINE_ENTRIES = [
  'site-page.ts',
  'design-files.ts',
  'catalogue.ts',
  'customer.ts',
  'contact-rules.ts',
  'shop-rules.ts',
  'customer-rules.ts',
];

/** Template paths never copied: what a developer's local run of the template leaves behind. */
const TEMPLATE_SKIP = ['node_modules', 'dist', 'src/engine', 'src/design', 'src/site.json'];

const toPosix = (path: string) => path.split(sep).join(posix.sep);

/** Whether `rel` is one of `skip` or inside one of them. */
const skipped = (rel: string, skip: readonly string[]) =>
  skip.some((path) => rel === path || rel.startsWith(`${path}/`));

async function walk(
  dir: string,
  root = dir,
  skip: readonly string[] = TEMPLATE_SKIP,
): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    const rel = toPosix(relative(root, full));
    if (skipped(rel, skip)) continue;
    if (entry.isDirectory()) files.push(...(await walk(full, root, skip)));
    else if (entry.isFile()) files.push(rel);
  }
  return files.sort();
}

/** The template's own files (`export-templates/<pack>/`), without the site's data. */
export async function templateFiles(sourceDir: string, pack: ExportPack): Promise<ExportFile[]> {
  const root = join(sourceDir, 'export-templates', pack);
  const paths = await walk(root);
  return Promise.all(
    paths.map(async (path) => ({ path, content: await readFile(join(root, path)) })),
  );
}

/**
 * The files of one folder of the repository (`backend`, `shared`…), as paths under that folder's
 * name, minus `skip` (paths relative to the folder), every `*.spec.ts`, `.env*` and `*.tsbuildinfo`.
 */
export async function repositoryFiles(
  sourceDir: string,
  folder: string,
  skip: readonly string[],
): Promise<ExportFile[]> {
  const root = join(sourceDir, folder);
  // Never an environment file (secrets) nor a build cache, whatever the skip list forgets.
  const paths = (await walk(root, root, skip)).filter(
    (path) =>
      !path.endsWith('.spec.ts') &&
      !path.endsWith('.tsbuildinfo') &&
      !path.split('/').some((part) => part.startsWith('.env')),
  );
  return Promise.all(
    paths.map(async (path) => ({
      path: `${folder}/${path}`,
      content: await readFile(join(root, path)),
    })),
  );
}

/** Relative imports of a TypeScript module (`from './plan.js'`), as `.ts` paths beside it. */
function relativeImports(file: string, code: string): string[] {
  return [...code.matchAll(/(?:from|import)\s+['"](\.{1,2}\/[^'"]+)['"]/g)].map((match) =>
    normalize(join(dirname(file), match[1].replace(/\.js$/, '.ts'))),
  );
}

/**
 * The shared modules the engine needs (`ENGINE_ENTRIES` and everything they import), relative
 * to `shared/src/`, with their code. Throws when one is missing (the templates not built yet:
 * `npm run templates -w shared`).
 */
export async function engineSharedModules(sourceDir: string): Promise<Map<string, string>> {
  const root = join(sourceDir, 'shared', 'src');
  const modules = new Map<string, string>();
  const todo = [...ENGINE_ENTRIES];
  while (todo.length) {
    const file = normalize(todo.pop() as string);
    const key = toPosix(file);
    if (modules.has(key)) continue;
    const full = join(root, file);
    if (!existsSync(full)) throw new Error(`Export engine: shared/src/${key} not found`);
    const code = await readFile(full, 'utf8');
    modules.set(key, code);
    todo.push(...relativeImports(file, code));
  }
  return modules;
}

/**
 * The engine's `index.ts`: the lines of `shared/src/index.ts` that export a module the engine has
 * (`export * from './plan.js';`), so `@siteforge/shared` offers the same names, minus the
 * platform's own (admin, billing…).
 */
export function engineIndex(sharedIndex: string, modules: ReadonlyMap<string, string>): string {
  const lines = sharedIndex.split('\n').filter((line) => {
    const match = /from\s+'\.\/([^']+)\.js';\s*$/.exec(line);
    return match ? modules.has(`${match[1]}.ts`) : !/^export\s/.test(line);
  });
  const body = lines
    .filter((line) => !line.startsWith('//'))
    .join('\n')
    .trim();
  return `// The site's engine: the modules SiteForge renders its sites with (copied at export).\n${body}\n`;
}

/**
 * The engine of an exported site, under `src/engine/`: the shared modules (`shared/`, with their
 * `index.ts`) and the site's script and fonts (`runtime/`).
 */
export async function engineFiles(sourceDir: string): Promise<ExportFile[]> {
  const modules = await engineSharedModules(sourceDir);
  const sharedIndex = await readFile(join(sourceDir, 'shared', 'src', 'index.ts'), 'utf8');
  const files: ExportFile[] = [...modules].map(([path, code]) => ({
    path: `src/engine/shared/${path}`,
    content: Buffer.from(code),
  }));
  files.push({
    path: 'src/engine/shared/index.ts',
    content: Buffer.from(engineIndex(sharedIndex, modules)),
  });
  const runtime = join(sourceDir, 'frontend', 'src', 'site-runtime');
  for (const path of await walk(runtime)) {
    if (!/\.(ts|css)$/.test(path)) continue;
    files.push({
      path: `src/engine/runtime/${path}`,
      content: await readFile(join(runtime, path)),
    });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}
