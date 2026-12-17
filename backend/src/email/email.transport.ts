import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';

/** One e-mail as a transport sends it. */
export interface EmailMessage {
  /** The outbox row's id: the file name in dev, a custom header for Brevo. */
  id: string;
  from: { email: string; name: string };
  to: { email: string; name?: string | null };
  replyTo?: string | null;
  subject: string;
  text: string;
  html: string;
  /** Brevo tag (the e-mail's kind), for its logs. */
  tag: string;
}

/** A send that failed. `permanent`: trying again would fail the same way (bad address, bad key). */
export class EmailSendError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
  ) {
    super(message);
  }
}

/** How the platform sends an e-mail. Returns the provider's message id. Throws `EmailSendError`. */
export interface EmailTransport {
  readonly name: string;
  send(message: EmailMessage): Promise<string>;
}

export const EMAIL_TRANSPORT = Symbol('EMAIL_TRANSPORT');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
/** Brevo limits sender and recipient names to 70 characters. */
const NAME_MAX = 70;

const clip = (name: string) => (name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name);

/**
 * Brevo's transactional API (decision `email-provider`; `POST /v3/smtp/email`, header `api-key`,
 * 201 with `{ messageId }`). Read on developers.brevo.com on 2026-12-17. Brevo documents no
 * idempotency key, so the outbox's lease is what keeps one row from being sent twice.
 */
export class BrevoTransport implements EmailTransport {
  readonly name = 'brevo';

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage): Promise<string> {
    let response: Response;
    try {
      response = await this.fetchFn(BREVO_URL, {
        method: 'POST',
        headers: {
          'api-key': this.apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { email: message.from.email, name: clip(message.from.name) },
          to: [
            message.to.name
              ? { email: message.to.email, name: clip(message.to.name) }
              : { email: message.to.email },
          ],
          ...(message.replyTo ? { replyTo: { email: message.replyTo } } : {}),
          subject: message.subject,
          htmlContent: message.html,
          textContent: message.text,
          tags: [message.tag],
          headers: { 'X-Siteforge-Email': message.id },
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      // Network error or timeout: Brevo may or may not have taken it; tried again later.
      throw new EmailSendError(`Brevo unreachable: ${String(error)}`, false);
    }
    const body = (await response.json().catch(() => ({}))) as {
      messageId?: string;
      code?: string;
      message?: string;
    };
    if (response.ok) return body.messageId ?? '';
    const detail = `Brevo ${response.status} ${body.code ?? ''} ${body.message ?? ''}`.trim();
    // 429 and 5xx pass; any other 4xx (invalid address, bad key, no credits) needs a person.
    const transient = response.status === 429 || response.status >= 500;
    throw new EmailSendError(detail, !transient);
  }
}

/**
 * Without a Brevo key (dev, decision `email-sender`): each e-mail is written to
 * `DATA_DIR/emails/<date>-<id>.{txt,html}` and logged, nothing leaves the machine.
 */
export class FileTransport implements EmailTransport {
  readonly name = 'file';
  private readonly logger = new Logger('EmailFileTransport');

  constructor(private readonly dir: string) {}

  async send(message: EmailMessage): Promise<string> {
    await mkdir(this.dir, { recursive: true });
    const base = join(this.dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${message.id}`);
    const header = [
      `From: ${message.from.name} <${message.from.email}>`,
      `To: ${message.to.name ? `${message.to.name} ` : ''}<${message.to.email}>`,
      ...(message.replyTo ? [`Reply-To: ${message.replyTo}`] : []),
      `Subject: ${message.subject}`,
      '',
    ].join('\n');
    await writeFile(`${base}.txt`, `${header}\n${message.text}`, 'utf8');
    await writeFile(`${base}.html`, message.html, 'utf8');
    this.logger.log(`E-mail « ${message.subject} » written to ${base}.txt (not sent)`);
    return `file:${message.id}`;
  }
}

/** Jest (`NODE_ENV=test`): nothing written, nothing sent. Tests that check e-mails replace it. */
export class NullTransport implements EmailTransport {
  readonly name = 'null';
  send(message: EmailMessage): Promise<string> {
    return Promise.resolve(`null:${message.id}`);
  }
}
