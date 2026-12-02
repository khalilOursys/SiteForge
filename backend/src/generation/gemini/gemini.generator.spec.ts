import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { PLAN_VERSION } from '@siteforge/shared';
import { createSiteGenerator } from '../generation.provider';
import type { GenerationInput } from '../generation.types';
import { StubGenerator } from '../stub/stub.generator';
import {
  GeminiGenerator,
  GeneratorError,
  toSafeGeminiError,
  type GeminiModelsClient,
} from './gemini.generator';

const FAKE_KEY = 'AIzaSy-test-key-that-must-never-leak';

const INPUT: GenerationInput = {
  businessName: 'Atelier Valois',
  activity: 'Boutique de vêtements',
  description: 'Prêt-à-porter et accessoires choisis avec soin à Lyon.',
  pack: 'ecommerce',
  style: 'editorial',
  palette: { primary: '#1e293b', secondary: '#09090b', accent: '#9f1239' },
  hasLogo: false,
  contact: { email: 'bonjour@valois.fr', phone: '', address: '', city: 'Lyon', postalCode: '' },
};

function fakeClient(impl: () => Promise<unknown>): GeminiModelsClient {
  return { models: { generateContent: impl } } as unknown as GeminiModelsClient;
}

describe('GeminiGenerator (T008)', () => {
  it('maps SDK errors to a message without the key or the SDK text', async () => {
    const sdkError = Object.assign(
      new Error(`API key not valid. key=${FAKE_KEY} https://generativelanguage.googleapis.com`),
      { status: 400 },
    );
    const generator = new GeminiGenerator(
      fakeClient(() => Promise.reject(sdkError)),
      'gemini-test',
    );
    const error = await generator.generate(INPUT).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GeneratorError);
    expect((error as Error).message).toBe('Gemini request failed (HTTP 400)');
    expect(`${(error as Error).stack} ${JSON.stringify(error)}`).not.toContain(FAKE_KEY);
    expect(toSafeGeminiError(new Error(FAKE_KEY)).message).not.toContain(FAKE_KEY);
  });

  it('adds version, palette and meta to a JSON answer', async () => {
    const generator = new GeminiGenerator(
      fakeClient(() =>
        Promise.resolve({
          text: JSON.stringify({ businessName: 'Atelier Valois', palette: 'ignored', pages: [] }),
        }),
      ),
      'gemini-test',
    );
    const output = await generator.generate(INPUT);
    expect(output).toMatchObject({
      version: PLAN_VERSION,
      businessName: 'Atelier Valois',
      palette: INPUT.palette,
      meta: {
        pack: 'ecommerce',
        style: 'editorial',
        usedLogo: false,
        source: 'gemini:gemini-test',
      },
    });
  });

  it('returns non-JSON text as is, for the validation to reject', async () => {
    const generator = new GeminiGenerator(
      fakeClient(() => Promise.resolve({ text: 'pas du JSON' })),
      'gemini-test',
    );
    await expect(generator.generate(INPUT)).resolves.toBe('pas du JSON');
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
});
