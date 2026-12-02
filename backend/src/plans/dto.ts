import { IsObject } from 'class-validator';
import { INVALID_SECTION_MESSAGE } from './plan.service';

/** `PATCH /api/sites/:id/sections/:sectionId`. The content itself is checked with Zod. */
export class UpdateSectionDto {
  @IsObject({ message: INVALID_SECTION_MESSAGE })
  content: Record<string, unknown>;
}
