import type { PackType, SiteHighlight, SiteServiceItem } from '@siteforge/shared';

/**
 * Sector templates of the stub generator (T009), ported from the prototype's
 * `frontend/src/lib/aiGenerator.ts`. Texts are French: they end up on the client's site.
 */
export const SECTORS = ['food', 'fashion', 'craft', 'beauty', 'advisory', 'general'] as const;
export type Sector = (typeof SECTORS)[number];

export interface SectorTemplate {
  tagline: string;
  heroTitle: string;
  /** Used when the description is empty (it never is once business info is complete). */
  heroSubtitle: string;
  ctaLabel: string;
  highlights: SiteHighlight[];
  /** First sentence of the about story; the client's description follows it. */
  aboutLead: string;
  values: SiteHighlight[];
  servicesIntro: string;
  services: SiteServiceItem[];
}

/** Keyword rules, checked in this order; the first match wins, else `general`. */
const SECTOR_RULES: [Exclude<Sector, 'general'>, RegExp][] = [
  [
    'food',
    /(boulanger|patiss|pâtiss|pain|viennois|gateau|gâteau|café|cafe|restaurant|traiteur|bistrot)/,
  ],
  [
    'fashion',
    /(vetement|vêtement|mode|robe|t-shirt|boutique|accessoire|sac|bijou|montre|chaussure)/,
  ],
  [
    'craft',
    /(artisan|plomb|menuis|electric|électric|renovation|rénovation|chauffag|peintr|batiment|bâtiment)/,
  ],
  ['beauty', /(beaute|beauté|coiff|esthét|esthet|salon|bien-etre|bien-être|massage|soin|cosmet)/],
  ['advisory', /(conseil|cabinet|agence|architect|comptab|avocat|formation|studio|digital)/],
];

/** The sector of a business, from its activity and description. */
export function detectSector(text: string): Sector {
  const lower = text.toLowerCase();
  return SECTOR_RULES.find(([, pattern]) => pattern.test(lower))?.[0] ?? 'general';
}

export function sectorTemplate(sector: Sector, name: string, pack: PackType): SectorTemplate {
  const shop = pack === 'ecommerce';
  switch (sector) {
    case 'food':
      return {
        tagline: 'Savoir-faire artisanal et produits frais du jour',
        heroTitle: `${name} : le goût du fait maison au quotidien`,
        heroSubtitle:
          'Chaque matin, nous préparons avec soin des créations gourmandes élaborées à partir de matières premières locales.',
        ctaLabel: shop ? 'Découvrir la boutique' : 'Voir nos spécialités',
        highlights: [
          {
            title: 'Ingrédients sélectionnés',
            text: 'Farines françaises, producteurs partenaires et recettes sans compromis.',
          },
          {
            title: 'Préparation quotidienne',
            text: 'Fournées et préparations réalisées sur place tout au long de la journée.',
          },
          {
            title: 'Accueil de proximité',
            text: 'Commandes personnalisées pour vos événements privés ou professionnels.',
          },
        ],
        aboutLead: `${name} est née de l’envie de partager une cuisine sincère et accessible.`,
        values: [
          { title: 'Fraîcheur', text: 'Des produits travaillés le jour même en circuit court.' },
          {
            title: 'Transparence',
            text: 'Origine claire de nos ingrédients et conseil sur mesure.',
          },
          { title: 'Convivialité', text: 'Un accueil chaleureux en boutique comme en ligne.' },
        ],
        servicesIntro: 'Découvrez nos gammes et prestations préparées dans notre atelier.',
        services: [
          {
            title: 'Gamme quotidienne en boutique',
            description: 'Sélection renouvelée chaque matin selon les saisons.',
            priceHint: 'À partir de 3,50 €',
          },
          {
            title: 'Commandes sur mesure',
            description: 'Plateaux, pièces festives et assortiments préparés sur réservation.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Offre entreprises locales',
            description: 'Petits-déjeuners d’équipe et pauses gourmandes livrés dans le secteur.',
            priceHint: 'À partir de 45,00 €',
          },
        ],
      };
    case 'fashion':
      return {
        tagline: 'Pièces soignées, coupes durables et style intemporel',
        heroTitle: `${name} : l’essentiel de votre garde-robe`,
        heroSubtitle:
          'Des collections choisies avec exigence pour conjuguer allure, confort et matières durables.',
        ctaLabel: shop ? 'Explorer le catalogue' : 'Découvrir la collection',
        highlights: [
          {
            title: 'Matières choisies',
            text: 'Textiles agréables à porter et sélectionnés pour durer saison après saison.',
          },
          {
            title: 'Séries maîtrisées',
            text: 'Des pièces pensées avec justesse, loin des collections jetables.',
          },
          {
            title: 'Conseil personnalisé',
            text: 'Accompagnement en boutique et recommandations adaptées à vos envies.',
          },
        ],
        aboutLead: `${name} accompagne ses clients dans le choix de pièces justes et durables.`,
        values: [
          {
            title: 'Coupe & tenue',
            text: 'Une attention particulière portée aux finitions et aux matières.',
          },
          {
            title: 'Proximité',
            text: 'Une maison indépendante française à l’écoute de sa clientèle.',
          },
          { title: 'Durabilité', text: 'Des essentiels conçus pour traverser les saisons.' },
        ],
        servicesIntro: 'Nos collections et services pensés pour sublimer votre quotidien.',
        services: [
          {
            title: 'Prêt-à-porter & essentiels',
            description: 'Vestiaire complet renouvelé au fil des saisons.',
            priceHint: 'À partir de 29,00 €',
          },
          {
            title: 'Accessoires & maroquinerie',
            description: 'Sacs, montres et finitions pour compléter chaque tenue.',
            priceHint: 'À partir de 35,00 €',
          },
          {
            title: 'Conseil style & retouches',
            description: 'Rendez-vous personnalisé et ajustements sur mesure.',
            priceHint: 'Sur rendez-vous',
          },
        ],
      };
    case 'craft':
      return {
        tagline: 'Intervention fiable, finitions soignées et devis transparent',
        heroTitle: `${name} : votre artisan de confiance`,
        heroSubtitle:
          'Nous accompagnons particuliers et professionnels pour des travaux durables, réalisés dans les règles de l’art.',
        ctaLabel: shop ? 'Voir nos fournitures' : 'Demander un devis',
        highlights: [
          {
            title: 'Devis clair et détaillé',
            text: 'Un chiffrage lisible avant chaque intervention, sans mauvaise surprise.',
          },
          {
            title: 'Respect des délais',
            text: 'Organisation rigoureuse du chantier et suivi à chaque étape.',
          },
          {
            title: 'Garantie et suivi',
            text: 'Travail conforme aux normes en vigueur et accompagnement après réception.',
          },
        ],
        aboutLead: `Implantée localement, l’entreprise ${name} met son expertise métier au service de vos projets.`,
        values: [
          { title: 'Rigueur', text: 'Des finitions propres et des matériaux fiables.' },
          { title: 'Écoute', text: 'Des solutions adaptées à votre budget et à vos contraintes.' },
          {
            title: 'Réactivité',
            text: 'Un interlocuteur unique du premier contact à la livraison.',
          },
        ],
        servicesIntro: 'Nos prestations techniques pour vos projets neufs ou de rénovation.',
        services: [
          {
            title: 'Étude et diagnostic sur place',
            description: 'Visite technique, prise de cotes et recommandations adaptées.',
            priceHint: 'Devis gratuit',
          },
          {
            title: 'Réalisation & installation',
            description: 'Mise en œuvre complète par des professionnels qualifiés.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Entretien et dépannage',
            description: 'Interventions rapides et maintenance préventive toute l’année.',
            priceHint: 'À partir de 75,00 €',
          },
        ],
      };
    case 'beauty':
      return {
        tagline: 'Soins attentifs et parenthèse de bien-être',
        heroTitle: `${name} : prenez un temps pour vous`,
        heroSubtitle:
          'Un espace apaisant dédié à votre bien-être, avec des soins sur mesure et des produits respectueux.',
        ctaLabel: shop ? 'Découvrir nos soins' : 'Voir la carte des soins',
        highlights: [
          {
            title: 'Accueil apaisant',
            text: 'Un cadre calme et soigné pour profiter pleinement de chaque rendez-vous.',
          },
          {
            title: 'Produits respectueux',
            text: 'Formules sélectionnées pour leur douceur et leur efficacité.',
          },
          {
            title: 'Diagnostic dédié',
            text: 'Chaque séance débute par un échange pour adapter le protocole.',
          },
        ],
        aboutLead: `${name} vous accueille dans une atmosphère bienveillante et professionnelle.`,
        values: [
          { title: 'Douceur', text: 'Des gestes précis et attentifs à chaque étape.' },
          { title: 'Qualité', text: 'Des marques partenaires choisies avec soin.' },
          { title: 'Sérénité', text: 'Des créneaux pensés sans précipitation.' },
        ],
        servicesIntro: 'Une carte claire de prestations personnalisées.',
        services: [
          {
            title: 'Soin signature personnalisé',
            description: 'Protocole complet adapté à vos besoins du moment.',
            priceHint: 'À partir de 55,00 €',
          },
          {
            title: 'Forfait entretien mensuel',
            description: 'Suivi régulier pour prolonger les bienfaits toute l’année.',
            priceHint: 'À partir de 42,00 €',
          },
          {
            title: 'Cartes cadeaux & coffrets',
            description: 'Offrez un moment de détente ou une sélection de soins.',
            priceHint: 'À partir de 30,00 €',
          },
        ],
      };
    case 'advisory':
      return {
        tagline: 'Accompagnement pragmatique et résultats mesurables',
        heroTitle: `${name} : structurez vos projets avec clarté`,
        heroSubtitle:
          'Nous accompagnons les dirigeants et équipes françaises avec une méthode concrète et transparente.',
        ctaLabel: shop ? 'Découvrir nos offres' : 'Prendre contact',
        highlights: [
          {
            title: 'Méthode éprouvée',
            text: 'Livrables clairs, calendrier partagé et décisions documentées.',
          },
          {
            title: 'Proximité dirigeant',
            text: 'Un interlocuteur dédié qui comprend les enjeux réels des PME.',
          },
          {
            title: 'Vision durable',
            text: 'Des recommandations directement activables par vos équipes.',
          },
        ],
        aboutLead: `${name} conseille les entreprises françaises dans leurs étapes clés de développement.`,
        values: [
          { title: 'Clarté', text: 'Un discours direct, sans jargon inutile.' },
          { title: 'Exigence', text: 'Un niveau de préparation constant sur chaque dossier.' },
          {
            title: 'Indépendance',
            text: 'Des recommandations guidées uniquement par votre intérêt.',
          },
        ],
        servicesIntro: 'Nos domaines d’intervention pour faire avancer vos priorités.',
        services: [
          {
            title: 'Audit et feuille de route',
            description: 'État des lieux complet et plan d’action priorisé sous 15 jours.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Accompagnement opérationnel',
            description: 'Pilotage des chantiers clés aux côtés de votre équipe.',
            priceHint: 'Forfait mensuel',
          },
          {
            title: 'Ateliers et formation',
            description: 'Sessions pratiques pour rendre vos collaborateurs autonomes.',
            priceHint: 'À partir de 650,00 €',
          },
        ],
      };
    case 'general':
      return {
        tagline: 'Qualité, proximité et engagement au service de nos clients',
        heroTitle: `${name} — au service de vos projets`,
        heroSubtitle:
          'Une entreprise française indépendante engagée à offrir un accompagnement fiable, clair et sur mesure.',
        ctaLabel: shop ? 'Découvrir la boutique' : 'Découvrir nos services',
        highlights: [
          {
            title: 'Écoute et conseil',
            text: 'Chaque demande bénéficie d’une réponse personnalisée et rapide.',
          },
          {
            title: 'Qualité constante',
            text: 'Un savoir-faire maîtrisé et des engagements tenus dans la durée.',
          },
          {
            title: 'Ancrage local',
            text: 'Une entreprise française accessible et proche de ses clients.',
          },
        ],
        aboutLead: `${name} accompagne ses clients avec sérieux et passion.`,
        values: [
          { title: 'Confiance', text: 'Des engagements clairs dès le premier échange.' },
          { title: 'Qualité', text: 'Le souci du détail dans chacune de nos prestations.' },
          { title: 'Disponibilité', text: 'Une équipe joignable pour vous conseiller.' },
        ],
        servicesIntro: 'Présentation claire de nos principales prestations.',
        services: [
          {
            title: 'Prestation principale',
            description: 'Une offre complète conçue pour répondre efficacement à votre besoin.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Accompagnement personnalisé',
            description: 'Suivi dédié et conseils adaptés à votre situation.',
            priceHint: 'À partir de 60,00 €',
          },
          {
            title: 'Offre professionnelle',
            description: 'Solutions souples destinées aux entreprises et associations locales.',
            priceHint: 'Sur mesure',
          },
        ],
      };
  }
}
