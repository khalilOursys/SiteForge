import {
  EmailSendError,
  type EmailMessage,
  type EmailTransport,
} from '../src/email/email.transport';

/**
 * The platform's e-mails without a provider (step 28, part C): what would have been sent, kept in
 * memory, in place of Brevo (`overrideProvider(EMAIL_TRANSPORT)`). `failNext` scripts failures.
 */
export class FakeEmailTransport implements EmailTransport {
  readonly name = 'fake';
  sent: EmailMessage[] = [];
  /** The next sends fail: `'transient'` (retried) or `'permanent'` (given up at once). */
  failNext: ('transient' | 'permanent')[] = [];

  send(message: EmailMessage): Promise<string> {
    const failure = this.failNext.shift();
    if (failure) {
      return Promise.reject(new EmailSendError(`scripted ${failure}`, failure === 'permanent'));
    }
    this.sent.push(message);
    return Promise.resolve(`<fake-${message.id}@brevo.test>`);
  }

  /** The messages sent to `email`. */
  to(email: string): EmailMessage[] {
    return this.sent.filter((message) => message.to.email === email);
  }
}
