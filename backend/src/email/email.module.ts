import { resolve } from 'node:path';
import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SitesModule } from '../sites/sites.module';
import { EmailOutboxService } from './email-outbox.service';
import {
  BrevoTransport,
  EMAIL_TRANSPORT,
  FileTransport,
  NullTransport,
  type EmailTransport,
} from './email.transport';
import { SiteEmailsService } from './site-emails.service';

/**
 * Picks the transport once at boot (decisions `email-provider`, `email-sender`): Brevo when
 * `BREVO_API_KEY` and `EMAIL_FROM` are set; otherwise files under `DATA_DIR/emails/` (dev); nothing
 * under Jest. The log line names the transport, never the key.
 */
export function emailTransportOf(config: ConfigService): EmailTransport {
  const logger = new Logger('EmailModule');
  if (process.env.NODE_ENV === 'test') return new NullTransport();
  const key = config.get<string>('BREVO_API_KEY')?.trim();
  const from = config.get<string>('EMAIL_FROM')?.trim();
  if (key && from) {
    logger.log(`E-mails sent through Brevo from ${from}`);
    return new BrevoTransport(key);
  }
  const dir = resolve(config.get<string>('DATA_DIR') || './data', 'emails');
  if (key) logger.warn('BREVO_API_KEY is set but EMAIL_FROM is not: e-mails are written to files');
  if (process.env.NODE_ENV === 'production') {
    logger.warn(`No e-mail provider: e-mails are written to ${dir} and NOT sent`);
  } else {
    logger.log(`No e-mail provider: e-mails are written to ${dir}`);
  }
  return new FileTransport(dir);
}

/** The platform's e-mails (step 28, T058): the outbox and what each event sends. */
@Module({
  imports: [SitesModule],
  providers: [
    { provide: EMAIL_TRANSPORT, inject: [ConfigService], useFactory: emailTransportOf },
    EmailOutboxService,
    SiteEmailsService,
  ],
  exports: [SiteEmailsService, EmailOutboxService],
})
export class EmailModule {}
