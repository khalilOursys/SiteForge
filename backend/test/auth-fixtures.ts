import { TERMS_VERSION } from '@siteforge/shared';

/** What the sign-up form adds to every `POST /api/auth/register` since step 18 (T026). */
export const TERMS = { acceptTerms: true, termsVersion: TERMS_VERSION } as const;
