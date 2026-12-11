import { Logger, type Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';
import { DESIGN_GENERATOR, type DesignGenerator } from './design-generator.types';
import {
  DEFAULT_GEMINI_DESIGN_MODEL,
  GeminiDesignGenerator,
} from './gemini/gemini-design.generator';
import { StubDesignGenerator } from './stub/stub-design.generator';

/**
 * Picks the design generator once, at boot (decision `design-model`): Gemini with
 * `GEMINI_DESIGN_MODEL` (default `gemini-4-hydrogen`) when `GEMINI_API_KEY` is set, the stub
 * otherwise or with `SITE_GENERATOR=stub` (the e2e checks). Logs which one, never the key.
 */
export function createDesignGenerator(config: ConfigService): DesignGenerator {
  const logger = new Logger('DesignsModule');
  if (config.get<string>('SITE_GENERATOR')?.trim() === 'stub') {
    logger.log('Design generator: stub (SITE_GENERATOR=stub)');
    return new StubDesignGenerator();
  }
  const apiKey = config.get<string>('GEMINI_API_KEY')?.trim();
  if (!apiKey) {
    logger.log('Design generator: stub (GEMINI_API_KEY is not set)');
    return new StubDesignGenerator();
  }
  const model = config.get<string>('GEMINI_DESIGN_MODEL')?.trim() || DEFAULT_GEMINI_DESIGN_MODEL;
  logger.log(`Design generator: gemini (model ${model})`);
  return new GeminiDesignGenerator(new GoogleGenAI({ apiKey }), model);
}

export const designGeneratorProvider: Provider = {
  provide: DESIGN_GENERATOR,
  inject: [ConfigService],
  useFactory: createDesignGenerator,
};
