import type {
  AiSimMode,
  BusinessInfo,
  LogoInfo,
  PackType,
  SitePlan,
  StylePreset,
} from '../types/builder';
import { sanitizeDomainLabel, STYLE_PALETTES } from './storage';

interface GenerateInput {
  logo: LogoInfo;
  description: string;
  pack: PackType;
  style: StylePreset;
  siteName?: string;
  domainName?: string;
  /** Contact details from wizard step 4; when given, they replace the sample ones. */
  business?: BusinessInfo;
  _attemptNumber?: number;
  _simMode?: AiSimMode;
}

/**
 * Mock AI site plan generator designed to be swapped directly with a
 * server-side endpoint (POST /api/generate-site). The browser never holds an API key.
 */
/** The client's own contact details, or sample ones for a site saved before step 05. */
function contactDetails(
  business: BusinessInfo | undefined,
  inferredName: string,
): { address: string; phone: string; email: string } {
  if (business && (business.email.trim() || business.phone.trim())) {
    const town = [business.postalCode.trim(), business.city.trim()].filter(Boolean).join(' ');
    return {
      address: [business.address.trim(), town].filter(Boolean).join(', '),
      phone: business.phone.trim(),
      // Lowercased, as the API stores it.
      email: business.email.trim().toLowerCase(),
    };
  }
  return {
    address: '14 rue des Artisans, 69002 Lyon, France',
    phone: '04 72 00 12 34',
    email: `contact@${sanitizeDomainLabel(inferredName) || 'entreprise'}.fr`,
  };
}

export async function generateSitePlan(input: GenerateInput): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 680));

  if (input._simMode === 'invalid-once' && input._attemptNumber === 1) {
    return { broken: true, palette: 'not-an-object', pages: null };
  }
  if (input._simMode === 'invalid-always') {
    return { error: 'malformed_json', pages: {} };
  }

  const cleanDesc = String(input.description || '').trim();
  const lower = cleanDesc.toLowerCase();
  const basePalette = { ...(STYLE_PALETTES[input.style] || STYLE_PALETTES.moderne) };

  let sector: 'food' | 'fashion' | 'craft' | 'beauty' | 'advisory' | 'general' = 'general';
  if (/(boulanger|patiss|pain|viennois|gateau|café|cafe|restaurant|traiteur|bistrot)/.test(lower)) {
    sector = 'food';
  } else if (
    /(vetement|vêtement|mode|robe|t-shirt|boutique|accessoire|sac|bijou|montre|chaussure)/.test(
      lower,
    )
  ) {
    sector = 'fashion';
  } else if (
    /(artisan|plomb|menuis|electric|électric|renovation|rénovation|chauffag|peintr|batiment|bâtiment)/.test(
      lower,
    )
  ) {
    sector = 'craft';
  } else if (
    /(beaute|beauté|coiff|esthét|esthet|salon|bien-etre|bien-être|massage|soin|cosmet)/.test(lower)
  ) {
    sector = 'beauty';
  } else if (
    /(conseil|cabinet|agence|architect|comptab|avocat|formation|studio|digital)/.test(lower)
  ) {
    sector = 'advisory';
  }

  const inferredName = inferBusinessName(cleanDesc, sector, input.siteName, input.domainName);
  const shortSnippet = cleanDesc.length > 180 ? `${cleanDesc.slice(0, 177).trim()}…` : cleanDesc;

  const templates = {
    food: {
      tagline: 'Savoir-faire artisanal et produits frais du jour',
      heroTitle: `${inferredName} : le goût du fait maison au quotidien`,
      heroSubtitle:
        shortSnippet ||
        'Chaque matin, nous préparons avec soin des créations gourmandes élaborées à partir de matières premières locales.',
      ctaLabel: input.pack === 'ecommerce' ? 'Découvrir la boutique' : 'Voir nos spécialités',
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
      aboutStory: `${inferredName} est née de l’envie de partager une cuisine sincère et accessible. ${cleanDesc}`,
      values: [
        { title: 'Fraîcheur', text: 'Des produits travaillés le jour même en circuit court.' },
        { title: 'Transparence', text: 'Origine claire de nos ingrédients et conseil sur mesure.' },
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
    },
    fashion: {
      tagline: 'Pièces soignées, coupes durables et style intemporel',
      heroTitle: `${inferredName} : l’essentiel de votre garde-robe`,
      heroSubtitle:
        shortSnippet ||
        'Des collections choisies avec exigence pour conjuguer allure, confort et matières durables.',
      ctaLabel: input.pack === 'ecommerce' ? 'Explorer le catalogue' : 'Découvrir la collection',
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
      aboutStory: `${inferredName} accompagne ses clients dans le choix de pièces justes et durables. ${cleanDesc}`,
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
    },
    craft: {
      tagline: 'Intervention fiable, finitions soignées et devis transparent',
      heroTitle: `${inferredName} : votre artisan de confiance`,
      heroSubtitle:
        shortSnippet ||
        'Nous accompagnons particuliers et professionnels pour des travaux durables, réalisés dans les règles de l’art.',
      ctaLabel: input.pack === 'ecommerce' ? 'Voir nos fournitures' : 'Demander un devis',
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
      aboutStory: `Implantée localement, l’entreprise ${inferredName} met son expertise métier au service de vos projets. ${cleanDesc}`,
      values: [
        { title: 'Rigueur', text: 'Des finitions propres et des matériaux fiables.' },
        { title: 'Écoute', text: 'Des solutions adaptées à votre budget et à vos contraintes.' },
        { title: 'Réactivité', text: 'Un interlocuteur unique du premier contact à la livraison.' },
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
    },
    beauty: {
      tagline: 'Soins attentifs et parenthèse de bien-être',
      heroTitle: `${inferredName} : prenez un temps pour vous`,
      heroSubtitle:
        shortSnippet ||
        'Un espace apaisant dédié à votre bien-être, avec des soins sur mesure et des produits respectueux.',
      ctaLabel: input.pack === 'ecommerce' ? 'Découvrir nos soins' : 'Voir la carte des soins',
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
      aboutStory: `${inferredName} vous accueille dans une atmosphère bienveillante et professionnelle. ${cleanDesc}`,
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
    },
    advisory: {
      tagline: 'Accompagnement pragmatique et résultats mesurables',
      heroTitle: `${inferredName} : structurez vos projets avec clarté`,
      heroSubtitle:
        shortSnippet ||
        'Nous accompagnons les dirigeants et équipes françaises avec une méthode concrète et transparente.',
      ctaLabel: input.pack === 'ecommerce' ? 'Découvrir nos offres' : 'Prendre contact',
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
      aboutStory: `${inferredName} conseille les entreprises françaises dans leurs étapes clés de développement. ${cleanDesc}`,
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
    },
    general: {
      tagline: 'Qualité, proximité et engagement au service de nos clients',
      heroTitle: `${inferredName} — au service de vos projets`,
      heroSubtitle:
        shortSnippet ||
        'Une entreprise française indépendante engagée à offrir un accompagnement fiable, clair et sur mesure.',
      ctaLabel: input.pack === 'ecommerce' ? 'Découvrir la boutique' : 'Découvrir nos services',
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
      aboutStory: `${inferredName} accompagne ses clients avec sérieux et passion. ${cleanDesc}`,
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
    },
  };

  const tpl = templates[sector];

  const plan: SitePlan = {
    businessName: inferredName,
    tagline: tpl.tagline,
    palette: basePalette,
    meta: {
      generatedAt: new Date().toISOString(),
      pack: input.pack,
      style: input.style,
      usedLogo: Boolean(input.logo?.url || input.logo?.dataUrl),
      source: 'mock-generator-v1',
    },
    pages: {
      accueil: {
        title: tpl.heroTitle,
        subtitle: tpl.heroSubtitle,
        ctaLabel: tpl.ctaLabel,
        image: '',
        imageAlt: `Illustration principale de ${inferredName}`,
        highlights: tpl.highlights,
      },
      apropos: {
        title: `À propos de ${inferredName}`,
        story: tpl.aboutStory,
        image: '',
        imageAlt: `Présentation de l’équipe ${inferredName}`,
        values: tpl.values,
      },
      services: {
        title: 'Nos services',
        intro: tpl.servicesIntro,
        items: tpl.services,
      },
      contact: {
        title: 'Nous contacter',
        intro:
          'Une question, un besoin précis ou une demande de devis ? Écrivez-nous ou appelez-nous directement.',
        ...contactDetails(input.business, inferredName),
        hours: 'Du lundi au vendredi, 9h00 – 18h30 · Samedi 9h30 – 13h00',
      },
    },
  };

  return plan;
}

function inferBusinessName(
  description: string,
  sector: string,
  siteName?: string,
  domainName?: string,
): string {
  const quoted = description.match(/[«"']([^»"']{2,36})[»"']/);
  if (quoted?.[1]) return quoted[1].trim();
  if (siteName && siteName !== 'Nouveau site') return siteName;
  if (domainName) {
    return domainName
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  const defaults: Record<string, string> = {
    food: 'Maison Lemaire',
    fashion: 'Atelier Valois',
    craft: 'Artisans Moreau',
    beauty: 'Institut Claire',
    advisory: 'Cabinet Delmas',
    general: 'Maison Dupont',
  };
  return defaults[sector] || 'Mon Entreprise';
}

export function validateSitePlan(plan: unknown): plan is SitePlan {
  if (!plan || typeof plan !== 'object') return false;
  const p = plan as Record<string, unknown>;
  if (typeof p.businessName !== 'string' || !p.businessName.trim()) return false;
  if (typeof p.tagline !== 'string') return false;

  const hexRegex = /^#[0-9a-fA-F]{6}$/;
  const palette = p.palette as Record<string, unknown> | undefined;
  if (!palette || typeof palette !== 'object') return false;
  if (
    !hexRegex.test(String(palette.primary || '')) ||
    !hexRegex.test(String(palette.secondary || '')) ||
    !hexRegex.test(String(palette.accent || ''))
  ) {
    return false;
  }

  const pages = p.pages as Record<string, Record<string, unknown>> | undefined;
  if (!pages || typeof pages !== 'object') return false;

  const { accueil, apropos, services, contact } = pages;
  if (
    !accueil ||
    typeof accueil.title !== 'string' ||
    !accueil.title.trim() ||
    typeof accueil.subtitle !== 'string' ||
    typeof accueil.ctaLabel !== 'string' ||
    !Array.isArray(accueil.highlights) ||
    accueil.highlights.length === 0
  ) {
    return false;
  }

  if (
    !apropos ||
    typeof apropos.title !== 'string' ||
    !apropos.title.trim() ||
    typeof apropos.story !== 'string' ||
    !Array.isArray(apropos.values)
  ) {
    return false;
  }

  if (
    !services ||
    typeof services.title !== 'string' ||
    !services.title.trim() ||
    !Array.isArray(services.items) ||
    services.items.length === 0
  ) {
    return false;
  }

  if (
    !contact ||
    typeof contact.title !== 'string' ||
    typeof contact.email !== 'string' ||
    typeof contact.phone !== 'string'
  ) {
    return false;
  }

  return true;
}
