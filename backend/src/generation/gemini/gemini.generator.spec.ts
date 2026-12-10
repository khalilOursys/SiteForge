import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { GenerateContentParameters } from '@google/genai';
import { PLAN_VERSION, sitePlanSchema } from '@siteforge/shared';
import { createSiteGenerator } from '../generation.provider';
import type { GenerationInput } from '../generation.types';
import { StubGenerator } from '../stub/stub.generator';
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_TIMEOUT_MS,
  GeminiGenerator,
  GeneratorError,
  toSafeGeminiError,
  type GeminiModelsClient,
} from './gemini.generator';
import { GEMINI_FAQ_INSTRUCTION, GEMINI_SYSTEM_INSTRUCTION } from './prompt';
import { geminiFaqSchema, geminiResponseSchema } from './response-schema';

const FAKE_KEY = 'AIzaSy-test-key-that-must-never-leak';

const INPUT: GenerationInput = {
  businessName: 'Atelier Valois',
  activity: 'Boutique de vêtements',
  description: 'Prêt-à-porter et accessoires choisis avec soin à Lyon.',
  pack: 'ecommerce',
  style: 'editorial',
  palette: { primary: '#1e293b', secondary: '#09090b', accent: '#9f1239' },
  hasLogo: false,
  contact: {
    email: 'Bonjour@Valois.fr',
    phone: '04 72 00 00 00',
    address: '12 rue de la République',
    city: 'Lyon',
    postalCode: '69002',
  },
};

/** What the model writes: the plan without the server-owned fields. */
const MODEL_OUTPUT = {
  tagline: 'Des pièces choisies avec soin, à porter longtemps',
  pages: [
    {
      sections: [
        {
          type: 'hero',
          content: {
            title: 'Une mode choisie avec soin',
            subtitle: "Prêt-à-porter et accessoires sélectionnés à Lyon - l'essentiel.",
            ctaLabel: 'Découvrir la boutique',
            imageAlt: 'Portant de vêtements dans une boutique lumineuse',
            highlights: [{ title: 'Sélection soignée', text: 'Chaque pièce est choisie.' }],
          },
        },
        {
          type: 'about',
          content: {
            title: 'À propos',
            story: 'Atelier Valois sélectionne prêt-à-porter et accessoires.',
            imageAlt: 'Accessoires posés sur une table',
            values: [{ title: 'Exigence', text: '' }],
          },
        },
        {
          type: 'services',
          content: {
            title: 'Nos collections',
            intro: '',
            items: [
              { title: 'Prêt-à-porter', description: 'Des pièces de saison.', priceHint: '' },
            ],
          },
        },
        {
          type: 'contact',
          content: { title: 'Nous contacter', intro: 'Écrivez-nous.', hours: '' },
        },
        { type: 'footer', content: { text: 'Des pièces choisies avec soin' } },
      ],
    },
  ],
};

const OK_RESPONSE = {
  text: JSON.stringify(MODEL_OUTPUT),
  candidates: [{ finishReason: 'STOP' }],
  usageMetadata: {
    promptTokenCount: 1200,
    candidatesTokenCount: 900,
    thoughtsTokenCount: 0,
    totalTokenCount: 2100,
  },
};

function fakeClient(impl: (params: GenerateContentParameters) => Promise<unknown>) {
  const calls: GenerateContentParameters[] = [];
  const client = {
    models: {
      generateContent: (params: GenerateContentParameters) => {
        calls.push(params);
        return impl(params);
      },
    },
  } as unknown as GeminiModelsClient;
  return { client, calls };
}

const generatorFor = (impl: () => Promise<unknown>) =>
  new GeminiGenerator(fakeClient(impl).client, 'gemini-test');

async function failure(promise: Promise<unknown>): Promise<GeneratorError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(GeneratorError);
  return error as GeneratorError;
}

describe('GeminiGenerator (T027)', () => {
  let logs: string[];

  beforeEach(() => {
    logs = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((message: unknown) => {
      logs.push(String(message));
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends the prompt, the derived schema, a timeout and a token cap', async () => {
    const { client, calls } = fakeClient(() => Promise.resolve(OK_RESPONSE));
    await new GeminiGenerator(client, 'gemini-test').generate(INPUT);

    expect(calls).toHaveLength(1);
    const [params] = calls;
    expect(params.model).toBe('gemini-test');
    expect(params.config).toMatchObject({
      systemInstruction: GEMINI_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseJsonSchema: geminiResponseSchema,
      httpOptions: { timeout: GEMINI_TIMEOUT_MS },
    });
    expect(params.config?.maxOutputTokens).toBeGreaterThan(0);
    // No deprecated sampling settings and no SDK retries (the service retries once).
    expect(params.config).not.toHaveProperty('temperature');
    expect(params.config?.httpOptions).not.toHaveProperty('retryOptions');

    // Data minimization: neither the email, the phone nor the street address reach Gemini.
    const prompt = JSON.stringify(params.contents);
    expect(prompt).toContain('Atelier Valois');
    expect(prompt).toContain('Lyon');
    expect(prompt).not.toMatch(/valois\.fr|04 72|République|69002/i);
  });

  it('completes the answer into a valid plan with the server-owned fields', async () => {
    const output = await generatorFor(() => Promise.resolve(OK_RESPONSE)).generate(INPUT);
    const plan = sitePlanSchema.parse(output);

    expect(plan).toMatchObject({
      version: PLAN_VERSION,
      businessName: 'Atelier Valois',
      tagline: MODEL_OUTPUT.tagline,
      palette: INPUT.palette,
      meta: {
        pack: 'ecommerce',
        style: 'editorial',
        usedLogo: false,
        source: 'gemini:gemini-test',
      },
    });
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0]).toMatchObject({ slug: 'accueil', title: 'Accueil' });
    const sections = plan.pages[0].sections;
    expect(sections.map((s) => s.id)).toEqual(['hero', 'about', 'services', 'contact', 'footer']);
    expect(sections.find((s) => s.type === 'contact')?.content).toEqual({
      title: 'Nous contacter',
      intro: 'Écrivez-nous.',
      hours: '',
      address: '12 rue de la République, 69002 Lyon',
      phone: '04 72 00 00 00',
      email: 'bonjour@valois.fr',
    });
    expect(sections.find((s) => s.type === 'hero')?.content).toMatchObject({
      image: '',
      subtitle: 'Prêt-à-porter et accessoires sélectionnés à Lyon – l’essentiel.',
    });
  });

  it('overwrites server-owned fields the model wrote anyway', async () => {
    const sneaky = structuredClone(MODEL_OUTPUT) as Record<string, unknown> & typeof MODEL_OUTPUT;
    Object.assign(sneaky, { businessName: 'Autre nom', palette: { primary: 'red' }, version: 9 });
    const page = sneaky.pages[0] as Record<string, unknown> & { sections: unknown[] };
    Object.assign(page, { slug: 'autre', title: 'Autre' });
    page.sections = page.sections.map((section) => ({ ...(section as object), id: 'same' }));
    Object.assign((page.sections[0] as { content: object }).content, {
      image: 'https://tracker.example/pixel.gif',
    });
    Object.assign((page.sections[3] as { content: object }).content, {
      phone: '01 23 45 67 89',
      email: 'invente@example.com',
    });

    const output = await generatorFor(() =>
      Promise.resolve({ ...OK_RESPONSE, text: JSON.stringify(sneaky) }),
    ).generate(INPUT);
    const plan = sitePlanSchema.parse(output);
    expect(plan.businessName).toBe('Atelier Valois');
    expect(plan.palette).toEqual(INPUT.palette);
    expect(plan.pages[0].slug).toBe('accueil');
    expect(new Set(plan.pages[0].sections.map((s) => s.id)).size).toBe(5);
    expect(JSON.stringify(plan)).not.toMatch(/tracker\.example|01 23 45|invente@/);
  });

  it('keeps the sector and variants the model chose (step 35)', async () => {
    const chosen = structuredClone(MODEL_OUTPUT) as Record<string, unknown> & typeof MODEL_OUTPUT;
    chosen.sector = 'fashion';
    chosen.pages[0].sections = chosen.pages[0].sections.map((section) => ({
      ...section,
      variant: { hero: 'centered', about: 'stacked', services: 'list' }[section.type],
    }));
    const output = await generatorFor(() =>
      Promise.resolve({ ...OK_RESPONSE, text: JSON.stringify(chosen) }),
    ).generate(INPUT);
    const plan = sitePlanSchema.parse(output);
    expect(plan.sector).toBe('fashion');
    expect(plan.theme).toBeUndefined();
    expect(plan.pages[0].sections.map((s) => s.variant)).toEqual([
      'centered',
      'stacked',
      'list',
      'split', // contact: none given → default
      'simple', // footer: none given → default
    ]);
  });

  it('keeps a valid reassurance strip, polished, and leaves out a broken one (step 38)', async () => {
    const strip = [
      { icon: 'heart', title: 'Fait main', text: "Chaque pièce sort de l'atelier" },
      { icon: 'chat', title: 'Sur mesure', text: 'Parlons de votre projet' },
      { icon: 'pin', title: 'Atelier local', text: 'À Valois' },
    ];
    const withStrip = { ...structuredClone(MODEL_OUTPUT), reassurance: strip };
    const plan = sitePlanSchema.parse(
      await generatorFor(() =>
        Promise.resolve({ ...OK_RESPONSE, text: JSON.stringify(withStrip) }),
      ).generate(INPUT),
    );
    expect(plan.reassurance).toHaveLength(3);
    expect(plan.reassurance?.[0].text).toBe('Chaque pièce sort de l’atelier');

    const broken = { ...structuredClone(MODEL_OUTPUT), reassurance: strip.slice(0, 2) };
    const fallback = sitePlanSchema.parse(
      await generatorFor(() =>
        Promise.resolve({ ...OK_RESPONSE, text: JSON.stringify(broken) }),
      ).generate(INPUT),
    );
    expect(fallback.reassurance).toBeUndefined();
  });

  it('keeps the valid FAQ questions, polished, and never takes legal details (step 38)', async () => {
    const faq = [
      { topic: 'Commandes', question: 'Comment commander ?', answer: "Depuis l'atelier." },
      { topic: 'Commandes', question: '', answer: 'Vide.' },
    ];
    const output = {
      ...structuredClone(MODEL_OUTPUT),
      faq,
      legal: { siret: '73282932000074', director: 'Inventé' },
    };
    const plan = sitePlanSchema.parse(
      await generatorFor(() =>
        Promise.resolve({ ...OK_RESPONSE, text: JSON.stringify(output) }),
      ).generate(INPUT),
    );
    expect(plan.faq).toEqual([
      { topic: 'Commandes', question: 'Comment commander ?', answer: 'Depuis l’atelier.' },
    ]);
    expect(plan.legal).toBeUndefined();
  });

  it('drafts a FAQ alone with its own instruction and schema (step 38)', async () => {
    const draft = {
      faq: [
        { topic: 'Prestations', question: "Qu'est-ce que vous proposez ?", answer: 'Du pain.' },
        { topic: 'Prestations', question: 42, answer: 'Cassé.' },
      ],
    };
    const { client, calls } = fakeClient(() =>
      Promise.resolve({ ...OK_RESPONSE, text: JSON.stringify(draft) }),
    );
    const result = await new GeminiGenerator(client, 'gemini-test').generateFaq(INPUT);
    expect(result).toEqual({
      faq: [
        { topic: 'Prestations', question: 'Qu’est-ce que vous proposez ?', answer: 'Du pain.' },
      ],
    });
    expect(calls[0].config?.systemInstruction).toBe(GEMINI_FAQ_INSTRUCTION);
    expect(calls[0].config?.responseJsonSchema).toBe(geminiFaqSchema);
    expect(calls[0].contents).toContain('foire aux questions');
  });

  it('falls back to general and the default variants, and never takes a theme (step 35)', async () => {
    const odd = structuredClone(MODEL_OUTPUT) as Record<string, unknown> & typeof MODEL_OUTPUT;
    Object.assign(odd, { sector: 'bakery', theme: 'beauty' });
    odd.pages[0].sections = odd.pages[0].sections.map((section) => ({
      ...section,
      variant: 'grid',
    }));
    const output = await generatorFor(() =>
      Promise.resolve({ ...OK_RESPONSE, text: JSON.stringify(odd) }),
    ).generate(INPUT);
    const plan = sitePlanSchema.parse(output);
    expect(plan.sector).toBe('general');
    expect(plan.theme).toBeUndefined();
    expect(plan.pages[0].sections.map((s) => s.variant)).toEqual([
      'centered',
      'split',
      'cards',
      'split',
      'simple',
    ]);
  });

  it('gives duplicate sections distinct ids', async () => {
    const twice = structuredClone(MODEL_OUTPUT);
    twice.pages[0].sections.push(structuredClone(twice.pages[0].sections[4]));
    const output = await generatorFor(() =>
      Promise.resolve({ ...OK_RESPONSE, text: JSON.stringify(twice) }),
    ).generate(INPUT);
    const ids = sitePlanSchema.parse(output).pages[0].sections.map((s) => s.id);
    expect(ids.slice(-2)).toEqual(['footer', 'footer-2']);
  });

  it('logs token usage and latency, never the prompt or the answer', async () => {
    await generatorFor(() => Promise.resolve(OK_RESPONSE)).generate(INPUT);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatch(
      /^gemini-test: \d+ ms, tokens in 1200, out 900, thinking 0, total 2100$/,
    );
    expect(logs.join(' ')).not.toMatch(/Valois|Lyon/);
  });

  it('returns non-JSON text as is, for the validation to reject', async () => {
    const generator = generatorFor(() => Promise.resolve({ ...OK_RESPONSE, text: 'pas du JSON' }));
    await expect(generator.generate(INPUT)).resolves.toBe('pas du JSON');
  });

  it('reports a blocked prompt (not retryable) and an early stop (retryable)', async () => {
    const blocked = await failure(
      generatorFor(() =>
        Promise.resolve({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' }, candidates: [] }),
      ).generate(INPUT),
    );
    expect(blocked.message).toBe('Gemini blocked the prompt (PROHIBITED_CONTENT)');
    expect(blocked.retryable).toBe(false);

    for (const reason of ['SAFETY', 'MAX_TOKENS', 'RECITATION']) {
      const stopped = await failure(
        generatorFor(() =>
          Promise.resolve({ ...OK_RESPONSE, candidates: [{ finishReason: reason }] }),
        ).generate(INPUT),
      );
      expect(stopped.message).toBe(`Gemini stopped early (${reason})`);
      expect(stopped.retryable).toBe(true);
    }

    const empty = await failure(
      generatorFor(() => Promise.resolve({ candidates: [{ finishReason: 'STOP' }] })).generate(
        INPUT,
      ),
    );
    expect(empty.message).toBe('Gemini returned no text');
  });

  it('maps SDK errors to a message without the key or the SDK text', async () => {
    const sdkError = Object.assign(
      new Error(`API key not valid. key=${FAKE_KEY} https://generativelanguage.googleapis.com`),
      { status: 400 },
    );
    const error = await failure(generatorFor(() => Promise.reject(sdkError)).generate(INPUT));
    expect(error.message).toBe('Gemini request failed (HTTP 400)');
    expect(error.retryable).toBe(false);
    expect(`${error.stack} ${JSON.stringify(error)}`).not.toContain(FAKE_KEY);
    expect(toSafeGeminiError(new Error(FAKE_KEY)).message).not.toContain(FAKE_KEY);
  });
});

describe('toSafeGeminiError', () => {
  /** An SDK `ApiError`: its message is the JSON error body. */
  const apiError = (status: number, code: string, message = `leak ${FAKE_KEY}`) =>
    Object.assign(new Error(JSON.stringify({ error: { code: status, message, status: code } })), {
      name: 'ApiError',
      status,
    });

  it('keeps the HTTP status and the API code, never the message', () => {
    const error = toSafeGeminiError(apiError(400, 'INVALID_ARGUMENT'));
    expect(error.message).toBe('Gemini request failed (HTTP 400 INVALID_ARGUMENT)');
    expect(error.message).not.toContain(FAKE_KEY);
    // A code that isn't an API enum value is dropped.
    expect(toSafeGeminiError(apiError(400, `bad ${FAKE_KEY}`)).message).toBe(
      'Gemini request failed (HTTP 400)',
    );
  });

  it('marks quota (429) and an empty prepaid balance (402) as not retryable', () => {
    const quota = toSafeGeminiError(apiError(429, 'RESOURCE_EXHAUSTED'));
    expect(quota.message).toBe('Gemini quota or rate limit exceeded (HTTP 429 RESOURCE_EXHAUSTED)');
    expect(quota.retryable).toBe(false);
    const balance = toSafeGeminiError(apiError(402, 'FAILED_PRECONDITION'));
    expect(balance.message).toBe('Gemini prepaid balance exhausted (HTTP 402 FAILED_PRECONDITION)');
    expect(balance.retryable).toBe(false);
  });

  it('lets server errors and timeouts be retried', () => {
    expect(toSafeGeminiError(apiError(503, 'UNAVAILABLE')).retryable).toBe(true);
    const abort = Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
    const timeout = toSafeGeminiError(abort, 30_000);
    expect(timeout.message).toBe('Gemini request timed out (no answer within 30000 ms)');
    expect(timeout.retryable).toBe(true);
    const network = toSafeGeminiError(new TypeError('fetch failed'));
    expect(network.message).toBe('Gemini request failed (no HTTP status)');
    expect(network.retryable).toBe(true);
  });
});

describe('createSiteGenerator', () => {
  const config = (env: Record<string, string>) =>
    ({ get: (key: string) => env[key] }) as unknown as ConfigService;

  afterEach(() => jest.restoreAllMocks());

  it('uses the stub without a key and Gemini with one, never logging the key', () => {
    const logs: unknown[] = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args);
    });

    expect(createSiteGenerator(config({ GEMINI_API_KEY: '  ' }))).toBeInstanceOf(StubGenerator);
    const gemini = createSiteGenerator(
      config({ GEMINI_API_KEY: FAKE_KEY, GEMINI_MODEL: 'gemini-test' }),
    );
    expect(gemini).toBeInstanceOf(GeminiGenerator);

    const logged = JSON.stringify(logs);
    expect(logs).toHaveLength(2);
    expect(logged).toContain('stub (GEMINI_API_KEY is not set)');
    expect(logged).toContain('gemini (model gemini-test)');
    expect(logged).not.toContain(FAKE_KEY);
    // The generator doesn't keep the key as one of its own fields either.
    expect(Object.values(gemini)).not.toContain(FAKE_KEY);
  });

  it('defaults to the model of decision gemini-model', () => {
    const logs: unknown[] = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args);
    });
    createSiteGenerator(config({ GEMINI_API_KEY: FAKE_KEY }));
    expect(DEFAULT_GEMINI_MODEL).toBe('gemini-3.5-flash-lite');
    expect(JSON.stringify(logs)).toContain(`gemini (model ${DEFAULT_GEMINI_MODEL})`);
  });
});
