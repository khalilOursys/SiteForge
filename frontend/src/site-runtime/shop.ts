// The Pack 2 shop of the generated sites, in the platform script (step 38 part E, decisions
// `shop-rendering` and `cart-storage`): the pages are server HTML (`shared/src/shop-view.ts`); this
// file adds the visitor's cart (in this browser, one per site, key `CART_STORAGE_KEY`), the header's
// cart count, the slide-out mini-cart (part J), « Ajouter au panier », the cards' quick view
// (part M), the product gallery, the
// filters, the cart page, the order page (`POST /api/public/sites/<id>/orders`, which recomputes
// prices and checks the stock). Visitor
// data is written with `textContent` only. In the Step 6 preview nothing is ordered.
import type {
  PlacedShopOrder,
  PublicShopCatalogue,
  ShopCustomerAccount,
  ShopOrder,
  ShopProduct,
} from '@siteforge/shared';
import { ACCOUNT_ORDERS_PATH } from '@siteforge/shared/customer-rules';
import {
  CART_STORAGE_KEY,
  CATALOGUE_LIMITS,
  CATALOGUE_MESSAGES,
  cartCount,
  cartWithAdded,
  cartWithout,
  cartWithQuantity,
  formatEuros,
  lineTotal,
  ORDER_FIELDS,
  orderCustomerErrors,
  parseCarts,
  SHOP_MESSAGES,
  type CartLine,
  type OrderField,
} from '@siteforge/shared/shop-rules';
import {
  IN_PERSON_MEAN_LABELS,
  PAYMENT_METHOD_LABELS,
  VAT_FRANCHISE_MENTION,
  inPersonMeansFor,
  vatBreakdown,
  vatShareLabel,
  type PaymentMethod,
  type ShopCheckoutSettings,
} from '@siteforge/shared/shop-payment';
import {
  apiErrorMessage,
  fieldValue,
  isPreview,
  isSitePath,
  markInvalid,
  previewNavigate,
  showStatus,
} from './common';
import { accountFetch } from './account';

const CART_EVENT = 'sf-cart-change';
const CART_PATH = '/panier';
const CHECKOUT_PATH = '/commande';
const SHOP_PATH = '/boutique';

// ---------------------------------------------------------------------------------------------
// The cart in this browser

export function readCart(siteId: string): CartLine[] {
  try {
    return parseCarts(window.localStorage.getItem(CART_STORAGE_KEY))[siteId] ?? [];
  } catch {
    return [];
  }
}

/** Saves a site's cart (an empty one removes its key); false when the browser refuses. */
export function writeCart(siteId: string, cart: CartLine[]): boolean {
  try {
    const carts = parseCarts(window.localStorage.getItem(CART_STORAGE_KEY));
    if (cart.length) carts[siteId] = cart;
    else delete carts[siteId];
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(carts));
  } catch {
    return false;
  }
  document.dispatchEvent(new CustomEvent(CART_EVENT));
  return true;
}

/** Runs `update` when the cart changes, here or in another tab. */
function onCartChange(update: () => void): void {
  document.addEventListener(CART_EVENT, update);
  window.addEventListener('storage', (event) => {
    if (event.key === CART_STORAGE_KEY || event.key === null) update();
  });
}

/** `data-sf="cart"`: the header's link to the cart, named « Panier (2) » with its count. */
export function initCartButton(link: HTMLElement): void {
  const siteId = link.dataset.site ?? '';
  const label = link.querySelector<HTMLElement>('[data-sf-cart-label]');
  const count = link.querySelector<HTMLElement>('[data-sf-cart-count]');
  const update = () => {
    const n = cartCount(readCart(siteId));
    if (label) label.textContent = n ? `Panier (${n})` : 'Panier';
    if (count) {
      count.textContent = String(n);
      count.hidden = n === 0;
    }
  };
  update();
  onCartChange(update);
}

// ---------------------------------------------------------------------------------------------
// Product page

/**
 * The page's toast (`role="status"`, made once, before any message so screen readers announce
 * it), for the cards' quick add. A message stays 8 s, longer while the pointer or focus is on it.
 */
function toast(): HTMLElement {
  let box = document.querySelector<HTMLElement>('[data-sf-toast]');
  if (box) return box;
  box = document.createElement('div');
  box.className = 'sf-toast';
  box.dataset.sfToast = '';
  box.setAttribute('role', 'status');
  box.setAttribute('aria-live', 'polite');
  document.body.append(box);
  let timer = 0;
  const later = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!box?.matches(':hover, :focus-within')) box?.replaceChildren();
      else later();
    }, 8000);
  };
  new MutationObserver(() => {
    if (box?.childElementCount) later();
  }).observe(box, { childList: true });
  return box;
}

/**
 * After an add (decision `lina-quick-add`, Boutique Lina's `openMiniCart()`): the window the form
 * sits in (quick view, « Choix des options ») closes and the header's mini-cart opens, the focus
 * going back to that window's opener (else the button that added) when the mini-cart closes.
 * False when the page has no mini-cart.
 */
function openMiniCart(form: HTMLFormElement, submitter: HTMLElement | null): boolean {
  const mini = document.querySelector('[data-sf="mini-cart"]')?.closest<HTMLElement>('.sf-menu');
  if (!mini) return false;
  let back: HTMLElement | null =
    submitter ?? form.querySelector<HTMLElement>('button[type="submit"]');
  const host = form.closest<HTMLElement>('.sf-menu');
  if (host && host !== mini) {
    const detail: { opener?: unknown } = {};
    host.dispatchEvent(new CustomEvent('sf-hide', { detail }));
    if (detail.opener instanceof HTMLElement) back = detail.opener;
  }
  mini.dispatchEvent(new CustomEvent('sf-show', { detail: back ?? document.body }));
  return true;
}

/**
 * `data-sf="add-to-cart"`: a product page's quantity form, the quick view's and the « Choix des
 * options » window's, or (`data-quick`) a card's « + Ajouter », which opens that window (else adds
 * one article and reports in the page's toast). A successful add opens the mini-cart.
 */
export function initAddToCart(form: HTMLElement): void {
  if (!(form instanceof HTMLFormElement)) return;
  const siteId = form.dataset.site ?? '';
  const quick = 'quick' in form.dataset;
  // « + Ajouter » opens the « Choix des options » window when the page has one.
  if (quick && document.querySelector('[data-sf="quick-add"]')) {
    form.querySelector('button[type="submit"]')?.setAttribute('aria-haspopup', 'dialog');
  }
  const status =
    'quick' in form.dataset ? toast() : form.querySelector<HTMLElement>('.sf-form__status');
  // The product page's − / + buttons, within 1 and the field's max.
  const quantity = form.elements.namedItem('quantity');
  if (quantity instanceof HTMLInputElement) {
    const steppers = Array.from(form.querySelectorAll<HTMLButtonElement>('[data-sf-qty]'));
    const sync = () => {
      const max = Math.max(1, Number(quantity.max) || 1);
      const value = Math.min(max, Math.max(1, Math.floor(Number(quantity.value)) || 1));
      for (const button of steppers) {
        const step = Number(button.dataset.sfQty);
        button.disabled = quantity.disabled || (step < 0 ? value <= 1 : value >= max);
      }
      return { max, value };
    };
    for (const button of steppers) {
      button.addEventListener('click', () => {
        const { max, value } = sync();
        quantity.value = String(Math.min(max, Math.max(1, value + Number(button.dataset.sfQty))));
        sync();
      });
    }
    quantity.addEventListener('input', sync);
    sync();
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const submitter = event.submitter instanceof HTMLElement ? event.submitter : null;
    const chooser = quick ? document.querySelector<HTMLElement>('[data-sf="quick-add"]') : null;
    if (chooser) {
      chooser.dispatchEvent(new CustomEvent('sf-quick-add', { detail: { form, submitter } }));
      return;
    }
    // Read on each submit: the quick view's form changes product when it opens.
    const productId = form.dataset.product ?? '';
    const stock = Number(form.dataset.stock) || 0;
    const buyNow = submitter?.hasAttribute('data-sf-buy-now') ?? false;
    if (!productId || stock <= 0) {
      showStatus(status, 'error', [SHOP_MESSAGES.outOfStock]);
      return;
    }
    const wanted = Math.max(1, Math.floor(Number(fieldValue(form, 'quantity'))) || 1);
    const cart = readCart(siteId);
    const before = cart.find((line) => line.productId === productId)?.quantity ?? 0;
    const next = cartWithAdded(cart, { id: productId, stock }, wanted);
    const after = next.find((line) => line.productId === productId)?.quantity ?? 0;
    if (!writeCart(siteId, next)) {
      showStatus(status, 'error', [SHOP_MESSAGES.cartUnavailable]);
      return;
    }
    const capped = after < before + wanted;
    if (buyNow) {
      if (isPreview()) previewNavigate(CHECKOUT_PATH);
      else window.location.assign(CHECKOUT_PATH);
      return;
    }
    // Capped by the stock: the message stays where the visitor is, to be read.
    if (!capped) {
      status?.replaceChildren();
      if (openMiniCart(form, submitter)) return;
    }
    showStatus(
      status,
      capped ? 'info' : 'success',
      [capped ? `${SHOP_MESSAGES.stockCapped} (${after} dans le panier)` : SHOP_MESSAGES.added],
      { href: CART_PATH, label: 'Voir le panier' },
    );
  });
}

/** `data-sf="gallery"`: the thumbnails (`[data-sf-gallery-thumb]`) change the main picture. */
export function initGallery(gallery: HTMLElement): void {
  const main = gallery.querySelector<HTMLImageElement>('[data-sf-gallery-main]');
  const thumbs = Array.from(gallery.querySelectorAll<HTMLElement>('[data-sf-gallery-thumb]'));
  if (!main) return;
  for (const thumb of thumbs) {
    thumb.addEventListener('click', () => {
      const img = thumb.querySelector('img');
      if (!img) return;
      main.src = img.src;
      main.alt = thumb.dataset.alt ?? '';
      for (const other of thumbs) {
        other.setAttribute('aria-pressed', other === thumb ? 'true' : 'false');
      }
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Quick view

/**
 * `data-sf="quick-view"` (the panel of the `sf-quickview` window, `quickViewDialogHtml()`): turns
 * every card's « Aperçu » link (`[data-sf-quick-view]`, the product page without this script) into
 * a button that fills the window from its `data-qv-*` attributes (`textContent` and attributes
 * only) and opens it through the window's `data-sf="menu"` (`sf-show`): focus trap, Escape, focus
 * back to the button. Its form is the page's usual `add-to-cart` with the product set here.
 */
export function initQuickView(panel: HTMLElement): void {
  const menu = panel.parentElement;
  if (!menu) return;
  const part = <T extends HTMLElement = HTMLElement>(name: string) =>
    panel.querySelector<T>(`[data-sf-qv="${name}"]`);
  const form = panel.querySelector<HTMLFormElement>('form[data-sf="add-to-cart"]');
  const quantity = form?.elements.namedItem('quantity');
  const setText = (name: string, value: string) => {
    const node = part(name);
    if (node) node.textContent = value;
  };
  const show = (name: string, visible: boolean) => {
    const node = part(name);
    if (node) node.hidden = !visible;
  };

  const fill = (button: HTMLElement) => {
    const data = button.dataset;
    const stock = Math.max(0, Math.floor(Number(data.qvStock)) || 0);
    const image = part<HTMLImageElement>('image');
    const src = safeImage(data.qvImage);
    if (image) {
      if (src) image.src = src;
      else image.removeAttribute('src');
      image.alt = src ? (data.qvAlt ?? '') : '';
      image.hidden = !src;
      // No picture: a copy of the card's illustration (platform SVG), as on the card.
      image.parentElement?.querySelector(':scope > .sf-ph')?.remove();
      const art = src ? null : button.closest('[data-sf-card]')?.querySelector('.sf-ph');
      if (art) image.after(art.cloneNode(true));
    }
    setText('category', data.qvCategory ?? '');
    show('category', Boolean(data.qvCategory));
    setText('name', data.qvName ?? '');
    setText('price', data.qvPrice ?? '');
    setText('compare', data.qvCompare ?? '');
    show('old', Boolean(data.qvCompare));
    panel.classList.toggle('is-sale', Boolean(data.qvCompare));
    setText('discount', data.qvDiscount ?? '');
    show('sale', Boolean(data.qvDiscount));
    show('new', data.qvNew === '1');
    show('out', stock <= 0);
    setText('summary', data.qvSummary ?? '');
    show('summary', Boolean(data.qvSummary));
    setText('stock-label', stock > 0 ? 'En stock' : 'Rupture de stock');
    part('stock')?.classList.toggle('is-out', stock <= 0);
    const link = part<HTMLAnchorElement>('link');
    const href = `/produit/${encodeURIComponent(data.qvId ?? '')}`;
    if (link) link.href = href;
    if (form) {
      form.dataset.product = data.qvId ?? '';
      form.dataset.stock = String(stock);
      form.hidden = stock <= 0;
      form.querySelector('.sf-form__status')?.replaceChildren();
      if (quantity instanceof HTMLInputElement) {
        quantity.max = String(Math.max(1, Math.min(stock, CATALOGUE_LIMITS.orderQuantityMax)));
        quantity.value = '1';
        // The stepper's − / + follow the new bounds (`initAddToCart` listens to `input`).
        quantity.dispatchEvent(new Event('input'));
      }
    }
  };

  document.querySelectorAll<HTMLAnchorElement>('a[data-sf-quick-view]').forEach((link) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = link.className;
    for (const [key, value] of Object.entries(link.dataset)) {
      if (value !== undefined) button.dataset[key] = value;
    }
    button.setAttribute('aria-haspopup', 'dialog');
    button.append(...Array.from(link.childNodes));
    link.replaceWith(button);
    button.addEventListener('click', () => {
      fill(button);
      menu.dispatchEvent(new CustomEvent('sf-show', { detail: button }));
    });
  });
}

/**
 * `data-sf="quick-add"` (the panel of the « Choix des options » window, `quickAddDialogHtml()`,
 * decision `lina-quick-add`): a card's « + Ajouter » (`sf-quick-add` from `initAddToCart`) fills it
 * from the card form's `data-qa-*` (`textContent` and attributes only; the card's illustration
 * when there is no picture) and opens it through its `data-sf="menu"`, the focus going back to
 * « + Ajouter ». Its form is the page's usual `add-to-cart` with the product set here.
 */
export function initQuickAdd(panel: HTMLElement): void {
  const menu = panel.parentElement;
  const form = panel.querySelector<HTMLFormElement>('form[data-sf="add-to-cart"]');
  if (!menu || !form) return;
  const part = <T extends HTMLElement = HTMLElement>(name: string) =>
    panel.querySelector<T>(`[data-sf-qa="${name}"]`);
  const setText = (name: string, value: string) => {
    const node = part(name);
    if (node) node.textContent = value;
  };
  const quantity = form.elements.namedItem('quantity');

  panel.addEventListener('sf-quick-add', (event) => {
    const { form: card, submitter } = (
      event as CustomEvent<{ form: HTMLFormElement; submitter: HTMLElement | null }>
    ).detail;
    const data = card.dataset;
    const stock = Math.max(0, Math.floor(Number(data.stock)) || 0);
    const image = part<HTMLImageElement>('image');
    const src = safeImage(data.qaImage);
    if (image) {
      if (src) image.src = src;
      else image.removeAttribute('src');
      image.hidden = !src;
      image.parentElement?.querySelector(':scope > .sf-ph')?.remove();
      const art = src ? null : card.closest('[data-sf-card]')?.querySelector('.sf-ph');
      if (art) image.after(art.cloneNode(true));
    }
    setText('name', data.qaName ?? '');
    setText('price', data.qaPrice ?? '');
    setText('compare', data.qaCompare ?? '');
    const old = part('old');
    if (old) old.hidden = !data.qaCompare;
    panel.classList.toggle('is-sale', Boolean(data.qaCompare));
    form.dataset.product = data.product ?? '';
    form.dataset.stock = String(stock);
    form.querySelector('.sf-form__status')?.replaceChildren();
    if (quantity instanceof HTMLInputElement) {
      quantity.max = String(Math.max(1, Math.min(stock, CATALOGUE_LIMITS.orderQuantityMax)));
      quantity.value = '1';
      quantity.dispatchEvent(new Event('input'));
    }
    const opener = submitter ?? card.querySelector<HTMLElement>('button[type="submit"]') ?? card;
    menu.dispatchEvent(new CustomEvent('sf-show', { detail: opener }));
  });
}

// ---------------------------------------------------------------------------------------------
// Category filters

/**
 * `data-sf="shop-filters"`: a plain GET form (it works without this script). Here the sort and
 * « en stock » apply as soon as they change, and the address keeps only the filters in use.
 */
export function initShopFilters(form: HTMLElement): void {
  if (!(form instanceof HTMLFormElement)) return;
  const onChange = (event: Event) => {
    const target = event.target as HTMLElement;
    if (target instanceof HTMLSelectElement || (target as HTMLInputElement).type === 'checkbox') {
      form.requestSubmit();
    }
  };
  form.addEventListener('change', onChange);
  // The toolbar's sort select belongs to the form through its `form` attribute.
  if (form.id) {
    document
      .querySelectorAll<HTMLElement>(`[form="${CSS.escape(form.id)}"]`)
      .forEach((control) => control.addEventListener('change', onChange));
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const action = form.getAttribute('action') ?? '';
    if (!isSitePath(action)) return;
    const params: string[] = [];
    const q = fieldValue(form, 'q').trim();
    if (q) params.push(`q=${encodeURIComponent(q)}`);
    const sort = (form.elements.namedItem('tri') as HTMLSelectElement | null)?.value ?? '';
    if (sort && sort !== 'nouveautes') params.push(`tri=${encodeURIComponent(sort)}`);
    if ((form.elements.namedItem('stock') as HTMLInputElement | null)?.checked) {
      params.push('stock=1');
    }
    const path = params.length ? `${action}?${params.join('&')}` : action;
    if (isPreview()) previewNavigate(path);
    else window.location.assign(path);
  });
}

// ---------------------------------------------------------------------------------------------
// Cart page, order page and confirmation (Boutique Lina's cart.html, checkout.html and
// confirmation.html; decision `lina-checkout-page`)

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A small stroke icon (fixed paths only). */
function icon(paths: string[]): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'sf-svg'); // the line-icon default of platform.css (custom designs)
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

const ICON_CHECK = ['M20 6 9 17l-5-5'];
const ICON_CLOSE = ['M6 6l12 12M18 6L6 18'];
const ICON_PHONE = [
  'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
];

/** Only our own files and https pictures are drawn (the catalogue gives `/api/files/…`). */
const safeImage = (url: string | undefined) =>
  url && (url.startsWith('/api/') || url.startsWith('https://')) ? url : '';

const articles = (n: number) => `${n} article${n > 1 ? 's' : ''}`;

/** A product's thumbnail (its first picture), or an empty tile. */
function thumbnail(product: ShopProduct | undefined, className: string): HTMLElement {
  const box = el('div', className);
  const src = safeImage(product?.images[0]?.url);
  if (src) {
    const img = el('img');
    img.src = src;
    img.alt = '';
    img.loading = 'lazy';
    box.append(img);
  }
  return box;
}

async function fetchCatalogue(
  siteId: string,
): Promise<{ products: Map<string, ShopProduct>; checkout: ShopCheckoutSettings | null }> {
  const response = await fetch(`/api/public/sites/${encodeURIComponent(siteId)}/catalogue`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(String(response.status));
  const catalogue = (await response.json()) as PublicShopCatalogue;
  return {
    products: new Map(catalogue.products.map((p) => [p.id, p])),
    checkout: catalogue.checkout ?? null,
  };
}

/** A price in euros × a quantity, in cents (the VAT is computed in cents, spec § 4.6). */
const centsOf = (price: number, quantity: number) => Math.round(price * 100) * quantity;

/**
 * The visitor's cart kept to the live catalogue: articles no longer for sale leave it, quantities
 * shrink to the stock (saved back, with a notice). `save()` marks this page's own writes so its
 * change event doesn't redraw the page twice.
 */
function liveCartOf(siteId: string) {
  const state = {
    products: new Map<string, ShopProduct>(),
    /** What the shop's checkout offers (step 28), from the public catalogue. */
    checkout: null as ShopCheckoutSettings | null,
    notice: '',
    writing: false,
  };
  const save = (next: CartLine[]) => {
    state.writing = true;
    try {
      return writeCart(siteId, next);
    } finally {
      state.writing = false;
    }
  };
  const lines = (): CartLine[] => {
    const cart = readCart(siteId);
    const live = cart
      .filter((line) => (state.products.get(line.productId)?.stock ?? 0) > 0)
      .map((line) => ({
        ...line,
        quantity: Math.min(line.quantity, state.products.get(line.productId)?.stock ?? 0),
      }));
    const changed =
      live.length !== cart.length || live.some((line, i) => line.quantity !== cart[i].quantity);
    if (changed) {
      save(live);
      state.notice = SHOP_MESSAGES.cartChanged;
    }
    return live;
  };
  const totalOf = (cart: CartLine[]) =>
    cart.reduce(
      (sum, line) => sum + lineTotal(state.products.get(line.productId)?.price ?? 0, line.quantity),
      0,
    );
  /** The cart's lines in cents with their VAT rate, for `vatBreakdown()`. */
  const vatLinesOf = (cart: CartLine[]) =>
    cart.map((line) => {
      const product = state.products.get(line.productId);
      return {
        lineTotalCents: centsOf(product?.price ?? 0, line.quantity),
        vatRateBp: product?.vatRateBp ?? 0,
      };
    });
  const load = async () => {
    const catalogue = await fetchCatalogue(siteId);
    state.products = catalogue.products;
    state.checkout = catalogue.checkout;
  };
  return { state, save, lines, totalOf, vatLinesOf, load };
}

/**
 * A summary card's VAT block (`data-sf-vat`, decision `shop-vat-display`): « dont TVA 20 % : x € »
 * per rate for a shop subject to VAT, else « TVA non applicable, art. 293 B du CGI ».
 */
function fillVat(
  root: HTMLElement,
  checkout: ShopCheckoutSettings | null,
  lines: { lineTotalCents: number; vatRateBp: number }[],
): void {
  const box = root.querySelector<HTMLElement>('[data-sf-vat]');
  if (!box) return;
  box.replaceChildren();
  if (checkout?.vatStatus === 'franchise') box.append(el('p', '', VAT_FRANCHISE_MENTION));
  else if (checkout?.vatStatus === 'subject') {
    for (const share of vatBreakdown(lines)) {
      const row = el('p');
      row.append(
        el('span', '', vatShareLabel(share.rateBp)),
        el('span', '', formatEuros(share.vatCents / 100)),
      );
      box.append(row);
    }
  }
  box.hidden = box.childElementCount === 0;
}

/** Fills a summary card's `data-sf-sum` amounts. */
function fillSummary(root: HTMLElement, total: number): void {
  root.querySelectorAll<HTMLElement>('[data-sf-sum]').forEach((cell) => {
    cell.textContent = formatEuros(total);
  });
}

/** The « couldn't load » alert with « Réessayer ». */
function loadFailed(box: HTMLElement, retry: () => void): void {
  box.replaceChildren();
  const alert = el('div', 'sf-alert sf-alert--error');
  alert.setAttribute('role', 'alert');
  alert.append(el('p', '', SHOP_MESSAGES.cartLoadFailed));
  const again = el('button', 'sf-btn sf-btn--outline', 'Réessayer');
  again.type = 'button';
  again.addEventListener('click', retry);
  alert.append(again);
  box.append(alert);
}

/** Goes to another page of the site (in the preview, asks the builder). */
function go(path: string, replace = false): void {
  if (isPreview()) previewNavigate(path);
  else if (replace) window.location.replace(path);
  else window.location.assign(path);
}

/**
 * `data-sf="cart-page"` (platform markup, `cartPageHtml()`): the cart's lines as a table (cards
 * under 576 px) with live prices and stock, « Vider le panier », and the summary card.
 */
export function initCartPage(root: HTMLElement): void {
  const siteId = root.dataset.site ?? '';
  const linesBox = root.querySelector<HTMLElement>('[data-sf-cart-lines]');
  const summary = root.querySelector<HTMLElement>('[data-sf-cart-summary]');
  const countLine = document.querySelector<HTMLElement>('[data-sf-cart-countline]');
  if (!linesBox || !summary) return;
  const cart = liveCartOf(siteId);

  const setCart = (next: CartLine[], focus?: string) => {
    if (!cart.save(next)) cart.state.notice = SHOP_MESSAGES.cartUnavailable;
    render(focus);
  };

  const render = (focus?: string) => {
    const lines = cart.lines();
    linesBox.replaceChildren();
    if (cart.state.notice) {
      const p = el('p', 'sf-alert sf-alert--info sf-cartpage__notice', cart.state.notice);
      p.setAttribute('role', 'status');
      linesBox.append(p);
      cart.state.notice = '';
    }
    const count = cartCount(lines);
    if (countLine) {
      countLine.textContent = count
        ? `${articles(count)} dans votre panier`
        : 'Votre panier est vide';
    }
    root.classList.toggle('is-empty', lines.length === 0);
    summary.hidden = lines.length === 0;
    if (!lines.length) {
      const empty = el('div', 'sf-empty sf-cartpage__empty');
      empty.append(
        el('h2', 'sf-empty__title', 'Votre panier est vide'),
        el('p', '', 'Parcourez la boutique et ajoutez les articles de votre choix.'),
      );
      const more = el('a', 'sf-btn sf-btn--solid', 'Découvrir la boutique');
      more.href = SHOP_PATH;
      empty.append(more);
      linesBox.append(empty);
      return;
    }

    const table = el('table', 'sf-carttable');
    const caption = el('caption', 'sf-visually-hidden', 'Articles du panier');
    const head = el('thead');
    const headRow = el('tr');
    for (const [label, className] of [
      ['Produit', ''],
      ['Prix', 'is-num'],
      ['Quantité', 'is-qty'],
      ['Sous-total', 'is-num'],
    ]) {
      const th = el('th', className, label);
      th.scope = 'col';
      headRow.append(th);
    }
    const removeHead = el('th');
    removeHead.scope = 'col';
    removeHead.append(el('span', 'sf-visually-hidden', 'Retirer'));
    headRow.append(removeHead);
    head.append(headRow);
    const body = el('tbody');
    for (const line of lines) {
      const product = cart.state.products.get(line.productId) as ShopProduct;
      const row = el('tr', 'sf-carttable__row');

      const productCell = el('td', 'sf-carttable__product');
      const info = el('div', 'sf-carttable__info');
      const name = el('p', 'sf-cartline__name');
      const link = el('a', '', product.name);
      link.href = `/produit/${encodeURIComponent(product.id)}`;
      name.append(link);
      info.append(name, el('span', 'sf-tag', 'En stock'));
      const item = el('div', 'sf-carttable__item');
      item.append(thumbnail(product, 'sf-cartline__thumb'), info);
      productCell.append(item);

      const priceCell = el('td', 'sf-carttable__price is-num', formatEuros(product.price));
      priceCell.dataset.label = 'Prix';

      const qtyCell = el('td', 'sf-carttable__qty is-qty');
      const stepper = el('div', 'sf-stepper');
      stepper.setAttribute('role', 'group');
      stepper.setAttribute('aria-label', `Quantité de ${product.name}`);
      const minus = el('button', '', '−');
      minus.type = 'button';
      minus.dataset.action = `dec:${product.id}`;
      minus.setAttribute('aria-label', `Diminuer la quantité de ${product.name}`);
      minus.addEventListener('click', () =>
        setCart(
          cartWithQuantity(readCart(siteId), product.id, line.quantity - 1, product.stock),
          line.quantity > 1 ? minus.dataset.action : undefined,
        ),
      );
      const qty = el('output', '', String(line.quantity));
      qty.setAttribute('aria-label', `Quantité : ${line.quantity}`);
      const plus = el('button', '', '+');
      plus.type = 'button';
      plus.dataset.action = `inc:${product.id}`;
      plus.disabled = line.quantity >= product.stock;
      plus.setAttribute('aria-label', `Augmenter la quantité de ${product.name}`);
      plus.addEventListener('click', () =>
        setCart(
          cartWithQuantity(readCart(siteId), product.id, line.quantity + 1, product.stock),
          plus.dataset.action,
        ),
      );
      stepper.append(minus, qty, plus);
      qtyCell.append(stepper);

      const totalCell = el(
        'td',
        'sf-carttable__total is-num',
        formatEuros(lineTotal(product.price, line.quantity)),
      );
      totalCell.dataset.label = 'Sous-total';

      const removeCell = el('td', 'sf-carttable__remove');
      const remove = el('button', 'sf-icon-btn');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Retirer ${product.name} du panier`);
      remove.append(icon(ICON_CLOSE));
      remove.addEventListener('click', () => setCart(cartWithout(readCart(siteId), product.id)));
      removeCell.append(remove);

      row.append(productCell, priceCell, qtyCell, totalCell, removeCell);
      body.append(row);
    }
    table.append(caption, head, body);

    const actions = el('div', 'sf-cartactions');
    const clear = el('button', 'sf-cartactions__clear', 'Vider le panier');
    clear.type = 'button';
    clear.addEventListener('click', () => setCart([]));
    const more = el('a', 'sf-btn sf-btn--outline sf-btn--sm', 'Ajouter d’autres articles');
    more.href = SHOP_PATH;
    actions.append(clear, more);

    linesBox.append(table, actions);
    fillSummary(summary, cart.totalOf(lines));
    fillVat(summary, cart.state.checkout, cart.vatLinesOf(lines));
    if (focus) {
      const target = linesBox.querySelector<HTMLButtonElement>(`[data-action="${focus}"]`);
      (target && !target.disabled ? target : table).focus?.();
    }
  };

  const load = async () => {
    try {
      await cart.load();
      render();
    } catch {
      summary.hidden = true;
      loadFailed(linesBox, () => void load());
    }
  };

  onCartChange(() => {
    if (!cart.state.writing && cart.state.products.size) render();
  });
  void cancelledPayment(siteId).then((notice) => {
    if (notice) cart.state.notice = notice;
    void load();
  });
}

/**
 * Back from Stripe's page without paying (`/panier?paiement=annule&commande=<id>`, step 28): the
 * open payment is cancelled at once, so the order's held stock comes back, and the cart (kept in
 * this browser) stays. Answers the notice to show, or '' when the page wasn't such a return.
 */
async function cancelledPayment(siteId: string): Promise<string> {
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get('commande');
  if (params.get('paiement') !== 'annule' || !orderId || isPreview()) return '';
  window.history.replaceState(null, '', window.location.pathname);
  try {
    const response = await fetch(
      `/api/public/sites/${encodeURIComponent(siteId)}/orders/${encodeURIComponent(orderId)}/cancel-payment`,
      { method: 'POST', headers: { Accept: 'application/json' } },
    );
    if (response.ok && ((await response.json()) as ShopOrder).paymentStatus === 'paid') {
      // Paid just before coming back: the order is placed, the cart is done.
      writeCart(siteId, []);
      return SHOP_MESSAGES.paymentReceived;
    }
  } catch {
    // The held stock comes back when the payment page expires.
  }
  return SHOP_MESSAGES.paymentCancelled;
}

const ICON_BAG = [
  'M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z',
  'M3 6h18',
  'M16 10a4 4 0 0 1-8 0',
];

/**
 * `data-sf="mini-cart"` (platform markup, `shopDialogsHtml()`, inside the header's slide-out
 * « Mon panier », Boutique Lina's mini-cart): the cart's lines (picture, name, price, − / +,
 * « Retirer ») with live prices and stock, the subtotal, « Voir le panier » and « Commander ».
 * The catalogue loads the first time the panel opens with something in the cart.
 */
export function initMiniCart(root: HTMLElement): void {
  const siteId = root.dataset.site ?? '';
  const linesBox = root.querySelector<HTMLElement>('[data-sf-minicart-lines]');
  const foot = root.querySelector<HTMLElement>('[data-sf-minicart-foot]');
  const panel = root.closest<HTMLElement>('[data-sf="menu"]');
  if (!linesBox || !foot || !panel) return;
  const cart = liveCartOf(siteId);
  let loaded = false;
  let loading = false;
  linesBox.tabIndex = -1;

  const setCart = (next: CartLine[], focus?: string) => {
    if (!cart.save(next)) cart.state.notice = SHOP_MESSAGES.cartUnavailable;
    render(focus);
  };

  const render = (focus?: string) => {
    const lines = loaded ? cart.lines() : [];
    linesBox.replaceChildren();
    if (cart.state.notice) {
      const p = el('p', 'sf-alert sf-alert--info sf-minicart__notice', cart.state.notice);
      p.setAttribute('role', 'status');
      linesBox.append(p);
      cart.state.notice = '';
    }
    foot.hidden = lines.length === 0;
    if (!lines.length) {
      const empty = el('div', 'sf-empty sf-minicart__empty');
      const more = el('a', 'sf-btn sf-btn--outline', 'Découvrir la boutique');
      more.href = SHOP_PATH;
      empty.append(icon(ICON_BAG), el('p', '', 'Votre panier est vide.'), more);
      linesBox.append(empty);
      if (focus) linesBox.focus();
      return;
    }

    const list = el('ul', 'sf-minicart__list');
    list.setAttribute('aria-label', `Articles du panier (${articles(cartCount(lines))})`);
    for (const line of lines) {
      const product = cart.state.products.get(line.productId) as ShopProduct;
      const item = el('li');
      const info = el('div', 'sf-minicart__info');
      const name = el('p', 'sf-cartline__name');
      const link = el('a', '', product.name);
      link.href = `/produit/${encodeURIComponent(product.id)}`;
      name.append(link);
      info.append(name, el('p', 'sf-minicart__price', formatEuros(product.price)));

      const stepper = el('div', 'sf-stepper');
      stepper.setAttribute('role', 'group');
      stepper.setAttribute('aria-label', `Quantité de ${product.name}`);
      const minus = el('button', '', '−');
      minus.type = 'button';
      minus.dataset.action = `dec:${product.id}`;
      minus.setAttribute('aria-label', `Diminuer la quantité de ${product.name}`);
      minus.addEventListener('click', () =>
        setCart(
          cartWithQuantity(readCart(siteId), product.id, line.quantity - 1, product.stock),
          line.quantity > 1 ? minus.dataset.action : undefined,
        ),
      );
      const qty = el('output', '', String(line.quantity));
      qty.setAttribute('aria-label', `Quantité : ${line.quantity}`);
      const plus = el('button', '', '+');
      plus.type = 'button';
      plus.dataset.action = `inc:${product.id}`;
      plus.disabled = line.quantity >= product.stock;
      plus.setAttribute('aria-label', `Augmenter la quantité de ${product.name}`);
      plus.addEventListener('click', () =>
        setCart(
          cartWithQuantity(readCart(siteId), product.id, line.quantity + 1, product.stock),
          plus.dataset.action,
        ),
      );
      stepper.append(minus, qty, plus);

      const remove = el('button', 'sf-minicart__remove', 'Retirer');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Retirer ${product.name} du panier`);
      remove.addEventListener('click', () => setCart(cartWithout(readCart(siteId), product.id)));

      const row = el('div', 'sf-minicart__row');
      row.append(stepper, remove);
      info.append(row);
      item.append(thumbnail(product, 'sf-cartline__thumb'), info);
      list.append(item);
    }
    linesBox.append(list);
    fillSummary(foot, cart.totalOf(lines));
    if (focus) {
      const target = linesBox.querySelector<HTMLButtonElement>(`[data-action="${focus}"]`);
      (target && !target.disabled ? target : linesBox).focus();
    }
  };

  const load = async () => {
    if (loading) return;
    loading = true;
    try {
      await cart.load();
      loaded = true;
      render();
    } catch {
      foot.hidden = true;
      loadFailed(linesBox, () => void load());
    } finally {
      loading = false;
    }
  };

  panel.addEventListener('sf-open', () => {
    if (!loaded && readCart(siteId).length) void load();
    else render();
  });
  onCartChange(() => {
    if (cart.state.writing || panel.hidden) return;
    if (loaded || !readCart(siteId).length) render();
    else void load();
  });
}

/** How long the success page waits for the payment's confirmation: 6 reads, 2 s apart. */
const CONFIRM_ATTEMPTS = 6;
const CONFIRM_INTERVAL_MS = 2000;

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/** An error alert (with an optional link) in place of `box`'s content. */
function alertIn(box: HTMLElement, message: string, link?: { href: string; label: string }): void {
  const alert = el('div', 'sf-alert sf-alert--error');
  alert.setAttribute('role', 'alert');
  alert.append(el('p', '', message));
  if (link) {
    const a = el('a', 'sf-btn sf-btn--outline', link.label);
    a.href = link.href;
    alert.append(a);
  }
  box.replaceChildren(alert);
  box.hidden = false;
}

/**
 * The in-person option's line: the means the merchant ticked (no cash above 1,000 €, art. D112-3
 * CMF), or « à convenir » when none is ticked.
 */
function inPersonMeansText(checkout: ShopCheckoutSettings | null, totalCents: number): string {
  const ticked = checkout?.inPersonMeans ?? [];
  const means = inPersonMeansFor(ticked, totalCents);
  if (!means.length) return 'Règlement à convenir avec l’entreprise, à la livraison ou au retrait.';
  const cashDropped = ticked.includes('cash') && !means.includes('cash');
  return `Moyens acceptés : ${means.map((m) => IN_PERSON_MEAN_LABELS[m]).join(', ')}.${
    cashDropped ? ' Espèces non acceptées au-delà de 1 000 €.' : ''
  }`;
}

/** « Payé en ligne par carte », « À la livraison ou au retrait »… */
function paymentLine(order: ShopOrder): string {
  if (order.paymentMethod === 'in_person') return PAYMENT_METHOD_LABELS.in_person;
  if (order.paymentStatus === 'paid') return 'Payé en ligne par carte';
  if (order.paymentStatus === 'refunded') return 'Remboursé';
  return 'Paiement en ligne en cours de confirmation';
}

/** The order's VAT per rate, from its frozen lines (euros → cents). */
function orderVatShares(order: ShopOrder) {
  const byRate = new Map<number, number>();
  for (const item of order.items) {
    byRate.set(item.vatRateBp, (byRate.get(item.vatRateBp) ?? 0) + Math.round(item.vat * 100));
  }
  return [...byRate]
    .map(([rateBp, vatCents]) => ({ rateBp, vatCents }))
    .filter((share) => share.vatCents > 0)
    .sort((a, b) => b.rateBp - a.rateBp);
}

/** The confirmation (Boutique Lina's confirmation.html), drawn from the order the API returned. */
function confirmationOf(order: ShopOrder, member: boolean): HTMLElement[] {
  const card = el('div', 'sf-card sf-confirm__card');
  const hero = el('div', 'sf-confirm__hero');
  const mark = el('span', 'sf-confirm__mark');
  mark.append(icon(ICON_CHECK));
  const intro = el('p', 'sf-confirm__intro');
  intro.append('Votre commande est enregistrée sous la référence ');
  intro.append(el('strong', '', order.reference));
  intro.append('.');
  const online = order.paymentMethod === 'online';
  const paid = order.paymentStatus === 'paid';
  hero.append(
    mark,
    el(
      'p',
      'sf-tag sf-tag--ok',
      online ? (paid ? 'Paiement reçu' : 'Paiement en cours') : 'Commande enregistrée',
    ),
    el(
      'h2',
      'sf-confirm__title',
      online && paid ? 'Merci, votre commande est payée' : 'Merci, votre commande est enregistrée',
    ),
    intro,
  );
  const notice = el('div', 'sf-notice');
  notice.append(icon(ICON_PHONE));
  const noticeText = el('p');
  noticeText.append(el('strong', '', 'Prise de contact : '));
  noticeText.append(
    online
      ? `merci ${order.customer.name}, ${paid ? 'votre paiement est reçu' : 'votre paiement est en cours de confirmation'}. L’entreprise vous recontacte pour convenir de la livraison ou du retrait.`
      : `merci ${order.customer.name}, l’entreprise vous recontacte pour convenir de la livraison ou du retrait, et du règlement.`,
  );
  notice.append(noticeText);
  const steps = el('ol', 'sf-steps');
  steps.setAttribute('aria-label', 'Étapes de la commande');
  [
    online && paid ? 'Enregistrée et payée' : 'Enregistrée',
    'Prise de contact',
    'Préparation',
    'Livraison ou retrait',
  ].forEach((label, i) => {
    const li = el('li', i === 0 ? 'sf-steps__item is-done' : 'sf-steps__item');
    const dot = el('span', 'sf-steps__dot');
    if (i === 0) dot.append(icon(ICON_CHECK));
    else dot.textContent = String(i + 1);
    dot.setAttribute('aria-hidden', 'true');
    li.append(dot, el('span', 'sf-steps__label', label));
    if (i === 0) li.append(el('span', 'sf-visually-hidden', ' (fait)'));
    steps.append(li);
  });
  card.append(hero, notice, steps);

  const facts = el('dl', 'sf-confirm__facts');
  const date = new Date(order.createdAt);
  for (const [label, value] of [
    ['Numéro de commande', order.reference],
    [
      'Date',
      Number.isNaN(date.getTime())
        ? ''
        : date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }),
    ],
    ['Total', formatEuros(order.total)],
    ['Règlement', paymentLine(order)],
  ]) {
    const item = el('div');
    item.append(el('dt', '', label), el('dd', '', value));
    facts.append(item);
  }

  const details = el('section', 'sf-card');
  details.setAttribute('aria-labelledby', 'sf-confirm-items');
  const detailsTitle = el('h3', 'sf-card__title', 'Détails des articles commandés');
  detailsTitle.id = 'sf-confirm-items';
  const table = el('table', 'sf-ordertable');
  const head = el('thead');
  const headRow = el('tr');
  for (const [label, className] of [
    ['Produit', ''],
    ['Prix unitaire', 'is-num is-unit'],
    ['Quantité', 'is-num'],
    ['Total', 'is-num'],
  ]) {
    const th = el('th', className, label);
    th.scope = 'col';
    headRow.append(th);
  }
  head.append(headRow);
  const body = el('tbody');
  for (const item of order.items) {
    const row = el('tr');
    row.append(
      el('td', '', item.name),
      el('td', 'is-num is-unit', formatEuros(item.unitPrice)),
      el('td', 'is-num', String(item.quantity)),
      el('td', 'is-num', formatEuros(item.lineTotal)),
    );
    body.append(row);
  }
  const foot = el('tfoot');
  const totalRow = el('tr');
  const totalLabel = el('th', 'is-num', 'Total TTC');
  totalLabel.scope = 'row';
  totalLabel.colSpan = 2;
  // The unit price column hides on small screens: its empty cell hides with it.
  totalRow.append(totalLabel, el('td', 'is-unit'), el('td', 'is-num', formatEuros(order.total)));
  foot.append(totalRow);
  // The VAT per rate, or the 293 B mention (decision `shop-vat-display`).
  const vatRows: [string, string][] =
    order.vatStatus === 'franchise'
      ? [[VAT_FRANCHISE_MENTION, '']]
      : orderVatShares(order).map((share) => [
          vatShareLabel(share.rateBp),
          formatEuros(share.vatCents / 100),
        ]);
  for (const [label, amount] of vatRows) {
    const row = el('tr', 'sf-ordertable__vat');
    const th = el('th', 'is-num', label);
    th.scope = 'row';
    th.colSpan = amount ? 2 : 4;
    row.append(th);
    if (amount) row.append(el('td', 'is-unit'), el('td', 'is-num', amount));
    foot.append(row);
  }
  table.append(head, body, foot);
  details.append(detailsTitle, table);

  const who = el('section', 'sf-card');
  who.setAttribute('aria-labelledby', 'sf-confirm-who');
  const whoTitle = el('h3', 'sf-card__title', 'Coordonnées et livraison');
  whoTitle.id = 'sf-confirm-who';
  const columns = el('div', 'sf-confirm__who');
  const customer = el('div');
  customer.append(
    el('p', 'sf-confirm__label', 'Client'),
    el('p', 'sf-confirm__strong', order.customer.name),
    el('p', '', order.customer.phone),
    el('p', '', order.customer.email),
  );
  const place = el('div');
  place.append(
    el('p', 'sf-confirm__label', 'Adresse de livraison'),
    el('p', 'sf-confirm__strong', order.customer.address),
    el('p', '', `${order.customer.postalCode} ${order.customer.city}`),
  );
  columns.append(customer, place);
  who.append(whoTitle, columns);
  if (order.customer.notes) {
    const notes = el('p', 'sf-confirm__notes');
    notes.append(el('strong', '', 'Précisions : '), order.customer.notes);
    who.append(notes);
  }

  const actions = el('div', 'sf-confirm__actions');
  const more = el('a', 'sf-btn sf-btn--solid', 'Continuer mes achats');
  more.href = SHOP_PATH;
  const print = el('button', 'sf-btn sf-btn--outline', 'Imprimer le récapitulatif');
  print.type = 'button';
  print.addEventListener('click', () => window.print());
  actions.append(more);
  if (member) {
    // Placed while logged in: the order is in the customer's « Mes commandes » (T080).
    const mine = el('a', 'sf-btn sf-btn--outline', 'Voir mes commandes');
    mine.href = ACCOUNT_ORDERS_PATH;
    actions.append(mine);
  }
  actions.append(print);
  return [card, facts, details, who, actions];
}

/**
 * `data-sf="checkout-page"` (platform markup, `checkoutPageHtml()`, `/commande`): « Votre
 * commande » from the live cart (an empty cart goes back to `/panier`), the order form, the order
 * (`POST /api/public/sites/<id>/orders`, which recomputes prices and checks the stock) and the
 * confirmation in place of the page.
 */
export function initCheckoutPage(root: HTMLElement): void {
  const siteId = root.dataset.site ?? '';
  const loading = root.querySelector<HTMLElement>('[data-sf-checkout-loading]');
  const body = root.querySelector<HTMLElement>('[data-sf-checkout]');
  const form = root.querySelector<HTMLFormElement>('form[data-sf-order]');
  const linesBox = root.querySelector<HTMLElement>('[data-sf-checkout-lines]');
  const count = root.querySelector<HTMLElement>('[data-sf-checkout-count]');
  const status = root.querySelector<HTMLElement>('[data-sf-order-status]');
  const confirmBox = root.querySelector<HTMLElement>('[data-sf-confirmation]');
  const payBox = root.querySelector<HTMLElement>('[data-sf-payopts]');
  const payNote = root.querySelector<HTMLElement>('[data-sf-paynote]');
  const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!loading || !body || !form || !linesBox || !confirmBox) return;
  const cart = liveCartOf(siteId);
  let done = false;
  // Step 28: the payment method chosen among those the shop offers (`checkout` of the catalogue).
  let method: PaymentMethod = 'in_person';
  // Until the visitor picks one, the first method offered (online when the shop takes it).
  let methodChosen = false;

  /** The note and the button follow the chosen method. */
  const showMethod = () => {
    payBox?.querySelectorAll<HTMLElement>('.sf-payopt').forEach((option) => {
      option.classList.toggle('is-selected', option.dataset.method === method);
    });
    if (payNote) {
      payNote.textContent =
        method === 'online' ? SHOP_MESSAGES.paymentOnlineNote : SHOP_MESSAGES.paymentInPersonNote;
    }
    if (submit)
      submit.textContent = method === 'online' ? 'Valider et payer' : 'Valider la commande';
  };

  /** « Règlement »: one option per method the shop offers now; online first when offered. */
  const renderPayment = (totalCents: number) => {
    if (!payBox) return;
    const checkout = cart.state.checkout;
    const methods: PaymentMethod[] = [];
    if (checkout?.online) methods.push('online');
    if (!checkout || checkout.inPerson) methods.push('in_person');
    if (!methodChosen || !methods.includes(method)) method = methods[0] ?? 'in_person';
    payBox.replaceChildren();
    for (const option of methods) {
      const id = `sf-pay-${option}`;
      const li = el('li', 'sf-payopt');
      li.dataset.method = option;
      const radio = el('input', 'sf-payopt__radio');
      radio.type = 'radio';
      radio.name = 'paymentMethod';
      radio.value = option;
      radio.id = id;
      radio.checked = option === method;
      radio.setAttribute('aria-labelledby', `${id}-title`);
      radio.setAttribute('aria-describedby', `${id}-text`);
      radio.addEventListener('change', () => {
        method = option;
        methodChosen = true;
        showMethod();
      });
      const mark = el('span', 'sf-payopt__mark');
      mark.setAttribute('aria-hidden', 'true');
      const title = el('p', 'sf-payopt__title', PAYMENT_METHOD_LABELS[option]);
      title.id = `${id}-title`;
      const text = el(
        'p',
        'sf-payopt__text',
        option === 'online'
          ? 'Carte bancaire, sur la page de paiement sécurisée de Stripe.'
          : inPersonMeansText(checkout, totalCents),
      );
      text.id = `${id}-text`;
      const info = el('div');
      info.append(title, text);
      li.append(radio, mark, info);
      payBox.append(li);
    }
    showMethod();
  };
  // The logged-in customer (decision `customer-account-optional`), or null for a guest.
  let member: ShopCustomerAccount | null = null;

  const render = () => {
    const lines = cart.lines();
    if (!lines.length) {
      go(CART_PATH, true);
      return;
    }
    loading.hidden = true;
    body.hidden = false;
    linesBox.replaceChildren();
    if (cart.state.notice) {
      showStatus(status, 'info', [cart.state.notice]);
      cart.state.notice = '';
    }
    if (count) count.textContent = articles(cartCount(lines));
    for (const line of lines) {
      const product = cart.state.products.get(line.productId) as ShopProduct;
      const li = el('li', 'sf-summary__line');
      const info = el('div', 'sf-summary__lineinfo');
      info.append(
        el('p', 'sf-summary__linename', product.name),
        el('p', 'sf-summary__linemeta', `Qté : ${line.quantity} × ${formatEuros(product.price)}`),
      );
      li.append(
        thumbnail(product, 'sf-summary__thumb'),
        info,
        el('p', 'sf-summary__lineprice', formatEuros(lineTotal(product.price, line.quantity))),
      );
      linesBox.append(li);
    }
    fillSummary(root, cart.totalOf(lines));
    const vatLines = cart.vatLinesOf(lines);
    fillVat(root, cart.state.checkout, vatLines);
    renderPayment(vatLines.reduce((sum, line) => sum + line.lineTotalCents, 0));
  };

  const load = async () => {
    try {
      await cart.load();
      render();
    } catch {
      loadFailed(loading, () => void load());
      loading.hidden = false;
      body.hidden = true;
    }
  };

  /**
   * Back from Stripe after paying (`/commande?paiement=ok&session_id=…`): the order of that
   * session, read again for a few seconds while the payment is being confirmed. Paid or still
   * confirming: the confirmation, and the cart is emptied; not completed: the cart stays.
   */
  const confirmPayment = async (sessionId: string) => {
    window.history.replaceState(null, '', window.location.pathname);
    done = true;
    loading.textContent = 'Confirmation du paiement…';
    const url = `/api/public/sites/${encodeURIComponent(siteId)}/checkout/${encodeURIComponent(sessionId)}`;
    for (let attempt = 1; attempt <= CONFIRM_ATTEMPTS; attempt++) {
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' } });
        if (response.status === 404) break;
        if (response.ok) {
          const order = (await response.json()) as ShopOrder;
          if (order.paymentStatus === 'pending' && attempt < CONFIRM_ATTEMPTS) {
            await wait(CONFIRM_INTERVAL_MS);
            continue;
          }
          if (order.paymentStatus === 'failed') {
            alertIn(loading, SHOP_MESSAGES.paymentNotCompleted, {
              href: CART_PATH,
              label: 'Retour au panier',
            });
            return;
          }
          cart.save([]);
          showConfirmation(order);
          return;
        }
      } catch {
        // Retried below.
      }
      await wait(CONFIRM_INTERVAL_MS);
    }
    alertIn(loading, SHOP_MESSAGES.checkoutLoadFailed);
  };

  const showConfirmation = (order: ShopOrder) => {
    done = true;
    body.hidden = true;
    loading.hidden = true;
    confirmBox.replaceChildren(...confirmationOf(order, member !== null));
    confirmBox.hidden = false;
    confirmBox.focus();
    window.scrollTo({ top: 0 });
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const customer = Object.fromEntries(
      ORDER_FIELDS.map((field) => [field, fieldValue(form, field)]),
    ) as Record<OrderField, string>;
    const errors = orderCustomerErrors(customer);
    markInvalid(form, ORDER_FIELDS, errors);
    if (errors.length) {
      showStatus(
        status,
        'error',
        errors.map((e) => e.message),
      );
      (form.elements.namedItem(errors[0].field) as HTMLElement | null)?.focus();
      return;
    }
    const items = cart.lines();
    if (!items.length) {
      showStatus(status, 'error', [CATALOGUE_MESSAGES.cartEmpty]);
      return;
    }
    if (isPreview()) {
      showStatus(status, 'info', [SHOP_MESSAGES.orderPreview]);
      return;
    }
    if (submit) submit.disabled = true;
    form.setAttribute('aria-busy', 'true');
    let redirecting = false;
    void (async () => {
      try {
        const response = await fetch(`/api/public/sites/${encodeURIComponent(siteId)}/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer,
            items,
            paymentMethod: method,
            website: fieldValue(form, 'website'),
          }),
        });
        if (response.ok) {
          const order = (await response.json()) as PlacedShopOrder;
          done = true;
          if (order.checkoutUrl) {
            // Online: Stripe's page; the cart stays until the payment is confirmed.
            redirecting = true;
            showStatus(status, 'info', [SHOP_MESSAGES.redirecting]);
            window.location.assign(order.checkoutUrl);
            return;
          }
          cart.save([]);
          form.reset();
          status?.replaceChildren();
          showConfirmation(order);
          return;
        }
        showStatus(status, 'error', [await apiErrorMessage(response, SHOP_MESSAGES.orderFailed)]);
        // Short of stock or no longer for sale (409): show the order as it now stands.
        if (response.status === 409) await load();
      } catch {
        showStatus(status, 'error', [SHOP_MESSAGES.orderFailed]);
      } finally {
        if (!redirecting) {
          if (submit) submit.disabled = false;
          form.removeAttribute('aria-busy');
        }
      }
    })();
  });

  onCartChange(() => {
    if (!cart.state.writing && !done && cart.state.products.size) render();
  });
  const params = new URLSearchParams(window.location.search);
  const sessionId = params.get('session_id');
  if (params.get('paiement') === 'ok' && sessionId && !isPreview()) void confirmPayment(sessionId);
  else void load();
  if (!isPreview()) void loadMember(root, form, siteId).then((account) => (member = account));
}

/**
 * On `/commande`, a logged-in customer of this shop (`GET …/account/me`): « Déjà client ? Se
 * connecter » becomes « Vous commandez avec votre compte », and the empty fields are filled from
 * the account and its saved address (the customer can still change them for this order). A
 * visitor, a failed call or an account waiting for its new password keeps the guest form.
 */
async function loadMember(
  root: HTMLElement,
  form: HTMLFormElement,
  siteId: string,
): Promise<ShopCustomerAccount | null> {
  let account: ShopCustomerAccount;
  try {
    const response = await accountFetch(siteId, '/me');
    if (!response.ok) return null;
    account = (await response.json()) as ShopCustomerAccount;
  } catch {
    return null;
  }
  if (account.mustChangePassword) return null;
  const values: Partial<Record<OrderField, string>> = {
    name: `${account.firstName} ${account.lastName}`.trim(),
    email: account.email,
    phone: account.phone,
    address: account.address?.address,
    postalCode: account.address?.postalCode,
    city: account.address?.city,
  };
  for (const [field, value] of Object.entries(values)) {
    const input = form.elements.namedItem(field);
    if (value && input instanceof HTMLInputElement && !input.value) input.value = value;
  }
  const guest = root.querySelector<HTMLElement>('[data-sf-checkout-guest]');
  const memberBox = root.querySelector<HTMLElement>('[data-sf-checkout-member]');
  const name = root.querySelector<HTMLElement>('[data-sf-checkout-name]');
  if (name) name.textContent = `${account.firstName} ${account.lastName}`.trim();
  if (guest) guest.hidden = true;
  if (memberBox) memberBox.hidden = false;
  return account;
}
