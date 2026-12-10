import type { DesignGenerator, DesignInput } from '../design-generator.types';
import { stubDesign } from './stub-designs';

/**
 * The designs written without Gemini (no `GEMINI_API_KEY`, or `SITE_GENERATOR=stub`): one of the
 * hand-written combinations of `stub-designs.ts`, picked from the business name and the number of
 * designs the site already has. Deterministic, instant, and never wrong, so the retry never runs.
 */
export class StubDesignGenerator implements DesignGenerator {
  readonly name = 'stub' as const;
  readonly model = 'stub';

  generate(input: DesignInput): Promise<unknown> {
    const { html, css } = stubDesign(input.businessName, input.previousDesigns);
    return Promise.resolve({ html, css });
  }
}
