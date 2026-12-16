// Platform library of the generated sites (step 38, T072, decisions `template-libs` and
// `site-design-files`): the only script on a generated page. Templates never carry JavaScript; they
// ask for behaviour with `data-sf` attributes, and this file gives it. Vanilla TypeScript, no
// dependency but the shared contact rules (no zod, so it stays small). `header`, `menu`, `slider`
// (part B; dots in part N), `tabs` (part N), `reveal`, `accordion`, `contact-form` (part C), and the Pack 2 shop's `search`, `cart`,
// `mini-cart` (part J), `quick-view` (part M), `add-to-cart`, `gallery`, `shop-filters`, `cart-page`, `checkout-page`
// (parts E and H, `shop.ts`), and the customer's `login-page` and `account-page` (part L, `account.ts`). In the
// Step 6 preview (`<meta name="sf-mode" content="preview">`) nothing is sent, and links ask the
// builder to show the page (`previewNavigate`) instead of leaving the frame.
import {
  CONTACT_MESSAGES,
  contactMessageErrors,
  type ContactField,
} from '@siteforge/shared/contact-rules';
import {
  apiErrorMessage,
  isPreview,
  isSitePath,
  isStaticSite,
  previewNavigate,
  reducedMotion,
  showStatus,
} from './common';
import { initAccountPage, initLoginPage } from './account';
import {
  initAddToCart,
  initCartButton,
  initCartPage,
  initCheckoutPage,
  initGallery,
  initMiniCart,
  initQuickAdd,
  initQuickView,
  initShopFilters,
} from './shop';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** `data-sf="header"`: a soft shadow once the page has scrolled. */
function initHeader(header: HTMLElement): void {
  const update = () => header.classList.toggle('is-scrolled', window.scrollY > 4);
  update();
  window.addEventListener('scroll', update, { passive: true });
}

/**
 * `data-sf="menu"` (with an `id`): a panel opened by any `[data-sf-open="<id>"]` button, closed by
 * `[data-sf-close]`, Escape, a click outside the panel or a link inside it. Focus moves into the
 * panel, stays there while it is open, and goes back to the button.
 *
 * `data-sf="drawer"` works the same, for a block the page shows inline on large screens (a
 * listing's filters): it is never `hidden`; `.is-active` makes it a drawer under 992 px (CSS) and
 * its panel becomes a modal dialog while open.
 *
 * An opener may be a link (the Pack 2 header's search and cart icons, which go to `/boutique` and
 * `/panier` without this script): it then opens the panel instead of following the link. The
 * focus goes to `[data-sf-autofocus]` if the panel has one. `data-sf-any-width` (the search window
 * and the mini-cart) keeps the panel open when the window grows past the mobile menu's width. The
 * panel fires `sf-open` when it opens. Other code opens it by firing `sf-show` on it with the
 * button to give the focus back to as `detail` (the product cards' « Aperçu »).
 */
function initMenu(menu: HTMLElement): void {
  const drawer = menu.dataset.sf === 'drawer';
  const openers = Array.from(document.querySelectorAll<HTMLElement>(`[data-sf-open="${menu.id}"]`));
  const panel = menu.firstElementChild instanceof HTMLElement ? menu.firstElementChild : menu;
  let opener: HTMLElement | null = null;
  // A drawer's panel keeps its own role (a named region) while it shows inline.
  const inlineRole = panel.getAttribute('role');

  // Only what shows (a folded « Boutique » list is display: none).
  const focusables = () =>
    Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => !el.hidden && el.getClientRects().length > 0,
    );

  const close = (restoreFocus = true) => {
    if (drawer ? !menu.classList.contains('is-active') : menu.hidden) return;
    menu.classList.remove('is-open');
    openers.forEach((button) => button.setAttribute('aria-expanded', 'false'));
    document.documentElement.style.overflow = '';
    const finish = () => {
      if (!drawer) {
        menu.hidden = true;
        return;
      }
      menu.classList.remove('is-active');
      if (inlineRole) panel.setAttribute('role', inlineRole);
      else panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
    };
    if (reducedMotion()) finish();
    else window.setTimeout(finish, 300);
    if (restoreFocus) opener?.focus();
  };

  const open = (button: HTMLElement) => {
    opener = button;
    if (drawer) {
      menu.classList.add('is-active');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
    } else {
      menu.hidden = false;
    }
    openers.forEach((b) => b.setAttribute('aria-expanded', 'true'));
    document.documentElement.style.overflow = 'hidden';
    // Next frame, so the panel's slide-in transition runs from its hidden position.
    window.requestAnimationFrame(() => {
      menu.classList.add('is-open');
      (panel.querySelector<HTMLElement>('[data-sf-autofocus]') ?? focusables()[0])?.focus();
    });
    menu.dispatchEvent(new CustomEvent('sf-open'));
  };

  openers.forEach((button) => {
    if (button instanceof HTMLAnchorElement) {
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', menu.id);
      button.setAttribute('aria-expanded', 'false');
    }
    button.addEventListener('click', (event) => {
      // A link opener: the panel replaces the page it leads to (and the preview's navigation).
      event.preventDefault();
      open(button);
    });
  });
  menu.addEventListener('sf-show', (event) => {
    const button = (event as CustomEvent<unknown>).detail;
    if (button instanceof HTMLElement) open(button);
  });
  // `sf-hide` (decision `lina-quick-add`): closes without moving the focus and tells who opened
  // it (`detail.opener`), so the next window (the mini-cart after an add) gives the focus back there.
  menu.addEventListener('sf-hide', (event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (detail && typeof detail === 'object') (detail as { opener?: unknown }).opener = opener;
    close(false);
  });
  menu.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target === menu || target.closest('[data-sf-close]')) close();
    else if (target.closest('a[href]')) close(false);
  });
  menu.addEventListener('keydown', (event) => {
    if (drawer && !menu.classList.contains('is-active')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      const items = focusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
  // The menu is for small screens: close it if the window grows past the desktop navigation.
  if (menu.hasAttribute('data-sf-any-width')) return;
  window.matchMedia('(min-width: 992px)').addEventListener('change', (query) => {
    if (query.matches) close(false);
  });
}

/**
 * `data-sf="dropdown"`: a block whose `[data-sf-toggle]` button (with `aria-controls`) opens and
 * folds a list (`.is-open` on the block, `aria-expanded` on the button): the header's « Boutique »
 * categories and the same list in the mobile menu. Escape folds it and puts the focus back on the
 * button. With `data-sf-float` (the desktop menu that floats over the page) it also folds when the
 * focus or a click goes elsewhere, and Escape stops the hover from opening it until the pointer
 * leaves (CSS `.is-dismissed`). It also opens when a mouse enters it, whatever the design's CSS
 * (step 43 part B: a Gemini design never opened on hover), and folds 250 ms after the mouse
 * leaves, so a gap between the link and the panel doesn't close it; a click on the button while
 * hover-opened keeps it open.
 */
function initDropdown(block: HTMLElement): void {
  const button = block.querySelector<HTMLButtonElement>('[data-sf-toggle]');
  if (!button) return;
  const floating = block.hasAttribute('data-sf-float');
  const isOpen = () => block.classList.contains('is-open');
  let hoverOpened = false;
  let leaveTimer = 0;
  const set = (open: boolean) => {
    hoverOpened = false;
    window.clearTimeout(leaveTimer);
    block.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
  };

  button.addEventListener('click', () => {
    block.classList.remove('is-dismissed');
    if (hoverOpened) hoverOpened = false;
    else set(!isOpen());
  });
  block.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const hovered = floating && block.matches(':hover');
    if (!isOpen() && !hovered) return;
    event.preventDefault();
    event.stopPropagation();
    set(false);
    if (hovered) block.classList.add('is-dismissed');
    button.focus();
  });
  if (!floating) return;
  const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  block.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse' || !fineHover.matches) return;
    window.clearTimeout(leaveTimer);
    if (isOpen() || block.classList.contains('is-dismissed')) return;
    set(true);
    hoverOpened = true;
  });
  block.addEventListener('pointerleave', (event) => {
    block.classList.remove('is-dismissed');
    if (event.pointerType !== 'mouse' || !hoverOpened) return;
    leaveTimer = window.setTimeout(() => set(false), 250);
  });
  block.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (isOpen() && !(next instanceof Node && block.contains(next))) set(false);
  });
  document.addEventListener('click', (event) => {
    if (isOpen() && !block.contains(event.target as Node)) set(false);
  });
}

/**
 * `data-sf="slider"`: a row of cards (`[data-sf-track]`, native scroll with snap points, so swipe
 * works) with previous / next buttons (`[data-sf-prev]`, `[data-sf-next]`) that move one card and
 * are disabled at the ends, and dots (`[data-sf-dots]`, filled here: one per screenful, the current
 * one marked). Arrows and dots hide when everything fits. Without this script the row still
 * scrolls (the arrows are hidden by the CSS). A slider in a hidden tab panel updates when it shows.
 * The hero's carousel (step 38, decision `lina-hero-slides`) adds `data-sf-loop` (the arrows go
 * round from the last slide to the first and back, never disabled) and `data-sf-dot-label`
 * (« Diapositive 2 sur 3 » instead of « Page 2 sur 3 »).
 */
function initSlider(slider: HTMLElement): void {
  const track = slider.querySelector<HTMLElement>('[data-sf-track]');
  const prev = slider.querySelector<HTMLButtonElement>('[data-sf-prev]');
  const next = slider.querySelector<HTMLButtonElement>('[data-sf-next]');
  const nav = slider.querySelector<HTMLElement>('[data-sf-nav]');
  const dots = slider.querySelector<HTMLElement>('[data-sf-dots]');
  if (!track) return;
  const behavior = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth');
  const loop = slider.hasAttribute('data-sf-loop');
  const dotLabel = slider.getAttribute('data-sf-dot-label') || 'Page';

  const step = () => {
    const card = track.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    return card ? card.getBoundingClientRect().width + gap : track.clientWidth;
  };
  const pageCount = () =>
    track.clientWidth > 0 ? Math.max(1, Math.ceil((track.scrollWidth - 2) / track.clientWidth)) : 1;
  const currentPage = (count: number) => {
    const max = track.scrollWidth - track.clientWidth;
    if (track.scrollLeft >= max - 2) return count - 1;
    return Math.min(count - 1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
  };
  const renderDots = (count: number) => {
    if (!dots) return;
    if (dots.childElementCount !== count) {
      dots.replaceChildren(
        ...Array.from({ length: count }, (_, index) => {
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'sf-slider__dot';
          dot.setAttribute('aria-label', `${dotLabel} ${index + 1} sur ${count}`);
          dot.addEventListener('click', () => {
            const max = track.scrollWidth - track.clientWidth;
            track.scrollTo({
              left: Math.min(max, index * track.clientWidth),
              behavior: behavior(),
            });
          });
          return dot;
        }),
      );
    }
    dots.hidden = count <= 1;
    const current = currentPage(count);
    Array.from(dots.children).forEach((dot, index) => {
      if (index === current) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
  };
  const update = () => {
    const max = track.scrollWidth - track.clientWidth - 2;
    if (prev) prev.disabled = !loop && track.scrollLeft <= 2;
    if (next) next.disabled = !loop && track.scrollLeft >= max;
    if (nav) nav.hidden = max <= 0;
    renderDots(max <= 0 ? 1 : pageCount());
  };
  const move = (direction: 1 | -1) => {
    const max = track.scrollWidth - track.clientWidth;
    if (loop && direction === 1 && track.scrollLeft >= max - 2) {
      track.scrollTo({ left: 0, behavior: behavior() });
    } else if (loop && direction === -1 && track.scrollLeft <= 2) {
      track.scrollTo({ left: max, behavior: behavior() });
    } else {
      track.scrollBy({ left: direction * step(), behavior: behavior() });
    }
  };

  prev?.addEventListener('click', () => move(-1));
  next?.addEventListener('click', () => move(1));
  track.addEventListener('scroll', update, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(update).observe(track);
  else window.addEventListener('resize', update);
  update();
}

/**
 * `data-sf="tabs"`: tabs (`[data-sf-tablist]` of `role="tab"` buttons, each with `aria-controls`)
 * over panels. The list is hidden in the HTML, so a page without this script shows every panel one
 * under the other; here the list shows, the panels get their roles and only the selected one shows.
 * Arrow keys, Home and End move between tabs and select them (automatic activation).
 */
function initTabs(root: HTMLElement): void {
  const list = root.querySelector<HTMLElement>('[data-sf-tablist]');
  if (!list) return;
  const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = tabs.map((tab) =>
    document.getElementById(tab.getAttribute('aria-controls') ?? ''),
  );
  if (tabs.length < 2 || panels.some((panel) => !panel)) return;

  const select = (index: number, focus: boolean) => {
    tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      (panels[i] as HTMLElement).hidden = !selected;
    });
    if (focus) tabs[index].focus();
  };
  panels.forEach((panel, i) => {
    panel?.setAttribute('role', 'tabpanel');
    panel?.setAttribute('aria-labelledby', tabs[i].id);
  });
  list.hidden = false;
  select(
    Math.max(
      0,
      tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true'),
    ),
    false,
  );

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(index, false));
    tab.addEventListener('keydown', (event) => {
      const last = tabs.length - 1;
      const target =
        event.key === 'ArrowRight'
          ? (index + 1) % tabs.length
          : event.key === 'ArrowLeft'
            ? (index - 1 + tabs.length) % tabs.length
            : event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? last
                : -1;
      if (target < 0) return;
      event.preventDefault();
      select(target, true);
    });
  });
}

/**
 * `data-sf="reveal"`: the element fades and rises in the first time it scrolls into view. Only
 * elements below the first screen are hidden, and only by this script, so a page without it (or
 * with reduced motion) shows everything at once. `data-sf-anim` picks another entrance (fade,
 * slide-left, slide-right, zoom; the CSS is in platform.css); with `stagger` the children appear
 * one after another, each numbered in `--sf-i`.
 */
function initReveal(el: HTMLElement): void {
  // Not in the Step 6 preview: it reloads on every edit, which would replay the entrance each time.
  if (isPreview() || reducedMotion() || !('IntersectionObserver' in window)) return;
  if (el.getBoundingClientRect().top < window.innerHeight) return;
  if (el.dataset.sfAnim === 'stagger') {
    Array.from(el.children).forEach((child, index) => {
      if (child instanceof HTMLElement) child.style.setProperty('--sf-i', String(index));
    });
  }
  el.classList.add('sf-reveal');
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        el.classList.add('is-visible');
        observer.disconnect();
      }
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  observer.observe(el);
}

/**
 * `data-sf="accordion"`: a group of native `<details>` (keyboard and screen readers for free) where
 * opening one closes the others.
 */
function initAccordion(group: HTMLElement): void {
  const items = Array.from(group.querySelectorAll<HTMLDetailsElement>('details'));
  for (const item of items) {
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      for (const other of items) if (other !== item) other.open = false;
    });
  }
}

/**
 * `data-sf="contact-form"` (platform markup from `contactFormHtml()`, with `data-site`): checks the
 * fields with the shared rules, then posts to `POST /api/public/sites/<id>/contact`; the result goes
 * in the form's `role="status"` box, errors as an alert list with `aria-invalid` on the fields.
 */
function initContactForm(form: HTMLElement): void {
  if (!(form instanceof HTMLFormElement)) return;
  const status = form.querySelector<HTMLElement>('.sf-form__status');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const field = (name: string) =>
    form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
  const fields: ContactField[] = ['name', 'email', 'message'];

  const show = (kind: 'success' | 'error' | 'info', messages: string[]) =>
    showStatus(status, kind, messages);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = (name: string) => field(name)?.value ?? '';
    const input = { name: value('name'), email: value('email'), message: value('message') };
    const errors = contactMessageErrors(input);
    for (const name of fields) {
      const el = field(name);
      if (!el) continue;
      if (errors.some((e) => e.field === name)) el.setAttribute('aria-invalid', 'true');
      else el.removeAttribute('aria-invalid');
    }
    if (errors.length) {
      show(
        'error',
        errors.map((e) => e.message),
      );
      field(errors[0].field)?.focus();
      return;
    }
    if (isPreview()) {
      show('info', [CONTACT_MESSAGES.preview]);
      return;
    }
    if (isStaticSite()) {
      openMailApp(input, show);
      return;
    }
    const siteId = form.dataset.site ?? '';
    if (!siteId) {
      show('error', [CONTACT_MESSAGES.sendFailed]);
      return;
    }
    if (submit) submit.disabled = true;
    form.setAttribute('aria-busy', 'true');
    void (async () => {
      try {
        const response = await fetch(`/api/public/sites/${encodeURIComponent(siteId)}/contact`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...input, website: value('website') }),
        });
        if (response.ok) {
          form.reset();
          show('success', [CONTACT_MESSAGES.sent]);
        } else {
          show('error', [await apiErrorMessage(response, CONTACT_MESSAGES.sendFailed)]);
        }
      } catch {
        show('error', [CONTACT_MESSAGES.sendFailed]);
      } finally {
        if (submit) submit.disabled = false;
        form.removeAttribute('aria-busy');
      }
    })();
  });
}

/**
 * An exported copy of the site (`isStaticSite()`): the message opens in the visitor's e-mail app,
 * to the address the page shows (its first `mailto:` link), ready to send.
 */
function openMailApp(
  input: { name: string; email: string; message: string },
  show: (kind: 'success' | 'error' | 'info', messages: string[]) => void,
): void {
  const link = document.querySelector<HTMLAnchorElement>('a[href^="mailto:"]');
  const to = link?.getAttribute('href')?.slice('mailto:'.length).split('?')[0] ?? '';
  if (!to) {
    show('error', [CONTACT_MESSAGES.noEmail]);
    return;
  }
  const body = `${input.message}\n\n${input.name} — ${input.email}`;
  const query = `subject=${encodeURIComponent(CONTACT_MESSAGES.mailSubject)}&body=${encodeURIComponent(body)}`;
  window.location.href = `mailto:${to}?${query}`;
  show('info', [CONTACT_MESSAGES.mailApp]);
}

/**
 * `data-sf="search"`: the header's search window, a plain GET form to `/boutique?q=`. In the
 * preview it asks the builder to show the results instead of leaving the frame.
 */
function initSearch(form: HTMLElement): void {
  if (!(form instanceof HTMLFormElement) || !isPreview()) return;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const action = form.getAttribute('action') ?? '';
    const q = (form.elements.namedItem('q') as HTMLInputElement | null)?.value.trim() ?? '';
    if (isSitePath(action)) previewNavigate(q ? `${action}?q=${encodeURIComponent(q)}` : action);
  });
}

/**
 * Preview mode: no link navigates the frame. The page's own anchors scroll; the site's other pages
 * (`/boutique`, `/produit/…`, `/#s-about`) are shown by the builder, which renders them again.
 */
function keepLinksInPreview(): void {
  document.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement | null)?.closest?.('a[href]');
    // A link that opens a panel (the header's search and cart icons) has done its job.
    if (!link || event.defaultPrevented) return;
    // Every link is handled here: in an `<iframe srcdoc>` even `#section` resolves against the
    // builder's own address, so following it would load the builder inside the frame.
    event.preventDefault();
    const href = link.getAttribute('href') ?? '';
    if (isSitePath(href)) {
      previewNavigate(href);
      return;
    }
    if (!href.startsWith('#') || href.length < 2) return;
    const target = document.getElementById(decodeURIComponent(href.slice(1)));
    target?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  });
}

const INITS: Record<string, (el: HTMLElement) => void> = {
  header: initHeader,
  menu: initMenu,
  drawer: initMenu,
  dropdown: initDropdown,
  slider: initSlider,
  tabs: initTabs,
  reveal: initReveal,
  accordion: initAccordion,
  'contact-form': initContactForm,
  search: initSearch,
  cart: initCartButton,
  'mini-cart': initMiniCart,
  'quick-view': initQuickView,
  'quick-add': initQuickAdd,
  'add-to-cart': initAddToCart,
  gallery: initGallery,
  'shop-filters': initShopFilters,
  'cart-page': initCartPage,
  'checkout-page': initCheckoutPage,
  'login-page': initLoginPage,
  'account-page': initAccountPage,
};

/** Runs every `data-sf` behaviour of the page once. */
export function initSiteRuntime(root: ParentNode = document): void {
  document.documentElement.classList.add('sf-js');
  root.querySelectorAll<HTMLElement>('[data-sf]').forEach((el) => {
    const init = INITS[el.dataset.sf ?? ''];
    if (init && !el.dataset.sfReady) {
      el.dataset.sfReady = 'true';
      init(el);
    }
  });
}

function start(): void {
  if (isPreview()) keepLinksInPreview();
  initSiteRuntime();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
