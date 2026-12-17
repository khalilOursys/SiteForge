import type { FaqItem } from '@siteforge/shared';
import type { GenerationInput } from '../generation.types';

/**
 * The stub's FAQ (step 38, T081): a few questions any small business gets, answered only with the
 * business info and what the platform itself does (the contact form; on Pack 2 the order without
 * online payment). Used by the stub plan and the stub's FAQ draft.
 */
export function buildStubFaq(input: GenerationInput): FaqItem[] {
  const name = input.businessName.trim();
  const activity = input.activity.trim();
  const { contact } = input;
  const phone = contact.phone.trim();
  const email = contact.email.trim().toLowerCase();
  const town = [contact.postalCode.trim(), contact.city.trim()].filter(Boolean).join(' ');
  const address = [contact.address.trim(), town].filter(Boolean).join(', ');
  const shop = input.pack === 'ecommerce';

  const reach = [
    phone ? `par téléphone au ${phone}` : '',
    email ? `par e-mail à ${email}` : '',
    'avec le formulaire de la page Contact',
  ].filter(Boolean);
  const reachText =
    reach.length > 1 ? `${reach.slice(0, -1).join(', ')} ou ${reach[reach.length - 1]}` : reach[0];

  const faq: FaqItem[] = [];
  if (shop) {
    faq.push(
      {
        topic: 'Commandes',
        question: 'Comment passer commande ?',
        answer:
          'Choisissez vos produits dans la boutique, ajoutez-les au panier, puis envoyez votre commande depuis la page Panier.',
      },
      {
        topic: 'Commandes',
        question: 'Comment se passe le paiement ?',
        answer:
          'Au moment de commander, vous choisissez parmi les modes de paiement que nous proposons : en ligne par carte, ou à la livraison ou au retrait. Nous vous recontactons ensuite pour convenir de la livraison ou du retrait.',
      },
    );
  } else {
    faq.push(
      {
        topic: 'Nos prestations',
        question: 'Que proposez-vous ?',
        answer: `${name}${activity ? ` : ${activity.toLocaleLowerCase('fr')}` : ''}. Le détail de nos prestations est sur la page Services.`,
      },
      {
        topic: 'Nos prestations',
        question: 'Comment connaître vos tarifs ?',
        answer:
          'Décrivez-nous votre demande avec le formulaire de la page Contact : nous vous répondons avec une proposition adaptée.',
      },
    );
  }
  faq.push({
    topic: 'Nous contacter',
    question: 'Comment vous contacter ?',
    answer: `Vous pouvez nous joindre ${reachText}.`,
  });
  if (address) {
    faq.push({
      topic: 'Nous contacter',
      question: 'Où vous trouver ?',
      answer: `${name} se trouve ${contact.address.trim() ? `au ${address}` : `à ${address}`}.`,
    });
  }
  return faq.map((item) => ({ ...item, answer: item.answer.slice(0, 600) }));
}
