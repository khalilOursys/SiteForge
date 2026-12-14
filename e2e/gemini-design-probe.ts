// Step 37 parts F and I (T071): one Gemini design (since part I its 2 or 3 calls, each cleaned and
// checked as it comes, then merged), saved, then the server's cleaning and template checks run on
// it again, to tune `design-prompt.ts`. Each refused call is logged by the generator. Gemini
// overloaded midway: a second attempt goes on from the finished calls, as the service does. Fictional business
// only (decision `gemini-tier`). Needs GEMINI_API_KEY in backend/.env. Since step 44 (T088) the
// layout recipe: `--recipe=0…5759` (its code), or `--recipe=header:side,mood:dark` (those choices
// over the pick for the site id), else the pick for the site id.
//
//   npx tsx e2e/gemini-design-probe.ts [--pack=ecommerce] [--brief="…"] [--recipe=…] [--site=<uuid>]
//   → e2e/.output/gemini-37/probe-<time>.{json,html,css}, problems printed
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { parse } from 'dotenv';
import {
  checkDesignTemplate,
  cleanDesignCss,
  cleanDesignHtml,
  type DesignRecipe,
  designRecipeFromCode,
  designRecipeSchema,
  designRecipeSummary,
  pickDesignRecipe,
} from '@siteforge/shared';
import type { DesignInput } from '../backend/src/designs/design-generator.types';
import {
  DesignCallError,
  GeminiDesignGenerator,
} from '../backend/src/designs/gemini/gemini-design.generator';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'e2e', '.output', 'gemini-37');
const env = parse(readFileSync(path.join(ROOT, 'backend', '.env')));
const arg = (name: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

const pack = arg('pack') === 'ecommerce' ? 'ecommerce' : 'showcase';
const generator = new GeminiDesignGenerator(
  new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }),
  env.GEMINI_DESIGN_MODEL || 'gemini-4-hydrogen',
);
const started = Date.now();
const siteId = arg('site') ?? crypto.randomUUID();

/** `--recipe`: a code, or `axis:option` pairs over the site's pick. */
function recipeArg(): DesignRecipe {
  const value = arg('recipe');
  if (value && /^\d+$/.test(value)) return designRecipeFromCode(Number(value));
  const pairs = (value ?? '')
    .split(',')
    .filter(Boolean)
    .map((pair) => pair.split(':'));
  return designRecipeSchema.parse({
    ...pickDesignRecipe([], [], siteId),
    ...Object.fromEntries(pairs),
  });
}

const input: DesignInput = {
  siteId,
  businessName: 'Le Fournil des Pentes',
  activity: 'Boulangerie artisanale',
  description:
    'Boulangerie au levain naturel sur les pentes de la Croix-Rousse : pains de campagne, brioches et viennoiseries pur beurre cuits au feu de bois chaque matin.',
  pack,
  sector: 'food',
  theme: 'food',
  palette: { primary: '#9a4a12', secondary: '#2f2a24', accent: '#d9a441' },
  brief: arg('brief') ?? null,
  previousDesigns: 0,
  recipe: recipeArg(),
};
console.log(`recipe: ${designRecipeSummary(input.recipe)}`);
// As the service: a second attempt goes on from the calls the first one finished.
const raw = (await generator.generate(input).catch((error: unknown) => {
  if (!(error instanceof DesignCallError) || !error.retryable) throw error;
  console.log(`attempt 1 stopped after ${error.partial.callsDone} call(s): ${error.message}`);
  return generator.generate(input, {
    problems: error.status && error.status >= 500 ? [] : [error.message],
    partial: error.partial,
  });
})) as { html?: string; css?: string };

mkdirSync(OUT, { recursive: true });
const base = path.join(OUT, `probe-${Date.now()}`);
writeFileSync(`${base}.json`, JSON.stringify(raw, null, 2));
writeFileSync(`${base}.html`, raw.html ?? '');
writeFileSync(`${base}.css`, raw.css ?? '');
const html = cleanDesignHtml(raw.html ?? '');
const css = cleanDesignCss(raw.css ?? '');
console.log(
  `${Math.round((Date.now() - started) / 1000)} s, html ${raw.html?.length} → ${html.text.length}, css ${raw.css?.length} → ${css.text.length}`,
);
console.log('removed:', [...html.removed, ...css.removed]);
console.log('problems:', checkDesignTemplate({ html: html.text, css: css.text }));
console.log(base);
