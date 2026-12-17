// The French model text of a generated site's legal page `/mentions-legales` (step 38, T081,
// decisions `lina-extra-pages`, `shop-legal-fields`), laid out as Boutique Lina's `legal.html`:
// numbered sections with anchors, each made of articles. « Mentions légales » and « Politique de
// confidentialité » on every site; « Conditions générales de vente », « Livraison » and « Retours et
// droit de rétractation » on Pack 2. Filled from the business's contact details (the plan's contact
// section) and the company fields of Step 6 (`plan.legal`); each value still missing is a `todo`
// part the page shows as « à compléter ». The text is a model: the builder tells the owner they
// are responsible for it, and T066's legal review can cover it. Written for France. Plain data: the
// template engine escapes every part.
import {
  LEGAL_FORM_LABELS,
  formatSiret,
  type LegalForm,
  type SiteLegalInfo,
} from './site-legal.js';

/** A piece of a paragraph: text, the same in bold, or a value still missing (« à compléter »). */
export interface LegalTextPart {
  text: string;
  strong?: boolean;
  todo?: boolean;
}

export interface LegalParagraph {
  parts: LegalTextPart[];
}

/** One line of an identity block (« Forme juridique : SARL »). */
export interface LegalFact {
  label: string;
  parts: LegalTextPart[];
}

export interface LegalArticle {
  title: string;
  /** An identity block, before the paragraphs (the publisher, the host). */
  facts: LegalFact[];
  paragraphs: LegalParagraph[];
  /** A bulleted list, after the paragraphs. */
  list: LegalParagraph[];
}

export const LEGAL_SECTION_IDS = [
  'mentions',
  'confidentialite',
  'cgv',
  'livraison',
  'retours',
] as const;
export type LegalSectionId = (typeof LEGAL_SECTION_IDS)[number];

export interface LegalSection {
  /** The anchor (`/mentions-legales#confidentialite`). */
  id: LegalSectionId;
  number: number;
  title: string;
  /** The table of contents' label. */
  short: string;
  articles: LegalArticle[];
}

export interface LegalTextInput {
  /** The business name (the publisher, the seller). */
  name: string;
  /** The business's address, phone and e-mail (the plan's contact section), '' when absent. */
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  /** The company fields of Step 6 (`plan.legal`). */
  legal?: SiteLegalInfo | null;
  /** Pack 2: the sale, delivery and returns sections. */
  hasShop?: boolean;
  /** The shop's customer accounts (part K): the privacy policy covers them. */
  hasAccounts?: boolean;
}

/** What the page shows for a value still missing. */
export const LEGAL_TODO_LABEL = 'à compléter';

/** The forms registered with the RCS: their registration can't be left out. */
const COMPANY_FORMS: readonly LegalForm[] = ['eurl', 'sarl', 'sasu', 'sas', 'sa', 'snc'];

type Part = string | LegalTextPart;

const TODO: LegalTextPart = { text: LEGAL_TODO_LABEL, todo: true };

/** The value, or « à compléter » when it is blank. */
function value(text: string | null | undefined): LegalTextPart {
  const trimmed = text?.trim() ?? '';
  return trimmed ? { text: trimmed } : TODO;
}

function bold(text: string): LegalTextPart {
  return { text, strong: true };
}

function toParts(parts: readonly Part[]): LegalTextPart[] {
  return parts.map((part) => (typeof part === 'string' ? { text: part } : part));
}

function p(...parts: Part[]): LegalParagraph {
  return { parts: toParts(parts) };
}

function fact(label: string, ...parts: Part[]): LegalFact {
  return { label, parts: toParts(parts) };
}

function article(
  title: string,
  body: { facts?: LegalFact[]; paragraphs?: LegalParagraph[]; list?: LegalParagraph[] },
): LegalArticle {
  return {
    title,
    facts: body.facts ?? [],
    paragraphs: body.paragraphs ?? [],
    list: body.list ?? [],
  };
}

/** The publisher's identity, the host and the intellectual property (LCEN, article 6). */
function mentionsSection(input: LegalTextInput, name: string): Omit<LegalSection, 'number'> {
  const legal = input.legal ?? {};
  const facts: LegalFact[] = [
    fact('Dénomination', name),
    fact('Forme juridique', legal.legalForm ? LEGAL_FORM_LABELS[legal.legalForm] : TODO),
    fact('Siège social', value(legal.registeredAddress || input.address)),
    fact('SIRET', legal.siret ? formatSiret(legal.siret) : TODO),
  ];
  // A registration is required of a company; an individual business may have none.
  if (legal.registration) facts.push(fact('Immatriculation', legal.registration));
  else if (!legal.legalForm || COMPANY_FORMS.includes(legal.legalForm)) {
    facts.push(fact('Immatriculation', TODO));
  }
  if (legal.vatNumber) facts.push(fact('TVA intracommunautaire', legal.vatNumber));
  facts.push(
    fact('Téléphone', value(input.phone)),
    fact('E-mail', value(input.email)),
    fact('Directeur ou directrice de la publication', value(legal.director)),
  );
  return {
    id: 'mentions',
    title: 'Mentions légales',
    short: 'Mentions légales',
    articles: [
      article('Éditeur du site', {
        paragraphs: [
          p(
            'Conformément à l’article 6 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique, voici les informations sur l’éditeur et l’hébergeur de ce site.',
          ),
        ],
        facts,
      }),
      article('Hébergeur', {
        facts: [fact('Hébergeur du site', TODO)],
      }),
      article('Propriété intellectuelle', {
        paragraphs: [
          p(
            `Les textes, photographies, logos et éléments graphiques de ce site appartiennent à ${name} ou sont utilisés avec l’autorisation de leurs auteurs. Toute reproduction, totale ou partielle, sans autorisation écrite préalable est interdite.`,
          ),
        ],
      }),
    ],
  };
}

/** The privacy policy (GDPR): the contact form, the orders and the accounts on Pack 2. */
function privacySection(input: LegalTextInput, name: string): Omit<LegalSection, 'number'> {
  const uses: LegalParagraph[] = [
    p(
      bold('Formulaire de contact : '),
      'vos nom, adresse e-mail et message, pour répondre à votre demande. Base légale : votre demande.',
    ),
  ];
  if (input.hasShop) {
    uses.push(
      p(
        bold('Commandes : '),
        'vos nom, coordonnées, adresse de livraison et le contenu de votre commande, pour la préparer, vous recontacter, la livrer et la facturer. Base légale : l’exécution du contrat de vente.',
      ),
    );
  }
  if (input.hasShop && input.hasAccounts) {
    uses.push(
      p(
        bold('Compte client : '),
        'vos nom, adresse e-mail, téléphone et adresses, et votre mot de passe enregistré sous une forme chiffrée qui ne permet pas de le retrouver, pour vous connecter, suivre vos commandes et préremplir vos prochaines commandes. Base légale : l’exécution du contrat.',
      ),
    );
  }
  const keep: LegalParagraph[] = [
    p(
      'Les messages sont conservés le temps nécessaire pour vous répondre, puis au plus trois ans après le dernier échange.',
    ),
  ];
  if (input.hasShop) {
    keep.push(
      p(
        'Les commandes sont conservées le temps de la relation commerciale, puis archivées dix ans pour les obligations comptables.',
      ),
    );
  }
  if (input.hasShop && input.hasAccounts) {
    keep.push(
      p(
        'Votre compte est conservé tant que vous ne le supprimez pas : vous pouvez le supprimer à tout moment depuis « Mon compte ». Vos commandes restent alors conservées comme indiqué ci-dessus, sans lien avec un compte.',
      ),
    );
  }
  // Step 28: the e-mails go through Brevo, an online payment through the shop's own Stripe account.
  const recipients: LegalParagraph[] = [
    p(
      `Vos données sont destinées à ${name} uniquement. Elles sont hébergées par le prestataire technique du site (voir les mentions légales), qui agit pour le compte de ${name}. Elles ne sont ni vendues ni cédées.`,
    ),
    p(
      input.hasShop
        ? 'Les e-mails de ce site (confirmation de commande, paiement, annulation, lien pour choisir un nouveau mot de passe, et la transmission de vos messages à la boutique) sont envoyés par Brevo (Sendinblue SAS, France), prestataire d’envoi d’e-mails, qui reçoit votre adresse e-mail et le contenu de ces messages.'
        : `Vos messages sont transmis à ${name} par e-mail, envoyé par Brevo (Sendinblue SAS, France), prestataire d’envoi d’e-mails, qui reçoit votre nom, votre adresse e-mail et votre message.`,
    ),
  ];
  if (input.hasShop) {
    recipients.push(
      p(
        `Si vous payez en ligne, le paiement est traité par Stripe, prestataire de paiement de ${name} : vous saisissez les données de votre carte sur la page sécurisée de Stripe, qui les recueille lui-même ; ${name} ne les reçoit jamais. Stripe reçoit aussi votre adresse e-mail et le montant de la commande, et peut traiter des données hors de l’Union européenne dans le cadre de garanties appropriées.`,
      ),
    );
  }
  const storage: LegalParagraph[] = [
    p('Ce site n’utilise pas de cookie publicitaire ni d’outil de mesure d’audience.'),
  ];
  if (input.hasShop) {
    storage.push(
      p(
        'Votre panier est enregistré dans votre navigateur pour être retrouvé à votre prochaine visite ; il n’est transmis que lorsque vous passez commande.',
      ),
    );
  }
  if (input.hasShop && input.hasAccounts) {
    storage.push(
      p(
        'Un cookie de session, indispensable au fonctionnement du compte, vous garde connecté ; il est supprimé à la déconnexion et expire après 30 jours sans visite.',
      ),
    );
  }
  return {
    id: 'confidentialite',
    title: 'Politique de confidentialité',
    short: 'Confidentialité',
    articles: [
      article('Responsable du traitement', {
        paragraphs: [
          p(
            `Les données personnelles recueillies sur ce site sont traitées par ${name}, `,
            value(input.legal?.registeredAddress || input.address),
            ', joignable à l’adresse ',
            value(input.email),
            '.',
          ),
        ],
      }),
      article('Données recueillies et finalités', {
        paragraphs: [p('Nous ne recueillons que les données nécessaires :')],
        list: uses,
      }),
      article('Durée de conservation', { paragraphs: keep }),
      article('Destinataires', { paragraphs: recipients }),
      article('Cookies et stockage local', { paragraphs: storage }),
      article('Vos droits', {
        paragraphs: [
          p(
            'Vous disposez d’un droit d’accès, de rectification, d’effacement, de limitation, d’opposition et de portabilité de vos données. Pour l’exercer, écrivez à ',
            value(input.email),
            '.',
          ),
          p(
            'Si vous estimez, après nous avoir contactés, que vos droits ne sont pas respectés, vous pouvez adresser une réclamation à la CNIL (www.cnil.fr).',
          ),
        ],
      }),
    ],
  };
}

/** The terms of sale (Pack 2): an order is a request the business confirms, no online payment. */
function salesSection(input: LegalTextInput, name: string): Omit<LegalSection, 'number'> {
  return {
    id: 'cgv',
    title: 'Conditions générales de vente',
    short: 'Conditions générales de vente',
    articles: [
      article('Article 1 — Champ d’application', {
        paragraphs: [
          p(
            `Les présentes conditions générales de vente s’appliquent aux commandes passées sur ce site auprès de ${name} (« le vendeur ») par des consommateurs. Passer commande vaut acceptation de ces conditions.`,
          ),
        ],
      }),
      article('Article 2 — Produits', {
        paragraphs: [
          p(
            'Les produits sont décrits et photographiés avec le plus grand soin. Ils sont proposés dans la limite des stocks disponibles, indiqués sur chaque fiche produit.',
          ),
        ],
      }),
      article('Article 3 — Prix', {
        paragraphs: [
          p(
            'Les prix sont indiqués en euros, toutes taxes comprises. Le prix appliqué est celui affiché au moment de la commande. Les frais de livraison éventuels vous sont indiqués avant la confirmation de la commande.',
          ),
        ],
      }),
      article('Article 4 — Commande', {
        paragraphs: [
          p(
            'Vous choisissez vos produits, vérifiez votre panier, puis remplissez le formulaire de commande. Un récapitulatif de la commande s’affiche une fois celle-ci envoyée. Le vendeur vous recontacte pour la confirmer et convenir de la livraison ou du retrait et du règlement : la vente est conclue à cette confirmation.',
          ),
        ],
      }),
      article('Article 5 — Paiement', {
        paragraphs: [
          p(
            'Le paiement en ligne n’est pas proposé : aucune somme n’est débitée à la commande. Le règlement se fait selon les modalités convenues avec le vendeur, à la livraison ou au retrait.',
          ),
        ],
      }),
      article('Article 6 — Garanties légales', {
        paragraphs: [
          p(
            'Le vendeur est tenu de la garantie légale de conformité (articles L217-3 et suivants du Code de la consommation) et de la garantie des vices cachés (articles 1641 et suivants du Code civil). En cas de défaut de conformité, vous pouvez obtenir la réparation ou le remplacement du produit pendant deux ans à compter de sa délivrance.',
          ),
        ],
      }),
      article('Article 7 — Réclamations et médiation', {
        paragraphs: [
          p('Pour toute réclamation, écrivez au vendeur à ', value(input.email), '.'),
          p(
            'À défaut d’accord, vous pouvez recourir gratuitement au médiateur de la consommation dont relève le vendeur : ',
            TODO,
            '. Les présentes conditions sont soumises au droit français.',
          ),
        ],
      }),
    ],
  };
}

/** Delivery and pickup, as the order form has them: agreed with the business. */
function deliverySection(input: LegalTextInput): Omit<LegalSection, 'number'> {
  const address = input.address?.trim();
  return {
    id: 'livraison',
    title: 'Livraison et retrait',
    short: 'Livraison et retrait',
    articles: [
      article('Modalités', {
        paragraphs: [
          p(
            'Les produits sont livrés en France à l’adresse indiquée dans le formulaire de commande, ou retirés sur place',
            ...(address ? [' (', { text: address }, ')'] : []),
            '. Le mode, le délai et les frais éventuels de livraison sont convenus avec vous lorsque le vendeur vous recontacte, avant la confirmation de la commande.',
          ),
        ],
      }),
      article('Délai', {
        paragraphs: [
          p(
            'Faute de délai convenu, le produit est livré au plus tard trente jours après la conclusion de la vente (article L216-1 du Code de la consommation).',
          ),
        ],
      }),
      article('Réception', {
        paragraphs: [
          p(
            'À la réception, vérifiez l’état de votre colis et signalez au vendeur tout produit manquant ou abîmé dans les meilleurs délais.',
          ),
        ],
      }),
    ],
  };
}

/** The 14-day withdrawal right (articles L221-18 to L221-28) and its model form. */
function returnsSection(input: LegalTextInput, name: string): Omit<LegalSection, 'number'> {
  const postal = value(input.legal?.registeredAddress || input.address);
  return {
    id: 'retours',
    title: 'Retours et droit de rétractation',
    short: 'Retours et rétractation',
    articles: [
      article('Délai de 14 jours', {
        paragraphs: [
          p(
            'Vous disposez de ',
            bold('14 jours'),
            ' à compter de la réception du produit pour exercer votre droit de rétractation, sans avoir à vous justifier (article L221-18 du Code de la consommation).',
          ),
        ],
      }),
      article('Comment se rétracter', {
        paragraphs: [
          p(
            'Informez le vendeur de votre décision par une déclaration sans ambiguïté, par e-mail à ',
            value(input.email),
            ' ou par courrier à ',
            postal,
            '. Vous pouvez utiliser le modèle ci-dessous :',
          ),
          p(
            `« À l’attention de ${name}, `,
            postal,
            ' : je vous notifie par la présente ma rétractation du contrat portant sur la vente du bien ci-dessous : [produit], commandé le [date] et reçu le [date]. Nom, adresse, date et signature (en cas d’envoi papier). »',
          ),
        ],
      }),
      article('Retour et remboursement', {
        paragraphs: [
          p(
            'Renvoyez ou rapportez le produit au plus tard 14 jours après avoir informé le vendeur de votre décision ; les frais de retour sont à votre charge.',
          ),
          p(
            'Le vendeur vous rembourse toutes les sommes versées, frais de livraison initiaux compris (sur la base du mode de livraison le moins cher proposé), au plus tard 14 jours après avoir été informé de votre décision. Il peut attendre d’avoir reçu le produit, ou la preuve de son expédition, pour vous rembourser.',
          ),
        ],
      }),
      article('Exceptions', {
        paragraphs: [
          p(
            'Le droit de rétractation ne s’applique pas notamment (article L221-28 du Code de la consommation) :',
          ),
        ],
        list: [
          p('aux produits confectionnés selon vos indications ou nettement personnalisés ;'),
          p('aux produits qui peuvent se détériorer ou se périmer rapidement ;'),
          p(
            'aux produits descellés après la livraison qui ne peuvent être renvoyés pour des raisons d’hygiène ou de protection de la santé.',
          ),
        ],
      }),
    ],
  };
}

/**
 * The sections of the legal page, numbered: « Mentions légales » and « Politique de
 * confidentialité », then on Pack 2 the terms of sale, delivery and returns.
 */
export function legalSections(input: LegalTextInput): LegalSection[] {
  const name = input.name.trim() || 'l’entreprise';
  const sections = [mentionsSection(input, name), privacySection(input, name)];
  if (input.hasShop) {
    sections.push(salesSection(input, name), deliverySection(input), returnsSection(input, name));
  }
  return sections.map((section, index) => ({ ...section, number: index + 1 }));
}
