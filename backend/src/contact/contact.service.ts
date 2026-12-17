import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { contactMessageSchema } from '@siteforge/shared';
import { SiteEmailsService } from '../email/site-emails.service';
import { PrismaService } from '../prisma/prisma.service';
import { isPubliclyReachable, reachableSelect } from '../publishing/published-snapshot';
import { SITE_NOT_FOUND_MESSAGE } from '../sites/sites.service';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ContactReceipt {
  status: 'received';
}

/**
 * Visitors' messages from a generated site's contact form (decision `contact-form-action`):
 * saved for the site owner. Email notifications come in step 28.
 */
@Injectable()
export class ContactService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: SiteEmailsService,
  ) {}

  /**
   * Validates the message with the shared `contactMessageSchema` (400 with its French messages)
   * and saves it. 404 when the site doesn't exist or isn't published (step 13), unless
   * `viewerClientId` owns it (the builder's preview of a draft). A filled honeypot (`website`) gets
   * the same answer but nothing is saved, so a bot can't tell.
   */
  async receive(
    siteId: string,
    body: unknown,
    viewerClientId: string | null,
  ): Promise<ContactReceipt> {
    if (!UUID_PATTERN.test(siteId)) throw new NotFoundException(SITE_NOT_FOUND_MESSAGE);

    const parsed = contactMessageSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: [...new Set(parsed.error.issues.map((issue) => issue.message))],
      });
    }

    const site = await this.prisma.site.findFirst({
      where: { id: siteId, deletedAt: null },
      select: { id: true, ...reachableSelect },
    });
    if (!site || !isPubliclyReachable(site, viewerClientId)) {
      throw new NotFoundException(SITE_NOT_FOUND_MESSAGE);
    }

    const { name, email, message, website } = parsed.data;
    if (website?.trim()) return { status: 'received' };

    const saved = await this.prisma.contactMessage.create({
      data: {
        siteId,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        message: message.trim(),
      },
      select: { id: true },
    });
    // Step 28: the owner is told by e-mail (never throws; the message is saved either way).
    await this.emails.contactMessage(saved.id);
    return { status: 'received' };
  }
}
