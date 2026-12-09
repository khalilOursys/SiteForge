import type { ShopCustomerSummary } from '@siteforge/shared';
import { Check, Copy, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { apiErrorMessage, setShopCustomerTemporaryPassword } from '../lib/api';
import { formatDateTimeFr } from '../lib/storage';
import { MotionBlock } from './MotionBlock';

/** The password just set, shown once with the customer it belongs to. */
interface ShownPassword {
  customerId: string;
  name: string;
  password: string;
}

const fullName = (c: ShopCustomerSummary) => `${c.firstName} ${c.lastName}`.trim();

/**
 * Step 7's « Clients » tab (step 38, T080): the shop's customer accounts, newest first, and the
 * temporary password the owner gives a customer who forgot theirs (decision
 * `customer-password-reset`, until step 28 sends reset e-mails). The password is shown once:
 * the API keeps only its hash and asks the customer to change it at the next login.
 */
export function ShopCustomersPanel({
  siteId,
  customers,
  loadError,
  onRetry,
  onCustomerChanged,
  onToast,
  onConfirmAction,
}: {
  siteId: string;
  /** Null while the first list loads. */
  customers: ShopCustomerSummary[] | null;
  loadError: string | null;
  onRetry: () => void;
  onCustomerChanged: (customer: ShopCustomerSummary) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  onConfirmAction: (opts: {
    title: string;
    body: string;
    confirmLabel: string;
    onConfirm: () => void;
  }) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [shown, setShown] = useState<ShownPassword | null>(null);
  const [copied, setCopied] = useState(false);

  const askTemporaryPassword = (customer: ShopCustomerSummary) => {
    const name = fullName(customer);
    onConfirmAction({
      title: 'Donner un mot de passe temporaire ?',
      body: `${name} (${customer.email}) ne pourra plus utiliser son mot de passe actuel et sera déconnecté. Communiquez-lui le mot de passe temporaire par téléphone ou en boutique : il devra le changer à sa prochaine connexion.`,
      confirmLabel: 'Créer le mot de passe',
      onConfirm: () => {
        setBusyId(customer.id);
        setShown(null);
        setCopied(false);
        setShopCustomerTemporaryPassword(siteId, customer.id)
          .then((password) => {
            setShown({ customerId: customer.id, name, password });
            onCustomerChanged({ ...customer, mustChangePassword: true });
          })
          .catch((err: unknown) =>
            onToast(
              apiErrorMessage(err, 'Le mot de passe temporaire n’a pas pu être créé. Réessayez.'),
              'error',
            ),
          )
          .finally(() => setBusyId(null));
      },
    });
  };

  const copy = (password: string) => {
    navigator.clipboard
      .writeText(password)
      .then(() => setCopied(true))
      .catch(() =>
        onToast('Copie impossible : sélectionnez le mot de passe et copiez-le.', 'error'),
      );
  };

  if (customers === null) {
    return (
      <MotionBlock className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        {loadError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        ) : (
          <p role="status">Chargement des clients…</p>
        )}
      </MotionBlock>
    );
  }

  return (
    <div className="space-y-4">
      <MotionBlock className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        Les visiteurs de la boutique peuvent créer un compte pour retrouver leurs commandes (« Mon
        compte »). Un client qui a oublié son mot de passe vous contacte : donnez-lui un mot de
        passe temporaire, qu’il changera à sa prochaine connexion.
      </MotionBlock>

      {shown && (
        <MotionBlock className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-5">
          <h2 className="text-base font-bold text-slate-950">
            Mot de passe temporaire de {shown.name}
          </h2>
          <p className="text-sm text-slate-700">
            Notez-le maintenant : il ne sera plus affiché. Le client devra le changer à sa prochaine
            connexion.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <code
              className="min-w-0 rounded-lg border border-emerald-300 bg-white px-3 py-2 font-mono text-base text-slate-950 select-all [overflow-wrap:anywhere]"
              aria-label="Mot de passe temporaire"
            >
              {shown.password}
            </code>
            <button
              type="button"
              onClick={() => copy(shown.password)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              {copied ? (
                <Check className="h-4 w-4" aria-hidden />
              ) : (
                <Copy className="h-4 w-4" aria-hidden />
              )}
              {copied ? 'Copié' : 'Copier'}
            </button>
            <button
              type="button"
              onClick={() => setShown(null)}
              className="min-h-11 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              C’est noté, masquer
            </button>
          </div>
          <p className="sr-only" role="status">
            {copied ? 'Mot de passe copié.' : ''}
          </p>
        </MotionBlock>
      )}

      {customers.length === 0 ? (
        <MotionBlock className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-lg font-bold">Aucun client inscrit</h2>
          <p className="mt-1 text-sm text-slate-600">
            Les comptes créés sur la page « Connexion » de la boutique publiée apparaissent ici.
          </p>
        </MotionBlock>
      ) : (
        <ul className="space-y-3" aria-label="Clients de la boutique">
          {customers.map((customer, idx) => (
            <MotionBlock
              as="li"
              key={customer.id}
              delay={Math.min(idx, 8) * 0.04}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-900/10 bg-white p-4 shadow-sm"
            >
              <div className="min-w-0 space-y-1 text-sm text-slate-600">
                <p className="flex flex-wrap items-center gap-2">
                  <strong className="text-base text-slate-950 [overflow-wrap:anywhere]">
                    {fullName(customer)}
                  </strong>
                  {customer.mustChangePassword && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                      Mot de passe temporaire à changer
                    </span>
                  )}
                </p>
                <p className="[overflow-wrap:anywhere]">
                  {customer.email} · {customer.phone}
                </p>
                <p className="text-xs text-slate-500">
                  {customer.orderCount === 0
                    ? 'Aucune commande avec son compte'
                    : `${customer.orderCount} commande${customer.orderCount > 1 ? 's' : ''} avec son compte`}{' '}
                  · Inscrit le{' '}
                  <span className="tabular-nums">{formatDateTimeFr(customer.createdAt)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => askTemporaryPassword(customer)}
                disabled={busyId !== null}
                aria-label={`Mot de passe temporaire pour ${fullName(customer)}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" aria-hidden />
                {busyId === customer.id ? 'Création…' : 'Mot de passe temporaire'}
              </button>
            </MotionBlock>
          ))}
        </ul>
      )}
    </div>
  );
}
