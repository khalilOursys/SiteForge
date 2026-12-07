// The platform's parts of a generated site (step 38, T072, decision `site-design-files`): HTML that
// the platform inserts where a template writes `{{> contact-form}}`, `{{> cart}}`, `{{> placeholder}}`,
// and on the shop pages `{{> add-to-cart}}`, `{{> shop-filters}}`, `{{> cart-page}}` (decision `shop-rendering`).
// Templates (and step 37's AI designs) only choose where they go; the markup and the scripts that
// drive it (`frontend/src/site-runtime/`) are platform code, so visitors' data never meets template
// code. Only fixed text and escaped values here.
import { CONTACT_LIMITS } from './contact.js';
import { siteIllustrationSvg } from './site-illustration.js';
import type { SiteTheme } from './sector.js';
import { CATALOGUE_LIMITS, SHOP_MESSAGES } from './shop-rules.js';
import { CART_PATH, SHOP_SORT_LABELS, SHOP_SORTS, type ShopFilters } from './shop-view.js';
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

const BAG_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>';

/**
 * The header's cart link (Pack 2), to `/panier`; the runtime fills the count from the visitor's
 * cart (its name becomes « Panier (2) »).
 */
export function cartButtonHtml(siteId = ''): string {
  return `<a class="sf-icon-btn sf-cart" href="${CART_PATH}" data-sf="cart" data-site="${escapeHtml(siteId)}">
  ${BAG_ICON}
  <span class="sf-visually-hidden" data-sf-cart-label>Panier</span>
  <span class="sf-cart__count" data-sf-cart-count aria-hidden="true" hidden>0</span>
</a>`;
}

/** A product page's quantity and « Ajouter au panier » (`data-sf="add-to-cart"`). */
export function addToCartHtml(siteId: string, product: unknown): string {
  const p = (product ?? {}) as { id?: unknown; stock?: unknown; name?: unknown };
  const id = typeof p.id === 'string' ? p.id : '';
  const stock = typeof p.stock === 'number' && p.stock > 0 ? Math.floor(p.stock) : 0;
  const max = Math.min(stock, CATALOGUE_LIMITS.orderQuantityMax);
  const off = stock ? '' : ' disabled';
  return `<form class="sf-buy" data-sf="add-to-cart" data-site="${escapeHtml(siteId)}" data-product="${escapeHtml(id)}" data-stock="${stock}" novalidate>
  <div class="sf-buy__row">
    <div class="sf-field sf-buy__qty">
      <label for="sf-buy-qty">Quantité</label>
      <input class="sf-input" id="sf-buy-qty" name="quantity" type="number" inputmode="numeric" min="1" max="${Math.max(1, max)}" value="1"${off}>
    </div>
    <button class="sf-btn sf-btn--solid sf-buy__submit" type="submit"${off}>${stock ? 'Ajouter au panier' : 'Indisponible'}</button>
  </div>
  <div class="sf-form__status" role="status" aria-live="polite"></div>
  <p class="sf-buy__note">${SHOP_MESSAGES.paymentNote}</p>
</form>`;
}

/** A category page's search, sort and « en stock » filters: a plain GET form to the same page. */
export function shopFiltersHtml(filters: unknown): string {
  const f = (filters ?? {}) as Partial<ShopFilters> & { action?: unknown };
  const action = typeof f.action === 'string' ? f.action : '';
  const options = SHOP_SORTS.map(
    (sort) =>
      `<option value="${sort}"${f.tri === sort ? ' selected' : ''}>${SHOP_SORT_LABELS[sort]}</option>`,
  ).join('');
  return `<form class="sf-filters" method="get" action="${escapeHtml(action)}" role="search" aria-label="Filtrer les produits" data-sf="shop-filters">
  <div class="sf-field sf-filters__search">
    <label for="sf-filter-q">Rechercher</label>
    <input class="sf-input" id="sf-filter-q" name="q" type="search" value="${escapeHtml(typeof f.q === 'string' ? f.q : '')}" maxlength="100" placeholder="Nom ou description…">
  </div>
  <div class="sf-field">
    <label for="sf-filter-sort">Trier par</label>
    <select class="sf-input" id="sf-filter-sort" name="tri">${options}</select>
  </div>
  <label class="sf-check"><input type="checkbox" name="stock" value="1"${f.stock ? ' checked' : ''}><span>En stock uniquement</span></label>
  <button class="sf-btn sf-btn--outline sf-filters__submit" type="submit">Filtrer</button>
</form>`;
}

/** One field of the order form. */
function orderField(
  name: string,
  label: string,
  attrs: string,
  { full = false, area = false } = {},
): string {
  const id = `sf-order-${name}`;
  const control = area
    ? `<textarea class="sf-input" id="${id}" name="${name}" ${attrs}></textarea>`
    : `<input class="sf-input" id="${id}" name="${name}" ${attrs}>`;
  return `<div class="sf-field${full ? ' sf-field--full' : ''}"><label for="${id}">${label}</label>${control}</div>`;
}

/**
 * The cart page (`data-sf="cart-page"`): the runtime fills the lines from the visitor's cart and
 * the live catalogue, shows the order form when the cart has articles, sends the order to
 * `POST /api/public/sites/<id>/orders` and shows the confirmation.
 */
export function cartPageHtml(siteId = ''): string {
  const L = CATALOGUE_LIMITS;
  const fields = [
    orderField(
      'name',
      'Nom complet',
      `type="text" autocomplete="name" required maxlength="${L.customerNameMax}"`,
    ),
    orderField(
      'email',
      'E-mail',
      `type="email" autocomplete="email" required maxlength="${L.customerEmailMax}"`,
    ),
    orderField(
      'phone',
      'Téléphone',
      `type="tel" autocomplete="tel" required maxlength="${L.customerPhoneMax}"`,
    ),
    orderField(
      'address',
      'Adresse',
      `type="text" autocomplete="street-address" required maxlength="${L.customerAddressMax}"`,
      { full: true },
    ),
    orderField(
      'postalCode',
      'Code postal',
      `type="text" autocomplete="postal-code" inputmode="numeric" required maxlength="${L.customerPostalCodeMax}"`,
    ),
    orderField(
      'city',
      'Ville',
      `type="text" autocomplete="address-level2" required maxlength="${L.customerCityMax}"`,
    ),
    orderField(
      'notes',
      'Précisions (facultatif)',
      `maxlength="${L.customerNotesMax}" placeholder="Créneau de retrait, digicode…"`,
      { full: true, area: true },
    ),
  ].join('\n    ');
  return `<div class="sf-cartpage" data-sf="cart-page" data-site="${escapeHtml(siteId)}">
  <div class="sf-cartpage__lines" data-sf-cart-lines>
    <p class="sf-cartpage__loading">Chargement du panier…</p>
  </div>
  <noscript><p class="sf-alert sf-alert--info">Le panier a besoin de JavaScript : activez-le dans votre navigateur pour commander.</p></noscript>
  <section class="sf-checkout" data-sf-checkout aria-labelledby="sf-checkout-title" hidden>
    <h2 class="sf-checkout__title" id="sf-checkout-title">Finaliser la commande</h2>
    <form class="sf-form sf-form--order" data-sf-order novalidate>
    <div class="sf-form__grid">
    ${fields}
    <div class="sf-form__honeypot" aria-hidden="true">
      <label for="sf-order-website">Site web</label>
      <input id="sf-order-website" name="website" type="text" tabindex="-1" autocomplete="off">
    </div>
    </div>
    <div class="sf-form__foot">
      <button class="sf-btn sf-btn--solid" type="submit">Valider la commande</button>
      <p class="sf-form__note">${SHOP_MESSAGES.paymentNote}</p>
    </div>
    <div class="sf-form__status" role="status" aria-live="polite"></div>
    </form>
  </section>
  <div class="sf-confirm" data-sf-confirmation tabindex="-1" hidden></div>
</div>`;
}

/** The parts every template can use, for a site of `theme`. */
export function sitePartials(theme: SiteTheme, siteId = '') {
  return {
    'contact-form': () => contactFormHtml(siteId),
    cart: () => cartButtonHtml(siteId),
    'add-to-cart': (scope: TemplateScope) => addToCartHtml(siteId, scope.section?.product),
    'shop-filters': (scope: TemplateScope) => shopFiltersHtml(scope.section?.filters),
    'cart-page': () => cartPageHtml(siteId),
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
