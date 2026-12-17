/**
 * Step 31: writes a sample Pack 1 export (decision `export-pack1-render`) into a folder, to run
 * the exported project by hand or in a check: the stub plan of one fictional business of
 * `scripts/fixtures/businesses.json`, with a picture and optionally a stub custom design.
 *
 *   npx tsx scripts/export-sample.ts <out-dir> [--business boulangerie] [--design kiosque|nuit|bloc]
 *
 * Run from `backend/` (the repository is `..`). The folder must not exist yet.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { cleanDesignCss, cleanDesignHtml, resolvePlanDesign } from '@siteforge/shared';
import { STUB_DESIGNS, stubDesignFiles } from '../src/designs/stub/stub-designs';
import { buildStubPlan } from '../src/generation/stub/stub.generator';
import type { GenerationInput } from '../src/generation/generation.types';
import { DEFAULT_EXPORT_SOURCE_DIR } from '../src/site-export/export-sources';
import { pack1ExportFiles } from '../src/site-export/pack1-export';

// A 1×1 PNG, standing for an uploaded section image.
const SAMPLE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const SAMPLE_IMAGE = 'images/00000000-0000-4000-8000-000000000031/sample.png';

function option(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
}

async function main(): Promise<void> {
  const out = process.argv[2];
  if (!out || out.startsWith('--')) throw new Error('Usage: export-sample.ts <out-dir> [options]');
  const target = resolve(out);
  if (existsSync(target)) throw new Error(`${target} already exists`);

  const businesses = JSON.parse(
    readFileSync(join('scripts', 'fixtures', 'businesses.json'), 'utf8'),
  ) as { id: string; input: GenerationInput }[];
  const id = option('business') ?? 'boulangerie';
  const business = businesses.find((b) => b.id === id);
  if (!business) throw new Error(`Unknown business ${id}`);
  const input: GenerationInput = { ...business.input, pack: 'showcase' };
  const plan = resolvePlanDesign(buildStubPlan(input, new Date()), {});
  const hero = plan.pages[0].sections.find((s) => s.type === 'hero');
  if (hero) {
    Object.assign(hero.content, { image: `/api/files/${SAMPLE_IMAGE}`, imageAlt: 'Photo exemple' });
  }

  // As `DesignsService` stores a design: the generator's files, cleaned.
  const designName = option('design');
  const stub = designName ? STUB_DESIGNS.find((d) => d.id === designName) : undefined;
  if (designName && !stub) throw new Error(`Unknown design ${designName}`);
  const files = stub ? stubDesignFiles(stub) : null;
  const design = files
    ? { html: cleanDesignHtml(files.html).text, css: cleanDesignCss(files.css).text }
    : null;

  const exported = await pack1ExportFiles(
    resolve(DEFAULT_EXPORT_SOURCE_DIR),
    {
      name: id,
      plan,
      logoUrl: null,
      logoAlt: null,
      domain: `${id}.fr`,
      templateId: 'classic',
      design,
      origin: null,
    },
    (path) => Promise.resolve(path === SAMPLE_IMAGE ? SAMPLE_PNG : null),
  );
  for (const file of exported) {
    const path = join(target, file.path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, file.content);
  }
  console.log(`${exported.length} files written to ${target}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
