import {
  ADMIN_MESSAGES,
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  type AdminAccount,
} from '@siteforge/shared';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { apiErrorMessage } from '../lib/api';
import { adminLogin, changeAdminPassword } from './adminApi';
import { formatDateTime, formatTime } from './format';
import { BTN_PRIMARY, INPUT } from './ui';

const LABEL = 'text-[13px] font-semibold text-slate-900';
const AUTH_CARD =
  'box-border flex w-full max-w-[420px] flex-col gap-6 rounded-[20px] bg-white p-6 shadow-[0_24px_48px_rgb(2_6_23/0.35)] sm:p-8';

/** « Connexion » (design screen 1): a dark page, the logo, a white card. */
export function LoginPage({
  notice,
  onLoggedIn,
}: {
  notice: string;
  onLoggedIn: (admin: AdminAccount) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      onLoggedIn(await adminLogin(email.trim(), password));
    } catch (err) {
      setError(apiErrorMessage(err, ADMIN_MESSAGES.invalidCredentials));
      setBusy(false);
    }
  };

  return (
    <main className="box-border flex min-h-screen flex-col items-center justify-center gap-7 bg-slate-900 px-4 py-12 text-sm leading-normal text-slate-700">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
          <ShieldCheck className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="flex flex-col">
          <span className="font-display text-[22px] leading-tight font-bold text-white">
            Atelier Web
          </span>
          <span className="text-[13px] text-slate-400">Administration de la plateforme</span>
        </div>
      </div>

      <section aria-labelledby="admin-login-title" className={AUTH_CARD}>
        <div>
          <h1
            id="admin-login-title"
            className="m-0 font-display text-[28px] leading-tight font-bold tracking-[-0.01em] text-slate-900"
          >
            Espace administrateur
          </h1>
          <p className="m-0 mt-2 text-slate-600">
            Réservé à l’exploitant de la plateforme. Les comptes clients ne donnent pas accès à cet
            espace.
          </p>
        </div>
        {notice && (
          <p
            role="status"
            className="m-0 rounded-xl bg-blue-50 px-3.5 py-3 text-[13px] font-medium text-blue-800"
          >
            {notice}
          </p>
        )}
        <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="admin-email" className={LABEL}>
              Adresse e-mail
            </label>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={INPUT}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="admin-password" className={LABEL}>
              Mot de passe
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={ADMIN_PASSWORD_MAX_LENGTH}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={INPUT}
            />
          </div>
          {error && (
            <p role="alert" className="m-0 rounded-xl bg-rose-50 px-3.5 py-2.5 text-rose-800">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className={`${BTN_PRIMARY} mt-1 min-h-12 rounded-xl`}
          >
            {busy ? 'Connexion…' : 'Se connecter'}
            <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
          </button>
        </form>
        <p className="m-0 flex gap-2.5 rounded-xl bg-slate-50 px-3.5 py-3 text-[13px] text-slate-600">
          <Lock className="mt-px h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          Les essais de connexion sont limités et la session se ferme après 8 heures.
        </p>
      </section>

      <p className="m-0 text-center text-[13px] text-slate-400">
        Chaque connexion et chaque action sont inscrites dans le journal.
      </p>
    </main>
  );
}

/**
 * « Changer mon mot de passe » (decision `admin-accounts`; not in the mockup: the login card's
 * style), so the password that came from `backend/.env` can be replaced.
 */
export function PasswordPage({
  admin,
  onChanged,
}: {
  admin: AdminAccount;
  onChanged: (admin: AdminAccount) => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setDone('');
    if (next.length < ADMIN_PASSWORD_MIN_LENGTH) {
      setError(ADMIN_MESSAGES.newPasswordTooShort);
      return;
    }
    if (next !== confirm) {
      setError('Les deux nouveaux mots de passe ne sont pas identiques.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await changeAdminPassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setDone(
        `Mot de passe changé à ${formatTime(updated.passwordChangedAt ?? new Date().toISOString())}. Vos autres sessions ont été fermées ; cette session reste ouverte.`,
      );
      onChanged(updated);
    } catch (err) {
      setError(apiErrorMessage(err, 'Le changement a échoué. Veuillez réessayer.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-6">
      <div>
        <h1 className="m-0 font-display text-[34px] leading-[1.15] font-bold tracking-[-0.02em] text-slate-900">
          Changer mon mot de passe
        </h1>
        <p className="m-0 mt-1 text-slate-600">
          {admin.passwordChangedAt
            ? `Dernier changement le ${formatDateTime(admin.passwordChangedAt)}.`
            : 'Vous utilisez encore le mot de passe défini dans backend/.env : remplacez-le, puis retirez ADMIN_PASSWORD de ce fichier.'}
        </p>
      </div>
      <section
        aria-labelledby="password-title"
        className="box-border flex w-full max-w-[420px] flex-col gap-6 rounded-[20px] border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgb(15_23_42/0.04)] sm:p-8"
      >
        <h2 id="password-title" className="m-0 font-display text-xl font-bold text-slate-900">
          Nouveau mot de passe
        </h2>
        <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
          {/* For password managers: which account this is. */}
          <input type="email" autoComplete="username" value={admin.email} readOnly hidden />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="admin-current-password" className={LABEL}>
              Mot de passe actuel
            </label>
            <input
              id="admin-current-password"
              type="password"
              autoComplete="current-password"
              maxLength={ADMIN_PASSWORD_MAX_LENGTH}
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              className={INPUT}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="admin-new-password" className={LABEL}>
              Nouveau mot de passe
            </label>
            <input
              id="admin-new-password"
              type="password"
              autoComplete="new-password"
              aria-describedby="admin-new-password-hint"
              maxLength={ADMIN_PASSWORD_MAX_LENGTH}
              value={next}
              onChange={(event) => setNext(event.target.value)}
              className={INPUT}
            />
            <span id="admin-new-password-hint" className="text-xs text-slate-600">
              Au moins {ADMIN_PASSWORD_MIN_LENGTH} caractères.
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="admin-confirm-password" className={LABEL}>
              Confirmer le nouveau mot de passe
            </label>
            <input
              id="admin-confirm-password"
              type="password"
              autoComplete="new-password"
              maxLength={ADMIN_PASSWORD_MAX_LENGTH}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className={INPUT}
            />
          </div>
          {error && (
            <p role="alert" className="m-0 rounded-xl bg-rose-50 px-3.5 py-2.5 text-rose-800">
              {error}
            </p>
          )}
          {done && (
            <p
              role="status"
              className="m-0 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-emerald-800"
            >
              {done}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className={`${BTN_PRIMARY} mt-1 min-h-12 rounded-xl`}
          >
            {busy ? 'Enregistrement…' : 'Changer le mot de passe'}
          </button>
        </form>
        <p className="m-0 flex gap-2.5 rounded-xl bg-slate-50 px-3.5 py-3 text-[13px] text-slate-600">
          <Lock className="mt-px h-[18px] w-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          Le changement est inscrit dans le journal et ferme vos autres sessions.
        </p>
      </section>
    </div>
  );
}
