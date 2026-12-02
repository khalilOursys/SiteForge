import { useId, useState, type FormEvent } from 'react';
import { CONTACT_LIMITS, contactMessageSchema, type ContactMessageInput } from '@siteforge/shared';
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

/** Contact details next to the message form. */
export function ContactSection({ content, palette, anchorId, onSend }: ContactSectionProps) {
  const { primary, secondary } = palette;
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

  const hasDetails = content.address || content.phone || content.email || content.hours;
  const sending = status.kind === 'sending';

  return (
    <section id={anchorId} aria-label={content.title} className="mx-auto max-w-5xl px-6 py-10">
      <div className="grid grid-cols-1 items-start gap-8 @3xl:grid-cols-2">
        <MotionBlock variant="slide-left" className="space-y-4">
          <h2 className="text-3xl font-bold break-words" style={{ color: secondary }}>
            {content.title}
          </h2>
          {content.intro && <p className="text-base text-slate-600">{content.intro}</p>}
          {hasDetails && (
            <div className="space-y-2.5 rounded-xl border border-slate-900/10 bg-slate-50 p-5 text-sm text-slate-700 break-words">
              {content.address && (
                <div>
                  <strong className="text-slate-900">Adresse :</strong> {content.address}
                </div>
              )}
              {content.phone && (
                <div>
                  <strong className="text-slate-900">Téléphone :</strong>{' '}
                  <span className="tabular-nums">{content.phone}</span>
                </div>
              )}
              {content.email && (
                <div>
                  <strong className="text-slate-900">E-mail :</strong> {content.email}
                </div>
              )}
              {content.hours && (
                <div className="whitespace-pre-line">
                  <strong className="text-slate-900">Horaires :</strong> {content.hours}
                </div>
              )}
            </div>
          )}
        </MotionBlock>

        <MotionBlock variant="slide-right" delay={0.1}>
          <form
            onSubmit={handleSubmit}
            noValidate
            aria-describedby={ids.status}
            className="space-y-4 rounded-xl border border-slate-900/10 bg-white p-6 shadow-xs"
          >
            <h3 className="text-lg font-bold" style={{ color: secondary }}>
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
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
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
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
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
                className="rounded-lg border border-slate-300 p-3 text-sm"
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
                  Aperçu : le formulaire est valide, mais aucun message n’est envoyé depuis
                  l’éditeur.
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
              className="min-h-[44px] w-full rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:cursor-wait disabled:opacity-70"
              style={{ backgroundColor: primary }}
            >
              {sending ? 'Envoi en cours…' : 'Envoyer la demande'}
            </button>
          </form>
        </MotionBlock>
      </div>
    </section>
  );
}
