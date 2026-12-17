import { renderEmail } from './email-layout';
import { BrevoTransport, EmailSendError, type EmailMessage } from './email.transport';
import { passwordResetEmail } from './shop-email-templates';

// Step 28, part C: Brevo's request without the network, and the layout's escaping.

const MESSAGE: EmailMessage = {
  id: '5d0f3b4e-0000-4000-8000-000000000001',
  from: { email: 'commandes@siteforge.fr', name: 'Épicerie Lumière' },
  to: { email: 'camille@example.fr', name: 'Camille Durand' },
  replyTo: 'bonjour@epicerie-lumiere.fr',
  subject: 'Votre commande CMD-AAAA2222',
  text: 'Bonjour',
  html: '<p>Bonjour</p>',
  tag: 'order-confirmation',
};

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe('BrevoTransport', () => {
  it('posts the documented body with the api-key header and returns the message id', async () => {
    const { fn, calls } = fakeFetch(201, { messageId: '<abc@smtp-relay.mailin.fr>' });
    const id = await new BrevoTransport('xkeysib-test', fn).send(MESSAGE);
    expect(id).toBe('<abc@smtp-relay.mailin.fr>');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers).toMatchObject({ 'api-key': 'xkeysib-test' });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      sender: { email: 'commandes@siteforge.fr', name: 'Épicerie Lumière' },
      to: [{ email: 'camille@example.fr', name: 'Camille Durand' }],
      replyTo: { email: 'bonjour@epicerie-lumiere.fr' },
      subject: 'Votre commande CMD-AAAA2222',
      htmlContent: '<p>Bonjour</p>',
      textContent: 'Bonjour',
      tags: ['order-confirmation'],
      headers: { 'X-Siteforge-Email': MESSAGE.id },
    });
  });

  it('clips names to 70 characters and leaves out an empty reply-to', async () => {
    const { fn, calls } = fakeFetch(201, { messageId: 'x' });
    await new BrevoTransport('k', fn).send({
      ...MESSAGE,
      from: { email: MESSAGE.from.email, name: 'B'.repeat(90) },
      to: { email: 'a@example.fr' },
      replyTo: null,
    });
    const body = JSON.parse(calls[0].init.body as string) as Record<string, unknown>;
    expect((body.sender as { name: string }).name).toHaveLength(70);
    expect(body.to).toEqual([{ email: 'a@example.fr' }]);
    expect(body).not.toHaveProperty('replyTo');
  });

  it.each([
    [400, true],
    [401, true],
    [429, false],
    [500, false],
    [503, false],
  ])('HTTP %i → EmailSendError, permanent: %s', async (status, permanent) => {
    const { fn } = fakeFetch(status, { code: 'invalid_parameter', message: 'email is not valid' });
    const error = await new BrevoTransport('k', fn).send(MESSAGE).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailSendError);
    expect((error as EmailSendError).permanent).toBe(permanent);
    expect((error as Error).message).toContain(String(status));
    // Never the key.
    expect((error as Error).message).not.toContain('api-key');
  });

  it('treats a network error as worth retrying', async () => {
    const fn = (() => Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch;
    const error = await new BrevoTransport('k', fn).send(MESSAGE).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmailSendError);
    expect((error as EmailSendError).permanent).toBe(false);
  });
});

describe('renderEmail', () => {
  it('escapes every text and keeps the same words in text and HTML', () => {
    const email = renderEmail('Sujet <b>', [
      { kind: 'p', text: 'Bonjour <script>alert(1)</script> & "vous"' },
      { kind: 'rows', rows: [{ label: 'Pain <x>', value: '2,00 €', strong: true }] },
    ]);
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;vous&quot;');
    expect(email.html).toContain('<title>Sujet &lt;b&gt;</title>');
    expect(email.text).toContain('Bonjour <script>alert(1)</script> & "vous"');
    expect(email.text).toContain('Pain <x> : 2,00 €');
  });

  it('drops a button whose link is not http(s)', () => {
    const email = renderEmail('S', [
      { kind: 'button', label: 'Ouvrir', url: 'javascript:alert(1)' },
      { kind: 'button', label: 'Site', url: 'https://boutique.siteforge.fr/' },
    ]);
    expect(email.html).not.toContain('javascript:');
    expect(email.text).not.toContain('javascript:');
    expect(email.html).toContain('href="https://boutique.siteforge.fr/"');
    expect(email.text).toContain('Site :\nhttps://boutique.siteforge.fr/');
  });

  it('writes the reset e-mail in French with the link and its validity', () => {
    const email = passwordResetEmail(
      { name: 'Épicerie Lumière', url: 'https://epicerie.siteforge.fr' },
      'Camille',
      'https://epicerie.siteforge.fr/mot-de-passe?jeton=abc',
      60,
    );
    expect(email.subject).toBe('Nouveau mot de passe pour votre compte Épicerie Lumière');
    expect(email.text).toContain('valable 60 minutes');
    expect(email.text).toContain('https://epicerie.siteforge.fr/mot-de-passe?jeton=abc');
  });
});
