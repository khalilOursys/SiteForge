import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ADMIN_MESSAGES, ADMIN_REASON_MAX_LENGTH } from '@siteforge/shared';
import { apiErrorMessage } from '../lib/api';
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, INPUT } from './ui';

export interface ConfirmRequest {
  /** « Dépublier boulangerie-dupont ? » */
  title: string;
  /** What will happen, in plain words. */
  description: ReactNode;
  confirmLabel: string;
  /** `danger` for « Dépublier », `primary` for restore and export. */
  tone: 'danger' | 'primary';
  icon: ReactNode;
  /** No « Motif » field: an action that isn't logged (the shop's « Gérer » space, step 49). */
  noReason?: boolean;
  /** The « Motif » can't be left empty (« Prolonger l'essai »). */
  reasonRequired?: boolean;
  /** A whole number asked before the « Motif » (« Nombre de jours »). */
  number?: { label: string; min: number; max: number; initial: number };
  /** One option among a few, asked before the « Motif » (the export's version, step 31). */
  choice?: {
    legend: string;
    options: { value: string; label: string; hint?: string }[];
    initial: string;
  };
  /**
   * Runs the action with the « Motif » (may be empty unless required), the number asked and the
   * option chosen; throws an `ApiError` to show its message.
   */
  run: (reason: string, number: number, choice: string) => Promise<void>;
}

/**
 * The confirmation dialog of every admin action (design: « Confirmation dialogs »): a real modal
 * `<dialog>`, focus moved into it, Escape closes it, focus back on the button that opened it. The
 * « Motif » (optional unless `reasonRequired`) goes into the log entry.
 */
export function ConfirmDialog({
  request,
  onClose,
}: {
  request: ConfirmRequest | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [reason, setReason] = useState('');
  const [number, setNumber] = useState('');
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ids = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (request && !element.open) {
      opener.current = document.activeElement as HTMLElement | null;
      setReason('');
      setNumber(String(request.number?.initial ?? ''));
      setChoice(request.choice?.initial ?? '');
      setError('');
      setBusy(false);
      element.showModal();
    } else if (!request && element.open) {
      element.close();
    }
  }, [request]);

  const handleClose = () => {
    onClose();
    // The button that opened the dialog gets the focus back (if it is still on the page).
    const target = opener.current;
    opener.current = null;
    if (target?.isConnected) target.focus();
  };

  const confirm = async () => {
    if (!request || busy) return;
    if (request.reasonRequired && !reason.trim()) {
      setError(ADMIN_MESSAGES.reasonRequired);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await request.run(reason.trim(), Number(number), choice);
      dialog.current?.close();
    } catch (err) {
      setError(apiErrorMessage(err, 'L’action a échoué. Veuillez réessayer.'));
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${ids}-title`}
      aria-describedby={`${ids}-desc`}
      onClose={handleClose}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-[520px] rounded-[20px] bg-white p-0 text-sm text-slate-700 shadow-[0_24px_48px_rgb(2_6_23/0.35)] backdrop:bg-slate-900/60"
    >
      {request && (
        <form
          method="dialog"
          className="flex flex-col gap-3.5 p-6"
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          <div className="flex items-center gap-3.5">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                request.tone === 'danger' ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700'
              }`}
            >
              {request.icon}
            </span>
            <h2
              id={`${ids}-title`}
              className="m-0 min-w-0 font-display text-[22px] leading-tight font-bold [overflow-wrap:anywhere] text-slate-900"
            >
              {request.title}
            </h2>
          </div>
          <p id={`${ids}-desc`} className="m-0 text-slate-600">
            {request.description}
          </p>
          {request.number && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-number`} className="text-[13px] font-semibold text-slate-900">
                {request.number.label}
              </label>
              <input
                id={`${ids}-number`}
                type="number"
                inputMode="numeric"
                required
                min={request.number.min}
                max={request.number.max}
                step={1}
                value={number}
                onChange={(event) => setNumber(event.target.value)}
                className={`${INPUT} max-w-32`}
              />
            </div>
          )}
          {request.choice && (
            <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1.5 p-0 text-[13px] font-semibold text-slate-900">
                {request.choice.legend}
              </legend>
              {request.choice.options.map((option) => (
                <label
                  key={option.value}
                  className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50"
                >
                  <input
                    type="radio"
                    name={`${ids}-choice`}
                    value={option.value}
                    checked={choice === option.value}
                    onChange={() => setChoice(option.value)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-blue-700"
                  />
                  <span className="flex flex-col">
                    <span className="font-semibold text-slate-900">{option.label}</span>
                    {option.hint && (
                      <span className="text-[13px] text-slate-600">{option.hint}</span>
                    )}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {!request.noReason && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-reason`} className="text-[13px] font-semibold text-slate-900">
                Motif, inscrit dans le journal{request.reasonRequired ? '' : ' (facultatif)'}
              </label>
              <textarea
                id={`${ids}-reason`}
                rows={2}
                required={request.reasonRequired}
                maxLength={ADMIN_REASON_MAX_LENGTH}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Par exemple : demande du client"
                className={`${INPUT} min-h-16 resize-y py-2.5`}
              />
            </div>
          )}
          {error && (
            <p role="alert" className="m-0 rounded-xl bg-rose-50 px-3.5 py-2.5 text-rose-800">
              {error}
            </p>
          )}
          <div className="mt-1 flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              className={BTN_OUTLINE}
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Annuler
            </button>
            <button
              type="submit"
              className={request.tone === 'danger' ? BTN_DANGER : BTN_PRIMARY}
              disabled={busy}
            >
              {busy ? 'En cours…' : request.confirmLabel}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
