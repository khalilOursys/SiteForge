/**
 * Evaluation of the Gemini generator (T027, step 11 part B).
 *
 * For each fictional business of `scripts/fixtures/businesses.json`, generates a plan with the
 * real generator, replaying the service's loop (two attempts, no retry after a non-retryable
 * error), validates it with the shared `sitePlanSchema`, checks the structure (one page, the five
 * sections in order; since step 35 the expected sector) and lists quality warnings (straight apostrophes, superlatives, numbers or
 * contact details absent from the input…). Writes `docs/steps/reports/gemini-eval.md`.
 *
 * Run from `backend/` (the key is read from `.env`, never printed):
 *   npm run eval:generation
 *   npm run eval:generation -- --only boulangerie,yoga --pause 8000 --dump <dir>
 *
 * Free tier (decision `gemini-tier`): fictional businesses only, a pause between calls, and a 429
 * stops the run as a quota failure, not a prompt failure. Exit code 0 only when every business
 * passes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Logger, type LoggerService } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  GENERATED_SECTION_TYPES,
  findSection,
  sectionVariant,
  sitePlanSchema,
  type PlanSection,
  type Sector,
  type SitePlanV2,
} from '@siteforge/shared';
import { GeneratorError } from '../src/generation/gemini/gemini.generator';
import { createSiteGenerator } from '../src/generation/generation.provider';
import { MAX_GENERATION_ATTEMPTS, type GenerationInput } from '../src/generation/generation.types';

interface Fixture {
  id: string;
  /** The sector the model should pick (step 35); another one fails the business. */
  expectedSector: Sector;
  input: GenerationInput;
}

interface Usage {
  input: number;
  output: number;
  thinking: number;
}

interface Attempt {
  ms: number;
  usage: Usage | null;
  /** `valid`, or why the attempt failed. */
  outcome: string;
}

interface Result {
  fixture: Fixture;
  status: 'pass' | 'fail' | 'quota' | 'not-run';
  attempts: Attempt[];
  plan: SitePlanV2 | null;
  /** Why a valid plan still fails: wrong structure. */
  errors: string[];
  warnings: string[];
}

/** Paid-tier prices of `gemini-3.5-flash-lite`, in dollars per token (decision `gemini-model`). */
const PRICE_IN = 0.3 / 1e6;
const PRICE_OUT = 2.5 / 1e6;

function parseArgs(argv: string[]) {
  const value = (name: string) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  return {
    only: value('--only')
      ?.split(',')
      .map((id) => id.trim()),
    pauseMs: Number(value('--pause') ?? 5000),
    dump: value('--dump'),
    samples: (value('--samples') ?? 'boulangerie,plombier,bijoux')
      .split(',')
      .map((id) => id.trim()),
    report: value('--report') ?? resolve('..', 'docs', 'steps', 'reports', 'gemini-eval.md'),
  };
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Collects the generator's usage lines (`<model>: <ms> ms, tokens in …`) instead of printing. */
class CapturingLogger implements LoggerService {
  readonly usageLines: string[] = [];
  log(message: unknown, context?: string) {
    if (context === 'GeminiGenerator') this.usageLines.push(String(message));
    else console.log(`[${context ?? 'log'}] ${String(message)}`);
  }
  error(message: unknown, ...rest: unknown[]) {
    console.error(String(message), ...rest);
  }
  warn(message: unknown, context?: string) {
    console.warn(`[${context ?? 'warn'}] ${String(message)}`);
  }
  debug() {}
  verbose() {}
}

function parseUsage(line: string | undefined): Usage | null {
  const match = line?.match(/tokens in (\d+), out (\d+), thinking (\d+)/);
  return match ? { input: +match[1], output: +match[2], thinking: +match[3] } : null;
}

/** Zod issues as `path: message`, the first five. */
function issues(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.map(String).join('.') || '(racine)'} : ${issue.message}`)
    .join(' ; ');
}

// ---------------------------------------------------------------------------------------------
// Checks

/** The texts the model wrote (not the fields the server sets), with where they come from. */
function modelTexts(plan: SitePlanV2): [string, string][] {
  const texts: [string, string][] = [['tagline', plan.tagline]];
  const serverFields = new Set(['image', 'address', 'phone', 'email']);
  const walk = (path: string, value: unknown) => {
    if (typeof value === 'string') texts.push([path, value]);
    else if (Array.isArray(value)) value.forEach((item, i) => walk(`${path}[${i}]`, item));
    else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (!serverFields.has(key)) walk(`${path}.${key}`, child);
      }
    }
  };
  for (const section of plan.pages.flatMap((page) => page.sections)) {
    walk(section.type, section.content);
  }
  return texts.filter(([, text]) => text.trim());
}

const SUPERLATIVES =
  /(?<!\p{L})(meilleur(?:e|s|es)?|n°\s?1|numéro un|incontournables?|leaders?|inégalé(?:e|s|es)?)(?!\p{L})/iu;
const TUTOIEMENT = /(?<!\p{L})(tu|toi|ton|ta|tes|te|t’|t')(?!\p{L})/iu;
const EVERY_DAY = /chaque jour|tous les jours|7\s?j(?:ours)?\s?(?:\/|sur)\s?7/i;
/** Promises and clichés the prompt forbids unless the description uses them. */
const CLICHES =
  /(?<!\p{L})(rapides?|rapidement|urgences?|satisfaction|garanti(?:e|s|es)?|garantissent|passion|authentiques?|authenticité|ancestra(?:l|le|les|ux)|au cœur de|particuliers|professionnels|réactivité|équipe|au quotidien)(?!\p{L})/giu;
const FIRST_PERSON = /(?<!\p{L})(?:je(?!\p{L})|j[’'])/iu;
const WE = /(?<!\p{L})(nous|notre|nos)(?!\p{L})/iu;
const I = /(?<!\p{L})(?:(je|mon|ma|mes|moi)(?!\p{L})|j[’'])/iu;
/** « je suis installée » and the like: a gender the description may not give. */
const GENDERED =
  /(?<!\p{L})suis\s+(installée?|diplômée?|née?|spécialisée?|formée?|certifiée?)(?!\p{L})/iu;
const CONTACT_DETAILS = /@|https?:\/\/|www\.|(?<!\d)0\d(?:[ .]?\d{2}){4}(?!\d)/;
const PLACEHOLDERS = /\[|\]|\*\*|à compléter|lorem|xxx/i;
const HOURS_IN_TEXT = /\d\s?h|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|matin|midi|soir/i;
const EMOJI = /\p{Extended_Pictographic}/u;

/** Length guidance of the prompt (below the schema maxima): field path suffix → max. */
const LENGTH_GUIDE: [RegExp, number][] = [
  [/^tagline$/, 90],
  [/^hero\.title$/, 70],
  [/\.imageAlt$/, 125],
  [/^footer\.text$/, 120],
  [/\.(highlights|values)\[\d+\]\.title$/, 50],
  [/^services\.items\[\d+\]\.title$/, 60],
];

function numbersIn(text: string): string[] {
  return [...text.matchAll(/\d+(?:[,.]\d+)?/g)].map((m) => m[0].replace(',', '.'));
}

function checkPlan(
  plan: SitePlanV2,
  input: GenerationInput,
  expectedSector: Sector,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Design (step 35): the sector decides the theme, so a wrong one is an error.
  if (plan.sector !== expectedSector) {
    errors.push(`secteur ${plan.sector ?? 'absent'} au lieu de ${expectedSector}`);
  }

  // Structure (decision `page-structure`): one page, the five sections in order.
  const types = plan.pages.flatMap((page) => page.sections.map((s: PlanSection) => s.type));
  if (plan.pages.length !== 1) errors.push(`${plan.pages.length} pages au lieu d’une`);
  if (types.join(',') !== GENERATED_SECTION_TYPES.join(',')) {
    errors.push(`sections ${types.join(', ')} au lieu de ${GENERATED_SECTION_TYPES.join(', ')}`);
  }

  // Counts asked by the prompt (the schema allows more).
  const hero = findSection(plan, 'hero')?.content;
  const about = findSection(plan, 'about')?.content;
  const services = findSection(plan, 'services')?.content;
  const contact = findSection(plan, 'contact')?.content;
  if (hero && hero.highlights.length !== 3) warnings.push(`${hero.highlights.length} points forts`);
  if (about && about.values.length !== 3) warnings.push(`${about.values.length} valeurs`);
  if (services && (services.items.length < 3 || services.items.length > 6)) {
    warnings.push(`${services.items.length} prestations`);
  }

  const source = `${input.businessName} ${input.activity} ${input.description} ${input.contact.city}`;
  const sourceNumbers = new Set(numbersIn(source));
  const hasHours = HOURS_IN_TEXT.test(input.description);
  const description = input.description.toLowerCase().replace(/'/g, '’');
  const firstPerson = FIRST_PERSON.test(input.description);
  if (hero && hero.title.trim() === input.businessName.trim()) {
    warnings.push('titre hero = nom seul');
  }

  for (const [path, text] of modelTexts(plan)) {
    const quote = (match: string) => `${path} : « ${match} »`;
    if (text.includes("'")) warnings.push(`apostrophe droite (${path})`);
    const superlative = text.match(SUPERLATIVES);
    if (superlative) warnings.push(`superlatif ${quote(superlative[0])}`);
    const tu = text.match(TUTOIEMENT);
    if (tu) warnings.push(`tutoiement ? ${quote(tu[0])}`);
    const everyDay = text.match(EVERY_DAY);
    if (everyDay && !EVERY_DAY.test(input.description)) {
      warnings.push(`jours d’ouverture affirmés ${quote(everyDay[0])}`);
    }
    for (const match of text.matchAll(CLICHES)) {
      if (!description.includes(match[0].toLowerCase())) {
        warnings.push(`formule absente des informations ${quote(match[0])}`);
      }
    }
    const i = firstPerson ? null : text.match(I);
    if (i) warnings.push(`« je » alors que la description n’est pas au « je » ${quote(i[0])}`);
    const gendered = text.match(GENDERED);
    if (gendered && !description.includes(gendered[1].toLowerCase())) {
      warnings.push(`accord qui donne un genre ${quote(gendered[0])}`);
    }
    const we = firstPerson ? text.match(WE) : null;
    if (we) warnings.push(`« nous » alors que la description est au « je » ${quote(we[0])}`);
    if (CONTACT_DETAILS.test(text)) warnings.push(`coordonnée dans le texte (${path})`);
    if (PLACEHOLDERS.test(text)) warnings.push(`texte de remplacement ou Markdown (${path})`);
    if (EMOJI.test(text)) warnings.push(`emoji (${path})`);
    for (const number of numbersIn(text)) {
      if (!sourceNumbers.has(number))
        warnings.push(`chiffre absent des informations ${quote(number)}`);
    }
    if (/\.imageAlt$/.test(path) && /^(image|photo|illustration) (de|d’|d')/i.test(text)) {
      warnings.push(`texte alternatif qui commence par « ${text.split(' ')[0]} … » (${path})`);
    }
    for (const [pattern, max] of LENGTH_GUIDE) {
      if (pattern.test(path) && text.length > max) {
        warnings.push(`${path} : ${text.length} caractères (consigne ${max})`);
      }
    }
  }

  const starts = (services?.items ?? []).map((item) =>
    item.description.toLowerCase().split(/\s+/).slice(0, 2).join(' '),
  );
  const repeated = starts.find((start, index) => start && starts.indexOf(start) !== index);
  if (repeated && starts.filter((start) => start === repeated).length >= 3) {
    warnings.push(`prestations qui commencent toutes par « ${repeated} »`);
  }
  for (const item of services?.items ?? []) {
    if (item.priceHint.trim() && !/€|euro/i.test(input.description)) {
      warnings.push(`prix sans prix dans la description : « ${item.priceHint} »`);
    }
  }
  const hours =
    contact?.hours
      .trim()
      .replace(/[.\s]+$/, '')
      .toLowerCase()
      .replace(/'/g, '’') ?? '';
  if (hours && !hasHours && !description.includes(hours)) {
    warnings.push(`horaires sans horaires dans la description : « ${hours} »`);
  }
  if (hasHours && !contact?.hours.trim()) warnings.push('horaires de la description non repris');

  return { errors, warnings: [...new Set(warnings)] };
}

// ---------------------------------------------------------------------------------------------
// Run

async function evaluate(
  fixture: Fixture,
  generate: (input: GenerationInput) => Promise<unknown>,
  logger: CapturingLogger,
  pauseMs: number,
): Promise<Result> {
  const result: Result = {
    fixture,
    status: 'fail',
    attempts: [],
    plan: null,
    errors: [],
    warnings: [],
  };
  for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt++) {
    if (attempt > 1) await sleep(pauseMs);
    const lines = logger.usageLines.length;
    const started = Date.now();
    let output: unknown;
    try {
      output = await generate(fixture.input);
    } catch (error) {
      const message =
        error instanceof GeneratorError ? error.message : `erreur ${(error as Error).name}`;
      result.attempts.push({
        ms: Date.now() - started,
        usage: parseUsage(logger.usageLines[lines]),
        outcome: message,
      });
      if (message.includes('HTTP 429')) {
        result.status = 'quota';
        return result;
      }
      if (error instanceof GeneratorError && !error.retryable) return result;
      continue;
    }
    const ms = Date.now() - started;
    const usage = parseUsage(logger.usageLines[lines]);
    const parsed = sitePlanSchema.safeParse(output);
    if (!parsed.success) {
      result.attempts.push({ ms, usage, outcome: `invalide : ${issues(parsed.error)}` });
      continue;
    }
    result.attempts.push({ ms, usage, outcome: 'valide' });
    result.plan = parsed.data;
    const checks = checkPlan(parsed.data, fixture.input, fixture.expectedSector);
    result.errors = checks.errors;
    result.warnings = checks.warnings;
    result.status = checks.errors.length === 0 ? 'pass' : 'fail';
    return result;
  }
  return result;
}

const STATUS_LABEL: Record<Result['status'], string> = {
  pass: '✅ valide',
  fail: '❌ échec',
  quota: '⏸ quota (429)',
  'not-run': '— non lancé',
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
/** The plan's sector and its sections' variants, e.g. `food · hero split, about stacked…`. */
const design = (plan: SitePlanV2) =>
  `${plan.sector ?? '—'} · ${(plan.pages[0]?.sections ?? [])
    .map((section) => `${section.type} ${sectionVariant(section)}`)
    .join(', ')}`;
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** A whole generated page as readable Markdown, for the « Exemples complets » appendix. */
function renderSample(plan: SitePlanV2): string[] {
  const quoteBlock = (text: string) => text.split(/\n/).map((line) => (line ? `> ${line}` : '>'));
  const list = (
    items: { title: string; text?: string; description?: string; priceHint?: string }[],
  ) =>
    items.map(
      (item) =>
        `  - **${item.title}** : ${item.text ?? item.description ?? ''}${item.priceHint ? ` (${item.priceHint})` : ''}`,
    );
  const lines = [`- **Accroche** : ${plan.tagline}`];
  for (const section of plan.pages[0]?.sections ?? []) {
    const c = section.content as Record<string, unknown>;
    lines.push('', `**${section.type}**`, '');
    for (const [key, value] of Object.entries(c)) {
      if (key === 'image') continue;
      if (Array.isArray(value)) {
        lines.push(`- ${key} :`, ...list(value as { title: string }[]));
      } else if (key === 'story' && typeof value === 'string') {
        lines.push(`- ${key} :`, '', ...quoteBlock(value), '');
      } else if (value) {
        lines.push(`- ${key} : ${String(value)}`);
      }
    }
  }
  return lines;
}

function writeReport(path: string, results: Result[], model: string, samples: string[]): string {
  const ran = results.filter((r) => r.status !== 'not-run');
  const passed = results.filter((r) => r.status === 'pass').length;
  const attempts = ran.flatMap((r) => r.attempts);
  const retries = ran.filter((r) => r.attempts.length > 1).length;
  const usage = attempts.reduce(
    (sum, a) => ({
      input: sum.input + (a.usage?.input ?? 0),
      output: sum.output + (a.usage?.output ?? 0) + (a.usage?.thinking ?? 0),
    }),
    { input: 0, output: 0 },
  );
  const validMs = ran.filter((r) => r.plan).map((r) => r.attempts.at(-1)!.ms);
  const meanMs = validMs.length ? validMs.reduce((a, b) => a + b, 0) / validMs.length : 0;
  const cost = usage.input * PRICE_IN + usage.output * PRICE_OUT;

  const lines = [
    '# Évaluation de la génération Gemini (T027)',
    '',
    `Rapport écrit par \`backend/scripts/eval-generation.ts\` le ${new Date().toISOString().slice(0, 16).replace('T', ' à ')} UTC, modèle \`${model}\`, sur les ${results.length} entreprises fictives de \`backend/scripts/fixtures/businesses.json\`.`,
    '',
    `**Résultat : ${passed}/${results.length} valides.** Une génération est valide quand le plan passe le schéma partagé (\`sitePlanSchema\`) en deux tentatives au plus et a la structure attendue (une page, les sections hero, about, services, contact et footer dans cet ordre). Les alertes signalent des défauts de rédaction à surveiller ; elles ne font pas échouer la génération.`,
    '',
    `Nouvelles tentatives : ${retries}. Latence moyenne d’une génération valide : ${seconds(meanMs)}. Jetons : ${usage.input} en entrée, ${usage.output} en sortie, soit environ ${cost.toFixed(4).replace('.', ',')} $ au tarif payant.`,
    '',
    '| Entreprise | Pack · style | Résultat | Tentatives | Latence | Alertes | Secteur · mises en page |',
    '|---|---|---|---|---|---|---|',
    ...results.map((r) => {
      const { input } = r.fixture;
      const last = r.attempts.at(-1);
      return `| ${cell(input.businessName)} (\`${r.fixture.id}\`) | ${input.pack === 'ecommerce' ? 'boutique' : 'vitrine'} · ${input.style} | ${STATUS_LABEL[r.status]} | ${r.attempts.length} | ${last ? seconds(last.ms) : '—'} | ${r.warnings.length} | ${r.plan ? design(r.plan) : '—'} |`;
    }),
    '',
    '## Détail',
  ];

  for (const r of results) {
    lines.push('', `### ${r.fixture.input.businessName} (\`${r.fixture.id}\`)`, '');
    if (r.status === 'not-run') {
      lines.push('Non lancé (quota atteint plus tôt dans la série).');
      continue;
    }
    r.attempts.forEach((a, i) => {
      const tokens = a.usage
        ? `, ${a.usage.input} + ${a.usage.output + a.usage.thinking} jetons`
        : '';
      lines.push(`- Tentative ${i + 1} : ${a.outcome} (${seconds(a.ms)}${tokens})`);
    });
    if (r.plan) {
      const hero = findSection(r.plan, 'hero')?.content;
      lines.push(
        `- Accroche : « ${r.plan.tagline} »`,
        `- Titre : « ${hero?.title ?? ''} »`,
        `- Sous-titre : « ${clip(hero?.subtitle ?? '', 200)} »`,
      );
    }
    if (r.plan) lines.push(`- Secteur et mises en page : ${design(r.plan)}`);
    for (const error of r.errors) lines.push(`- **Structure** : ${error}`);
    if (r.warnings.length) {
      lines.push(`- Alertes : ${r.warnings.join(' ; ')}`);
    } else if (r.plan) {
      lines.push('- Alertes : aucune');
    }
  }

  const sampled = results.filter((r) => r.plan && samples.includes(r.fixture.id));
  if (sampled.length) {
    lines.push('', '## Exemples complets', '');
    lines.push(
      'Le texte complet de quelques sites générés, tel qu’il est enregistré (les champs `address`, `phone` et `email` viennent de la fiche du site, pas de Gemini).',
    );
    for (const r of sampled) {
      lines.push('', `### ${r.fixture.input.businessName} (exemple)`, '', ...renderSample(r.plan!));
    }
  }

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join('\n')}\n`, 'utf8');
  return `${passed}/${results.length}`;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  process.loadEnvFile('.env');
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is not set in backend/.env: nothing to evaluate.');
  }

  const logger = new CapturingLogger();
  Logger.overrideLogger(logger);
  const config = { get: (key: string) => process.env[key] } as unknown as ConfigService;
  const generator = createSiteGenerator(config);
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

  const fixtures = JSON.parse(
    readFileSync(join('scripts', 'fixtures', 'businesses.json'), 'utf8'),
  ) as Fixture[];
  const selected = args.only ? fixtures.filter((f) => args.only!.includes(f.id)) : fixtures;

  const results: Result[] = [];
  let stopped = false;
  for (const [index, fixture] of selected.entries()) {
    if (stopped) {
      results.push({
        fixture,
        status: 'not-run',
        attempts: [],
        plan: null,
        errors: [],
        warnings: [],
      });
      continue;
    }
    if (index > 0) await sleep(args.pauseMs);
    const result = await evaluate(
      fixture,
      (input) => generator.generate(input),
      logger,
      args.pauseMs,
    );
    results.push(result);
    console.log(
      `${fixture.id}: ${result.status} (${result.attempts.map((a) => a.outcome).join(' → ')}), ${result.warnings.length} alerte(s)${result.plan ? `, ${design(result.plan)}` : ''}`,
    );
    for (const warning of result.warnings) console.log(`  - ${warning}`);
    if (result.status === 'quota') stopped = true;
    if (args.dump && result.plan) {
      mkdirSync(args.dump, { recursive: true });
      writeFileSync(join(args.dump, `${fixture.id}.json`), JSON.stringify(result.plan, null, 2));
    }
  }

  const score = writeReport(args.report, results, model, args.samples);
  console.log(`\n${score} valides. Rapport : ${args.report}`);
  if (results.some((r) => r.status !== 'pass')) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
