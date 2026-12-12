// The platform's parts of a generated site (step 38, T072, decision `site-design-files`): HTML that
// the platform inserts where a template writes `{{> contact-form}}`, `{{> cart}}`, `{{> search}}`,
// `{{> shop-dialogs}}` (the search window and the mini-cart), `{{> placeholder}}`,
// and on the shop pages `{{> add-to-cart}}`, `{{> quick-add}}`, `{{> quick-view}}`, `{{> shop-filters}}`, `{{> shop-sort}}`,
// `{{> cart-page}}`, `{{> checkout-page}}`, the customer's `{{> login-page}}` and `{{> account-page}}`
// (T080, `account-parts.ts`), and `{{> icon}}` (decisions `shop-rendering`, `lina-layout-match`,
// `lina-checkout-page`).
// Templates (and step 37's AI designs) only choose where they go; the markup and the scripts that
// drive it (`frontend/src/site-runtime/`) are platform code, so visitors' data never meets template
// code. Only fixed text and escaped values here.
import {
  accountLinkHtml,
  accountPageHtml,
  checkoutAccountHtml,
  loginPageHtml,
} from './account-parts.js';
import { CONTACT_LIMITS } from './contact.js';
import { siteIconSvg } from './site-icons.js';
import { siteIllustrationSvg } from './site-illustration.js';
import type { SiteTheme } from './sector.js';
import { CATALOGUE_LIMITS, SHOP_MESSAGES } from './shop-rules.js';
import {
  CART_PATH,
  CHECKOUT_PATH,
  SEARCH_MAX,
  SHOP_PATH,
  SHOP_SORT_LABELS,
  SHOP_SORTS,
  type ShopFilters,
} from './shop-view.js';
import { escapeHtml, type TemplateScope } from './template.js';

/** The contact form; `data-sf="contact-form"` makes the runtime send it to the contact route. */
export function contactFormHtml(siteId = ''): string {
  const id = (name: string) => `sf-contact-${name}`;
  return `<form class="sf-form" data-sf="contact-form" data-site="${escapeHtml(siteId)}" novalidate>
  <h3 class="sf-form__title">Envoyez-nous un message</h3>
  <p class="sf-form__intro">Remplissez le formulaire ci-dessous : nous vous répondons rapidement.</p>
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
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>';

/**
 * The header's cart link (Pack 2), to `/panier`; the runtime fills the count from the visitor's
 * cart (its name becomes « Panier (2) ») and, when the page has the mini-cart (`{{> shop-dialogs}}`),
 * opens it instead (decision `lina-extra-pages`). Without the script it stays a link to the cart.
 */
export function cartButtonHtml(siteId = ''): string {
  return `<a class="sf-icon-btn sf-cart" href="${CART_PATH}" data-sf="cart" data-sf-open="${MINI_CART_ID}" data-site="${escapeHtml(siteId)}">
  ${BAG_ICON}
  <span class="sf-visually-hidden" data-sf-cart-label>Panier</span>
  <span class="sf-cart__count" data-sf-cart-count aria-hidden="true" hidden>0</span>
</a>`;
}

const SEARCH_ID = 'sf-search';
const MINI_CART_ID = 'sf-minicart';
const QUICK_VIEW_ID = 'sf-quickview';
const QUICK_ADD_ID = 'sf-quickadd';

const SEARCH_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>';
const CLOSE_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const EYE_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';

/**
 * The header's search button (Pack 2, Boutique Lina's search window): with the script it opens
 * the search window of `{{> shop-dialogs}}`; without it, it is a link to the shop's search field.
 */
export function searchButtonHtml(): string {
  return `<a class="sf-icon-btn sf-header__search" href="${SHOP_PATH}#sf-filter-q" data-sf-open="${SEARCH_ID}">
  ${SEARCH_ICON}
  <span class="sf-visually-hidden">Rechercher un article</span>
</a>`;
}

/**
 * The Pack 2 header's windows, placed after the header (`data-sf="menu"`, any width): the
 * search window, a GET form to `/boutique?q=` (`data-sf="search"` keeps it in the Step 6 preview),
 * the slide-out mini-cart (`data-sf="mini-cart"`), drawn by the runtime from the visitor's cart
 * and the live catalogue, with « Voir le panier » and « Commander », and the product cards' quick
 * view (`quickViewDialogHtml()`) and quick add (`quickAddDialogHtml()`).
 */
export function shopDialogsHtml(siteId = ''): string {
  return `<div class="sf-menu sf-menu--search" id="${SEARCH_ID}" data-sf="menu" data-sf-any-width hidden>
  <div class="sf-menu__panel" role="dialog" aria-modal="true" aria-labelledby="sf-search-title">
    <div class="sf-menu__head">
      <p class="sf-menu__title" id="sf-search-title">Recherche</p>
      <button class="sf-icon-btn" type="button" data-sf-close>
        ${CLOSE_ICON}
        <span class="sf-visually-hidden">Fermer la recherche</span>
      </button>
    </div>
    <form class="sf-searchform" action="${SHOP_PATH}" method="get" role="search" data-sf="search">
      <label class="sf-visually-hidden" for="sf-search-q">Rechercher un article</label>
      <input class="sf-input" id="sf-search-q" name="q" type="search" required maxlength="${SEARCH_MAX}" placeholder="Rechercher un article…" autocomplete="off" data-sf-autofocus>
      <button class="sf-btn sf-btn--solid" type="submit">Chercher</button>
    </form>
  </div>
</div>
<div class="sf-menu sf-menu--end" id="${MINI_CART_ID}" data-sf="menu" data-sf-any-width hidden>
  <div class="sf-menu__panel" role="dialog" aria-modal="true" aria-labelledby="sf-minicart-title">
    <div class="sf-menu__head">
      <p class="sf-menu__title" id="sf-minicart-title">Mon panier</p>
      <button class="sf-icon-btn" type="button" data-sf-close>
        ${CLOSE_ICON}
        <span class="sf-visually-hidden">Fermer le panier</span>
      </button>
    </div>
    <div class="sf-minicart" data-sf="mini-cart" data-site="${escapeHtml(siteId)}">
      <div class="sf-minicart__lines" data-sf-minicart-lines>
        <p class="sf-cartpage__loading">Chargement du panier…</p>
      </div>
      <div class="sf-minicart__foot" data-sf-minicart-foot hidden>
        <p class="sf-minicart__subtotal"><span>Sous-total</span> <strong data-sf-sum></strong></p>
        <a class="sf-btn sf-btn--outline" href="${CART_PATH}">Voir le panier</a>
        <a class="sf-btn sf-btn--solid" href="${CHECKOUT_PATH}">Commander</a>
      </div>
    </div>
  </div>
</div>
${quickViewDialogHtml(siteId)}
${quickAddDialogHtml(siteId)}`;
}

/**
 * The product cards' « + Ajouter » window (Boutique Lina's `#quickAddModal` « Choix des options »,
 * decision `lina-quick-add`): one empty dialog per page, which the runtime (`data-sf="quick-add"`)
 * fills from the card's quick add form (`data-qa-*`, `textContent` and attributes only) when its
 * « + Ajouter » is pressed: thumbnail, name, price, quantity bounded by the stock and « Ajouter au
 * panier » through the usual `data-sf="add-to-cart"`. No sizes or colours (no such data).
 */
export function quickAddDialogHtml(siteId = ''): string {
  return `<div class="sf-menu sf-menu--quickadd" id="${QUICK_ADD_ID}" data-sf="menu" data-sf-any-width hidden>
  <div class="sf-menu__panel sf-quickaddwin" role="dialog" aria-modal="true" aria-labelledby="sf-quickadd-title" data-sf="quick-add">
    <div class="sf-menu__head">
      <p class="sf-menu__title" id="sf-quickadd-title">Choix des options</p>
      <button class="sf-icon-btn" type="button" data-sf-close>
        ${CLOSE_ICON}
        <span class="sf-visually-hidden">Fermer</span>
      </button>
    </div>
    <div class="sf-quickaddwin__product">
      <div class="sf-quickaddwin__thumb sf-media"><img data-sf-qa="image" alt="" hidden></div>
      <div class="sf-quickaddwin__info">
        <p class="sf-quickaddwin__name" data-sf-qa="name"></p>
        <p class="sf-quickaddwin__price"><span data-sf-qa="price"></span> <s class="sf-product__old" data-sf-qa="old" hidden><span class="sf-visually-hidden">au lieu de </span><span data-sf-qa="compare"></span></s></p>
      </div>
    </div>
    <form class="sf-buy sf-quickaddwin__buy" data-sf="add-to-cart" data-site="${escapeHtml(siteId)}" data-product="" data-stock="0" novalidate>
      <label class="sf-quickaddwin__label" for="sf-qa-qty">Quantité</label>
      <div class="sf-qty">
        <button class="sf-qty__btn" type="button" data-sf-qty="-1" aria-controls="sf-qa-qty"><span aria-hidden="true">−</span><span class="sf-visually-hidden">Diminuer la quantité</span></button>
        <input class="sf-qty__input" id="sf-qa-qty" name="quantity" type="number" inputmode="numeric" min="1" max="1" value="1">
        <button class="sf-qty__btn" type="button" data-sf-qty="1" aria-controls="sf-qa-qty"><span aria-hidden="true">+</span><span class="sf-visually-hidden">Augmenter la quantité</span></button>
      </div>
      <button class="sf-btn sf-btn--solid sf-buy__submit" type="submit">Ajouter au panier</button>
      <div class="sf-form__status" role="status" aria-live="polite"></div>
    </form>
  </div>
</div>`;
}

/**
 * The product cards' quick view (Boutique Lina's `#quickViewModal`, decision `lina-quick-view`):
 * one empty dialog per page, which the runtime (`data-sf="quick-view"`) fills from the « Aperçu »
 * button's data with `textContent` and attributes only. Its purchase form is the same
 * `data-sf="add-to-cart"` as the product page's (its product and stock set on opening), with its
 * own field id since a product page has both. No SKU, sizes, colours or « Paiement à la
 * livraison » (decision `lina-layout-match`).
 */
export function quickViewDialogHtml(siteId = ''): string {
  return `<div class="sf-menu sf-menu--quickview" id="${QUICK_VIEW_ID}" data-sf="menu" data-sf-any-width hidden>
  <div class="sf-menu__panel sf-quickview" role="dialog" aria-modal="true" aria-labelledby="sf-quickview-title" data-sf="quick-view">
    <button class="sf-icon-btn sf-quickview__close" type="button" data-sf-close>
      ${CLOSE_ICON}
      <span class="sf-visually-hidden">Fermer l’aperçu</span>
    </button>
    <div class="sf-quickview__media sf-media">
      <img class="sf-quickview__img" data-sf-qv="image" alt="" hidden>
      <div class="sf-product__badges">
        <span class="sf-badge sf-badge--sale" data-sf-qv="sale" hidden><span class="sf-visually-hidden">Remise </span><span data-sf-qv="discount"></span></span>
        <span class="sf-badge sf-badge--new" data-sf-qv="new" hidden>Nouveau</span>
        <span class="sf-badge sf-badge--out" data-sf-qv="out" hidden>Épuisé</span>
      </div>
    </div>
    <div class="sf-quickview__body">
      <p class="sf-quickview__category" data-sf-qv="category"></p>
      <h2 class="sf-quickview__title" id="sf-quickview-title" data-sf-qv="name"></h2>
      <p class="sf-quickview__price"><span data-sf-qv="price"></span> <s class="sf-product__old" data-sf-qv="old" hidden><span class="sf-visually-hidden">au lieu de </span><span data-sf-qv="compare"></span></s></p>
      <p class="sf-quickview__desc" data-sf-qv="summary"></p>
      <p class="sf-quickview__stock" data-sf-qv="stock"><span class="sf-pdp__dot" aria-hidden="true"></span><span data-sf-qv="stock-label"></span></p>
      <form class="sf-buy sf-quickview__buy" data-sf="add-to-cart" data-site="${escapeHtml(siteId)}" data-product="" data-stock="0" novalidate>
        <div class="sf-buy__row">
          <div class="sf-qty">
            <label class="sf-visually-hidden" for="sf-qv-qty">Quantité</label>
            <button class="sf-qty__btn" type="button" data-sf-qty="-1" aria-controls="sf-qv-qty"><span aria-hidden="true">−</span><span class="sf-visually-hidden">Diminuer la quantité</span></button>
            <input class="sf-qty__input" id="sf-qv-qty" name="quantity" type="number" inputmode="numeric" min="1" max="1" value="1">
            <button class="sf-qty__btn" type="button" data-sf-qty="1" aria-controls="sf-qv-qty"><span aria-hidden="true">+</span><span class="sf-visually-hidden">Augmenter la quantité</span></button>
          </div>
          <button class="sf-btn sf-btn--solid sf-buy__submit" type="submit">Ajouter au panier</button>
        </div>
        <div class="sf-form__status" role="status" aria-live="polite"></div>
      </form>
      <p class="sf-quickview__more"><a data-sf-qv="link" href="${SHOP_PATH}">Voir tous les détails du produit <span aria-hidden="true">→</span></a></p>
    </div>
  </div>
</div>`;
}

const TRUCK_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>';

/**
 * A product page's purchase block (`data-sf="add-to-cart"`, Boutique Lina's product form): the
 * payment note, the quantity stepper (its − / + buttons need the script; the number field works
 * without), « Ajouter au panier » and « Commander maintenant » (adds, then opens `/commande`).
 */
export function addToCartHtml(siteId: string, product: unknown): string {
  const p = (product ?? {}) as { id?: unknown; stock?: unknown; name?: unknown };
  const id = typeof p.id === 'string' ? p.id : '';
  const stock = typeof p.stock === 'number' && p.stock > 0 ? Math.floor(p.stock) : 0;
  const max = Math.min(stock, CATALOGUE_LIMITS.orderQuantityMax);
  const off = stock ? '' : ' disabled';
  const now = stock
    ? `\n  <button class="sf-btn sf-btn--outline sf-buy__now" type="submit" data-sf-buy-now>Commander maintenant</button>`
    : '';
  return `<form class="sf-buy" data-sf="add-to-cart" data-site="${escapeHtml(siteId)}" data-product="${escapeHtml(id)}" data-stock="${stock}" novalidate>
  <div class="sf-buy__note">${TRUCK_ICON}<p><strong>${SHOP_MESSAGES.paymentSoon}</strong> ${SHOP_MESSAGES.paymentLater}</p></div>
  <div class="sf-buy__row">
    <div class="sf-qty">
      <label class="sf-visually-hidden" for="sf-buy-qty">Quantité</label>
      <button class="sf-qty__btn" type="button" data-sf-qty="-1" aria-controls="sf-buy-qty"${off}><span aria-hidden="true">−</span><span class="sf-visually-hidden">Diminuer la quantité</span></button>
      <input class="sf-qty__input" id="sf-buy-qty" name="quantity" type="number" inputmode="numeric" min="1" max="${Math.max(1, max)}" value="1"${off}>
      <button class="sf-qty__btn" type="button" data-sf-qty="1" aria-controls="sf-buy-qty"${off}><span aria-hidden="true">+</span><span class="sf-visually-hidden">Augmenter la quantité</span></button>
    </div>
    <button class="sf-btn sf-btn--solid sf-buy__submit" type="submit"${off}>${stock ? 'Ajouter au panier' : 'Indisponible'}</button>
  </div>${now}
  <div class="sf-form__status" role="status" aria-live="polite"></div>
</form>`;
}

/**
 * A product card's « + Ajouter » (Boutique Lina's quick add): the runtime opens the page's
 * « Choix des options » window (`quickAddDialogHtml()`, decision `lina-quick-add`) filled from the
 * `data-qa-*` attributes (the card's view, escaped here); without that window it adds one article
 * through the same `data-sf="add-to-cart"` behaviour. Only for a product in stock (the template
 * leaves it out otherwise).
 */
export function quickAddHtml(siteId: string, product: unknown): string {
  const p = (product ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof p[key] === 'string' ? (p[key] as string) : '');
  const id = text('id');
  const stock = typeof p.stock === 'number' && p.stock > 0 ? Math.floor(p.stock) : 0;
  const name = text('name');
  if (!id || !stock) return '';
  const data: [string, string][] = [
    ['name', name],
    ['price', text('price')],
    ['compare', text('compareAt')],
    ['image', text('image')],
  ];
  const attrs = data.map(([key, value]) => ` data-qa-${key}="${escapeHtml(value)}"`).join('');
  return `<form class="sf-quickadd" data-sf="add-to-cart" data-quick data-site="${escapeHtml(siteId)}" data-product="${escapeHtml(id)}" data-stock="${stock}"${attrs} novalidate>
  <button class="sf-quickadd__btn" type="submit"><span aria-hidden="true">+&nbsp;</span>Ajouter<span class="sf-visually-hidden"> « ${escapeHtml(name)} » au panier</span></button>
</form>`;
}

/**
 * A product card's « Aperçu » (Boutique Lina's quick view, decision `lina-quick-view`): a link to
 * the product page, which the runtime turns into a button opening the page's quick view dialog.
 * It carries what the dialog shows, escaped here (the card's view, `productCardView()`). On every
 * card, sold-out ones too.
 */
export function quickViewHtml(product: unknown): string {
  const p = (product ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof p[key] === 'string' ? (p[key] as string) : '');
  const id = text('id');
  const href = text('href');
  if (!id || !href.startsWith('/')) return '';
  const stock = typeof p.stock === 'number' && p.stock > 0 ? Math.floor(p.stock) : 0;
  const data: [string, string][] = [
    ['id', id],
    ['name', text('name')],
    ['category', text('category')],
    ['price', text('price')],
    ['compare', text('compareAt')],
    ['discount', text('discount')],
    ['new', p.isNew === true ? '1' : ''],
    ['stock', String(stock)],
    ['image', text('image')],
    ['alt', text('imageAlt')],
    ['summary', text('summary')],
  ];
  const attrs = data.map(([key, value]) => ` data-qv-${key}="${escapeHtml(value)}"`).join('');
  return `<a class="sf-quickview-btn" href="${escapeHtml(href)}" data-sf-quick-view${attrs}>${EYE_ICON}<span class="sf-quickview-btn__text">Aperçu</span><span class="sf-visually-hidden"> de « ${escapeHtml(text('name'))} »</span></a>`;
}

/** The id of a listing's filter form; the sort select joins it with `form="…"`. */
export const SHOP_FILTERS_FORM = 'sf-filters';

/**
 * A listing's search and « en stock » filters (the sidebar's form, a plain GET to the same page,
 * so it works without the platform script; the script submits it on change). The sort select of
 * the toolbar (`{{> shop-sort}}`) belongs to the same form.
 */
export function shopFiltersHtml(filters: unknown): string {
  const f = (filters ?? {}) as Partial<ShopFilters> & { action?: unknown };
  const action = typeof f.action === 'string' ? f.action : '';
  return `<form class="sf-filters" id="${SHOP_FILTERS_FORM}" method="get" action="${escapeHtml(action)}" role="search" aria-label="Filtrer les produits" data-sf="shop-filters">
  <div class="sf-filterwidget">
    <label class="sf-filterwidget__title" for="sf-filter-q">Rechercher</label>
    <input class="sf-input" id="sf-filter-q" name="q" type="search" value="${escapeHtml(typeof f.q === 'string' ? f.q : '')}" maxlength="100" placeholder="Nom ou description…">
  </div>
  <fieldset class="sf-filterwidget sf-filterwidget--last">
    <legend class="sf-filterwidget__title">Disponibilité</legend>
    <label class="sf-check"><input type="checkbox" name="stock" value="1"${f.stock ? ' checked' : ''}><span>En stock uniquement</span></label>
  </fieldset>
  <button class="sf-btn sf-btn--solid sf-filters__submit" type="submit">Appliquer les filtres</button>
</form>`;
}

/** The toolbar's « Trier par » select, part of the sidebar's filter form (`form` attribute). */
export function shopSortHtml(filters: unknown): string {
  const f = (filters ?? {}) as Partial<ShopFilters>;
  const options = SHOP_SORTS.map(
    (sort) =>
      `<option value="${sort}"${f.tri === sort ? ' selected' : ''}>${SHOP_SORT_LABELS[sort]}</option>`,
  ).join('');
  return `<div class="sf-sort">
  <label class="sf-sort__label" for="sf-filter-sort">Trier par :</label>
  <select class="sf-input sf-sort__select" id="sf-filter-sort" name="tri" form="${SHOP_FILTERS_FORM}">${options}</select>
</div>`;
}

/** One field of the order form. */
function orderField(
  name: string,
  label: string,
  attrs: string,
  { full = false, area = false, hint = '' } = {},
): string {
  const id = `sf-order-${name}`;
  const described = hint ? ` aria-describedby="${id}-hint"` : '';
  const control = area
    ? `<textarea class="sf-input" id="${id}" name="${name}" ${attrs}${described}></textarea>`
    : `<input class="sf-input" id="${id}" name="${name}" ${attrs}${described}>`;
  const help = hint ? `<p class="sf-field__hint" id="${id}-hint">${hint}</p>` : '';
  return `<div class="sf-field${full ? ' sf-field--full' : ''}"><label for="${id}">${label}</label>${control}${help}</div>`;
}

const CHECK_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5"/></svg>';

/** The cart and order pages' summary rows; the script fills the amounts (`data-sf-sum`). */
function summaryRowsHtml(): string {
  return `<dl class="sf-summary__rows">
      <div class="sf-summary__row"><dt>Sous-total articles</dt><dd data-sf-sum="subtotal">—</dd></div>
      <div class="sf-summary__row"><dt>Livraison ou retrait<span class="sf-summary__hint">Convenu avec l’entreprise</span></dt><dd>À convenir</dd></div>
      <div class="sf-summary__row sf-summary__row--total"><dt>Total TTC</dt><dd data-sf-sum="total">—</dd></div>
    </dl>`;
}

/**
 * The cart page (`data-sf="cart-page"`, Boutique Lina's cart.html): the script draws the lines
 * (a table, cards under 576 px) from the visitor's cart and the live catalogue, and fills the
 * « Résumé de la commande » card, whose « Passer la commande » opens `/commande`.
 */
export function cartPageHtml(siteId = ''): string {
  return `<div class="sf-cartpage" data-sf="cart-page" data-site="${escapeHtml(siteId)}">
  <div class="sf-cartpage__main" data-sf-cart-lines>
    <p class="sf-cartpage__loading">Chargement du panier…</p>
  </div>
  <noscript><p class="sf-alert sf-alert--info">Le panier a besoin de JavaScript : activez-le dans votre navigateur pour commander.</p></noscript>
  <aside class="sf-summary" data-sf-cart-summary aria-labelledby="sf-cart-summary-title" hidden>
    <h2 class="sf-summary__title" id="sf-cart-summary-title">Résumé de la commande</h2>
    ${summaryRowsHtml()}
    <a class="sf-btn sf-btn--solid sf-summary__cta" href="${CHECKOUT_PATH}">Passer la commande</a>
    <div class="sf-buy__note">${TRUCK_ICON}<p><strong>${SHOP_MESSAGES.paymentSoon}</strong> ${SHOP_MESSAGES.paymentLater}</p></div>
    <ul class="sf-summary__assure">
      <li>${CHECK_ICON}<span>Livraison ou retrait convenus avec l’entreprise</span></li>
      <li>${CHECK_ICON}<span>Rien n’est débité en ligne</span></li>
      <li>${CHECK_ICON}<span>Panier conservé dans ce navigateur</span></li>
    </ul>
  </aside>
</div>`;
}

/**
 * The order page (`data-sf="checkout-page"`, `/commande`, Boutique Lina's checkout.html,
 * decision `lina-checkout-page`): the form in numbered cards next to « Votre commande » (lines
 * and total drawn by the script, which sends an empty cart back to `/panier`); the order goes to
 * `POST /api/public/sites/<id>/orders` and the confirmation (confirmation.html) replaces the page.
 */
export function checkoutPageHtml(siteId = ''): string {
  const L = CATALOGUE_LIMITS;
  const contact = [
    orderField(
      'name',
      'Nom complet',
      `type="text" autocomplete="name" required maxlength="${L.customerNameMax}"`,
      { full: true },
    ),
    orderField(
      'phone',
      'Téléphone',
      `type="tel" autocomplete="tel" required maxlength="${L.customerPhoneMax}"`,
      { hint: 'Pour convenir de la livraison ou du retrait.' },
    ),
    orderField(
      'email',
      'E-mail',
      `type="email" autocomplete="email" required maxlength="${L.customerEmailMax}"`,
      { hint: 'Pour recevoir le récapitulatif de la commande.' },
    ),
  ].join('\n        ');
  const address = [
    orderField(
      'address',
      'Adresse (rue, bâtiment, étage…)',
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
  ].join('\n        ');
  return `<div class="sf-checkoutpage" data-sf="checkout-page" data-site="${escapeHtml(siteId)}">
  <p class="sf-cartpage__loading" data-sf-checkout-loading>Chargement de la commande…</p>
  <noscript><p class="sf-alert sf-alert--info">La commande a besoin de JavaScript : activez-le dans votre navigateur pour commander.</p></noscript>
  <div class="sf-checkoutpage__body" data-sf-checkout hidden>
    <div class="sf-notice">${TRUCK_ICON}<p><strong>Commande sans paiement en ligne.</strong> Remplissez vos coordonnées : l’entreprise vous recontacte pour convenir de la livraison ou du retrait, et du règlement.</p></div>
    ${checkoutAccountHtml()}
    <div class="sf-checkoutpage__grid">
      <form class="sf-order" id="sf-order" data-sf-order novalidate>
      <section class="sf-card" aria-labelledby="sf-order-step-1">
        <h2 class="sf-card__title" id="sf-order-step-1"><span class="sf-card__num" aria-hidden="true">1</span>Vos coordonnées</h2>
        <div class="sf-form__grid">
        ${contact}
        </div>
      </section>
      <section class="sf-card" aria-labelledby="sf-order-step-2">
        <h2 class="sf-card__title" id="sf-order-step-2"><span class="sf-card__num" aria-hidden="true">2</span>Adresse de livraison</h2>
        <div class="sf-form__grid">
        ${address}
        </div>
      </section>
      <section class="sf-card" aria-labelledby="sf-order-step-3">
        <h2 class="sf-card__title" id="sf-order-step-3"><span class="sf-card__num" aria-hidden="true">3</span>Règlement</h2>
        <ul class="sf-payopts">
          <li class="sf-payopt is-selected"><span class="sf-payopt__mark" aria-hidden="true"></span><div><p class="sf-payopt__title">À convenir avec l’entreprise <span class="sf-tag sf-tag--ok">Choisi</span></p><p class="sf-payopt__text">L’entreprise vous recontacte pour convenir du règlement, à la livraison ou au retrait.</p></div></li>
          <li class="sf-payopt is-disabled"><span class="sf-payopt__mark" aria-hidden="true"></span><div><p class="sf-payopt__title">Paiement en ligne <span class="sf-tag">Bientôt disponible</span></p><p class="sf-payopt__text">Le paiement par carte bancaire n’est pas encore proposé.</p></div></li>
        </ul>
      </section>
      <div class="sf-form__honeypot" aria-hidden="true">
        <label for="sf-order-website">Site web</label>
        <input id="sf-order-website" name="website" type="text" tabindex="-1" autocomplete="off">
      </div>
      </form>
      <aside class="sf-summary" aria-labelledby="sf-checkout-summary-title">
        <div class="sf-summary__head">
          <h2 class="sf-summary__title" id="sf-checkout-summary-title">Votre commande</h2>
          <span class="sf-summary__count" data-sf-checkout-count></span>
        </div>
        <ul class="sf-summary__lines" data-sf-checkout-lines></ul>
        ${summaryRowsHtml()}
        <button class="sf-btn sf-btn--solid sf-summary__cta" type="submit" form="sf-order">Valider la commande</button>
        <div class="sf-form__status" data-sf-order-status role="status" aria-live="polite"></div>
        <p class="sf-summary__fine">${SHOP_MESSAGES.paymentNote}</p>
        <a class="sf-summary__back" href="${CART_PATH}">Modifier le panier</a>
      </aside>
    </div>
  </div>
  <div class="sf-confirm" data-sf-confirmation tabindex="-1" hidden></div>
</div>`;
}

/** The parts every template can use, for a site of `theme`. */
export function sitePartials(theme: SiteTheme, siteId = '') {
  return {
    'contact-form': () => contactFormHtml(siteId),
    cart: () => cartButtonHtml(siteId),
    search: () => searchButtonHtml(),
    'account-link': () => accountLinkHtml(),
    'shop-dialogs': () => shopDialogsHtml(siteId),
    'add-to-cart': (scope: TemplateScope) => addToCartHtml(siteId, scope.section?.product),
    'quick-add': (scope: TemplateScope) => quickAddHtml(siteId, scope.item),
    'quick-view': (scope: TemplateScope) => quickViewHtml(scope.item),
    'shop-filters': (scope: TemplateScope) => shopFiltersHtml(scope.section?.filters),
    'shop-sort': (scope: TemplateScope) => shopSortHtml(scope.section?.filters),
    'cart-page': () => cartPageHtml(siteId),
    'checkout-page': () => checkoutPageHtml(siteId),
    'login-page': (scope: TemplateScope) => loginPageHtml(siteId, scope.section),
    'account-page': (scope: TemplateScope) => accountPageHtml(siteId, scope.section),
    // A platform icon (`site-icons.ts`) named by the current item's `icon` field.
    icon: (scope: TemplateScope) => {
      const item = scope.item;
      return siteIconSvg(item && typeof item === 'object' && 'icon' in item ? item.icon : '');
    },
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
