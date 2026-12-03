import { useId, useState, type FormEvent } from 'react';
import { CONTACT_LIMITS, contactMessageSchema, type ContactMessageInput } from '@siteforge/shared';
import { Clock, Mail, MapPin, Phone, type LucideIcon } from 'lucide-react';
import { MotionBlock } from '../MotionBlock';
import type { SectionProps } from './types';

interface ContactSectionProps extends SectionProps<'contact'> {
  /**
   * Sends a visitor's message (decision `contact-form-action`: saved for the owner). Rejects with
   * an `Error` whose message is shown to the visitor. Left out, the form is a preview: it checks
   * the fields but sends nothing.
   */
  onSend?: (message: ContactMessageInput) => Promise<void>;
}

type FormStatus =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'sent' }
  | { kind: 'preview' }
  | { kind: 'error'; messages: string[] };

const SEND_FAILED = 'L’envoi a échoué. Réessayez dans un instant.';

/**
 * Contact details and the message form (step 35 variants): `split` puts them side by side;
 * `stacked` shows the details as a row of tiles above a centered form.
 */
export function ContactSection({
  content,
  palette,
  anchorId,
  variant,
  onSend,
}: ContactSectionProps) {
  const { secondary } = palette;
  const uid = useId();
  const ids = {
    name: `${uid}-name`,
    email: `${uid}-email`,
    message: `${uid}-message`,
    website: `${uid}-website`,
    status: `${uid}-status`,
  };
  const [status, setStatus] = useState<FormStatus>({ kind: 'idle' });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const parsed = contactMessageSchema.safeParse({
      name: String(data.get('name') ?? ''),
      email: String(data.get('email') ?? '').trim(),
      message: String(data.get('message') ?? ''),
      website: String(data.get('website') ?? ''),
    });
    if (!parsed.success) {
      setStatus({ kind: 'error', messages: parsed.error.issues.map((issue) => issue.message) });
      return;
    }
    if (!onSend) {
      setStatus({ kind: 'preview' });
      return;
    }
    setStatus({ kind: 'sending' });
    try {
      await onSend(parsed.data);
      form.reset();
      setStatus({ kind: 'sent' });
    } catch (error) {
      setStatus({
        kind: 'error',
        messages: [error instanceof Error && error.message ? error.message : SEND_FAILED],
      });
    }
  };

  const sending = status.kind === 'sending';
  const telHref = content.phone ? `tel:${content.phone.replace(/[^\d+]/g, '')}` : '';
  const details: { key: string; icon: LucideIcon; label: string; value: string; href?: string }[] =
    [
      { key: 'address', icon: MapPin, label: 'Adresse', value: content.address },
      { key: 'phone', icon: Phone, label: 'Téléphone', value: content.phone, href: telHref },
      {
        key: 'email',
        icon: Mail,
        label: 'E-mail',
        value: content.email,
        href: `mailto:${content.email}`,
      },
      { key: 'hours', icon: Clock, label: 'Horaires', value: content.hours },
    ].filter((detail) => detail.value?.trim());
  const stacked = variant === 'stacked';

  const detailList = details.length > 0 && (
    <ul
      className={
        stacked
          ? `grid grid-cols-1 gap-4 ${details.length > 1 ? '@2xl:grid-cols-2' : ''} ${details.length > 2 ? '@4xl:grid-cols-4' : ''}`
          : 'space-y-5'
      }
    >
      {details.map(({ key, icon: Icon, label, value, href }) => (
        <li key={key} className={`flex gap-4 break-words ${stacked ? 'site-card p-5' : ''}`}>
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center"
            style={{
              color: secondary,
              borderRadius: 'var(--site-radius-button)',
              backgroundColor: 'var(--site-card)',
              border: '1px solid var(--site-border)',
            }}
            aria-hidden="true"
          >
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold" style={{ color: secondary }}>
              {label}
            </div>
            {href ? (
              <a
                href={href}
                className={`site-muted inline-flex min-h-11 items-center underline-offset-4 hover:underline ${key === 'phone' ? 'tabular-nums' : ''}`}
              >
                {value}
              </a>
            ) : (
              <p className="site-muted whitespace-pre-line">{value}</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );

  const form = (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-describedby={ids.status}
      className="site-card space-y-4 p-6 @3xl:p-8"
    >
      <h3 className="text-xl" style={{ color: secondary }}>
        Envoyer un message
      </h3>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.name} className="text-sm font-semibold">
          Votre nom
        </label>
        <input
          id={ids.name}
          name="name"
          required
          autoComplete="name"
          maxLength={CONTACT_LIMITS.nameMax}
          className="site-input"
          placeholder="Camille Martin"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.email} className="text-sm font-semibold">
          Votre e-mail
        </label>
        <input
          id={ids.email}
          name="email"
          type="email"
          required
          autoComplete="email"
          maxLength={CONTACT_LIMITS.emailMax}
          className="site-input"
          placeholder="camille@exemple.fr"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={ids.message} className="text-sm font-semibold">
          Message
        </label>
        <textarea
          id={ids.message}
          name="message"
          required
          rows={4}
          minLength={CONTACT_LIMITS.messageMin}
          maxLength={CONTACT_LIMITS.messageMax}
          className="site-input p-3"
          placeholder="Décrivez votre demande…"
        />
      </div>
      {/* Honeypot: hidden from people and assistive tech, filled only by bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={ids.website}>Site web</label>
        <input id={ids.website} name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <div id={ids.status} aria-live="polite" className="text-sm empty:hidden">
        {status.kind === 'sent' && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
            Merci, votre message a bien été envoyé.
          </p>
        )}
        {status.kind === 'preview' && (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
            Aperçu : le formulaire est valide, mais aucun message n’est envoyé depuis l’éditeur.
          </p>
        )}
        {status.kind === 'error' && (
          <ul
            role="alert"
            className="space-y-1 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900"
          >
            {status.messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="submit"
        disabled={sending}
        className="site-btn site-btn-primary w-full disabled:cursor-wait disabled:opacity-70"
      >
        {sending ? 'Envoi en cours…' : 'Envoyer la demande'}
      </button>
    </form>
  );

  const heading = (
    <>
      <h2 className="mb-4 text-3xl break-words @3xl:text-[2.75rem]" style={{ color: secondary }}>
        {content.title}
      </h2>
      {content.intro && <p className="site-muted mb-8 text-lg">{content.intro}</p>}
    </>
  );

  if (stacked) {
    return (
      <section id={anchorId} aria-label={content.title} className="site-section site-alt">
        <div className="mx-auto max-w-6xl px-6">
          <MotionBlock variant="hero" className="mx-auto max-w-2xl text-center">
            {heading}
          </MotionBlock>
          {detailList && (
            <MotionBlock variant="subtle" className="mb-10">
              {detailList}
            </MotionBlock>
          )}
          <MotionBlock variant="subtle" delay={0.1} className="mx-auto max-w-xl">
            {form}
          </MotionBlock>
        </div>
      </section>
    );
  }

  return (
    <section id={anchorId} aria-label={content.title} className="site-section site-alt">
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-10 px-6 @3xl:grid-cols-2 @3xl:gap-16">
        <MotionBlock variant="slide-left">
          {heading}
          {detailList}
        </MotionBlock>
        <MotionBlock variant="slide-right" delay={0.1}>
          {form}
        </MotionBlock>
      </div>
    </section>
  );
}
