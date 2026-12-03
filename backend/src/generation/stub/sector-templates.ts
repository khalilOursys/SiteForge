import type { PackType, Sector, SiteHighlight, SiteServiceItem } from '@siteforge/shared';

/**
 * Sector templates of the stub generator (T009), ported from the prototype's
 * `frontend/src/lib/aiGenerator.ts`. Texts are French: they end up on the client's site.
 * The sectors and `detectSector` are in `shared` since step 35 (`shared/src/sector.ts`).
 */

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
    case 'health':
      return {
        tagline: 'Des soins attentifs, expliqués et adaptés à chacun',
        heroTitle: `${name} : prendre soin de vous, en confiance`,
        heroSubtitle:
          'Un accompagnement à l’écoute, des explications claires et un suivi adapté à votre situation.',
        ctaLabel: shop ? 'Découvrir la boutique' : 'Voir les soins proposés',
        highlights: [
          {
            title: 'Écoute',
            text: 'Un premier échange pour comprendre votre besoin et vos attentes.',
          },
          {
            title: 'Explications claires',
            text: 'Chaque étape de la prise en charge vous est présentée simplement.',
          },
          {
            title: 'Suivi adapté',
            text: 'Des séances ajustées à votre évolution, à votre rythme.',
          },
        ],
        aboutLead: `${name} vous reçoit dans un cadre calme et accueillant.`,
        values: [
          { title: 'Bienveillance', text: 'Un accueil attentif, sans jugement.' },
          { title: 'Rigueur', text: 'Une pratique soignée et des gestes expliqués.' },
          { title: 'Confidentialité', text: 'Vos informations restent entre nous.' },
        ],
        servicesIntro: 'Les consultations et soins proposés au cabinet.',
        services: [
          {
            title: 'Première consultation',
            description: 'Un bilan pour faire le point et définir ensemble la suite.',
            priceHint: 'Sur rendez-vous',
          },
          {
            title: 'Séance de suivi',
            description: 'Des séances régulières, adaptées à votre évolution.',
            priceHint: 'À partir de 45,00 €',
          },
          {
            title: 'Conseils au quotidien',
            description: 'Des repères simples pour prolonger les bienfaits entre deux séances.',
            priceHint: 'Inclus',
          },
        ],
      };
    case 'sport':
      return {
        tagline: 'Bougez à votre rythme, progressez avec un vrai suivi',
        heroTitle: `${name} : passez à l’action, à votre niveau`,
        heroSubtitle:
          'Des séances encadrées pour débuter, reprendre ou progresser, en groupe ou en individuel.',
        ctaLabel: shop ? 'Découvrir la boutique' : 'Voir les cours',
        highlights: [
          {
            title: 'Tous niveaux',
            text: 'Des exercices adaptés, que vous débutiez ou repreniez une activité.',
          },
          {
            title: 'Encadrement',
            text: 'Des consignes claires et des corrections pendant chaque séance.',
          },
          {
            title: 'Objectifs suivis',
            text: 'Un point régulier sur vos progrès et vos envies.',
          },
        ],
        aboutLead: `${name} vous accueille pour bouger dans une ambiance motivante.`,
        values: [
          { title: 'Énergie', text: 'Des séances rythmées et variées.' },
          { title: 'Progression', text: 'Des objectifs réalistes, atteints pas à pas.' },
          { title: 'Respect', text: 'Chacun avance à son rythme, sans pression.' },
        ],
        servicesIntro: 'Les formules et cours proposés.',
        services: [
          {
            title: 'Cours collectifs',
            description: 'Des séances en petit groupe, encadrées du début à la fin.',
            priceHint: 'À partir de 12,00 €',
          },
          {
            title: 'Coaching individuel',
            description: 'Un programme construit autour de vos objectifs.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Séance découverte',
            description: 'Une première séance pour découvrir le lieu et la méthode.',
            priceHint: 'Offerte',
          },
        ],
      };
    case 'tourism':
      return {
        tagline: 'Un séjour au calme, pensé pour profiter de la région',
        heroTitle: `${name} : posez vos valises, on s’occupe du reste`,
        heroSubtitle:
          'Un accueil simple et chaleureux, des chambres confortables et de bonnes adresses à partager.',
        ctaLabel: shop ? 'Découvrir la boutique' : 'Voir les hébergements',
        highlights: [
          {
            title: 'Accueil personnalisé',
            text: 'Des conseils pour organiser vos journées et découvrir les environs.',
          },
          {
            title: 'Confort',
            text: 'Des espaces soignés pour se reposer après une journée bien remplie.',
          },
          {
            title: 'Cadre agréable',
            text: 'Un lieu au calme, propice à la détente.',
          },
        ],
        aboutLead: `${name} vous ouvre ses portes pour une étape ou un séjour.`,
        values: [
          { title: 'Hospitalité', text: 'Un accueil attentif dès votre arrivée.' },
          { title: 'Simplicité', text: 'Une réservation et un séjour sans complication.' },
          { title: 'Découverte', text: 'Les bonnes adresses de la région, partagées.' },
        ],
        servicesIntro: 'Les hébergements et services proposés pendant votre séjour.',
        services: [
          {
            title: 'Chambres',
            description: 'Des chambres lumineuses, pour une nuit ou plusieurs.',
            priceHint: 'À partir de 75,00 € la nuit',
          },
          {
            title: 'Petit-déjeuner',
            description: 'Un petit-déjeuner servi le matin pour bien commencer la journée.',
            priceHint: 'Sur demande',
          },
          {
            title: 'Conseils de visite',
            description: 'Balades, marchés et sites à découvrir autour de chez nous.',
            priceHint: 'Inclus',
          },
        ],
      };
    case 'auto':
      return {
        tagline: 'Entretien, réparation et conseils clairs pour votre véhicule',
        heroTitle: `${name} : votre véhicule entre de bonnes mains`,
        heroSubtitle:
          'Diagnostic, entretien et réparation, avec un devis expliqué avant chaque intervention.',
        ctaLabel: shop ? 'Découvrir la boutique' : 'Voir les prestations',
        highlights: [
          {
            title: 'Devis clair',
            text: 'Le détail des travaux et leur coût, avant toute intervention.',
          },
          {
            title: 'Diagnostic précis',
            text: 'Un contrôle méthodique pour trouver l’origine de la panne.',
          },
          {
            title: 'Conseils pratiques',
            text: 'Des explications simples pour bien entretenir votre véhicule.',
          },
        ],
        aboutLead: `${name} s’occupe de l’entretien et de la réparation de votre véhicule.`,
        values: [
          { title: 'Transparence', text: 'Chaque intervention est expliquée et chiffrée.' },
          { title: 'Fiabilité', text: 'Un travail soigné, contrôlé avant restitution.' },
          { title: 'Proximité', text: 'Un interlocuteur unique pour votre véhicule.' },
        ],
        servicesIntro: 'Les principales interventions réalisées à l’atelier.',
        services: [
          {
            title: 'Entretien et révision',
            description: 'Vidange, filtres et points de contrôle selon le carnet du constructeur.',
            priceHint: 'À partir de 89,00 €',
          },
          {
            title: 'Diagnostic',
            description: 'Recherche de panne et lecture électronique des défauts.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Freinage et pneumatiques',
            description: 'Contrôle, remplacement et équilibrage pour rouler en sécurité.',
            priceHint: 'Sur devis',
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
