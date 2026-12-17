import type { ReactNode } from 'react';
import { RECOVERY_DAYS, TERMS_VERSION } from '@siteforge/shared';
import { MotionBlock } from './MotionBlock';

export type LegalPageType = 'mentions' | 'cgu' | 'confidentialite';

const LEGAL_PAGE_TYPES: readonly LegalPageType[] = ['mentions', 'cgu', 'confidentialite'];

/** `#cgu` → `cgu`: the sign-up form links to the legal pages by hash, in a new tab (T026). */
export function legalPageFromHash(hash: string): LegalPageType | null {
  const key = hash.replace(/^#/, '');
  return (LEGAL_PAGE_TYPES as readonly string[]).includes(key) ? (key as LegalPageType) : null;
}

/** A fact the user hasn't given yet (decision `legal-entity`); filled in with T066. */
function ToComplete({ what }: { what: string }) {
  return <mark className="rounded bg-amber-100 px-1 text-amber-950">[à compléter : {what}]</mark>;
}

interface LegalSection {
  title: string;
  body: ReactNode;
}

const SECTION_CLASS = 'space-y-2';

const MENTIONS_SECTIONS: LegalSection[] = [
  {
    title: '1. Éditeur du service',
    body: (
      <>
        <p>
          Le service Atelier Web est édité par <ToComplete what="raison sociale" />,{' '}
          <ToComplete what="forme juridique et capital social" />, immatriculée sous le numéro SIRET{' '}
          <ToComplete what="SIRET" /> (<ToComplete what="RCS ou RNE" />
          ), dont le siège social est situé <ToComplete what="adresse du siège" />.
        </p>
        <p>
          Numéro de TVA intracommunautaire :{' '}
          <ToComplete what="numéro de TVA ou « non assujetti »" />.
        </p>
        <p>
          Directeur de la publication : <ToComplete what="nom du directeur de la publication" />.
        </p>
        <p>
          Contact : <ToComplete what="adresse e-mail de contact" />, <ToComplete what="téléphone" />
          .
        </p>
      </>
    ),
  },
  {
    title: '2. Hébergement',
    body: (
      <p>
        Le service et les sites publiés par nos clients sont hébergés par{' '}
        <ToComplete what="nom de l’hébergeur" />, <ToComplete what="adresse de l’hébergeur" />,{' '}
        <ToComplete what="téléphone de l’hébergeur" />.
      </p>
    ),
  },
  {
    title: '3. Sites publiés par nos clients',
    body: (
      <p>
        Chaque site publié avec Atelier Web (sur un sous-domaine du service ou sur le nom de domaine
        du client) est édité par le client qui l’a créé. Ce client est responsable de son contenu et
        doit y faire figurer ses propres mentions légales. Atelier Web en est l’hébergeur au sens de
        l’article 6 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie
        numérique (LCEN). Pour signaler un contenu manifestement illicite sur l’un de ces sites,
        écrivez à <ToComplete what="adresse e-mail de signalement" /> en indiquant l’adresse de la
        page, le contenu en cause et les raisons pour lesquelles il vous paraît illicite.
      </p>
    ),
  },
  {
    title: '4. Propriété intellectuelle',
    body: (
      <p>
        Les éléments du service Atelier Web (textes, interface, logiciels, marques) sont protégés
        par le droit de la propriété intellectuelle. Toute reproduction sans autorisation est
        interdite. Les contenus des sites de nos clients restent leur propriété (voir les CGU).
      </p>
    ),
  },
  {
    title: '5. Données personnelles',
    body: (
      <p>
        Le traitement de vos données personnelles est décrit dans la Politique de confidentialité.
      </p>
    ),
  },
];

const CGU_SECTIONS: LegalSection[] = [
  {
    title: '1. Objet',
    body: (
      <p>
        Les présentes conditions générales d’utilisation (CGU) régissent l’utilisation du service
        Atelier Web, édité par <ToComplete what="raison sociale" /> (« nous »), par toute personne
        qui crée un compte (« le client »). Atelier Web permet de créer, modifier et publier un site
        vitrine (Pack 1) ou un site e-commerce sans paiement en ligne (Pack 2), avec l’aide d’un
        outil de génération de textes par intelligence artificielle.
      </p>
    ),
  },
  {
    title: '2. Acceptation et modification des CGU',
    body: (
      <>
        <p>
          La création d’un compte suppose l’acceptation des présentes CGU et de la Politique de
          confidentialité, en cochant la case prévue à cet effet. Nous conservons la date de cette
          acceptation et la version des CGU acceptée.
        </p>
        <p>
          Nous pouvons modifier les CGU. Le client est informé de toute modification importante
          avant son entrée en vigueur ; s’il la refuse, il peut supprimer son compte.
        </p>
      </>
    ),
  },
  {
    title: '3. Compte client',
    body: (
      <>
        <p>
          Le service s’adresse aux professionnels (entreprises, entrepreneurs individuels,
          associations) agissant pour leur activité. Le client doit être majeur et fournir des
          informations exactes. Il est responsable de la confidentialité de son mot de passe et de
          toute utilisation de son compte ; il nous signale sans délai toute utilisation non
          autorisée.
        </p>
      </>
    ),
  },
  {
    title: '4. Description du service',
    body: (
      <>
        <p>
          À partir des informations saisies par le client (activité, description, coordonnées,
          logo), le service propose un site composé de sections que le client peut modifier avant de
          le publier. Le site publié est accessible sur un sous-domaine du service. Le Pack 2 ajoute
          un catalogue (catégories, produits, prix, stock), un panier et la prise de commandes ; le
          paiement en ligne n’est pas disponible à ce jour.
        </p>
        <p>
          Les tarifs et les modalités de paiement de l’abonnement sont :{' '}
          <ToComplete what="tarifs, durée, facturation et résiliation de l’abonnement" />.
        </p>
      </>
    ),
  },
  {
    title: '5. Contenus générés par intelligence artificielle',
    body: (
      <p>
        Les textes proposés par le générateur sont produits automatiquement et peuvent contenir des
        erreurs ou des affirmations inexactes. Le client les relit et les corrige avant de publier
        son site : il reste seul responsable des contenus qu’il publie. Pour produire ces textes,
        les informations saisies sur l’entreprise sont transmises à notre prestataire d’IA (voir la
        Politique de confidentialité). Le client ne doit pas y saisir de données sensibles.
      </p>
    ),
  },
  {
    title: '6. Noms de domaine',
    body: (
      <p>
        La vérification de disponibilité d’un nom de domaine est indicative : elle reflète la
        réponse du registre au moment de la vérification et ne réserve pas le nom. Le client
        s’assure qu’il a le droit d’utiliser le nom choisi et, pour un nom en .fr, qu’il respecte la
        charte de nommage de l’AFNIC.
      </p>
    ),
  },
  {
    title: '7. Contenus du client',
    body: (
      <>
        <p>
          Le client conserve tous ses droits sur les contenus qu’il fournit (textes, logos, images,
          fiches produits). Il nous accorde, pour la seule durée du service, le droit de les
          stocker, de les reproduire et de les afficher dans le but de fournir le service.
        </p>
        <p>
          Le client garantit qu’il détient les droits nécessaires sur ces contenus et qu’ils
          respectent la loi (notamment le droit des marques, le droit d’auteur, le droit à l’image
          et les règles de protection des consommateurs). Nous pouvons retirer ou rendre
          inaccessible un contenu manifestement illicite qui nous est signalé, et suspendre le site
          concerné.
        </p>
      </>
    ),
  },
  {
    title: '8. Obligations du client vendeur (Pack 2)',
    body: (
      <p>
        Le client qui vend en ligne avec le Pack 2 est le vendeur : il est seul responsable de ses
        produits, de ses prix, de ses conditions générales de vente, des informations obligatoires
        dues aux consommateurs (dont le droit de rétractation), de ses mentions légales, de la
        livraison et du service après-vente. Atelier Web n’est pas partie aux ventes conclues sur
        les sites de ses clients.
      </p>
    ),
  },
  {
    title: '9. Données personnelles des visiteurs des sites',
    body: (
      <p>
        Pour les données des visiteurs de ses sites (messages du formulaire de contact, commandes),
        le client est responsable du traitement et Atelier Web agit en tant que sous-traitant au
        sens de l’article 28 du RGPD : nous traitons ces données uniquement pour fournir le service
        et sur instruction du client, nous en assurons la sécurité et la confidentialité, et nous
        les supprimons à la fin du service. Les clauses détaillées de sous-traitance sont :{' '}
        <ToComplete what="accord de sous-traitance (annexe)" />.
      </p>
    ),
  },
  {
    title: '10. Disponibilité et responsabilité',
    body: (
      <p>
        Nous mettons en œuvre les moyens raisonnables pour assurer l’accès au service, sans garantir
        une disponibilité permanente (maintenance, incidents). Notre responsabilité ne peut être
        engagée qu’en cas de faute prouvée et pour les seuls dommages directs ; elle est limitée à{' '}
        <ToComplete what="plafond de responsabilité" />. Le client conserve une copie de ses
        contenus ; il peut à tout moment télécharger ses données depuis son espace.
      </p>
    ),
  },
  {
    title: '11. Suspension et fin du service',
    body: (
      <p>
        Le client peut supprimer ses sites et son compte à tout moment depuis son espace (« Mes
        sites »). Un site ou un compte supprimé est mis hors ligne immédiatement ; il peut être
        restauré pendant {RECOVERY_DAYS} jours, puis il est supprimé définitivement. Nous pouvons
        suspendre ou fermer un compte en cas de manquement grave aux présentes CGU, après
        notification au client sauf urgence ou obligation légale.
      </p>
    ),
  },
  {
    title: '12. Droit applicable et litiges',
    body: (
      <p>
        Les présentes CGU sont soumises au droit français. En cas de litige, les parties
        rechercheront d’abord une solution amiable. À défaut, le litige sera porté devant{' '}
        <ToComplete what="tribunal compétent" />.
      </p>
    ),
  },
];

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: '1. Responsable du traitement',
    body: (
      <p>
        Le responsable du traitement des données de nos clients est{' '}
        <ToComplete what="raison sociale et adresse" />. Pour toute question sur vos données :{' '}
        <ToComplete what="contact RGPD ou délégué à la protection des données" />.
      </p>
    ),
  },
  {
    title: '2. Données que nous traitons',
    body: (
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Compte : nom, adresse e-mail, mot de passe (enregistré uniquement sous forme d’empreinte
          Argon2id, jamais en clair), date et version des CGU acceptées.
        </li>
        <li>
          Connexion et sécurité : un cookie de session, l’adresse IP et le navigateur associés à
          chaque session, et des compteurs de tentatives par adresse IP pour limiter les abus.
        </li>
        <li>
          Informations sur l’entreprise : nom, activité, description, coordonnées (e-mail,
          téléphone, adresse), logo, nom de domaine choisi.
        </li>
        <li>
          Contenus des sites : textes, images, palette de couleurs, catalogue (catégories, produits,
          prix, stock).
        </li>
        <li>
          Abonnement : dates de l’essai gratuit, formule, état et échéance de l’abonnement,
          références du client et de l’abonnement chez notre prestataire de paiement. Votre numéro
          de carte est saisi sur la page de ce prestataire : nous ne le recevons jamais.
        </li>
        <li>
          Données des visiteurs de vos sites, traitées pour votre compte (voir la section 9 des CGU)
          : messages du formulaire de contact (nom, e-mail, message) et commandes (nom, e-mail,
          téléphone, adresse de livraison, remarques).
        </li>
      </ul>
    ),
  },
  {
    title: '3. Finalités et bases légales',
    body: (
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Fournir le service (compte, création, génération et publication des sites, catalogue,
          commandes) et gérer l’essai gratuit, l’abonnement et son paiement : exécution du contrat
          (article 6.1.b du RGPD).
        </li>
        <li>
          Sécuriser le service (sessions, limitation des tentatives, prévention des abus) : intérêt
          légitime (article 6.1.f).
        </li>
        <li>Conserver la preuve de l’acceptation des CGU : intérêt légitime (article 6.1.f).</li>
        <li>
          Assister nos clients, modérer les sites publiés, répondre aux demandes d’exercice des
          droits, et tenir le journal des consultations et actions de notre équipe sur vos données :
          intérêt légitime (article 6.1.f) et obligation de sécurité (article 32).
        </li>
        <li>
          Respecter nos obligations comptables et fiscales : obligation légale (article 6.1.c).
        </li>
      </ul>
    ),
  },
  {
    title: '4. Destinataires et sous-traitants',
    body: (
      <>
        <p>
          Au sein d’Atelier Web, seuls les administrateurs de la plateforme peuvent consulter les
          données de votre compte, de vos sites et des commandes que vous recevez, depuis un espace
          d’administration distinct des comptes clients. Ils le font uniquement pour l’assistance,
          la modération des sites publiés ou pour répondre à une demande d’exercice de vos droits,
          et peuvent mettre un site hors ligne, prolonger un essai gratuit, restaurer un site ou un
          compte supprimé pendant le délai de récupération, ou exporter vos données. Chaque
          ouverture de votre fiche et chaque action sont inscrites dans un journal (administrateur,
          date, action, motif éventuel).
        </p>
        <p>Vos données ne sont ni vendues ni louées. Elles sont transmises uniquement :</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            à notre hébergeur, <ToComplete what="nom et pays de l’hébergeur" />, qui stocke la base
            de données, les fichiers et les sauvegardes ;
          </li>
          <li>
            à Google (API Gemini), pour générer les textes de votre site : les informations sur
            l’entreprise saisies dans le formulaire lui sont envoyées à chaque génération ;
          </li>
          <li>
            à Google (Google Fonts), qui fournit les polices de caractères du service et des sites
            publiés et reçoit à cette occasion l’adresse IP des visiteurs ;
          </li>
          <li>
            à Stripe, notre prestataire de paiement, lorsque vous payez votre abonnement : votre
            nom, votre adresse e-mail et les références de votre compte et de votre site lui sont
            transmis ; il recueille lui-même les données de votre carte, encaisse les paiements et
            établit les factures ;
          </li>
          <li>
            aux registres des noms de domaine (AFNIC pour le .fr et registres des autres
            extensions), qui reçoivent le nom de domaine vérifié, sans aucune donnée vous concernant
            ;
          </li>
          <li>
            à Stripe (Stripe Connect), lorsque votre boutique accepte le paiement en ligne : Stripe
            ouvre votre propre compte de paiement, vérifie lui-même votre identité et votre
            entreprise sur ses pages, puis encaisse directement sur ce compte les paiements de vos
            clients ; nous lui transmettons le nom de votre boutique, l’adresse de votre site et le
            détail de chaque commande payée en ligne, et n’accédons jamais aux données de carte ;
          </li>
          <li>
            à Brevo (Sendinblue SAS, France), notre prestataire d’envoi d’e-mails : il reçoit
            l’adresse du destinataire et le contenu des e-mails que la plateforme envoie pour vos
            sites (nouvelles commandes et messages de contact pour vous ; confirmations de commande,
            de paiement, d’annulation et de remboursement, et liens de nouveau mot de passe pour vos
            clients).
          </li>
        </ul>
      </>
    ),
  },
  {
    title: '5. Transferts hors de l’Union européenne',
    body: (
      <p>
        Google et Stripe peuvent traiter des données hors de l’Union européenne, notamment aux
        États-Unis. Ces transferts sont encadrés par{' '}
        <ToComplete what="garanties : Data Privacy Framework et/ou clauses contractuelles types" />.
        Les autres données sont hébergées <ToComplete what="pays d’hébergement" />.
      </p>
    ),
  },
  {
    title: '6. Durées de conservation',
    body: (
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Compte et contenus des sites : tant que le compte existe ; un compte inactif est supprimé
          après <ToComplete what="durée d’inactivité" />.
        </li>
        <li>
          Site supprimé par son propriétaire : mis hors ligne immédiatement, il reste restaurable
          pendant {RECOVERY_DAYS} jours, puis il est effacé définitivement avec ses images, son
          catalogue, ses commandes et ses messages.
        </li>
        <li>
          Compte supprimé par son titulaire : ses sites sont mis hors ligne et la connexion est
          bloquée immédiatement ; il peut être restauré en se reconnectant pendant {RECOVERY_DAYS}{' '}
          jours, puis le compte et tous ses sites sont effacés définitivement de la même façon.
        </li>
        <li>
          Sessions : 30 jours au plus après la dernière utilisation, ou jusqu’à la déconnexion.
        </li>
        <li>Compteurs de tentatives : quelques minutes.</li>
        <li>
          Journal des consultations et actions des administrateurs : il reste après l’effacement
          définitif du compte, sans votre nom ni votre adresse e-mail (seulement les identifiants
          techniques du compte et du site, l’action, sa date et le motif éventuel), pendant{' '}
          <ToComplete what="durée de conservation du journal d’administration" />.
        </li>
        <li>Vérifications de noms de domaine : 10 minutes.</li>
        <li>
          E-mails envoyés par la plateforme : leur contenu est effacé dès l’envoi ; l’adresse du
          destinataire, l’objet et la date sont gardés 90 jours pour suivre les envois.
        </li>
        <li>
          Sauvegardes : les données effacées définitivement restent dans les sauvegardes de la base
          de données et des fichiers jusqu’à leur renouvellement, soit au plus{' '}
          <ToComplete what="durée de conservation des sauvegardes" /> après l’effacement ; elles ne
          sont pas restaurées en dehors d’une reprise après incident, et ne sont pas utilisées à
          d’autres fins.
        </li>
        <li>
          Pièces comptables (factures) : 10 ans (article L123-22 du Code de commerce), y compris
          chez Stripe et après l’effacement de votre compte.
        </li>
      </ul>
    ),
  },
  {
    title: '7. Cookies et stockage local',
    body: (
      <p>
        Atelier Web utilise un seul cookie, le cookie de session qui vous garde connecté ; il est
        strictement nécessaire et ne demande pas de consentement. Les sites publiés n’utilisent pas
        de cookie : seul le panier d’un visiteur de boutique est conservé dans son navigateur
        (stockage local), sans être transmis tant qu’il ne passe pas commande. Aucun outil de mesure
        d’audience ni de publicité n’est utilisé.
      </p>
    ),
  },
  {
    title: '8. Sécurité',
    body: (
      <p>
        Les mots de passe sont hachés avec Argon2id, le cookie de session n’est pas lisible par les
        scripts de la page et seule son empreinte est enregistrée, et les tentatives de connexion
        sont limitées. L’espace d’administration a ses propres comptes et son propre cookie, des
        sessions de 8 heures au plus et une limite stricte de tentatives de connexion. Les échanges
        sont chiffrés (HTTPS).
      </p>
    ),
  },
  {
    title: '9. Vos droits',
    body: (
      <>
        <p>
          Vous disposez des droits d’accès, de rectification, d’effacement, de limitation,
          d’opposition et de portabilité de vos données, ainsi que du droit de définir des
          directives sur leur sort après votre décès. Le bouton « Télécharger mes données » de votre
          espace fournit une copie complète de vos données (format JSON). Pour exercer vos autres
          droits, écrivez à <ToComplete what="contact RGPD" /> ; nous répondons dans un délai d’un
          mois.
        </p>
        <p>
          Vous pouvez introduire une réclamation auprès de la Commission nationale de l’informatique
          et des libertés (CNIL), 3 place de Fontenoy, TSA 80715, 75334 Paris Cedex 07, ou sur
          www.cnil.fr.
        </p>
      </>
    ),
  },
];

const LEGAL_DOCS: Record<
  LegalPageType,
  { kicker: string; title: string; sections: LegalSection[] }
> = {
  mentions: { kicker: 'Mentions légales', title: 'Mentions légales', sections: MENTIONS_SECTIONS },
  cgu: {
    kicker: 'CGU',
    title: 'Conditions générales d’utilisation',
    sections: CGU_SECTIONS,
  },
  confidentialite: {
    kicker: 'RGPD',
    title: 'Politique de confidentialité',
    sections: PRIVACY_SECTIONS,
  },
};

export function LegalPage({ type, onBack }: { type: LegalPageType; onBack: () => void }) {
  const doc = LEGAL_DOCS[type];
  return (
    <MotionBlock variant="scale" className="studio-surface max-w-3xl space-y-5 rounded-2xl p-7">
      <p className="font-mono text-xs text-slate-500">
        Document juridique · {doc.kicker} · version {TERMS_VERSION}
      </p>
      <h1 className="text-3xl font-bold text-slate-950">{doc.title}</h1>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <strong>Projet — à faire relire par un juriste.</strong> Ce texte n’a pas encore été validé.
        Les informations marquées « à compléter » seront ajoutées avant l’ouverture du service.
      </div>

      <div className="space-y-5 text-sm leading-relaxed text-slate-600">
        {doc.sections.map((section) => (
          <section key={section.title} className={SECTION_CLASS}>
            <h2 className="text-base font-bold text-slate-950">{section.title}</h2>
            {section.body}
          </section>
        ))}
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          Retour à l’accueil
        </button>
      </div>
    </MotionBlock>
  );
}
