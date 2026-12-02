import { Body, Controller, Param, Post } from '@nestjs/common';
import type { AuthClient } from '../auth/auth.types';
import { OptionalSession, Public, ViewerClient } from '../auth/decorators';
import { RateLimit } from '../rate-limit/rate-limit';
import { ContactService, type ContactReceipt } from './contact.service';

/** Public routes of generated sites, called by their visitors (no session). */
@Controller('public/sites')
export class ContactController {
  constructor(private readonly contact: ContactService) {}

  /**
   * `POST /api/public/sites/:id/contact`: a visitor's message (name, email, message), validated by
   * the shared `contactMessageSchema`. 201 `{ status: 'received' }`, 400 with French messages,
   * 404 unknown or unpublished site (its owner, logged in, still reaches a draft from the builder's
   * preview; step 13), 429 over the `contact` rate limit.
   */
  @Public()
  @OptionalSession()
  @RateLimit('contact')
  @Post(':id/contact')
  send(
    @Param('id') id: string,
    @Body() body: unknown,
    @ViewerClient() viewer: AuthClient | null,
  ): Promise<ContactReceipt> {
    return this.contact.receive(id, body, viewer?.id ?? null);
  }
}
