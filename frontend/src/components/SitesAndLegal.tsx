import { ExternalLink } from 'lucide-react';
import type { AuthClient } from '../lib/api';
import type { SiteProject } from '../types/builder';
import { formatDateTimeFr, logoSrc } from '../lib/storage';
import { MotionBlock } from './MotionBlock';

interface SitesDashboardProps {
  user: AuthClient | null;
  sites: SiteProject[];
  activeSiteId: string | null;
  onCreateSite: () => void;
  onOpenSite: (siteId: string, step: number) => void;
  onDeleteSite: (site: SiteProject) => void;
  onExportGdpr: () => void;
  onGoToLogin: () => void;
}

export function SitesDashboard({
  user,
  sites,
  activeSiteId,
  onCreateSite,
  onOpenSite,
  onDeleteSite,
  onExportGdpr,
  onGoToLogin,
}: SitesDashboardProps) {
  if (!user) {
    return (
      <MotionBlock className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
        <h1 className="text-2xl font-bold text-slate-950">Connexion requise</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Connectez-vous ou créez un compte pour consulter et gérer vos sites.
        </p>
        <button
          type="button"
          onClick={onGoToLogin}
          className="mt-5 min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
        >
          Aller à la connexion
        </button>
      </MotionBlock>
    );
  }

  return (
    <div className="space-y-6">
      <MotionBlock variant="hero" className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-xs text-slate-500">Espace client · {user.name}</p>
          <h1 className="text-3xl font-bold text-slate-950 sm:text-4xl tabular-nums">
            Mes sites ({sites.length})
          </h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Un compte peut gérer plusieurs sites vitrines ou e-commerce indépendamment.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onExportGdpr}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
          >
            Télécharger mes données
          </button>
          <button
            type="button"
            onClick={onCreateSite}
            className="min-h-[40px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            Créer un nouveau site
          </button>
        </div>
      </MotionBlock>

      {sites.length === 0 ? (
        <MotionBlock className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <h2 className="text-xl font-bold">Aucun site pour le moment</h2>
          <p className="mt-2 text-sm text-slate-600">
            Créez votre premier site vitrine ou boutique en ligne en quelques minutes.
          </p>
          <button
            type="button"
            onClick={onCreateSite}
            className="mt-5 min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            Créer mon premier site
          </button>
        </MotionBlock>
      ) : (
        <div className="space-y-4">
          {sites.map((site, idx) => (
            <MotionBlock
              key={site.id}
              variant="card"
              interactive
              delay={idx * 0.06}
              className="studio-surface flex flex-col gap-4 rounded-2xl p-5 transition-colors hover:border-blue-600/35"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-600">
                    {logoSrc(site.logo) ? (
                      <img
                        src={logoSrc(site.logo)}
                        alt={site.logo.alt || site.name}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      (site.name || 'S').slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold text-slate-950">
                      {site.plan ? site.plan.businessName : site.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>
                        {site.pack === 'ecommerce'
                          ? 'Pack 2 : Site e-commerce'
                          : 'Pack 1 : Site vitrine'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {site.domain.fullDomain || 'Domaine non défini'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${site.status === 'published' ? 'text-emerald-700' : 'text-slate-600'}`}
                      >
                        {site.status === 'published' ? 'Publié' : 'Brouillon'}
                      </span>
                      {site.id === activeSiteId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-blue-700">Actif</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  Mis à jour le {formatDateTimeFr(site.updatedAt)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenSite(site.id, site.plan ? 6 : 2)}
                    className="min-h-[36px] rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                  >
                    {site.plan ? 'Modifier dans l’aperçu' : 'Continuer l’assistant'}
                  </button>
                  {site.pack === 'ecommerce' && (
                    <button
                      type="button"
                      onClick={() => onOpenSite(site.id, 7)}
                      className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer tabular-nums"
                    >
                      Catalogue ({site.products.length})
                    </button>
                  )}
                  {site.status === 'published' && site.publicUrl && (
                    <a
                      href={site.publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-50"
                    >
                      <span>Voir le site publié</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      <span className="sr-only">(nouvel onglet)</span>
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteSite(site)}
                  className="min-h-[36px] rounded-lg border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  Supprimer le site
                </button>
              </div>
            </MotionBlock>
          ))}
        </div>
      )}
    </div>
  );
}

export function LegalPage({
  type,
  onBack,
}: {
  type: 'mentions' | 'cgu' | 'confidentialite';
  onBack: () => void;
}) {
  const isMentions = type === 'mentions';
  const isCgu = type === 'cgu';
  return (
    <MotionBlock variant="scale" className="studio-surface max-w-3xl space-y-5 rounded-2xl p-7">
      <p className="font-mono text-xs text-slate-500">
        {isMentions
          ? 'Document juridique provisoire · Mentions légales'
          : isCgu
            ? 'Document juridique provisoire'
            : 'Document juridique provisoire · RGPD'}
      </p>
      <h1 className="text-3xl font-bold text-slate-950">
        {isMentions
          ? 'Mentions légales'
          : isCgu
            ? 'Conditions générales d’utilisation'
            : 'Politique de confidentialité'}
      </h1>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <strong>[Texte juridique à fournir]</strong> Ce document est un contenu provisoire destiné
        au prototype. Les mentions légales et conditions définitives doivent être fournies avant la
        mise en production.
      </div>

      {isMentions ? (
        <div className="space-y-4 text-sm leading-relaxed text-slate-600">
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">1. Éditeur du site</h2>
            <p>
              Nom de votre société — raison sociale, forme juridique, adresse du siège social,
              numéro SIRET/RCS et directeur de publication à compléter.
            </p>
          </section>
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">2. Hébergement</h2>
            <p>
              Coordonnées complètes de l’hébergeur retenu à compléter avant la mise en production.
            </p>
          </section>
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">3. Contact</h2>
            <p>Adresse e-mail de contact professionnel et téléphone à renseigner.</p>
          </section>
        </div>
      ) : isCgu ? (
        <div className="space-y-4 text-sm leading-relaxed text-slate-600">
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">1. Objet du service</h2>
            <p>
              Atelier Web permet aux entreprises françaises de concevoir un site vitrine (Pack 1) ou
              un site e-commerce (Pack 2) sans compétences techniques.
            </p>
          </section>
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">
              2. Propriété intellectuelle des contenus
            </h2>
            <p>
              Les logos, images, descriptions et fiches produits téléversés par le client demeurent
              son entière propriété.
            </p>
          </section>
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">
              3. Noms de domaine et paiement en ligne
            </h2>
            <p>
              Les vérifications RDAP sont indicatives. Le paiement en ligne n’est pas activé en
              version 1 (« Bientôt disponible »).
            </p>
          </section>
        </div>
      ) : (
        <div className="space-y-4 text-sm leading-relaxed text-slate-600">
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">1. Où sont stockées les données</h2>
            <p>
              Votre compte, vos sites, leurs images, le catalogue et les commandes sont enregistrés
              sur le serveur de l’application (base de données et fichiers). Seul le panier des
              visiteurs d’une boutique reste dans leur navigateur (
              <span className="font-mono text-xs">localStorage</span>).
            </p>
          </section>
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">2. Sécurité des mots de passe</h2>
            <p>
              Les mots de passe sont hachés sur le serveur avec{' '}
              <span className="font-mono text-xs">Argon2id</span> et ne sont jamais enregistrés en
              clair.
            </p>
          </section>
          <section className="space-y-1">
            <h2 className="text-base font-bold text-slate-950">3. Droits RGPD et suppression</h2>
            <p>
              Exportez vos données à tout moment en JSON via « Télécharger mes données ». La
              suppression d’un site efface ses données et images (un délai de récupération de 30
              jours est envisagé en production, à confirmer).
            </p>
          </section>
        </div>
      )}

      <div className="pt-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          Retour à l’accueil
        </button>
      </div>
    </MotionBlock>
  );
}
