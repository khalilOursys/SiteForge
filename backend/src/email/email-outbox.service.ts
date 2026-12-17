import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { RenderedEmail } from './email-layout';
import { EMAIL_TRANSPORT, EmailSendError, type EmailTransport } from './email.transport';

/** The sender's address in dev when `EMAIL_FROM` is unset (decision `email-sender`). */
export const DEFAULT_EMAIL_FROM = 'commandes@siteforge.local';

/** Tries in all; then the row stays `failed` with its last error. */
export const EMAIL_MAX_ATTEMPTS = 6;
/** The wait before the 2nd, 3rd… try: 1 min, 5 min, 15 min, 1 h, 3 h (about 4 h 20 in all). */
export const EMAIL_RETRY_DELAYS_MS = [1, 5, 15, 60, 180].map((minutes) => minutes * 60_000);
/** A try under way holds its row this long, so the cron and an immediate send never both send it. */
const LEASE_MS = 2 * 60_000;
/** Sent and failed rows are deleted after this (their bodies are wiped once sent already). */
export const EMAIL_RETENTION_DAYS = 90;

export interface OutgoingEmailInput {
  siteId: string;
  kind: string;
  /** One message per key, ever: replays and double clicks send nothing more. */
  dedupeKey: string;
  to: { email: string; name?: string | null };
  /** The shop's or site's name. */
  fromName: string;
  replyTo?: string | null;
  email: RenderedEmail;
}

/**
 * The platform's e-mails go through the `email_sortant` table (step 28, T058): `enqueue()` writes
 * the row and sends it right after, in the background; a failed send is tried again by the
 * one-minute cron with a back-off. Nothing here ever throws into an order, a webhook or a sign-up.
 * Logs carry the row id and kind, never an address or a body.
 */
@Injectable()
export class EmailOutboxService implements OnModuleDestroy {
  private readonly logger = new Logger(EmailOutboxService.name);
  readonly fromEmail: string;
  /** Sends started by `enqueue()`, awaited at shutdown and by the tests (`drain()`). */
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMAIL_TRANSPORT) private readonly transport: EmailTransport,
    config: ConfigService,
  ) {
    this.fromEmail = config.get<string>('EMAIL_FROM')?.trim() || DEFAULT_EMAIL_FROM;
  }

  /** Saves the e-mail and starts sending it. Null when its key was already used (or on an error). */
  async enqueue(input: OutgoingEmailInput): Promise<string | null> {
    let id: string;
    try {
      const row = await this.prisma.outgoingEmail.create({
        data: {
          siteId: input.siteId,
          kind: input.kind,
          dedupeKey: input.dedupeKey,
          toEmail: input.to.email,
          toName: input.to.name ?? null,
          fromName: input.fromName,
          replyTo: input.replyTo ?? null,
          subject: input.email.subject,
          textBody: input.email.text,
          htmlBody: input.email.html,
          // This process's clock, the one `deliver()` compares with.
          nextAttemptAt: new Date(),
        },
        select: { id: true },
      });
      id = row.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return null;
      }
      this.logger.error(`E-mail ${input.kind} not queued: ${errorName(error)}`);
      return null;
    }
    this.track(this.deliver(id));
    return id;
  }

  /** Every minute: the pending e-mails whose next try is due (20 at a time). */
  @Cron(CronExpression.EVERY_MINUTE)
  async deliverDue(now = new Date(), limit = 20): Promise<number> {
    const due = await this.prisma.outgoingEmail.findMany({
      where: { status: 'pending', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    let sent = 0;
    for (const { id } of due) if (await this.deliver(id, now)) sent++;
    return sent;
  }

  /** Every day: rows older than `EMAIL_RETENTION_DAYS` are deleted (sent, failed or abandoned). */
  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purgeOld(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - EMAIL_RETENTION_DAYS * 24 * 3_600_000);
    const { count } = await this.prisma.outgoingEmail.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    if (count > 0) this.logger.log(`Old e-mails deleted: ${count}`);
    return count;
  }

  /** Waits for the sends `enqueue()` started (tests, shutdown). */
  async drain(): Promise<void> {
    while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight]);
  }

  async onModuleDestroy(): Promise<void> {
    await this.drain();
  }

  /** One try, if the row is due and nobody else holds it. Returns whether it was sent. */
  private async deliver(id: string, now = new Date()): Promise<boolean> {
    try {
      const { count } = await this.prisma.outgoingEmail.updateMany({
        where: { id, status: 'pending', nextAttemptAt: { lte: now } },
        data: { nextAttemptAt: new Date(now.getTime() + LEASE_MS), attempts: { increment: 1 } },
      });
      if (count === 0) return false;
      const row = await this.prisma.outgoingEmail.findUniqueOrThrow({ where: { id } });
      try {
        const providerId = await this.transport.send({
          id: row.id,
          from: { email: this.fromEmail, name: row.fromName },
          to: { email: row.toEmail, name: row.toName },
          replyTo: row.replyTo,
          subject: row.subject,
          text: row.textBody,
          html: row.htmlBody,
          tag: row.kind,
        });
        await this.prisma.outgoingEmail.update({
          where: { id },
          data: {
            status: 'sent',
            sentAt: new Date(),
            providerId,
            lastError: null,
            // Data minimisation: what was sent isn't kept (a reset link must not stay readable).
            textBody: '',
            htmlBody: '',
          },
        });
        return true;
      } catch (error) {
        const permanent = error instanceof EmailSendError && error.permanent;
        const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
        const giveUp = permanent || row.attempts >= EMAIL_MAX_ATTEMPTS;
        await this.prisma.outgoingEmail.update({
          where: { id },
          data: giveUp
            ? { status: 'failed', lastError: message }
            : {
                lastError: message,
                nextAttemptAt: new Date(
                  Date.now() +
                    EMAIL_RETRY_DELAYS_MS[
                      Math.min(row.attempts - 1, EMAIL_RETRY_DELAYS_MS.length - 1)
                    ],
                ),
              },
        });
        const log = `E-mail ${row.id} (${row.kind}) try ${row.attempts} via ${this.transport.name} failed${giveUp ? ', given up' : ', will retry'}: ${message}`;
        if (giveUp) this.logger.error(log);
        else this.logger.warn(log);
        return false;
      }
    } catch (error) {
      // The database itself: the row stays pending and the cron takes it again after the lease.
      this.logger.error(`E-mail ${id} not handled: ${errorName(error)}`);
      return false;
    }
  }

  private track(promise: Promise<unknown>): void {
    const tracked = promise.then(
      () => undefined,
      () => undefined,
    );
    this.inFlight.add(tracked);
    void tracked.finally(() => this.inFlight.delete(tracked));
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.constructor.name : typeof error;
}
