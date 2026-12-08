// The Pack 2 shop of the generated sites, in the platform script (step 38 part E, decisions
// `shop-rendering` and `cart-storage`): the pages are server HTML (`shared/src/shop-view.ts`); this
// file adds the visitor's cart (in this browser, one per site, key `CART_STORAGE_KEY`), the header's
// cart count, « Ajouter au panier », the product gallery, the filters, the cart page and the order
// (`POST /api/public/sites/<id>/orders`, which recomputes prices and checks the stock). Visitor
// data is written with `textContent` only. In the Step 6 preview nothing is ordered.
import type { ShopCatalogue, ShopOrder, ShopProduct } from '@siteforge/shared';
import {
  CART_STORAGE_KEY,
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
  apiErrorMessage,
  fieldValue,
  isPreview,
  isSitePath,
  markInvalid,
  previewNavigate,
  showStatus,
} from './common';

const CART_EVENT = 'sf-cart-change';
const CART_PATH = '/panier';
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

/** `data-sf="add-to-cart"` (platform markup, `addToCartHtml()`): adds within the live stock. */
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
 * `data-sf="add-to-cart"`: a product page's quantity form, or (`data-quick`) a card's quick
 * « + Ajouter » of one article, whose result shows in the page's toast.
 */
export function initAddToCart(form: HTMLElement): void {
  if (!(form instanceof HTMLFormElement)) return;
  const siteId = form.dataset.site ?? '';
  const productId = form.dataset.product ?? '';
  const stock = Number(form.dataset.stock) || 0;
  const status =
    'quick' in form.dataset ? toast() : form.querySelector<HTMLElement>('.sf-form__status');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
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
// Cart page and order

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

/** Only our own files and https pictures are drawn (the catalogue gives `/api/files/…`). */
const safeImage = (url: string | undefined) =>
  url && (url.startsWith('/api/') || url.startsWith('https://')) ? url : '';

async function fetchCatalogue(siteId: string): Promise<Map<string, ShopProduct>> {
  const response = await fetch(`/api/public/sites/${encodeURIComponent(siteId)}/catalogue`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(String(response.status));
  const catalogue = (await response.json()) as ShopCatalogue;
  return new Map(catalogue.products.map((p) => [p.id, p]));
}

/**
 * `data-sf="cart-page"` (platform markup, `cartPageHtml()`): the cart's lines with live prices and
 * stock from the public catalogue (articles no longer for sale leave the cart, quantities shrink to
 * the stock), the order form while the cart has articles, the order and its confirmation.
 */
export function initCartPage(root: HTMLElement): void {
  const siteId = root.dataset.site ?? '';
  const linesBox = root.querySelector<HTMLElement>('[data-sf-cart-lines]');
  const checkout = root.querySelector<HTMLElement>('[data-sf-checkout]');
  const form = root.querySelector<HTMLFormElement>('form[data-sf-order]');
  const confirmBox = root.querySelector<HTMLElement>('[data-sf-confirmation]');
  const status = form?.querySelector<HTMLElement>('.sf-form__status') ?? null;
  if (!linesBox || !checkout || !form || !confirmBox) return;
  let products = new Map<string, ShopProduct>();
  let notice = '';
  /** True while this page writes the cart itself: its own change event mustn't redraw it. */
  let writing = false;
  const save = (next: CartLine[]) => {
    writing = true;
    try {
      return writeCart(siteId, next);
    } finally {
      writing = false;
    }
  };

  /** The cart kept to what is still for sale, within the stock; saved back when it changed. */
  const liveCart = (): CartLine[] => {
    const cart = readCart(siteId);
    const live = cart
      .filter((line) => (products.get(line.productId)?.stock ?? 0) > 0)
      .map((line) => ({
        ...line,
        quantity: Math.min(line.quantity, products.get(line.productId)?.stock ?? 0),
      }));
    const changed =
      live.length !== cart.length || live.some((line, i) => line.quantity !== cart[i].quantity);
    if (changed) {
      save(live);
      notice = SHOP_MESSAGES.cartChanged;
    }
    return live;
  };

  const setCart = (next: CartLine[], focus?: string) => {
    if (!save(next)) {
      notice = SHOP_MESSAGES.cartUnavailable;
    }
    render(focus);
  };

  const render = (focus?: string) => {
    const cart = liveCart();
    linesBox.replaceChildren();
    if (notice) {
      const p = el('p', 'sf-alert sf-alert--info sf-cartpage__notice', notice);
      p.setAttribute('role', 'status');
      linesBox.append(p);
      notice = '';
    }
    root.classList.toggle('is-empty', cart.length === 0);
    checkout.hidden = cart.length === 0;
    if (!cart.length) {
      const empty = el('div', 'sf-empty');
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
    const list = el('ul', 'sf-cartlist');
    list.setAttribute('aria-label', 'Articles du panier');
    let total = 0;
    for (const line of cart) {
      const product = products.get(line.productId) as ShopProduct;
      const amount = lineTotal(product.price, line.quantity);
      total += amount;
      const li = el('li', 'sf-cartline');

      const thumb = el('div', 'sf-cartline__thumb');
      const src = safeImage(product.images[0]?.url);
      if (src) {
        const img = el('img');
        img.src = src;
        img.alt = '';
        thumb.append(img);
      }

      const info = el('div', 'sf-cartline__info');
      const name = el('p', 'sf-cartline__name');
      const link = el('a', '', product.name);
      link.href = `/produit/${encodeURIComponent(product.id)}`;
      name.append(link);
      info.append(name, el('p', 'sf-cartline__unit', `${formatEuros(product.price)} l’unité`));

      const actions = el('div', 'sf-cartline__actions');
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
      const remove = el('button', 'sf-cartline__remove', 'Retirer');
      remove.type = 'button';
      remove.setAttribute('aria-label', `Retirer ${product.name} du panier`);
      remove.addEventListener('click', () => setCart(cartWithout(readCart(siteId), product.id)));
      actions.append(stepper, el('p', 'sf-cartline__total', formatEuros(amount)), remove);

      li.append(thumb, info, actions);
      list.append(li);
    }
    const sum = el('p', 'sf-cartsum');
    sum.append(el('span', '', 'Total TTC'), el('strong', '', formatEuros(total)));
    linesBox.append(
      list,
      sum,
      el('p', 'sf-cartpage__note', 'Le panier est conservé dans ce navigateur.'),
    );
    if (focus) {
      const target = linesBox.querySelector<HTMLButtonElement>(`[data-action="${focus}"]`);
      (target && !target.disabled ? target : list).focus?.();
    }
  };

  const load = async () => {
    try {
      products = await fetchCatalogue(siteId);
      render();
    } catch {
      linesBox.replaceChildren();
      const box = el('div', 'sf-alert sf-alert--error');
      box.setAttribute('role', 'alert');
      box.append(el('p', '', SHOP_MESSAGES.cartLoadFailed));
      const retry = el('button', 'sf-btn sf-btn--outline', 'Réessayer');
      retry.type = 'button';
      retry.addEventListener('click', () => void load());
      box.append(retry);
      linesBox.append(box);
      checkout.hidden = true;
    }
  };

  const showConfirmation = (order: ShopOrder) => {
    linesBox.replaceChildren();
    checkout.hidden = true;
    root.classList.add('is-empty');
    confirmBox.replaceChildren();
    confirmBox.append(
      el('h2', 'sf-confirm__title', 'Merci, votre commande est enregistrée'),
      el('p', '', `Référence ${order.reference} · statut : nouvelle`),
    );
    const list = el('ul', 'sf-confirm__list');
    for (const item of order.items) {
      const li = el('li');
      li.append(
        el('span', '', `${item.quantity} × ${item.name}`),
        el('span', '', formatEuros(item.lineTotal)),
      );
      list.append(li);
    }
    const total = el('li');
    total.append(el('strong', '', 'Total TTC'), el('strong', '', formatEuros(order.total)));
    list.append(total);
    confirmBox.append(
      list,
      el(
        'p',
        '',
        `Merci ${order.customer.name}, l’entreprise vous recontacte pour la livraison ou le retrait. Le paiement en ligne n’est pas encore disponible.`,
      ),
    );
    const more = el('a', 'sf-btn sf-btn--outline', 'Continuer mes achats');
    more.href = SHOP_PATH;
    confirmBox.append(more);
    confirmBox.hidden = false;
    confirmBox.focus();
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
    const items = liveCart();
    if (!items.length) {
      showStatus(status, 'error', [CATALOGUE_MESSAGES.cartEmpty]);
      render();
      return;
    }
    if (isPreview()) {
      showStatus(status, 'info', [SHOP_MESSAGES.orderPreview]);
      return;
    }
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submit) submit.disabled = true;
    form.setAttribute('aria-busy', 'true');
    void (async () => {
      try {
        const response = await fetch(`/api/public/sites/${encodeURIComponent(siteId)}/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customer, items, website: fieldValue(form, 'website') }),
        });
        if (response.ok) {
          const order = (await response.json()) as ShopOrder;
          save([]);
          form.reset();
          status?.replaceChildren();
          showConfirmation(order);
          return;
        }
        showStatus(status, 'error', [await apiErrorMessage(response, SHOP_MESSAGES.orderFailed)]);
        // Short of stock or no longer for sale (409): show the cart as it now stands.
        if (response.status === 409) await load();
      } catch {
        showStatus(status, 'error', [SHOP_MESSAGES.orderFailed]);
      } finally {
        if (submit) submit.disabled = false;
        form.removeAttribute('aria-busy');
      }
    })();
  });

  onCartChange(() => {
    if (!writing && products.size && confirmBox.hidden) render();
  });
  void load();
}
