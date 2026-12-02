import { Body, Controller, Param, Post } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { RateLimit } from '../rate-limit/rate-limit';
import { ContactService, type ContactReceipt } from './contact.service';

/** Public routes of generated sites, called by their visitors (no session). */
@Controller('public/sites')
export class ContactController {
  constructor(private readonly contact: ContactService) {}

  /**
   * `POST /api/public/sites/:id/contact`: a visitor's message (name, email, message), validated by
   * the shared `contactMessageSchema`. 201 `{ status: 'received' }`, 400 with French messages,
   * 404 unknown site, 429 over the `contact` rate limit.
   */
  @Public()
  @RateLimit('contact')
  @Post(':id/contact')
  send(@Param('id') id: string, @Body() body: unknown): Promise<ContactReceipt> {
    return this.contact.receive(id, body);
  }
}
