import { ArrowRight, Lock, Store } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { BTN_PRIMARY, INPUT } from '../admin/ui';
import { apiErrorMessage, login } from '../lib/api';

const LABEL = 'text-[13px] font-semibold text-slate-900';

/**
 * The login of an exported shop's « Gérer » space (step 31, decision `pack2-export-admin`): the
 * owner's email and password from the export's `.env` (`OWNER_EMAIL`, `OWNER_PASSWORD`), the
 * builder's own login route. On the platform the space sends to the builder's login instead.
 */
export function ManageLogin({ onLoggedIn }: { onLoggedIn: () => void }) {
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
      await login({ email: email.trim(), password });
      onLoggedIn();
    } catch (err) {
      setError(apiErrorMessage(err, 'E-mail ou mot de passe incorrect.'));
      setBusy(false);
    }
  };

  return (
    <main className="box-border flex min-h-screen flex-col items-center justify-center gap-7 bg-slate-900 px-4 py-12 text-sm leading-normal text-slate-700">
      <section
        aria-labelledby="manage-login-title"
        className="box-border flex w-full max-w-[420px] flex-col gap-6 rounded-[20px] bg-white p-6 shadow-[0_24px_48px_rgb(2_6_23/0.35)] sm:p-8"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
            <Store className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <h1
              id="manage-login-title"
              className="m-0 font-display text-[28px] leading-tight font-bold tracking-[-0.01em] text-slate-900"
            >
              Gérer la boutique
            </h1>
            <p className="m-0 mt-2 text-slate-600">
              Connectez-vous avec l’adresse e-mail et le mot de passe du propriétaire, ceux du
              fichier <code>.env</code> de la boutique.
            </p>
          </div>
        </div>
        <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="manage-email" className={LABEL}>
              Adresse e-mail
            </label>
            <input
              id="manage-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={INPUT}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="manage-password" className={LABEL}>
              Mot de passe
            </label>
            <input
              id="manage-password"
              type="password"
              autoComplete="current-password"
              required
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
          Les essais de connexion sont limités. Pour changer le mot de passe, modifiez
          OWNER_PASSWORD dans le fichier .env puis redémarrez la boutique.
        </p>
      </section>
    </main>
  );
}
