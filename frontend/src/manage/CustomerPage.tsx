import {
  CUSTOMER_KIND_LABELS,
  type CustomerKind,
  type ManageCustomerDetail,
} from '@siteforge/shared';
import { ArrowLeft, Check, Copy, KeyRound } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { formatDate, formatDateTime } from '../admin/format';
import { AdminLink } from '../admin/router';
import {
  BTN_OUTLINE,
  BTN_PRIMARY,
  Badge,
  CARD,
  EmptyLine,
  ErrorState,
  LINK,
  Loading,
  StatusLine,
  useLoad,
} from '../admin/ui';
import { apiErrorMessage, setShopCustomerTemporaryPassword } from '../lib/api';
import { formatEur } from '../lib/storage';
import type { ManageContext } from './ManageApp';
import { fetchCustomer } from './manageApi';
import { OrdersTable } from './OverviewPage';

const H2 = 'm-0 font-display text-[22px] font-bold text-slate-900';

/**
 * A customer's page (step 49, T098): their details, saved address, sign-up date, totals and
 * orders (each opening the order). An account also has « Mot de passe temporaire » (decision
 * `customer-password-reset`, moved here from Step 7's « Clients » tab); a « Client sans compte »
 * (decision `guest-customers`) has its orders only.
 */
export function CustomerPage({
  context,
  kind,
  id,
}: {
  context: ManageContext;
  kind: CustomerKind;
  id: string;
}) {
  const customer = useLoad(
    () => fetchCustomer(context.siteId, kind, id),
    [context.siteId, kind, id],
  );
  const [mustChange, setMustChange] = useState<boolean | null>(null);
  const data = customer.data;

  return (
    <>
      <AdminLink href={context.href('/clients')} className={`${LINK} gap-2 self-start`}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Tous les clients
      </AdminLink>
      {customer.error && <ErrorState message={customer.error} onRetry={customer.reload} />}
      {!data && !customer.error && <Loading />}
      {data && (
        <>
          <header className="flex flex-col gap-2">
            <h1 className="m-0 font-display text-[30px] leading-tight font-bold [overflow-wrap:anywhere] text-slate-900 sm:text-[34px]">
              {data.name}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={data.kind === 'account' ? 'blue' : 'slate'}>
                {CUSTOMER_KIND_LABELS[data.kind]}
              </Badge>
              {(mustChange ?? data.mustChangePassword) && (
                <Badge tone="amber">Mot de passe temporaire à changer</Badge>
              )}
            </div>
          </header>

          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4 p-0">
            <Stat label="Commandes" value={String(data.orderCount)} />
            <Stat
              label="Total dépensé"
              value={formatEur(data.totalSpent)}
              note="Commandes annulées non comptées"
            />
            <Stat
              label="Dernière commande"
              value={data.lastOrderAt ? formatDate(data.lastOrderAt) : 'Aucune'}
            />
          </ul>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-6">
            <section aria-labelledby="customer-details" className={`${CARD} px-5 py-4`}>
              <h2 id="customer-details" className={H2}>
                Coordonnées
              </h2>
              <dl className="m-0 mt-3 grid gap-3">
                <Field label="E-mail">
                  <a
                    href={`mailto:${data.email}`}
                    className="inline-flex min-h-11 items-center font-semibold text-blue-700 [overflow-wrap:anywhere] hover:underline"
                  >
                    {data.email}
                  </a>
                </Field>
                <Field label="Téléphone">
                  <a
                    href={`tel:${data.phone.replace(/\s+/g, '')}`}
                    className="inline-flex min-h-11 items-center font-semibold text-blue-700 hover:underline"
                  >
                    {data.phone}
                  </a>
                </Field>
                <Field
                  label={
                    data.kind === 'account'
                      ? 'Adresse enregistrée'
                      : 'Adresse de la dernière commande'
                  }
                >
                  {data.address ? (
                    <>
                      {data.address.address}
                      <br />
                      {data.address.postalCode} {data.address.city}
                    </>
                  ) : (
                    'Aucune adresse enregistrée'
                  )}
                </Field>
                <Field label={data.kind === 'account' ? 'Inscrit le' : 'Première commande le'}>
                  {formatDateTime(data.createdAt)}
                </Field>
              </dl>
            </section>

            {data.kind === 'account' ? (
              <TemporaryPassword
                context={context}
                customer={data}
                onSet={() => setMustChange(true)}
              />
            ) : (
              <section aria-labelledby="customer-guest" className={`${CARD} px-5 py-4`}>
                <h2 id="customer-guest" className={H2}>
                  Sans compte
                </h2>
                <p className="m-0 mt-3 text-slate-700">
                  Cette personne a commandé sans se connecter. Ses commandes sont regroupées par
                  adresse e-mail ; elles ne sont jamais rattachées à un compte, même créé plus tard
                  avec la même adresse.
                </p>
              </section>
            )}
          </div>

          <section aria-labelledby="customer-orders" className={CARD}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5 pb-3">
              <h2 id="customer-orders" className={H2}>
                Commandes
              </h2>
              {data.orderCount > data.orders.length && (
                <AdminLink href={context.href('/commandes', { q: data.email })} className={LINK}>
                  Voir toutes ses commandes
                </AdminLink>
              )}
            </div>
            {data.orders.length === 0 ? (
              <EmptyLine>Aucune commande passée avec ce compte pour l’instant.</EmptyLine>
            ) : (
              <OrdersTable
                context={context}
                rows={data.orders}
                label={`Commandes de ${data.name}`}
                card={false}
                customer={false}
              />
            )}
          </section>
        </>
      )}
    </>
  );
}

/**
 * « Mot de passe temporaire »: asked inline first (the customer is logged out and their password
 * stops working), then shown once; the API keeps only its hash.
 */
function TemporaryPassword({
  context,
  customer,
  onSet,
}: {
  context: ManageContext;
  customer: ManageCustomerDetail;
  onSet: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const askButton = useRef<HTMLButtonElement>(null);

  const create = () => {
    setBusy(true);
    setError(null);
    setShopCustomerTemporaryPassword(context.siteId, customer.id)
      .then((value) => {
        setPassword(value);
        setCopied(false);
        setAsking(false);
        onSet();
      })
      .catch((err: unknown) =>
        setError(
          apiErrorMessage(err, 'Le mot de passe temporaire n’a pas pu être créé. Réessayez.'),
        ),
      )
      .finally(() => setBusy(false));
  };

  const copy = (value: string) => {
    navigator.clipboard.writeText(value).then(
      () => setCopied(true),
      () => setError('Copie impossible : sélectionnez le mot de passe et copiez-le.'),
    );
  };

  return (
    <section
      aria-labelledby="customer-password"
      className={`${CARD} flex flex-col gap-3 px-5 py-4`}
    >
      <h2 id="customer-password" className={H2}>
        Mot de passe oublié
      </h2>
      <p className="m-0 text-slate-700">
        Un client qui a oublié son mot de passe vous contacte : donnez-lui un mot de passe
        temporaire, qu’il changera à sa prochaine connexion.
      </p>
      {password ? (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3">
          <p className="m-0 font-semibold text-emerald-900">
            Notez-le maintenant : il ne sera plus affiché.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code
              className="min-w-0 rounded-lg border border-emerald-300 bg-white px-3 py-2 font-mono text-base [overflow-wrap:anywhere] text-slate-950 select-all"
              aria-label="Mot de passe temporaire"
            >
              {password}
            </code>
            <button type="button" onClick={() => copy(password)} className={BTN_OUTLINE}>
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copied ? 'Copié' : 'Copier'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPassword(null);
                askButton.current?.focus();
              }}
              className={BTN_OUTLINE}
            >
              C’est noté, masquer
            </button>
          </div>
          <p className="sr-only" role="status">
            {copied ? 'Mot de passe copié.' : ''}
          </p>
        </div>
      ) : (
        <button
          ref={askButton}
          type="button"
          disabled={busy}
          aria-expanded={asking}
          onClick={() => setAsking(true)}
          className={`${BTN_OUTLINE} self-start`}
        >
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          Mot de passe temporaire
        </button>
      )}
      {asking && !password && (
        <div
          role="group"
          aria-labelledby="password-question"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
        >
          <p id="password-question" className="m-0 font-semibold text-amber-950">
            Créer un mot de passe temporaire pour {customer.name} ? Son mot de passe actuel ne
            fonctionnera plus et il sera déconnecté. Communiquez-le-lui par téléphone ou en
            boutique.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={create}
              className={BTN_PRIMARY}
              // The question appears under the button: the focus goes to its answer.
              autoFocus
            >
              {busy ? 'Création…' : 'Créer le mot de passe'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                askButton.current?.focus();
              }}
              className={BTN_OUTLINE}
            >
              Annuler
            </button>
          </div>
        </div>
      )}
      {error && <ErrorState message={error} />}
      <StatusLine message={busy ? 'Création du mot de passe temporaire…' : ''} />
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <li className={`${CARD} flex flex-col gap-1 px-5 py-4`}>
      <span className="font-semibold text-slate-600">{label}</span>
      <span className="font-display text-[26px] leading-tight font-bold text-slate-900 tabular-nums">
        {value}
      </span>
      {note && <span className="text-xs text-slate-600">{note}</span>}
    </li>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs font-semibold text-slate-600">{label}</dt>
      <dd className="m-0 [overflow-wrap:anywhere] text-slate-900">{children}</dd>
    </div>
  );
}
