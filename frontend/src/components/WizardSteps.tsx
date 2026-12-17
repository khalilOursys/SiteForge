import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, ExternalLink, Loader2 } from 'lucide-react';
import {
  DESIGN_MESSAGES,
  designLabel,
  DOMAIN_TLDS,
  domainPolicyError,
  FREE_CUSTOM_DESIGNS,
  isValidDomainLabel,
  missingImageAlts,
  PUBLISH_MESSAGES,
  sanitizeDomainLabel,
  STANDARD_DESIGN_LABEL,
  SOCIAL_FIELDS,
  SOCIAL_LABELS,
  SOCIAL_PLACEHOLDERS,
  SOCIAL_URL_MAX_LENGTH,
  WHATSAPP_MAX_LENGTH,
  type PlanSection,
  type SiteBillingSummary,
} from '@siteforge/shared';
import type {
  AiSimMode,
  BusinessInfo,
  DomainSimMode,
  PackType,
  SiteProject,
  SiteStatus,
  StylePreset,
} from '../types/builder';
import {
  ApiError,
  type AuthClient,
  type GenerationResult,
  type GenerationSimulation,
  PASSWORD_MIN_LENGTH,
} from '../lib/api';
import {
  ACTIVITY_MAX_LENGTH,
  ADDRESS_MAX_LENGTH,
  CITY_MAX_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  LOGO_ALT_MAX_LENGTH,
  NAME_MAX_LENGTH,
  PHONE_MAX_LENGTH,
  validateBusinessInfo,
} from '../lib/businessInfo';
import { formatDateTimeFr, checkImageFile, logoSrc, sanitizeHexColor } from '../lib/storage';
import {
  checkDomainAvailability,
  DOMAIN_CACHE_MINUTES,
  DOMAIN_CHECKS_PER_MINUTE,
} from '../lib/domainCheck';
import { getActiveProducts } from '../lib/storefront';
import { DesignBriefField } from './DesignBriefField';
import { MotionBlock } from './MotionBlock';
import { billingPackLabel, SiteBillingPanel } from './SiteBilling';
import { SECTION_LABELS } from './SectionContentEditor';
import { useSiteDesigns } from './useSiteDesigns';

/* ==========================================================================
   Step 1: Account (Sign up, Log in, GDPR JSON Download)
   ========================================================================== */

/** `restore`: « Restaurer mon compte » with the login's credentials (step 22). */
export type AuthMode = 'signup' | 'login' | 'restore';

/** A French message, or a deleted account that can be restored until `purgeAt` (step 22). */
export type AuthSubmitError = string | { message: string; purgeAt: string };

interface Step1AccountProps {
  user: AuthClient | null;
  /** The form shown first when logged out (a blocked site's owner link asks for the login). */
  initialMode?: 'signup' | 'login';
  userSitesCount: number;
  totalGenerations: number;
  onAuthSubmit: (
    mode: AuthMode,
    data: { name: string; email: string; password: string; acceptTerms: boolean },
  ) => Promise<AuthSubmitError | null>;
  onLogout: () => void;
  onExportGdpr: () => void;
  onGoToStep: (step: number) => void;
  onGoToSites: () => void;
}

export function Step1Account({
  user,
  initialMode = 'signup',
  userSitesCount,
  totalGenerations,
  onAuthSubmit,
  onLogout,
  onExportGdpr,
  onGoToStep,
  onGoToSites,
}: Step1AccountProps) {
  const [mode, setMode] = useState<'signup' | 'login'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState('');
  /** Set when the login hit a deleted account (step 22): when it will be erased for good. */
  const [deletedPurgeAt, setDeletedPurgeAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return (
      <div className="space-y-6">
        <MotionBlock variant="hero" className="space-y-2">
          <p className="font-mono text-xs text-slate-500">Étape 1 sur 8 · Compte client</p>
          <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">Bonjour {user.name}</h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Votre compte est actif. Votre mot de passe est enregistré sur le serveur uniquement sous
            forme de hachage Argon2id.
          </p>
        </MotionBlock>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <MotionBlock
            variant="slide-left"
            delay={0.06}
            className="studio-surface space-y-4 rounded-2xl p-6"
          >
            <h2 className="text-lg font-bold text-slate-950">Informations du compte</h2>
            <dl className="space-y-2 text-sm text-slate-700">
              <div>
                <dt className="inline font-semibold text-slate-950">Nom : </dt>
                <dd className="inline">{user.name}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-950">E-mail : </dt>
                <dd className="inline">{user.email}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-950">Créé le : </dt>
                <dd className="inline tabular-nums">{formatDateTimeFr(user.createdAt)}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-950">Sites créés : </dt>
                <dd className="inline tabular-nums">{userSitesCount}</dd>
              </div>
              <div>
                <dt className="inline font-semibold text-slate-950">Générations IA : </dt>
                <dd className="inline tabular-nums">{totalGenerations}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={onExportGdpr}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition-all hover:bg-slate-50 active:scale-[0.985] cursor-pointer"
              >
                Télécharger mes données
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 cursor-pointer"
              >
                Se déconnecter
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Conformité RGPD : exporte vos informations personnelles, sites, produits et commandes
              au format JSON (sans mot de passe).
            </p>
          </MotionBlock>

          <MotionBlock
            variant="slide-right"
            delay={0.12}
            className="studio-dark-panel flex flex-col justify-between gap-5 rounded-2xl p-6 text-slate-100"
          >
            <div className="space-y-2">
              <p className="font-mono text-xs text-blue-300">Espace créateur prêt</p>
              <h2 className="text-xl font-bold text-white">Poursuivre la création</h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Reprenez la conception de votre site ou gérez plusieurs projets indépendants depuis
                votre espace.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onGoToStep(2)}
                className="min-h-11 rounded-lg bg-white px-5 py-2 text-sm font-semibold text-slate-950 transition-all hover:bg-slate-100 active:scale-[0.985] cursor-pointer"
              >
                Continuer vers le choix du pack →
              </button>
              <button
                type="button"
                onClick={onGoToSites}
                className="min-h-11 rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-white/10 cursor-pointer"
              >
                Gérer mes sites ({userSitesCount})
              </button>
            </div>
          </MotionBlock>
        </div>
      </div>
    );
  }

  const submit = async (submitMode: AuthMode) => {
    setError('');
    setDeletedPurgeAt(null);
    setSubmitting(true);
    const err = await onAuthSubmit(submitMode, { name, email, password, acceptTerms });
    setSubmitting(false);
    if (typeof err === 'string') setError(err);
    else if (err) {
      setError(err.message);
      setDeletedPurgeAt(err.purgeAt);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(mode);
  };

  return (
    <div className="space-y-6">
      <MotionBlock variant="hero" className="space-y-2">
        <p className="font-mono text-xs text-slate-500">Étape 1 sur 8 · Compte</p>
        <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">
          Créez le site de votre entreprise sans coder
        </h1>
        <p className="max-w-2xl text-base text-slate-600">
          Commencez par créer un compte ou vous connecter pour enregistrer vos sites et vos
          réglages.
        </p>
      </MotionBlock>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <MotionBlock
          variant="slide-left"
          delay={0.07}
          className="studio-surface space-y-5 rounded-2xl p-6 sm:p-7 lg:col-span-7"
        >
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError('');
                setDeletedPurgeAt(null);
              }}
              className={`min-h-11 rounded-md px-4 text-xs font-semibold transition-all cursor-pointer ${
                mode === 'signup' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
              }`}
            >
              Créer un compte
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError('');
                setDeletedPurgeAt(null);
              }}
              className={`min-h-11 rounded-md px-4 text-xs font-semibold transition-all cursor-pointer ${
                mode === 'login' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
              }`}
            >
              Se connecter
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'signup' && (
              <div className="space-y-1">
                <label htmlFor="rauth-name" className="text-sm font-semibold text-slate-900">
                  Nom complet *
                </label>
                <input
                  id="rauth-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Sophie Laurent"
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm"
                />
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="rauth-email" className="text-sm font-semibold text-slate-900">
                Adresse e-mail *
              </label>
              <input
                id="rauth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="sophie@mon-entreprise.fr"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="rauth-pw" className="text-sm font-semibold text-slate-900">
                Mot de passe *
              </label>
              <input
                id="rauth-pw"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required
                minLength={mode === 'signup' ? PASSWORD_MIN_LENGTH : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'signup'
                    ? `${PASSWORD_MIN_LENGTH} caractères minimum`
                    : 'Votre mot de passe'
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm"
              />
              <p className="text-xs text-slate-500">
                Envoyé de façon sécurisée et haché sur le serveur (Argon2id), jamais stocké en
                clair.
              </p>
            </div>

            {mode === 'signup' && (
              <div className="space-y-1">
                <label
                  htmlFor="rauth-terms"
                  className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2 text-sm font-semibold text-slate-900"
                >
                  <input
                    id="rauth-terms"
                    type="checkbox"
                    required
                    aria-describedby="rauth-terms-links"
                    checked={acceptTerms}
                    onChange={(e) => setAcceptTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#0369a1]"
                  />
                  <span>J’accepte les CGU et la Politique de confidentialité *</span>
                </label>
                <p id="rauth-terms-links" className="text-xs text-slate-600">
                  À lire avant de créer votre compte (nouvel onglet) :{' '}
                  <a
                    href="/#cgu"
                    target="_blank"
                    rel="noopener"
                    className="font-semibold text-[#0369a1] underline underline-offset-2 hover:text-[#075985]"
                  >
                    Conditions générales d’utilisation
                  </a>{' '}
                  et{' '}
                  <a
                    href="/#confidentialite"
                    target="_blank"
                    rel="noopener"
                    className="font-semibold text-[#0369a1] underline underline-offset-2 hover:text-[#075985]"
                  >
                    Politique de confidentialité
                  </a>
                  .
                </p>
              </div>
            )}

            {error && !deletedPurgeAt && (
              <p role="alert" className="text-sm font-medium text-red-700">
                {error}
              </p>
            )}

            {deletedPurgeAt && mode === 'login' && (
              <div
                role="alert"
                className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
              >
                <p className="font-medium">{error}</p>
                <p>
                  Sans restauration, le compte et ses sites seront supprimés définitivement le{' '}
                  <strong className="tabular-nums">{formatDateTimeFr(deletedPurgeAt)}</strong>. Une
                  fois restaurés, vos sites reviennent en brouillon : republiez-les pour les
                  remettre en ligne.
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submit('restore')}
                  className="min-h-11 rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-50 cursor-pointer"
                >
                  Restaurer mon compte
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-lg bg-gradient-to-b from-blue-600 to-blue-700 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:from-blue-700 hover:to-blue-800 active:scale-[0.985] disabled:opacity-50 cursor-pointer"
            >
              {mode === 'signup' ? 'Créer mon compte et continuer' : 'Se connecter'}
            </button>
          </form>
        </MotionBlock>

        <MotionBlock
          variant="slide-right"
          delay={0.14}
          className="studio-dark-panel space-y-5 rounded-2xl p-6 sm:p-7 text-slate-100 lg:col-span-5"
        >
          <div className="space-y-1">
            <p className="font-mono text-xs text-blue-300">Parcours guidé · TPE / PME françaises</p>
            <h2 className="text-xl font-bold text-white">Votre site en 8 étapes</h2>
          </div>
          <ol className="space-y-2.5 text-sm text-slate-300">
            {[
              ['01', 'Compte sécurisé', 'inscription rapide et export RGPD en un clic.'],
              ['02', 'Pack Vitrine ou E-commerce', 'adapté aux besoins des TPE/PME françaises.'],
              ['03', 'Nom de domaine', 'vérification en direct via le protocole RDAP.'],
              ['04', 'Logo et description', 'présentez votre activité en français.'],
              ['05', 'Génération IA', 'plan de site, textes et palette de couleurs.'],
              ['06', 'Aperçu en direct', 'modifiez textes, images et couleurs instantanément.'],
              [
                '07',
                'Catalogue (Pack 2)',
                'catégories, produits, panier et commandes sans paiement.',
              ],
              ['08', 'Publication', 'nouvelle vérification du domaine et mise en ligne simulée.'],
            ].map(([num, title, desc], idx) => (
              <MotionBlock
                key={num}
                as="li"
                variant="item"
                delay={0.14 + idx * 0.04}
                className="flex gap-3 rounded-lg border border-white/6 bg-white/[0.03] px-3 py-2 transition-colors hover:border-white/15 hover:bg-white/[0.06]"
              >
                <span className="font-mono text-xs font-medium text-blue-300 pt-0.5 tabular-nums">
                  {num}
                </span>
                <span className="leading-snug">
                  <strong className="text-white">{title}</strong> — {desc}
                </span>
              </MotionBlock>
            ))}
          </ol>
        </MotionBlock>
      </div>
    </div>
  );
}

/* ==========================================================================
   Step 2: Pack Choice
   ========================================================================== */

export function Step2Pack({
  site,
  onSelectPack,
  onGoToStep,
  onContinue,
}: {
  site: SiteProject;
  onSelectPack: (pack: PackType) => void;
  onGoToStep: (step: number) => void;
  /** Saves the site on the API, then moves to step 3 (errors are shown as a toast). */
  onContinue: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const handleContinue = async () => {
    setSaving(true);
    try {
      await onContinue();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-7">
      <MotionBlock variant="hero" className="space-y-2">
        <p className="font-mono text-xs text-slate-500">Étape 2 sur 8 · Choix du pack</p>
        <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">
          Choisissez le pack adapté à votre activité
        </h1>
        <p className="max-w-2xl text-sm text-slate-600">
          Le pack 2 inclut l’intégralité du pack 1 ainsi que les outils e-commerce complets, avec le
          paiement en ligne par carte (Stripe) ou à la livraison et au retrait.
        </p>
      </MotionBlock>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {(
          [
            {
              key: 'vitrine' as const,
              title: 'Pack 1 : Site vitrine',
              lead: 'Pour les artisans, indépendants, cabinets et commerces locaux souhaitant présenter leur activité.',
              points: [
                'Pages générées : Accueil, À propos, Services, Contact',
                'Téléversement du logo et palette de couleurs IA',
                'Textes en français rédigés à partir de votre description',
                'Aperçu en direct et édition des textes, images et couleurs',
                'Vérification du nom de domaine (RDAP) et publication',
              ],
            },
            {
              key: 'ecommerce' as const,
              title: 'Pack 2 : Site e-commerce',
              lead: 'Pour les commerçants souhaitant un catalogue structuré, un panier localStorage et un formulaire de commande.',
              points: [
                'Toutes les fonctionnalités du Pack 1 incluses',
                'Catalogue produits avec catégories et sous-catégories (2 niveaux)',
                'Tri (prix, nouveauté) et filtres sur les pages boutique',
                'Panier d’achat conservé dans le navigateur (localStorage)',
                'Formulaire de commande avec choix du règlement',
                'Paiement en ligne par carte (compte Stripe) ou à la livraison',
              ],
            },
          ] as const
        ).map((card, idx) => {
          const selected = site.pack === card.key;
          return (
            <MotionBlock
              key={card.key}
              variant={idx === 0 ? 'slide-left' : 'slide-right'}
              interactive
              delay={idx * 0.08}
              className={`flex flex-col gap-4 rounded-2xl border p-6 transition-all ${
                selected
                  ? 'border-blue-700 bg-gradient-to-b from-blue-50/70 to-white ring-1 ring-blue-700 shadow-md'
                  : 'studio-surface hover:border-blue-600/35 hover:shadow-md'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-slate-950">{card.title}</h2>
                {selected && (
                  <span className="text-xs font-semibold text-emerald-700">Sélectionné</span>
                )}
              </div>
              <p className="text-sm text-slate-600">{card.lead}</p>
              <ul className="space-y-2 text-sm text-slate-700">
                {card.points.map((pt) => (
                  <li key={pt} className="flex gap-2">
                    <span className="text-blue-700" aria-hidden="true">
                      —
                    </span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => onSelectPack(card.key)}
                className={`mt-auto min-h-11 w-full rounded-lg px-4 py-2 text-sm font-semibold transition-all active:scale-[0.985] cursor-pointer ${
                  selected
                    ? 'bg-blue-700 text-white hover:bg-blue-800'
                    : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                }`}
              >
                {selected
                  ? `${card.title.split(':')[0]} sélectionné`
                  : `Choisir le ${card.title.split(':')[0]}`}
              </button>
            </MotionBlock>
          );
        })}
      </div>

      <MotionBlock variant="scale" delay={0.14} className="space-y-3">
        <h2 className="text-lg font-bold text-slate-950">Comparatif détaillé</h2>
        <div className="overflow-x-auto rounded-2xl border border-slate-900/10 bg-white shadow-xs">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Fonctionnalité</th>
                <th className="px-4 py-3 font-semibold">Pack 1 : Site vitrine</th>
                <th className="px-4 py-3 font-semibold">Pack 2 : Site e-commerce</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {[
                ['Pages : Accueil, À propos, Services, Contact', 'Oui', 'Oui'],
                ['Logo et palette de couleurs IA', 'Oui', 'Oui'],
                ['Textes générés par l’IA à partir de la description', 'Oui', 'Oui'],
                ['Prévisualisation en direct et édition', 'Oui', 'Oui'],
                ['Vérification du domaine (RDAP) et publication', 'Oui', 'Oui'],
                ['Catalogue produits (données locales en v1)', 'Non', 'Oui'],
                ['Catégories, sous-catégories et filtres', 'Non', 'Oui'],
                ['Panier d’achat (localStorage)', 'Non', 'Oui'],
                ['Formulaire de commande', 'Non', 'Oui'],
                ['Paiement en ligne par carte (Stripe)', 'Non', 'Oui'],
              ].map(([feat, p1, p2]) => (
                <tr key={feat} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-slate-800">{feat}</td>
                  <td className="px-4 py-3 text-slate-600">{p1}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{p2}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </MotionBlock>

      <MotionBlock
        delay={0.18}
        className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5"
      >
        <button
          type="button"
          onClick={() => onGoToStep(1)}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          ← Retour au compte
        </button>
        <button
          type="button"
          onClick={handleContinue}
          disabled={saving}
          aria-busy={saving}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70 cursor-pointer"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {saving ? 'Enregistrement…' : 'Continuer vers le nom de domaine →'}
        </button>
      </MotionBlock>
    </div>
  );
}

/* ==========================================================================
   Step 3: Domain Check (RDAP)
   ========================================================================== */

export function Step3Domain({
  site,
  domainSimMode,
  onDomainSimModeChange,
  onUpdateSite,
  onSaveDomain,
  onGoToStep,
  onToast,
}: {
  site: SiteProject;
  domainSimMode: DomainSimMode;
  onDomainSimModeChange: (m: DomainSimMode) => void;
  onUpdateSite: (next: SiteProject) => void;
  /** Saves the chosen domain on the API (step 09); resolves to the French error, or null. */
  onSaveDomain: (site: SiteProject) => Promise<string | null>;
  onGoToStep: (step: number) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [nameInput, setNameInput] = useState(site.domain.name || '');
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const dom = site.domain;
  const isFr = dom.tld === '.fr';
  // T019: continuing needs a check result for the domain now in the form, whatever its status
  // (publishing needs « libre », step 8). A new name or extension calls for a new check.
  const typedDomain = `${sanitizeDomainLabel(nameInput)}${dom.tld}`;
  const hasResult = Boolean(dom.fullDomain && dom.status && dom.fullDomain === typedDomain);
  const isStale = Boolean(dom.fullDomain && dom.status && !hasResult);
  const afnicMissing = isFr && !dom.afnicAcknowledged;

  const runCheck = async (rawLabel: string, tld: string, fresh: boolean) => {
    const clean = sanitizeDomainLabel(rawLabel);
    if (!isValidDomainLabel(clean)) {
      setError(
        'Nom de domaine invalide : utilisez uniquement des lettres, chiffres et tirets (pas de « -- » en 3e et 4e position).',
      );
      return;
    }
    // Names the AFNIC charter forbids would read as « libre » (RDAP 404): refused before the check.
    const policyError = domainPolicyError(clean, tld);
    if (policyError) {
      setError(policyError);
      return;
    }
    setError('');
    const fullDomain = `${clean}${tld}`;
    setChecking(true);
    const outcome = await checkDomainAvailability(fullDomain, { fresh, simMode: domainSimMode });
    setChecking(false);

    // No result (refused, over the limit, server unreachable): the previous one stays.
    if (!outcome.ok) {
      setError(outcome.message);
      return;
    }

    onUpdateSite({
      ...site,
      domain: { ...dom, name: clean, tld, fullDomain, ...outcome.result },
    });
  };

  const handleContinue = async () => {
    if (!hasResult) {
      onToast('Vérifiez la disponibilité du nom de domaine avant de continuer.', 'error');
      return;
    }
    if (afnicMissing) {
      onToast('Veuillez confirmer les règles d’éligibilité AFNIC pour un domaine .fr.', 'error');
      return;
    }
    setSaving(true);
    const saveError = await onSaveDomain(site);
    setSaving(false);
    if (saveError) {
      onToast(saveError, 'error');
      return;
    }
    onGoToStep(4);
  };

  return (
    <div className="space-y-6">
      <MotionBlock variant="hero" className="space-y-2">
        <p className="font-mono text-xs text-slate-500">Étape 3 sur 8 · Nom de domaine</p>
        <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">
          Vérifiez la disponibilité de votre nom de domaine
        </h1>
        <p className="max-w-2xl text-sm text-slate-600">
          Notre serveur interroge directement le registre de l’extension via RDAP (par exemple{' '}
          <span className="font-mono text-xs">rdap.nic.fr</span> pour le .fr). Vérifiez un nom pour
          continuer : le résultat s’affiche avant l’étape suivante.
        </p>
      </MotionBlock>

      <MotionBlock variant="card" delay={0.07} className="studio-surface space-y-5 rounded-2xl p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runCheck(nameInput, dom.tld, false);
          }}
          className="space-y-3"
          noValidate
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1">
              <label htmlFor="rdom-name" className="text-sm font-semibold">
                Nom de domaine souhaité
              </label>
              <input
                id="rdom-name"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="boulangerie-martin"
                autoComplete="off"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-mono text-sm"
              />
            </div>

            <div className="w-full space-y-1 sm:w-36">
              <label htmlFor="rdom-tld" className="text-sm font-semibold">
                Extension
              </label>
              <select
                id="rdom-tld"
                value={dom.tld}
                onChange={(e) =>
                  onUpdateSite({
                    ...site,
                    domain: { ...dom, tld: e.target.value, name: sanitizeDomainLabel(nameInput) },
                  })
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm"
              >
                {DOMAIN_TLDS.map((tld) => (
                  <option key={tld} value={tld}>
                    {tld}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={checking}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {checking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{checking ? 'Vérification…' : 'Vérifier la disponibilité'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>Résultat conservé {DOMAIN_CACHE_MINUTES} minutes</span>
            <span aria-hidden="true">·</span>
            <span>{DOMAIN_CHECKS_PER_MINUTE} vérifications par minute au maximum</span>
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}
        </form>

        {isFr && (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            {/* Text approved on 2026-12-02 (decision `afnic-text-approval`), from the AFNIC naming
                charter of 2026-07-06; study in docs/spec/rdap-afnic.md. */}
            <h2 className="font-bold">Règles d’éligibilité de l’AFNIC pour un nom en .fr</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Un nom en .fr ne peut être enregistré ou renouvelé que par une personne physique qui
                réside, ou une personne morale (société, association…) qui a son siège ou son
                établissement principal, dans un pays de l’Union européenne, en Islande, au
                Liechtenstein, en Norvège ou en Suisse. C’est le lieu de résidence ou du siège qui
                compte, pas la nationalité.
              </li>
              <li>
                Le titulaire doit donner une identité, une adresse e-mail et un numéro de téléphone
                exacts, et les tenir à jour. L’AFNIC peut les vérifier à tout moment : sans
                justificatif, le nom peut être bloqué puis supprimé.
              </li>
              <li>
                Certains noms sont réservés, interdits ou soumis à un examen préalable de l’AFNIC,
                par exemple ceux qui reprennent le nom d’une collectivité ou d’un service public. «
                Libre » signifie qu’aucun nom identique n’est enregistré aujourd’hui, pas que
                l’enregistrement est garanti.
              </li>
              <li>
                Le nom est choisi sous votre responsabilité : il ne doit pas porter atteinte aux
                droits d’autrui (marques, noms commerciaux, noms de personnes).
              </li>
            </ul>
            <p>
              <a
                href="https://www.afnic.fr/observatoire-ressources/documents/charte-nommage/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700"
              >
                Lire la charte de nommage de l’AFNIC
                <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
              </a>
            </p>
            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-3 text-sm">
              <input
                type="checkbox"
                checked={dom.afnicAcknowledged}
                // A check in flight writes back the domain it started from, which would undo a
                // tick made meanwhile.
                disabled={checking}
                onChange={(e) =>
                  onUpdateSite({
                    ...site,
                    domain: { ...dom, afnicAcknowledged: e.target.checked },
                  })
                }
                className="mt-0.5 h-4 w-4 accent-blue-700"
              />
              <span>
                J’ai lu ces règles et je confirme que le titulaire du nom (moi-même ou mon
                entreprise) les respecte.
              </span>
            </label>
          </div>
        )}

        {dom.fullDomain && dom.status && (
          <div
            role="status"
            aria-live="polite"
            className={`space-y-2 rounded-xl border p-4 ${
              dom.status === 'libre'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : dom.status === 'pris'
                  ? 'border-red-200 bg-red-50 text-red-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-mono text-base font-semibold">{dom.fullDomain}</div>
                <div className="text-sm font-bold">
                  Statut :{' '}
                  {dom.status === 'libre'
                    ? 'Libre (à confirmer)'
                    : dom.status === 'pris'
                      ? 'Pris'
                      : 'Inconnu'}
                </div>
              </div>
              <div className="text-xs opacity-80 tabular-nums">
                Vérifié le {formatDateTimeFr(dom.checkedAt)}
                {dom.fromCache ? ` · Résultat en cache (${DOMAIN_CACHE_MINUTES} min)` : ''}
              </div>
            </div>
            <p className="text-sm">{dom.message}</p>
            {isStale && (
              <p className="text-sm font-semibold">
                Le nom ou l’extension a changé depuis cette vérification : relancez-la pour
                continuer.
              </p>
            )}
            {dom.status === 'inconnu' && (
              <button
                type="button"
                onClick={() => runCheck(dom.name, dom.tld, true)}
                className="min-h-11 rounded-lg border border-amber-400 bg-white px-3.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
              >
                Réessayer
              </button>
            )}
          </div>
        )}

        {import.meta.env.DEV && (
          <details className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <summary className="-my-1 cursor-pointer py-3 font-semibold text-slate-700">
              Options de test RDAP (développement uniquement)
            </summary>
            <div className="mt-3 space-y-2">
              <p className="text-xs text-slate-600">
                Envoyée au serveur avec la vérification ; ignorée en production. Une réponse simulée
                n’est ni mise en cache ni enregistrée avec le site.
              </p>
              <label htmlFor="rdom-sim" className="block text-xs font-semibold text-slate-700">
                Mode de consultation RDAP
              </label>
              <select
                id="rdom-sim"
                value={domainSimMode}
                onChange={(e) => onDomainSimModeChange(e.target.value as DomainSimMode)}
                className="min-h-11 w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="live">Réel — RDAP du registre, via le serveur</option>
                <option value="sim-404">Simuler HTTP 404 → libre (à confirmer)</option>
                <option value="sim-200">Simuler HTTP 200 → pris</option>
                <option value="sim-error">Simuler erreur réseau / 503 → inconnu</option>
              </select>
            </div>
          </details>
        )}
      </MotionBlock>

      <MotionBlock
        delay={0.14}
        className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5"
      >
        <button
          type="button"
          onClick={() => onGoToStep(2)}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          ← Retour au pack
        </button>
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            disabled={!hasResult || afnicMissing || saving || checking}
            aria-describedby={!hasResult || afnicMissing ? 'rdom-continue-hint' : undefined}
            onClick={handleContinue}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{saving ? 'Enregistrement…' : 'Continuer vers le logo et l’activité →'}</span>
          </button>
          {(!hasResult || afnicMissing) && (
            <p id="rdom-continue-hint" className="text-xs text-slate-600">
              {!hasResult
                ? 'Vérifiez la disponibilité du nom de domaine pour continuer.'
                : 'Confirmez les règles d’éligibilité AFNIC pour continuer.'}
            </p>
          )}
        </div>
      </MotionBlock>
    </div>
  );
}

/* ==========================================================================
   Step 4: Logo & Business Description
   ========================================================================== */

export function Step4Brand({
  site,
  onUpdateSite,
  onSave,
  onUploadLogo,
  onRemoveLogo,
  onGoToStep,
  onToast,
}: {
  site: SiteProject;
  onUpdateSite: (next: SiteProject) => void;
  /** Saves the business info on the API; resolves to the French error, or null. */
  onSave: (site: SiteProject) => Promise<string | null>;
  /** Uploads the logo to the API; resolves to the French error, or null. */
  onUploadLogo: (site: SiteProject, file: File) => Promise<string | null>;
  onRemoveLogo: (site: SiteProject) => Promise<string | null>;
  onGoToStep: (step: number) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [logoError, setLogoError] = useState('');
  const [logoBusy, setLogoBusy] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const maxChars = DESCRIPTION_MAX_LENGTH;

  const setBusiness = (field: keyof BusinessInfo, value: string) =>
    onUpdateSite({ ...site, business: { ...site.business, [field]: value } });

  const handleContinue = async () => {
    const errors = validateBusinessInfo(site);
    setFormErrors(errors);
    if (errors.length > 0) {
      onToast(errors[0], 'error');
      return;
    }
    setSaving(true);
    const error = await onSave(site);
    setSaving(false);
    if (error) {
      setFormErrors([error]);
      onToast(error, 'error');
      return;
    }
    onToast('Informations de l’entreprise enregistrées.', 'success');
    onGoToStep(5);
  };

  const handleLogoFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setLogoError('');
    // Quick check here; the API checks the real content (type, size, SVG sanitizing).
    const localError = checkImageFile(file);
    if (localError) {
      setLogoError(localError);
      input.value = '';
      return;
    }
    setLogoBusy(true);
    const error = await onUploadLogo(site, file);
    setLogoBusy(false);
    input.value = '';
    if (error) {
      setLogoError(error);
      return;
    }
    onToast('Logo téléversé avec succès.', 'success');
  };

  const handleRemoveLogo = async () => {
    setLogoError('');
    setLogoBusy(true);
    const error = await onRemoveLogo(site);
    setLogoBusy(false);
    if (error) setLogoError(error);
  };

  const applyExample = (key: 'food' | 'fashion' | 'craft') => {
    const map = {
      food: {
        name: 'Boulangerie Martin',
        activity: 'Boulangerie-pâtisserie artisanale',
        city: 'Bordeaux',
        postalCode: '33000',
        desc: 'Boulangerie et pâtisserie artisanale située à Bordeaux. Nous pétrissons chaque matin des pains au levain naturel, viennoiseries pur beurre et tartes de saison à partir de farines françaises locales.',
      },
      fashion: {
        name: 'Atelier Valois',
        activity: 'Boutique de vêtements et accessoires',
        city: 'Lyon',
        postalCode: '69002',
        desc: 'Boutique française indépendante de vêtements essentiels et d’accessoires durables basée à Lyon. Nous proposons des t-shirts en coton biologique, des robes en lin naturel, des sacs cabas et des montres classiques.',
      },
      craft: {
        name: 'Menuiserie Moreau',
        activity: 'Menuiserie et rénovation',
        city: 'Toulouse',
        postalCode: '31000',
        desc: 'Entreprise artisanale de menuiserie intérieure et de rénovation basée près de Toulouse. Nous réalisons des bibliothèques sur mesure, dressings, escaliers bois et poses de parquets avec devis gratuit.',
      },
    };
    const example = map[key];
    onUpdateSite({
      ...site,
      name: example.name,
      description: example.desc,
      business: {
        ...site.business,
        activity: example.activity,
        city: example.city,
        postalCode: example.postalCode,
      },
    });
    setFormErrors([]);
  };

  return (
    <div className="space-y-6">
      <MotionBlock variant="hero" className="space-y-2">
        <p className="font-mono text-xs text-slate-500">Étape 4 sur 8 · Identité et activité</p>
        <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">
          Ajoutez votre logo et décrivez votre entreprise
        </h1>
        <p className="max-w-2xl text-sm text-slate-600">
          Ces éléments permettent à l’IA de proposer un plan de site en français, des textes adaptés
          et une palette de couleurs cohérente.
        </p>
      </MotionBlock>

      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
        <MotionBlock
          variant="slide-left"
          delay={0.07}
          className="studio-surface space-y-4 rounded-2xl p-6"
        >
          <h2 className="text-lg font-bold text-slate-950">Logo de l’entreprise</h2>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3">
              {logoBusy ? (
                <Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-label="Envoi…" />
              ) : logoSrc(site.logo) ? (
                <img
                  src={logoSrc(site.logo)}
                  alt={site.logo.alt || 'Aperçu du logo'}
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <span className="text-center text-xs text-slate-500">Aucun logo</span>
              )}
            </div>
            <div className="flex-1 min-w-[200px] space-y-2">
              <label htmlFor="rlogo-file" className="block text-xs font-semibold">
                Téléverser un logo (PNG, JPG ou SVG — max 2 Mo)
              </label>
              <input
                id="rlogo-file"
                type="file"
                accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                onChange={handleLogoFile}
                disabled={logoBusy}
                aria-describedby={logoError ? 'rlogo-error' : undefined}
                className="min-h-11 w-full rounded-lg border border-slate-300 p-2 text-xs"
              />
              {site.logo.fileName && (
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                  <span className="truncate">
                    {site.logo.fileName} · {Math.max(1, Math.round(site.logo.sizeBytes / 1024))} Ko
                  </span>
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    disabled={logoBusy}
                    className="inline-flex min-h-11 items-center font-semibold text-red-700 underline cursor-pointer disabled:cursor-wait disabled:opacity-60"
                  >
                    Supprimer
                  </button>
                </div>
              )}
              {logoError && (
                <p id="rlogo-error" role="alert" className="text-xs font-medium text-red-700">
                  {logoError}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="rlogo-alt" className="text-xs font-semibold">
              Texte alternatif du logo{site.logo.url ? ' *' : ''}
            </label>
            <input
              id="rlogo-alt"
              value={site.logo.alt}
              required={Boolean(site.logo.url)}
              aria-invalid={Boolean(site.logo.url) && !site.logo.alt.trim()}
              aria-describedby="rlogo-alt-help"
              onChange={(e) =>
                onUpdateSite({ ...site, logo: { ...site.logo, alt: e.target.value } })
              }
              placeholder="Logo de la Boulangerie Martin"
              maxLength={LOGO_ALT_MAX_LENGTH}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
            <p id="rlogo-alt-help" className="text-xs text-slate-600">
              Lu à voix haute aux personnes aveugles ou malvoyantes : décrivez le logo en une courte
              phrase.
            </p>
          </div>

          <hr className="border-slate-200" />

          <div className="space-y-1">
            <label htmlFor="rsite-name" className="text-xs font-semibold">
              Nom commercial de l’entreprise *
            </label>
            <input
              id="rsite-name"
              value={site.name === 'Nouveau site' ? '' : site.name}
              onChange={(e) => onUpdateSite({ ...site, name: e.target.value || 'Nouveau site' })}
              placeholder="Ex. : Atelier Valois"
              required
              maxLength={NAME_MAX_LENGTH}
              autoComplete="organization"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="rsite-activity" className="text-xs font-semibold">
              Activité *
            </label>
            <input
              id="rsite-activity"
              value={site.business.activity}
              onChange={(e) => setBusiness('activity', e.target.value)}
              placeholder="Ex. : Boulangerie-pâtisserie artisanale"
              required
              maxLength={ACTIVITY_MAX_LENGTH}
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="rsite-style" className="text-xs font-semibold">
              Style visuel souhaité
            </label>
            <select
              id="rsite-style"
              value={site.style}
              onChange={(e) => onUpdateSite({ ...site, style: e.target.value as StylePreset })}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="moderne">Moderne et structuré</option>
              <option value="editorial">Éditorial et contrasté</option>
              <option value="chaleureux">Chaleureux et artisanal</option>
              <option value="minimaliste">Minimaliste et épuré</option>
            </select>
          </div>
        </MotionBlock>

        <MotionBlock
          variant="slide-right"
          delay={0.14}
          className="studio-surface space-y-4 rounded-2xl p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-950">Description en français *</h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {site.description.length} / {maxChars} caractères
            </span>
          </div>

          <div className="space-y-1">
            <label htmlFor="rbiz-desc" className="text-xs font-semibold text-slate-700">
              Présentez vos produits ou services, votre clientèle et votre ville
            </label>
            <textarea
              id="rbiz-desc"
              maxLength={maxChars}
              rows={8}
              value={site.description}
              onChange={(e) => onUpdateSite({ ...site, description: e.target.value })}
              placeholder="Exemple : Boutique indépendante de vêtements durables basée à Lyon…"
              className="w-full rounded-lg border border-slate-300 p-3.5 text-sm leading-relaxed"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs text-slate-500">Remplir rapidement un exemple :</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyExample('food')}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Boulangerie artisanale
              </button>
              <button
                type="button"
                onClick={() => applyExample('fashion')}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Boutique mode & accessoires
              </button>
              <button
                type="button"
                onClick={() => applyExample('craft')}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Artisan menuisier
              </button>
            </div>
          </div>
        </MotionBlock>
      </div>

      <MotionBlock
        variant="scale"
        delay={0.16}
        className="studio-surface space-y-4 rounded-2xl p-6"
      >
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-950">Coordonnées</h2>
          <p className="text-xs text-slate-500">
            Affichées sur la page Contact de votre site. Indiquez au moins une adresse e-mail ou un
            numéro de téléphone.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="rbiz-email" className="text-xs font-semibold">
              Adresse e-mail de contact
            </label>
            <input
              id="rbiz-email"
              type="email"
              value={site.business.email}
              onChange={(e) => setBusiness('email', e.target.value)}
              placeholder="contact@boulangerie-martin.fr"
              maxLength={254}
              autoComplete="email"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="rbiz-phone" className="text-xs font-semibold">
              Téléphone
            </label>
            <input
              id="rbiz-phone"
              type="tel"
              value={site.business.phone}
              onChange={(e) => setBusiness('phone', e.target.value)}
              placeholder="05 56 00 12 34"
              maxLength={PHONE_MAX_LENGTH}
              autoComplete="tel"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="rbiz-address" className="text-xs font-semibold">
              Adresse
            </label>
            <input
              id="rbiz-address"
              value={site.business.address}
              onChange={(e) => setBusiness('address', e.target.value)}
              placeholder="12 rue Sainte-Catherine"
              maxLength={ADDRESS_MAX_LENGTH}
              autoComplete="street-address"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="rbiz-postal" className="text-xs font-semibold">
              Code postal
            </label>
            <input
              id="rbiz-postal"
              value={site.business.postalCode}
              onChange={(e) => setBusiness('postalCode', e.target.value)}
              placeholder="33000"
              inputMode="numeric"
              maxLength={5}
              autoComplete="postal-code"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="rbiz-city" className="text-xs font-semibold">
              Ville
            </label>
            <input
              id="rbiz-city"
              value={site.business.city}
              onChange={(e) => setBusiness('city', e.target.value)}
              placeholder="Bordeaux"
              maxLength={CITY_MAX_LENGTH}
              autoComplete="address-level2"
              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
        </div>
        <p className="text-xs text-slate-500">* Champs obligatoires.</p>
      </MotionBlock>

      <MotionBlock
        variant="scale"
        delay={0.17}
        className="studio-surface space-y-4 rounded-2xl p-6"
      >
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-950">Réseaux sociaux (facultatif)</h2>
          <p className="text-xs text-slate-500">
            Affichés en bas de chaque page de votre site ; le numéro WhatsApp aussi sur la page
            Contact. Collez l’adresse de votre page ou laissez vide.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {SOCIAL_FIELDS.map((field) => (
            <div key={field} className="space-y-1">
              <label htmlFor={`rbiz-${field}`} className="text-xs font-semibold">
                {field === 'whatsapp' ? 'WhatsApp (numéro de mobile)' : SOCIAL_LABELS[field]}
              </label>
              <input
                id={`rbiz-${field}`}
                type={field === 'whatsapp' ? 'tel' : 'text'}
                value={site.business[field]}
                onChange={(e) => setBusiness(field, e.target.value)}
                placeholder={SOCIAL_PLACEHOLDERS[field]}
                maxLength={field === 'whatsapp' ? WHATSAPP_MAX_LENGTH : SOCIAL_URL_MAX_LENGTH}
                inputMode={field === 'whatsapp' ? 'tel' : 'url'}
                autoComplete={field === 'whatsapp' ? 'tel' : 'url'}
                spellCheck={false}
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          ))}
        </div>
      </MotionBlock>

      {formErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p className="font-semibold">Veuillez corriger les points suivants :</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {formErrors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      <MotionBlock
        delay={0.18}
        className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5"
      >
        <button
          type="button"
          onClick={() => onGoToStep(3)}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          ← Retour au domaine
        </button>
        <button
          type="button"
          onClick={handleContinue}
          disabled={saving}
          aria-busy={saving}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70 cursor-pointer"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {saving ? 'Enregistrement…' : 'Continuer vers la génération IA →'}
        </button>
      </MotionBlock>
    </div>
  );
}

/* ==========================================================================
   Step 5: AI Generation (with Schema Validation & Single Retry)
   ========================================================================== */

export function Step5Generate({
  site,
  onGenerate,
  onUpdateSite,
  onGoToStep,
  onToast,
}: {
  site: SiteProject;
  /** `POST /api/generate-site` on the site's API copy; rejects with an `ApiError`. */
  onGenerate: (site: SiteProject, simulate?: GenerationSimulation) => Promise<GenerationResult>;
  onUpdateSite: (next: SiteProject) => void;
  onGoToStep: (step: number) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [aiSimMode, setAiSimMode] = useState<AiSimMode>('normal');
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  /** The API refused the site's business info (400): offer to go back to step 4. */
  const [needsBusinessInfo, setNeedsBusinessInfo] = useState(false);
  // The site's first design (step 44, T090, decisions `design-at-creation` and
  // `design-at-creation-mockup`): chosen before the first plan only, the AI's pre-selected.
  const designs = useSiteDesigns(site.id, onToast);
  const [designChoice, setDesignChoice] = useState<'standard' | 'custom'>('custom');
  const [brief, setBrief] = useState('');
  /** A design was asked from this screen: its failure shows the standard-design fallback. */
  const [designAsked, setDesignAsked] = useState(false);
  const [designRefusal, setDesignRefusal] = useState<string | null>(null);

  // The server validates the output, retries once and saves the plan (step 07). Invalid output
  // never comes back, so whatever the API returns can go straight to the preview.
  const handleGenerate = async () => {
    if (loading) return;
    setLoading(true);
    setErrorMessage('');
    setNeedsBusinessInfo(false);
    setStatusMessage('Analyse de votre activité et création du plan de site…');

    // Dev only (decision `generation-sim`): the API ignores it in production anyway.
    const simulate = import.meta.env.DEV && aiSimMode !== 'normal' ? aiSimMode : undefined;

    // Only the first plan comes with a design: « Régénérer le plan » never uses a free design.
    const withDesign = !site.plan && designChoice === 'custom';
    try {
      const result = await onGenerate(site, simulate);
      onUpdateSite({
        ...site,
        name: !site.name || site.name === 'Nouveau site' ? result.plan.businessName : site.name,
        plan: result.plan,
        generationCount: result.generationCount,
      });
      setStatusMessage(
        result.attempts > 1
          ? 'La première réponse de l’IA était invalide : plan généré et validé après une nouvelle tentative automatique (1/1).'
          : 'Plan de site généré et validé avec succès.',
      );
      onToast('Plan de site généré avec succès.', 'success');
      if (withDesign) {
        // The plan is saved: the design request reads its name and colours. It answers at once
        // (202) and the hook follows the design; any refusal leaves the standard design.
        setDesignAsked(true);
        setDesignRefusal(null);
        const outcome = await designs.generate(brief, false);
        if (outcome === 'confirm') setDesignRefusal(DESIGN_MESSAGES.confirmRequired);
      }
    } catch (error) {
      setStatusMessage('');
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Une erreur inattendue est survenue pendant la génération du site.',
      );
      setNeedsBusinessInfo(error instanceof ApiError && error.status === 400);
    } finally {
      setLoading(false);
    }
  };

  const plan = site.plan;
  const designData = designs.data;
  const designGenerating = designData?.generating ?? false;
  const designFailure = designAsked && !designGenerating ? (designRefusal ?? designs.error) : null;
  const activeDesign = designData?.designs.find((d) => d.id === designData.activeDesignId);
  const showDesignChoice = !plan && !designGenerating;

  return (
    <div className="space-y-6">
      <MotionBlock variant="hero" className="space-y-2">
        <p className="font-mono text-xs text-slate-500">Étape 5 sur 8 · Génération IA</p>
        <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">
          Générez le plan complet de votre site
        </h1>
        <p className="max-w-2xl text-sm text-slate-600">
          Le serveur génère un plan de site structuré à partir de vos informations, puis le valide.
          En cas de réponse invalide, une nouvelle tentative automatique est faite avant d’afficher
          une erreur. Aucune clé d’API n’est présente dans le navigateur.
        </p>
      </MotionBlock>

      <MotionBlock variant="card" delay={0.07} className="studio-surface space-y-5 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-950">Paramètres envoyés au générateur</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>
                Pack :{' '}
                <strong className="text-slate-800">
                  {site.pack === 'ecommerce' ? 'Site e-commerce' : 'Site vitrine'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Style : <strong className="text-slate-800">{site.style}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Logo :{' '}
                <strong className="text-slate-800">
                  {logoSrc(site.logo) ? 'Fourni' : 'Non fourni'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Générations :{' '}
                <strong className="text-slate-800">{site.generationCount || 0}</strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleGenerate}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-gradient-to-b from-blue-600 to-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:from-blue-700 hover:to-blue-800 active:scale-[0.985] disabled:opacity-50 cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>
              {loading
                ? 'Génération en cours…'
                : plan
                  ? 'Régénérer le plan'
                  : 'Générer mon site avec l’IA'}
            </span>
          </button>
        </div>

        {showDesignChoice && (
          <fieldset className="space-y-3" disabled={loading}>
            <legend className="pb-3 text-base font-bold text-slate-950">Design du site</legend>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <DesignChoice
                checked={designChoice === 'standard'}
                onSelect={() => setDesignChoice('standard')}
                title="Design standard"
                text="Le modèle de votre secteur, prêt tout de suite. Vous pourrez demander un design IA plus tard dans l’onglet « Design »."
              />
              <DesignChoice
                checked={designChoice === 'custom'}
                onSelect={() => setDesignChoice('custom')}
                title="Design sur mesure par l’IA"
                badge="Unique"
                text="Un design créé pour votre site seul. Comptez quelques minutes : vous pouvez continuer pendant ce temps."
                note={`Compte pour 1 de vos ${FREE_CUSTOM_DESIGNS} designs gratuits`}
              />
            </div>
            {designChoice === 'custom' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <DesignBriefField value={brief} onChange={setBrief} disabled={loading} />
              </div>
            )}
          </fieldset>
        )}

        {plan && !designGenerating && designData && (
          <p className="text-sm text-slate-700">
            Design du site :{' '}
            <strong className="text-slate-900">
              {activeDesign ? designLabel(activeDesign.number) : STANDARD_DESIGN_LABEL}
            </strong>{' '}
            · à changer dans l’onglet « Design » de l’aperçu.
          </p>
        )}

        {loading && (
          <MotionBlock
            variant="item"
            className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950"
          >
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
            <span>{statusMessage}</span>
          </MotionBlock>
        )}

        {!loading && statusMessage && (
          <MotionBlock
            variant="item"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"
          >
            {statusMessage}
          </MotionBlock>
        )}

        <div aria-live="polite" className="empty:hidden">
          {designGenerating && (
            <p className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-relaxed text-blue-950">
              <Loader2
                className="mt-0.5 h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>{DESIGN_MESSAGES.creating}</span>
            </p>
          )}
          {designAsked && !designGenerating && !designFailure && activeDesign && (
            <p className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
              <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{DESIGN_MESSAGES.ready}</span>
            </p>
          )}
        </div>

        {designFailure && (
          <div
            role="alert"
            className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <p className="font-bold">{DESIGN_MESSAGES.standardFallback}</p>
            <p>{designFailure}</p>
            <p>{DESIGN_MESSAGES.retryInDesignTab}</p>
          </div>
        )}

        {!loading && errorMessage && (
          <MotionBlock
            variant="item"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950"
          >
            <div role="alert">
              <p className="font-bold">Échec de la génération IA</p>
              <p className="mt-1">{errorMessage}</p>
              {needsBusinessInfo && (
                <button
                  type="button"
                  onClick={() => onGoToStep(4)}
                  className="mt-3 min-h-11 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-900 hover:bg-red-100 cursor-pointer"
                >
                  Compléter les informations de l’entreprise
                </button>
              )}
            </div>
          </MotionBlock>
        )}

        {import.meta.env.DEV && (
          <details className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <summary className="-my-1 cursor-pointer py-3 font-semibold text-slate-700">
              Simulation de sortie IA invalide (développement uniquement)
            </summary>
            <div className="mt-3 space-y-2">
              <p className="text-xs text-slate-600">
                Envoyée au serveur avec la demande de génération ; ignorée en production.
              </p>
              <label htmlFor="rai-sim" className="block text-xs font-semibold text-slate-700">
                Comportement du générateur
              </label>
              <select
                id="rai-sim"
                value={aiSimMode}
                onChange={(e) => setAiSimMode(e.target.value as AiSimMode)}
                className="min-h-11 w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="normal">Normal — JSON valide dès la 1re tentative</option>
                <option value="invalid-once">
                  Sortie invalide (1er essai) → nouvelle tentative auto réussie
                </option>
                <option value="invalid-always">
                  Sortie invalide persistante → 1 tentative puis message d’erreur
                </option>
              </select>
            </div>
          </details>
        )}

        {plan && (
          <MotionBlock
            variant="scale"
            className="studio-dark-panel space-y-5 rounded-2xl p-6 text-slate-100"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="font-mono text-xs text-blue-300">Plan JSON validé</p>
                <h2 className="text-xl font-bold text-white">{plan.businessName}</h2>
                <p className="text-sm text-slate-300">{plan.tagline}</p>
              </div>

              <div className="flex flex-wrap gap-3 text-xs">
                {(
                  [
                    ['Principale', plan.palette.primary],
                    ['Secondaire', plan.palette.secondary],
                    ['Accent', plan.palette.accent],
                  ] as const
                ).map(([label, hex], idx) => (
                  <MotionBlock
                    key={label}
                    variant="item"
                    delay={idx * 0.05}
                    className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5"
                  >
                    <span
                      className="h-5 w-5 rounded border border-white/25"
                      style={{ backgroundColor: sanitizeHexColor(hex, '#1d4ed8') }}
                    />
                    <span className="text-slate-300">
                      {label} : <span className="font-mono text-white">{hex}</span>
                    </span>
                  </MotionBlock>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {plan.pages[0].sections
                .filter((section) => section.type !== 'footer')
                .map((section, idx) => ({
                  label: `${String(idx + 1).padStart(2, '0')} · ${SECTION_LABELS[section.type] ?? section.type}`,
                  detail: sectionSummary(section),
                }))
                .map((pg, idx) => (
                  <MotionBlock
                    key={pg.label}
                    variant="item"
                    delay={0.08 + idx * 0.05}
                    className="rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm"
                  >
                    <p className="font-mono text-xs text-blue-300">{pg.label}</p>
                    <p className="mt-1 font-medium text-white">{pg.detail}</p>
                  </MotionBlock>
                ))}
            </div>
          </MotionBlock>
        )}
      </MotionBlock>

      <MotionBlock
        delay={0.14}
        className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5"
      >
        <button
          type="button"
          onClick={() => onGoToStep(4)}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          ← Retour au logo et à l’activité
        </button>
        <button
          type="button"
          disabled={!plan}
          onClick={() => onGoToStep(6)}
          className="min-h-11 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
        >
          Ouvrir l’aperçu en direct →
        </button>
      </MotionBlock>
    </div>
  );
}

/** One option of Step 5's « Design du site » (a radio card, the whole card is the label). */
function DesignChoice({
  checked,
  onSelect,
  title,
  text,
  badge,
  note,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  text: string;
  badge?: string;
  note?: string;
}) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border bg-white p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-700 ${
        checked
          ? 'border-blue-700 bg-blue-50 ring-1 ring-blue-700'
          : 'border-slate-300 hover:border-slate-400'
      }`}
    >
      <input
        type="radio"
        name="site-design-choice"
        checked={checked}
        onChange={onSelect}
        className="mt-0.5 h-5 w-5 shrink-0 accent-blue-700"
      />
      <span className="space-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-slate-950">{title}</span>
          {badge && (
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-900">
              {badge}
            </span>
          )}
        </span>
        <span className="block text-sm leading-relaxed text-slate-600">{text}</span>
        {note && <span className="block text-xs text-slate-700">{note}</span>}
      </span>
    </label>
  );
}

/* ==========================================================================
   Step 8: Publish on the site's subdomain (step 13)
   ========================================================================== */

export function Step8Publish({
  site,
  domainSimMode,
  onUpdateSite,
  onSaveDomain,
  onGoToStep,
  onGoToSites,
  onSetStatus,
  onToast,
  billingReturn = null,
  onBillingLoaded,
  suspended = false,
}: {
  site: SiteProject;
  domainSimMode: DomainSimMode;
  /**
   * `?paiement=` the payment came back with (step 45; `retour` and `payer` since step 50), or null.
   */
  billingReturn?: string | null;
  /** The subscription's fresh state, for the banner above the step (step 45, T093). */
  onBillingLoaded?: (siteId: string, billing: SiteBillingSummary) => void;
  /** Published, but blocked for its unpaid subscription (step 45, T093). */
  suspended?: boolean;
  onUpdateSite: (next: SiteProject) => void;
  /**
   * Publishes (or republishes) or unpublishes the site on the API (step 13); the French error to
   * show, or null.
   */
  onSetStatus: (site: SiteProject, status: SiteStatus) => Promise<string | null>;
  /** Saves the domain on the API so its status follows the re-check (step 09). */
  onSaveDomain: (site: SiteProject) => Promise<string | null>;
  onGoToStep: (step: number) => void;
  onGoToSites: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [checking, setChecking] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const dom = site.domain;
  const hasDomain = Boolean(dom.fullDomain);
  const hasPlan = Boolean(site.plan);
  const isPublished = site.status === 'published';
  // T025: the API refuses to publish an image or a logo without a text alternative.
  const altIssues = [
    ...(site.logo.url && !site.logo.alt.trim() ? [PUBLISH_MESSAGES.logoAltRequired] : []),
    ...(site.plan && missingImageAlts(site.plan).length > 0
      ? [PUBLISH_MESSAGES.imageAltRequired]
      : []),
  ];
  const canPublish = hasPlan && altIssues.length === 0;

  /** `fresh` skips the server's cache (« Re-vérifier maintenant », « Réessayer »). */
  const recheckDomain = async (fresh: boolean) => {
    if (!dom.fullDomain) return null;
    setChecking(true);
    const outcome = await checkDomainAvailability(dom.fullDomain, {
      fresh,
      simMode: domainSimMode,
    });
    setChecking(false);
    if (!outcome.ok) {
      onToast(outcome.message, 'error');
      return null;
    }
    const updated: SiteProject = { ...site, domain: { ...dom, ...outcome.result } };
    onUpdateSite(updated);
    // Keeps the site's saved status in step with this check; a failure only warns.
    void onSaveDomain(updated).then((saveError) => {
      if (saveError) onToast(saveError, 'error');
    });
    return updated;
  };

  /**
   * Publishes on the site's subdomain, republishes the current draft (decision `publish-model`),
   * or unpublishes. The chosen domain isn't needed yet: it is attached in step 26.
   */
  const changeStatus = async (status: SiteStatus) => {
    setPublishing(true);
    const error = await onSetStatus(site, status);
    setPublishing(false);
    if (error) {
      onToast(error, 'error');
      return;
    }
    onToast(
      status === 'draft'
        ? 'Le site a été dépublié : il n’est plus accessible en ligne.'
        : isPublished
          ? 'Vos modifications sont publiées.'
          : 'Votre site est publié.',
      'success',
    );
  };

  /** The public address, opened in a new tab. */
  const publicLink = site.publicUrl && (
    <a
      href={site.publicUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`break-all font-mono underline underline-offset-4 ${
        isPublished ? 'text-blue-300 hover:text-blue-200' : 'text-blue-700 hover:text-blue-800'
      }`}
    >
      {site.publicUrl}
    </a>
  );

  return (
    <div className="space-y-6">
      <MotionBlock variant="hero" className="space-y-2">
        <p className="font-mono text-xs text-slate-500">Étape 8 sur 8 · Publication</p>
        <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl">Publiez votre site web</h1>
        <p className="max-w-2xl text-sm text-slate-600">
          Mettez votre site en ligne sur son adresse SiteForge, republiez-le après vos modifications
          ou dépubliez-le à tout moment.
        </p>
      </MotionBlock>

      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
        <MotionBlock
          variant="slide-left"
          delay={0.07}
          className="studio-surface space-y-4 rounded-2xl p-6"
        >
          <h2 className="text-lg font-bold text-slate-950">Contrôle avant publication</h2>
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Plan de site généré</span>
              <span className={`font-semibold ${hasPlan ? 'text-emerald-700' : 'text-red-700'}`}>
                {hasPlan ? 'Prêt' : 'Manquant (étape 5)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Textes alternatifs des images</span>
              <span
                className={`font-semibold ${altIssues.length === 0 ? 'text-emerald-700' : 'text-red-700'}`}
              >
                {altIssues.length === 0 ? 'Complets' : 'À compléter'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Nom de domaine</span>
              <span className="font-mono text-xs">
                {hasDomain ? dom.fullDomain : 'Non configuré'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Disponibilité (RDAP)</span>
              <span
                className={`font-semibold ${
                  dom.status === 'libre'
                    ? 'text-emerald-700'
                    : dom.status === 'pris'
                      ? 'text-red-700'
                      : 'text-amber-700'
                }`}
              >
                {dom.status === 'libre'
                  ? 'Libre'
                  : dom.status === 'pris'
                    ? 'Pris'
                    : dom.status === 'inconnu'
                      ? 'Inconnu'
                      : 'Non vérifié'}
              </span>
            </div>
            {dom.tld === '.fr' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Éligibilité AFNIC (.fr)</span>
                <span
                  className={`font-semibold ${dom.afnicAcknowledged ? 'text-emerald-700' : 'text-amber-700'}`}
                >
                  {dom.afnicAcknowledged ? 'Confirmée' : 'À valider à l’étape 3'}
                </span>
              </div>
            )}
            {site.pack === 'ecommerce' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Catalogue e-commerce</span>
                <span className="tabular-nums">
                  {getActiveProducts(site).length} produit(s) actif(s)
                </span>
              </div>
            )}
          </div>

          <p className="text-xs text-slate-500">
            Le nom de domaine choisi sera rattaché à votre site dans une prochaine version. En
            attendant, votre site est publié sur son adresse SiteForge.
          </p>

          {hasDomain ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={checking}
                onClick={() => recheckDomain(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                {checking && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>{checking ? 'Vérification…' : 'Re-vérifier le domaine maintenant'}</span>
              </button>
              {dom.status === 'inconnu' && (
                <button
                  type="button"
                  onClick={() => recheckDomain(true)}
                  className="min-h-11 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-950 cursor-pointer"
                >
                  Réessayer
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onGoToStep(3)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Configurer un domaine
            </button>
          )}
        </MotionBlock>

        <MotionBlock
          variant="slide-right"
          delay={0.14}
          className={`space-y-4 rounded-2xl p-6 ${
            site.status === 'published' ? 'studio-dark-panel text-slate-100' : 'studio-surface'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              className={`text-lg font-bold ${site.status === 'published' ? 'text-white' : 'text-slate-950'}`}
            >
              Statut de publication
            </h2>
            <span
              className={`text-xs font-semibold ${!isPublished ? 'text-slate-600' : suspended ? 'text-red-300' : 'text-emerald-400'}`}
            >
              {!isPublished ? 'Brouillon' : suspended ? 'Suspendu' : 'Publié'}
            </span>
          </div>

          {isPublished ? (
            <>
              <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/[0.05] p-4 text-sm text-slate-200">
                <p className="font-bold text-white">
                  {suspended ? 'Votre site est suspendu' : 'Votre site est en ligne'}
                </p>
                <p>Adresse : {publicLink}</p>
                <p className="text-xs text-slate-400 tabular-nums">
                  {suspended ? 'Publié le' : 'En ligne depuis le'}{' '}
                  {formatDateTimeFr(site.publishedAt)}
                  {site.lastPublishedAt && site.lastPublishedAt !== site.publishedAt && (
                    <> · dernière publication le {formatDateTimeFr(site.lastPublishedAt)}</>
                  )}
                </p>
              </div>
              <p className="text-xs text-slate-400">
                Les modifications faites depuis la dernière publication restent en brouillon :
                cliquez sur « Republier » pour les mettre en ligne.
              </p>
              <div className="flex flex-wrap gap-2.5">
                {site.publicUrl && (
                  <a
                    href={site.publicUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-white px-5 py-2 text-sm font-semibold text-slate-950 transition-all hover:bg-slate-100 active:scale-[0.985]"
                  >
                    <span>Ouvrir le site publié</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only">(nouvel onglet)</span>
                  </a>
                )}
                <button
                  type="button"
                  disabled={!canPublish || publishing}
                  onClick={() => changeStatus('published')}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 disabled:opacity-50 cursor-pointer"
                >
                  {publishing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Republier</span>
                </button>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => changeStatus('draft')}
                  className="min-h-11 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-200 hover:bg-red-500/20 disabled:opacity-50 cursor-pointer"
                >
                  Dépublier
                </button>
              </div>
              {altIssues.map((issue) => (
                <p key={issue} className="text-xs text-red-300">
                  {issue}
                </p>
              ))}
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                La publication met en ligne la version actuelle de votre site. Vos modifications
                suivantes resteront en brouillon jusqu’à ce que vous le republiiez.
              </p>
              {site.subdomain ? (
                <p className="text-sm text-slate-600">
                  Adresse réservée pour votre site : {publicLink}
                </p>
              ) : (
                <p className="text-sm text-slate-600">
                  Une adresse lui sera attribuée à partir de votre nom de domaine ou du nom de votre
                  entreprise.
                </p>
              )}
              <button
                type="button"
                disabled={!canPublish || publishing}
                onClick={() => changeStatus('published')}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-blue-600 to-blue-700 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:from-blue-700 hover:to-blue-800 active:scale-[0.985] disabled:opacity-50 cursor-pointer"
              >
                {publishing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{publishing ? 'Publication…' : 'Publier mon site'}</span>
              </button>
              {!hasPlan && (
                <p className="text-xs text-red-700">
                  Générez d’abord votre site (étape 5) pour pouvoir le publier.
                </p>
              )}
              {altIssues.map((issue) => (
                <p key={issue} className="text-xs text-red-700">
                  {issue}
                </p>
              ))}
            </>
          )}
        </MotionBlock>
      </div>

      <MotionBlock delay={0.16}>
        <SiteBillingPanel
          siteId={site.id}
          siteName={site.plan?.businessName || site.name}
          packLabel={billingPackLabel(site.pack)}
          isPublished={isPublished}
          returnResult={billingReturn}
          onToast={onToast}
          onLoaded={onBillingLoaded}
        />
      </MotionBlock>

      <MotionBlock
        delay={0.18}
        className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5"
      >
        <button
          type="button"
          onClick={() => onGoToStep(site.pack === 'ecommerce' ? 7 : 6)}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          ← Retour
        </button>
        <button
          type="button"
          onClick={onGoToSites}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          Voir tous mes sites
        </button>
      </MotionBlock>
    </div>
  );
}

/** One line describing a section in the step 5 summary. */
function sectionSummary(section: PlanSection): string {
  switch (section.type) {
    case 'services':
      return `${section.content.title} (${section.content.items.length} prestations)`;
    case 'contact':
      return [section.content.email, section.content.phone].filter(Boolean).join(' · ');
    case 'footer':
      return section.content.text;
    default:
      return section.content.title;
  }
}
