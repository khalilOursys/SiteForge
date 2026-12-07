// The platform's parts of a generated site (step 38, T072, decision `site-design-files`): HTML that
// the platform inserts where a template writes `{{> contact-form}}`, `{{> cart}}`, `{{> placeholder}}`.
// Templates (and step 37's AI designs) only choose where they go; the markup and the scripts that
// drive it (`frontend/src/site-runtime/`) are platform code, so visitors' data never meets template
// code. Only fixed text and escaped values here.
import { CONTACT_LIMITS } from './contact.js';
import { siteIllustrationSvg } from './site-illustration.js';
import type { SiteTheme } from './sector.js';
import { escapeHtml, type TemplateScope } from './template.js';

/** The contact form; `data-sf="contact-form"` makes the runtime send it to the contact route. */
export function contactFormHtml(siteId = ''): string {
  const id = (name: string) => `sf-contact-${name}`;
  return `<form class="sf-form" data-sf="contact-form" data-site="${escapeHtml(siteId)}" novalidate>
  <h3 class="sf-form__title">Écrivez-nous</h3>
  <div class="sf-form__grid">
    <div class="sf-field">
      <label for="${id('name')}">Nom</label>
      <input class="sf-input" id="${id('name')}" name="name" type="text" autocomplete="name" required maxlength="${CONTACT_LIMITS.nameMax}">
    </div>
    <div class="sf-field">
      <label for="${id('email')}">E-mail</label>
      <input class="sf-input" id="${id('email')}" name="email" type="email" autocomplete="email" required maxlength="${CONTACT_LIMITS.emailMax}">
    </div>
    <div class="sf-field sf-field--full">
      <label for="${id('message')}">Message</label>
      <textarea class="sf-input" id="${id('message')}" name="message" required minlength="${CONTACT_LIMITS.messageMin}" maxlength="${CONTACT_LIMITS.messageMax}"></textarea>
    </div>
    <div class="sf-form__honeypot" aria-hidden="true">
      <label for="${id('website')}">Site web</label>
      <input id="${id('website')}" name="website" type="text" tabindex="-1" autocomplete="off">
    </div>
  </div>
  <div class="sf-form__foot">
    <button class="sf-btn sf-btn--solid" type="submit">Envoyer le message</button>
    <p class="sf-form__note">Votre message est transmis uniquement à l’entreprise.</p>
  </div>
  <div class="sf-form__status" role="status" aria-live="polite"></div>
</form>`;
}

/** The header's cart button (Pack 2); the runtime fills the count from the visitor's cart. */
export function cartButtonHtml(): string {
  return `<a class="sf-icon-btn sf-cart" href="#s-boutique" data-sf="cart">
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
  <span class="sf-visually-hidden">Panier</span>
  <span class="sf-cart__count" data-sf-cart-count hidden>0</span>
</a>`;
}

/** The parts every template can use, for a site of `theme`. */
export function sitePartials(theme: SiteTheme, siteId = '') {
  return {
    'contact-form': () => contactFormHtml(siteId),
    cart: () => cartButtonHtml(),
    placeholder: (scope: TemplateScope) => {
      const seed = typeof scope.section?.id === 'string' ? scope.section.id : '';
      const item = scope.item;
      const itemSeed =
        item && typeof item === 'object' && 'id' in item && typeof item.id === 'string'
          ? item.id
          : '';
      return siteIllustrationSvg(theme, itemSeed || seed);
    },
  };
}
