import { Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';
import { DEFAULT_GEMINI_MODEL, GeminiGenerator } from './gemini/gemini.generator';
import { SITE_GENERATOR, type SiteGenerator } from './generation.types';
import { StubGenerator } from './stub/stub.generator';

/**
 * Picks the generator once, at boot: Gemini when `GEMINI_API_KEY` is set, otherwise the stub.
 * `SITE_GENERATOR=stub` forces the stub even with a key (the Playwright checks of step 18 use it,
 * so they never spend Gemini quota). Logs which one, and the model, but never the key nor any
 * config object.
 */
export function createSiteGenerator(config: ConfigService): SiteGenerator {
  const logger = new Logger('GenerationModule');
  if (config.get<string>('SITE_GENERATOR')?.trim() === 'stub') {
    logger.log('Site generator: stub (SITE_GENERATOR=stub)');
    return new StubGenerator();
  }
  const apiKey = config.get<string>('GEMINI_API_KEY')?.trim();
  if (!apiKey) {
    logger.log('Site generator: stub (GEMINI_API_KEY is not set)');
    return new StubGenerator();
  }
  const model = config.get<string>('GEMINI_MODEL')?.trim() || DEFAULT_GEMINI_MODEL;
  logger.log(`Site generator: gemini (model ${model})`);
  return new GeminiGenerator(new GoogleGenAI({ apiKey }), model);
}

export const siteGeneratorProvider: Provider = {
  provide: SITE_GENERATOR,
  inject: [ConfigService],
  useFactory: createSiteGenerator,
};
