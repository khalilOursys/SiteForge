// The shop customer's pages in the platform script (step 38, T080, decisions
// `shop-customer-accounts`, `customer-password-reset`): the HTML is a shell from
// `shared/src/account-parts.ts`; this file checks the session, sends the forms to
// `/api/public/sites/<id>/account/…` (cookie `sf_customer`, same origin) and writes the customer's
// data with `textContent` only. In the Step 6 preview nothing is sent.
import type { ShopCustomerAccount, ShopOrder } from '@siteforge/shared';
import {
  ACCOUNT_PATH,
  ACCOUNT_TABS,
  ACCOUNT_TEXTS,
  CUSTOMER_MESSAGES,
  CUSTOMER_ORDER_STATUS_LABELS,
  customerAddressErrors,
  customerDetailsErrors,
  customerLoginErrors,
  customerPasswordErrors,
  customerResetErrors,
  customerResetRequestErrors,
  customerSignupErrors,
  LOGIN_PATH,
  RESET_FRAGMENT_KEY,
  RETURN_PARAM,
  safeReturnPath,
  type AccountTab,
  type CustomerField,
  type CustomerFieldError,
} from '@siteforge/shared/customer-rules';
import { formatEuros } from '@siteforge/shared/shop-rules';
import {
  apiErrorMessage,
  fieldValue,
  isPreview,
  markInvalid,
  previewNavigate,
  showStatus,
} from './common';

/** The account routes of a shop. */
export function accountUrl(siteId: string, path = ''): string {
  return `/api/public/sites/${encodeURIComponent(siteId)}/account${path}`;
}

/** A JSON call to the account routes, with the customer's cookie. */
export function accountFetch(
  siteId: string,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<Response> {
  return fetch(accountUrl(siteId, path), {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/**
 * The « Afficher le mot de passe » buttons (`[data-sf-reveal]`, hidden without the script): each
 * switches its field (`aria-controls`) between hidden and shown, `aria-pressed` saying which.
 */
export function initPasswordReveal(root: ParentNode): void {
  root.querySelectorAll<HTMLButtonElement>('[data-sf-reveal]').forEach((button) => {
    const input = document.getElementById(button.getAttribute('aria-controls') ?? '');
    const label = button.querySelector('.sf-visually-hidden');
    if (!(input instanceof HTMLInputElement)) return;
    button.hidden = false;
    button.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(show));
      if (label) label.textContent = show ? 'Masquer le mot de passe' : 'Afficher le mot de passe';
    });
  });
}

/**
 * Runs a form of the account pages: checks it with `check` (errors listed in its status box, the
 * fields marked `aria-invalid`, focus on the first), shows the preview notice in the Step 6 preview,
 * else calls `send` with the submit button disabled; a failed call shows the API's French message.
 */
export function handleAccountForm(
  form: HTMLFormElement,
  fields: readonly CustomerField[],
  check: () => CustomerFieldError[],
  send: () => Promise<Response>,
  done: (response: Response) => void | Promise<void>,
  fallback: string,
): void {
  const status = form.querySelector<HTMLElement>('.sf-form__status');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const errors = check();
    markInvalid(form, fields, errors);
    if (errors.length) {
      showStatus(
        status,
        'error',
        errors.map((e) => e.message),
      );
      (form.elements.namedItem(errors[0].field) as HTMLElement | null)?.focus();
      return;
    }
    if (isPreview()) {
      showStatus(status, 'info', [ACCOUNT_TEXTS.preview]);
      return;
    }
    if (submit) submit.disabled = true;
    form.setAttribute('aria-busy', 'true');
    status?.replaceChildren();
    void (async () => {
      try {
        const response = await send();
        if (response.ok) await done(response);
        else showStatus(status, 'error', [await apiErrorMessage(response, fallback)]);
      } catch {
        showStatus(status, 'error', [fallback]);
      } finally {
        if (submit) submit.disabled = false;
        form.removeAttribute('aria-busy');
      }
    })();
  });
}

/** Moves to a card of the page (`Créez un compte`, `Connectez-vous`), focus included. */
function focusCard(card: HTMLElement): void {
  card.scrollIntoView({ block: 'start' });
  card.focus({ preventScroll: true });
}

/**
 * `data-sf="login-page"` (`/connexion`): a customer already logged in goes on to `?retour=` (a path
 * of the site, `safeReturnPath()`) or « Mon compte »; after the owner's temporary password the
 * forced password change replaces the two cards. Login and sign-up open the session; logout from
 * the password change brings the cards back.
 */
export function initLoginPage(root: HTMLElement): void {
  const siteId = root.dataset.site ?? '';
  const cards = root.querySelector<HTMLElement>('[data-sf-auth-forms]');
  const change = root.querySelector<HTMLElement>('[data-sf-password-change]');
  const notice = root.querySelector<HTMLElement>('[data-sf-auth-notice]');
  const login = root.querySelector<HTMLFormElement>('[data-sf-login-form]');
  const signup = root.querySelector<HTMLFormElement>('[data-sf-signup-form]');
  const changeForm = root.querySelector<HTMLFormElement>('[data-sf-change-form]');
  const back = safeReturnPath(new URLSearchParams(window.location.search).get(RETURN_PARAM));
  const preview = isPreview();
  initPasswordReveal(root);

  root.querySelectorAll<HTMLAnchorElement>('a[data-sf-focus]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const card = document.getElementById((link.getAttribute('href') ?? '').slice(1));
      if (!card) return;
      event.preventDefault();
      focusCard(card);
    });
  });

  const goOn = () => window.location.assign(back);

  const showChange = (temporaryPassword = '') => {
    if (!cards || !change) return;
    cards.hidden = true;
    change.hidden = false;
    notice?.replaceChildren();
    const current = changeForm?.elements.namedItem('currentPassword');
    if (current instanceof HTMLInputElement) current.value = temporaryPassword;
    change.focus();
  };

  const opened = async (response: Response) => {
    const account = (await response.json()) as ShopCustomerAccount;
    if (account.mustChangePassword) showChange(fieldValue(login as HTMLFormElement, 'password'));
    else goOn();
  };

  if (login) {
    const value = (name: string) => fieldValue(login, name);
    handleAccountForm(
      login,
      ['email', 'password'],
      () => customerLoginErrors({ email: value('email'), password: value('password') }),
      () =>
        accountFetch(siteId, '/login', 'POST', {
          email: value('email'),
          password: value('password'),
        }),
      opened,
      ACCOUNT_TEXTS.loginFailed,
    );
  }

  if (signup) {
    const value = (name: string) => fieldValue(signup, name);
    const accepted = () =>
      (signup.elements.namedItem('acceptPrivacy') as HTMLInputElement | null)?.checked ?? false;
    const input = () => ({
      firstName: value('firstName'),
      lastName: value('lastName'),
      email: value('email'),
      phone: value('phone'),
      password: value('password'),
      acceptPrivacy: accepted(),
    });
    handleAccountForm(
      signup,
      ['firstName', 'lastName', 'email', 'phone', 'password', 'acceptPrivacy'],
      () => customerSignupErrors(input()),
      () =>
        accountFetch(siteId, '/signup', 'POST', {
          ...input(),
          privacyVersion: value('privacyVersion'),
        }),
      goOn,
      ACCOUNT_TEXTS.saveFailed,
    );
  }

  if (changeForm) {
    const value = (name: string) => fieldValue(changeForm, name);
    const input = () => ({
      currentPassword: value('currentPassword'),
      newPassword: value('newPassword'),
    });
    handleAccountForm(
      changeForm,
      ['currentPassword', 'newPassword'],
      () => customerPasswordErrors(input()),
      () => accountFetch(siteId, '/password', 'PUT', input()),
      goOn,
      ACCOUNT_TEXTS.saveFailed,
    );
  }

  // « Mot de passe oublié ? » (step 28): the link by e-mail, from the window outside `root`.
  const forgot = document.getElementById('sf-forgot');
  const forgotForm = forgot?.querySelector<HTMLFormElement>('[data-sf-forgot-form]') ?? null;
  if (forgotForm) {
    const email = () => fieldValue(forgotForm, 'email');
    // The address already typed in « Connexion » fills the window's field.
    document
      .querySelector<HTMLButtonElement>('[data-sf-open="sf-forgot"]')
      ?.addEventListener('click', () => {
        const field = forgotForm.elements.namedItem('email');
        const typed = login ? fieldValue(login, 'email') : '';
        if (field instanceof HTMLInputElement && !field.value && typed) field.value = typed;
        forgotForm.querySelector('.sf-form__status')?.replaceChildren();
      });
    handleAccountForm(
      forgotForm,
      ['email'],
      () => customerResetRequestErrors({ email: email() }),
      () => accountFetch(siteId, '/password-reset', 'POST', { email: email() }),
      () =>
        showStatus(forgotForm.querySelector('.sf-form__status'), 'success', [
          CUSTOMER_MESSAGES.resetSent,
        ]),
      ACCOUNT_TEXTS.saveFailed,
    );
  }

  // The e-mailed link: `#reinitialiser=<token>`, removed from the address bar at once.
  const reset = root.querySelector<HTMLElement>('[data-sf-password-reset]');
  const resetForm = root.querySelector<HTMLFormElement>('[data-sf-reset-form]');
  const token = new URLSearchParams(window.location.hash.slice(1)).get(RESET_FRAGMENT_KEY);
  const showCards = () => {
    if (reset) reset.hidden = true;
    if (cards) cards.hidden = false;
    const card = document.getElementById('sf-login');
    if (card) focusCard(card);
  };
  if (token) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  // The link pasted into this page already open only changes the fragment: load it afresh.
  window.addEventListener('hashchange', () => {
    if (new URLSearchParams(window.location.hash.slice(1)).has(RESET_FRAGMENT_KEY)) {
      window.location.reload();
    }
  });
  if (token && reset && resetForm && cards) {
    cards.hidden = true;
    reset.hidden = false;
    reset.focus();
    const password = () => fieldValue(resetForm, 'newPassword');
    handleAccountForm(
      resetForm,
      ['newPassword'],
      () => customerResetErrors({ newPassword: password() }),
      () =>
        accountFetch(siteId, '/password-reset/confirm', 'POST', { token, password: password() }),
      () => {
        resetForm.reset();
        showCards();
        showStatus(notice, 'success', [CUSTOMER_MESSAGES.resetDone]);
      },
      ACCOUNT_TEXTS.saveFailed,
    );
    root
      .querySelector<HTMLButtonElement>('[data-sf-reset-cancel]')
      ?.addEventListener('click', showCards);
  }

  root.querySelector<HTMLButtonElement>('[data-sf-logout]')?.addEventListener('click', () => {
    void (async () => {
      if (!preview) await accountFetch(siteId, '/logout', 'POST').catch(() => undefined);
      if (cards && change) {
        change.hidden = true;
        cards.hidden = false;
      }
      showStatus(notice, 'info', [ACCOUNT_TEXTS.signedOut]);
      const card = document.getElementById('sf-login');
      if (card) focusCard(card);
    })();
  });

  // Already logged in: on to the page asked for, or the forced password change.
  if (preview) {
    showStatus(notice, 'info', [ACCOUNT_TEXTS.preview]);
    return;
  }
  // A reset link stays on this page even for a customer still logged in elsewhere in the browser.
  if (!siteId || token) return;
  void (async () => {
    try {
      const response = await accountFetch(siteId, '/me');
      if (!response.ok) return;
      const account = (await response.json()) as ShopCustomerAccount;
      if (account.mustChangePassword) showChange();
      else window.location.replace(back);
    } catch {
      // Offline: the forms stay.
    }
  })();
}

// ---------------------------------------------------------------------------------------------
// « Mon compte » (`/compte`, Boutique Lina's `account.html`)

const DATE_FORMAT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const formatDate = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DATE_FORMAT.format(date);
};

const articles = (order: ShopOrder) => {
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
  return `${count} article${count > 1 ? 's' : ''}`;
};

const statusLabel = (order: ShopOrder) =>
  CUSTOMER_ORDER_STATUS_LABELS[order.status] ?? order.status;

/** What the Step 6 preview shows on `/compte` (no session in the frame). */
const SAMPLE_ACCOUNT: ShopCustomerAccount = {
  id: 'apercu',
  firstName: 'Camille',
  lastName: 'Martin',
  email: 'camille.martin@exemple.fr',
  phone: '06 12 34 56 78',
  address: { address: '12 rue des Lilas', postalCode: '69003', city: 'Lyon' },
  mustChangePassword: false,
  orderCount: 2,
  createdAt: '2026-11-02T10:00:00.000Z',
};

const SAMPLE_ORDERS: ShopOrder[] = [
  {
    id: 'apercu-2',
    reference: 'CMD-APERCU02',
    status: 'new',
    customer: {
      name: 'Camille Martin',
      email: SAMPLE_ACCOUNT.email,
      phone: SAMPLE_ACCOUNT.phone,
      address: '12 rue des Lilas',
      postalCode: '69003',
      city: 'Lyon',
      notes: '',
    },
    items: [
      {
        productId: null,
        name: 'Article exemple',
        unitPrice: 24.5,
        quantity: 2,
        lineTotal: 49,
        vatRateBp: 2000,
        vat: 0,
      },
    ],
    total: 49,
    paymentMethod: 'in_person',
    paymentStatus: 'unpaid',
    vatStatus: 'franchise',
    vatTotal: 0,
    paidAt: null,
    createdAt: '2026-12-01T15:30:00.000Z',
  },
  {
    id: 'apercu-1',
    reference: 'CMD-APERCU01',
    status: 'new',
    customer: {
      name: 'Camille Martin',
      email: SAMPLE_ACCOUNT.email,
      phone: SAMPLE_ACCOUNT.phone,
      address: '12 rue des Lilas',
      postalCode: '69003',
      city: 'Lyon',
      notes: 'Sonner deux fois.',
    },
    items: [
      {
        productId: null,
        name: 'Autre article',
        unitPrice: 18,
        quantity: 1,
        lineTotal: 18,
        vatRateBp: 2000,
        vat: 0,
      },
    ],
    total: 18,
    paymentMethod: 'in_person',
    paymentStatus: 'unpaid',
    vatStatus: 'franchise',
    vatTotal: 0,
    paidAt: null,
    createdAt: '2026-11-12T09:10:00.000Z',
  },
];

/** Fills `[data-<attr>="name"]` elements of `root` from `values` (text only). */
function fillText(root: ParentNode, attr: string, values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) {
    root.querySelectorAll<HTMLElement>(`[${attr}="${name}"]`).forEach((el) => {
      el.textContent = value;
    });
  }
}

/** Writes lines into an `<address>`, one per `<br>`. */
function fillLines(el: HTMLElement | null, lines: string[]): void {
  if (!el) return;
  el.replaceChildren();
  lines
    .filter(Boolean)
    .forEach((line, i) => (i ? el.append(document.createElement('br'), line) : el.append(line)));
}

function setInput(form: HTMLFormElement | null, name: string, value: string): void {
  const el = form?.elements.namedItem(name);
  if (el instanceof HTMLInputElement) el.value = value;
}

/**
 * `data-sf="account-page"` (`/compte`): loads the customer (`me`) and their orders, then shows the
 * greeting and the tabs (`/compte#commandes`…, arrow keys between them). Not logged in, or with a
 * temporary password: on to `/connexion?retour=/compte`. In the Step 6 preview: sample data and
 * the preview notice, nothing sent.
 */
export function initAccountPage(root: HTMLElement): void {
  const siteId = root.dataset.site ?? '';
  const preview = isPreview();
  const loading = root.querySelector<HTMLElement>('[data-sf-account-loading]');
  const notice = root.querySelector<HTMLElement>('[data-sf-account-notice]');
  const body = root.querySelector<HTMLElement>('[data-sf-account-body]');
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-sf-tab]'));
  const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-sf-panel]'));
  const list = root.querySelector<HTMLElement>('[data-sf-orders-list]');
  const detail = root.querySelector<HTMLElement>('[data-sf-order-detail]');
  const addressForm = root.querySelector<HTMLFormElement>('[data-sf-address-form]');
  const addressEdit = root.querySelector<HTMLButtonElement>('[data-sf-address-edit]');
  const detailsForm = root.querySelector<HTMLFormElement>('[data-sf-details-form]');
  const passwordForm = root.querySelector<HTMLFormElement>('[data-sf-password-form]');
  const deleteDialog = document.getElementById('sf-account-delete');
  const deleteForm = deleteDialog?.querySelector<HTMLFormElement>('[data-sf-delete-form]') ?? null;
  const toLogin = `${LOGIN_PATH}?${RETURN_PARAM}=${encodeURIComponent(ACCOUNT_PATH)}`;
  let account: ShopCustomerAccount | null = null;
  let orders: ShopOrder[] = [];
  initPasswordReveal(root);
  if (deleteDialog) initPasswordReveal(deleteDialog);

  // ----- Tabs
  const isTab = (id: string): id is AccountTab => ACCOUNT_TABS.some((tab) => tab.id === id);
  const select = (id: AccountTab, focus: 'tab' | 'panel' | null = null) => {
    tabs.forEach((tab) => {
      const on = tab.dataset.sfTab === id;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus === 'tab') tab.focus();
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.sfPanel !== id;
      if (!panel.hidden && focus === 'panel') panel.focus();
    });
    if (id === 'commandes') showList();
    const hash = id === ACCOUNT_TABS[0].id ? '' : `#${id}`;
    // Not in the preview: an `about:srcdoc` page can't rewrite its address (SecurityError).
    if (!preview && window.location.hash !== hash) {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
    }
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab.dataset.sfTab as AccountTab));
    tab.addEventListener('keydown', (event) => {
      const step =
        event.key === 'ArrowDown' || event.key === 'ArrowRight'
          ? 1
          : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
            ? -1
            : 0;
      const to =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : step
              ? (i + step + tabs.length) % tabs.length
              : -1;
      if (to < 0) return;
      event.preventDefault();
      select(tabs[to].dataset.sfTab as AccountTab, 'tab');
    });
  });
  root.querySelectorAll<HTMLAnchorElement>('[data-sf-tab-link]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      select(link.dataset.sfTabLink as AccountTab, 'panel');
    });
  });
  const fromHash = () => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    select(isTab(id) ? id : ACCOUNT_TABS[0].id);
  };
  window.addEventListener('hashchange', fromHash);

  // ----- Orders
  function showList(): void {
    if (detail) detail.hidden = true;
    if (list) list.hidden = false;
  }

  const openOrder = (order: ShopOrder, opener: HTMLElement) => {
    if (!detail || !list) return;
    fillText(detail, 'data-sf-d', {
      reference: order.reference,
      date: formatDate(order.createdAt),
      status: statusLabel(order),
      total: formatEuros(order.total),
    });
    const rows = detail.querySelector<HTMLElement>('[data-sf-d="items"]');
    const template = detail.querySelector<HTMLTemplateElement>('template[data-sf-item-row]');
    rows?.replaceChildren(
      ...order.items.map((item) => {
        const row = template?.content.cloneNode(true) as DocumentFragment;
        fillText(row, 'data-sf-i', {
          name: item.name,
          unitPrice: formatEuros(item.unitPrice),
          quantity: String(item.quantity),
          lineTotal: formatEuros(item.lineTotal),
        });
        return row;
      }),
    );
    const c = order.customer;
    fillLines(detail.querySelector('[data-sf-d="delivery"]'), [
      c.name,
      c.address,
      [c.postalCode, c.city].filter(Boolean).join(' '),
      c.phone && `Tél. : ${c.phone}`,
      c.email,
    ]);
    const notes = detail.querySelector<HTMLElement>('[data-sf-d="notes"]');
    if (notes) {
      notes.hidden = !c.notes;
      notes.textContent = c.notes ? `Précisions : ${c.notes}` : '';
    }
    list.hidden = true;
    detail.hidden = false;
    detail.focus();
    const back = detail.querySelector<HTMLButtonElement>('[data-sf-order-back]');
    if (back) {
      back.onclick = () => {
        showList();
        opener.focus();
      };
    }
  };

  const renderOrders = () => {
    const rows = root.querySelector<HTMLElement>('[data-sf-orders-rows]');
    const table = root.querySelector<HTMLElement>('[data-sf-orders-table]');
    const empty = root.querySelector<HTMLElement>('[data-sf-orders-empty]');
    const template = root.querySelector<HTMLTemplateElement>('template[data-sf-order-row]');
    if (table) table.hidden = !orders.length;
    if (empty) empty.hidden = orders.length > 0;
    rows?.replaceChildren(
      ...orders.map((order) => {
        const row = template?.content.cloneNode(true) as DocumentFragment;
        fillText(row, 'data-sf-o', {
          reference: order.reference,
          date: formatDate(order.createdAt),
          status: statusLabel(order),
          total: formatEuros(order.total),
          count: `(${articles(order)})`,
          openLabel: ` de la commande ${order.reference}`,
        });
        const open = row.querySelector<HTMLButtonElement>('[data-sf-o="open"]');
        open?.addEventListener('click', () => openOrder(order, open));
        return row;
      }),
    );
  };

  // ----- The account
  const render = () => {
    if (!account) return;
    const a = account.address;
    const last = orders[0];
    const count = Math.max(account.orderCount, orders.length);
    fillText(root, 'data-sf-account-field', {
      firstName: account.firstName,
      orderCount: String(count),
      orderHint: count > 1 ? 'passées avec ce compte' : 'passée avec ce compte',
      lastOrder: last ? last.reference : '—',
      lastOrderHint: last
        ? `${formatDate(last.createdAt)} · ${formatEuros(last.total)}`
        : 'Aucune commande pour l’instant',
      addressCity: a ? `${a.postalCode} ${a.city}` : '—',
      addressHint: a ? a.address : ACCOUNT_TEXTS.noAddress,
    });
    const view = root.querySelector<HTMLElement>('[data-sf-address-view]');
    const none = root.querySelector<HTMLElement>('[data-sf-address-none]');
    if (view) view.hidden = !a;
    if (none) none.hidden = Boolean(a);
    fillLines(
      view,
      a
        ? [
            `${account.firstName} ${account.lastName}`,
            a.address,
            `${a.postalCode} ${a.city}`,
            `Tél. : ${account.phone}`,
          ]
        : [],
    );
    if (addressEdit) addressEdit.textContent = a ? 'Modifier' : 'Ajouter une adresse';
    setInput(addressForm, 'address', a?.address ?? '');
    setInput(addressForm, 'postalCode', a?.postalCode ?? '');
    setInput(addressForm, 'city', a?.city ?? '');
    setInput(detailsForm, 'firstName', account.firstName);
    setInput(detailsForm, 'lastName', account.lastName);
    setInput(detailsForm, 'email', account.email);
    setInput(detailsForm, 'phone', account.phone);
    renderOrders();
  };

  const show = () => {
    if (loading) loading.hidden = true;
    if (body) body.hidden = false;
    render();
    fromHash();
  };

  const updated = async (response: Response) => {
    account = (await response.json()) as ShopCustomerAccount;
    render();
  };

  // ----- Address
  const toggleAddress = (open: boolean) => {
    if (!addressForm || !addressEdit) return;
    addressForm.hidden = !open;
    addressEdit.setAttribute('aria-expanded', String(open));
    if (open) (addressForm.elements.namedItem('address') as HTMLInputElement | null)?.focus();
    else {
      render();
      addressEdit.focus();
    }
  };
  addressEdit?.addEventListener('click', () => toggleAddress(Boolean(addressForm?.hidden)));
  root
    .querySelector('[data-sf-address-cancel]')
    ?.addEventListener('click', () => toggleAddress(false));
  if (addressForm) {
    const value = (name: string) => fieldValue(addressForm, name);
    const input = () => ({
      address: value('address'),
      postalCode: value('postalCode'),
      city: value('city'),
    });
    handleAccountForm(
      addressForm,
      ['address', 'postalCode', 'city'],
      () => customerAddressErrors(input()),
      () => accountFetch(siteId, '/address', 'PUT', input()),
      async (response) => {
        await updated(response);
        toggleAddress(false);
        showStatus(root.querySelector('[data-sf-address-status]'), 'success', [
          ACCOUNT_TEXTS.addressSaved,
        ]);
      },
      ACCOUNT_TEXTS.saveFailed,
    );
  }

  // ----- Details and password
  if (detailsForm) {
    const value = (name: string) => fieldValue(detailsForm, name);
    const input = () => ({
      firstName: value('firstName'),
      lastName: value('lastName'),
      email: value('email'),
      phone: value('phone'),
      currentPassword: value('currentPassword'),
    });
    handleAccountForm(
      detailsForm,
      ['firstName', 'lastName', 'email', 'phone', 'currentPassword'],
      () => customerDetailsErrors(input(), account?.email ?? ''),
      () => {
        const { currentPassword, ...details } = input();
        return accountFetch(
          siteId,
          '/details',
          'PATCH',
          currentPassword ? { ...details, currentPassword } : details,
        );
      },
      async (response) => {
        await updated(response);
        setInput(detailsForm, 'currentPassword', '');
        showStatus(detailsForm.querySelector('.sf-form__status'), 'success', [
          ACCOUNT_TEXTS.detailsSaved,
        ]);
      },
      ACCOUNT_TEXTS.saveFailed,
    );
  }

  if (passwordForm) {
    const value = (name: string) => fieldValue(passwordForm, name);
    const input = () => ({
      currentPassword: value('currentPassword'),
      newPassword: value('newPassword'),
    });
    handleAccountForm(
      passwordForm,
      ['currentPassword', 'newPassword'],
      () => customerPasswordErrors(input()),
      () => accountFetch(siteId, '/password', 'PUT', input()),
      () => {
        passwordForm.reset();
        showStatus(passwordForm.querySelector('.sf-form__status'), 'success', [
          ACCOUNT_TEXTS.passwordChanged,
        ]);
      },
      ACCOUNT_TEXTS.saveFailed,
    );
  }

  // ----- « Supprimer mon compte »
  if (deleteForm) {
    const password = () => fieldValue(deleteForm, 'password');
    handleAccountForm(
      deleteForm,
      ['password'],
      () =>
        password()
          ? []
          : [{ field: 'password', message: CUSTOMER_MESSAGES.passwordRequired } as const],
      () => accountFetch(siteId, '', 'DELETE', { password: password() }),
      () => {
        deleteDialog?.querySelector<HTMLElement>('[data-sf-close]')?.click();
        account = null;
        if (body) body.hidden = true;
        showStatus(notice, 'success', [ACCOUNT_TEXTS.accountDeleted], {
          href: '/',
          label: 'Retour à l’accueil',
        });
        notice?.setAttribute('tabindex', '-1');
        notice?.focus();
      },
      ACCOUNT_TEXTS.saveFailed,
    );
  }

  // ----- Logout
  root.querySelectorAll<HTMLButtonElement>('[data-sf-account-logout]').forEach((button) => {
    button.addEventListener('click', () => {
      if (preview) {
        previewNavigate(LOGIN_PATH);
        return;
      }
      void (async () => {
        await accountFetch(siteId, '/logout', 'POST').catch(() => undefined);
        window.location.assign(LOGIN_PATH);
      })();
    });
  });

  // ----- Load
  if (preview) {
    account = SAMPLE_ACCOUNT;
    orders = SAMPLE_ORDERS;
    showStatus(notice, 'info', [ACCOUNT_TEXTS.preview]);
    show();
    return;
  }
  if (!siteId) return;
  if (loading) loading.hidden = false;
  void (async () => {
    try {
      const me = await accountFetch(siteId, '/me');
      if (me.status === 401 || me.status === 403) {
        window.location.replace(toLogin);
        return;
      }
      if (!me.ok) throw new Error('me');
      const loaded = (await me.json()) as ShopCustomerAccount;
      if (loaded.mustChangePassword) {
        window.location.replace(toLogin);
        return;
      }
      account = loaded;
      const response = await accountFetch(siteId, '/orders');
      orders = response.ok ? ((await response.json()) as ShopOrder[]) : [];
      show();
    } catch {
      if (loading) loading.hidden = true;
      showStatus(notice, 'error', [ACCOUNT_TEXTS.loadFailed]);
    }
  })();
}
