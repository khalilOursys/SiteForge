import { BadRequestException } from '@nestjs/common';

/** The part of a Zod schema this helper uses (the backend doesn't depend on `zod` directly). */
interface SafeParser<T> {
  safeParse(
    input: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
}

/**
 * Parses a request body with a shared Zod schema. The routes type their body `unknown`, so the
 * global `ValidationPipe` leaves it alone. Invalid → 400 with Nest's usual shape and the schema's
 * French messages (`message: string[]`, duplicates removed, in field order).
 */
export function parseBody<T>(schema: SafeParser<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {});
  if (parsed.success) return parsed.data;
  throw new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: [...new Set(parsed.error.issues.map((issue) => issue.message))],
  });
}
