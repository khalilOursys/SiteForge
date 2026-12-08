// The shop customer's pages in the platform script (step 38, T080, decisions
// `shop-customer-accounts`, `customer-password-reset`): the HTML is a shell from
// `shared/src/account-parts.ts`; this file checks the session, sends the forms to
// `/api/public/sites/<id>/account/…` (cookie `sf_customer`, same origin) and writes the customer's
// data with `textContent` only. In the Step 6 preview nothing is sent.
import type { ShopCustomerAccount } from '@siteforge/shared';
import {
  ACCOUNT_TEXTS,
  customerLoginErrors,
  customerPasswordErrors,
  customerSignupErrors,
  RETURN_PARAM,
  safeReturnPath,
  type CustomerField,
  type CustomerFieldError,
} from '@siteforge/shared/customer-rules';
import { apiErrorMessage, fieldValue, isPreview, markInvalid, showStatus } from './common';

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
  if (preview || !siteId) return;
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
