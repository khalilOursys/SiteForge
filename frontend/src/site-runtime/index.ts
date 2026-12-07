// Platform library of the generated sites (step 38, T072, decisions `template-libs` and
// `site-design-files`): the only script on a generated page. Templates never carry JavaScript; they
// ask for behaviour with `data-sf` attributes, and this file gives it. Vanilla TypeScript, no
// dependency. First cut (part B): `header`, `menu`, `slider`. Part C adds `reveal`, `accordion`,
// `contact-form`; part E the cart.

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
 */
function initMenu(menu: HTMLElement): void {
  const openers = Array.from(document.querySelectorAll<HTMLElement>(`[data-sf-open="${menu.id}"]`));
  const panel = menu.firstElementChild instanceof HTMLElement ? menu.firstElementChild : menu;
  let opener: HTMLElement | null = null;

  const focusables = () =>
    Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hidden);

  const close = (restoreFocus = true) => {
    if (menu.hidden) return;
    menu.classList.remove('is-open');
    openers.forEach((button) => button.setAttribute('aria-expanded', 'false'));
    document.documentElement.style.overflow = '';
    const finish = () => {
      menu.hidden = true;
    };
    if (reducedMotion()) finish();
    else window.setTimeout(finish, 300);
    if (restoreFocus) opener?.focus();
  };

  const open = (button: HTMLElement) => {
    opener = button;
    menu.hidden = false;
    openers.forEach((b) => b.setAttribute('aria-expanded', 'true'));
    document.documentElement.style.overflow = 'hidden';
    // Next frame, so the panel's slide-in transition runs from its hidden position.
    window.requestAnimationFrame(() => {
      menu.classList.add('is-open');
      focusables()[0]?.focus();
    });
  };

  openers.forEach((button) => button.addEventListener('click', () => open(button)));
  menu.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target === menu || target.closest('[data-sf-close]')) close();
    else if (target.closest('a[href]')) close(false);
  });
  menu.addEventListener('keydown', (event) => {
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
  // The panel is for small screens: close it if the window grows past the desktop navigation.
  window.matchMedia('(min-width: 992px)').addEventListener('change', (query) => {
    if (query.matches) close(false);
  });
}

/**
 * `data-sf="slider"`: a row of cards (`[data-sf-track]`, native scroll with snap points, so swipe
 * works) with previous / next buttons (`[data-sf-prev]`, `[data-sf-next]`) that move one card and
 * are disabled at the ends. Without this script the row still scrolls.
 */
function initSlider(slider: HTMLElement): void {
  const track = slider.querySelector<HTMLElement>('[data-sf-track]');
  const prev = slider.querySelector<HTMLButtonElement>('[data-sf-prev]');
  const next = slider.querySelector<HTMLButtonElement>('[data-sf-next]');
  if (!track) return;

  const step = () => {
    const card = track.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    return card ? card.getBoundingClientRect().width + gap : track.clientWidth;
  };
  const update = () => {
    const max = track.scrollWidth - track.clientWidth - 2;
    if (prev) prev.disabled = track.scrollLeft <= 2;
    if (next) next.disabled = track.scrollLeft >= max;
    if (slider.querySelector('.sf-slider__nav') instanceof HTMLElement) {
      (slider.querySelector('.sf-slider__nav') as HTMLElement).hidden = max <= 0;
    }
  };
  const move = (direction: 1 | -1) =>
    track.scrollBy({ left: direction * step(), behavior: reducedMotion() ? 'auto' : 'smooth' });

  prev?.addEventListener('click', () => move(-1));
  next?.addEventListener('click', () => move(1));
  track.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();
}

const INITS: Record<string, (el: HTMLElement) => void> = {
  header: initHeader,
  menu: initMenu,
  slider: initSlider,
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

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => initSiteRuntime());
} else {
  initSiteRuntime();
}
