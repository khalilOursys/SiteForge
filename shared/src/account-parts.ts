// The shop customer's pages (step 38, T080, decisions `shop-customer-accounts`,
// `customer-password-reset`, `customer-account-optional`), as platform parts (decision
// `site-design-files`): `{{> login-page}}` on `/connexion` (Boutique Lina's `login.html`). These
// are shells: the forms are static HTML here, and the runtime (`frontend/src/site-runtime/
// account.ts`) checks the session, sends the forms to `/api/public/sites/<id>/account/…` and
// writes the customer's data with `textContent` only. Only fixed text and escaped values here.
import {
  ACCOUNT_TEXTS,
  CUSTOMER_LIMITS,
  CUSTOMER_MESSAGES,
  SHOP_PRIVACY_PATH,
  SHOP_PRIVACY_VERSION,
} from './customer-rules.js';
import { escapeHtml } from './template.js';

const FORGOT_ID = 'sf-forgot';

const EYE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const CLOSE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const PHONE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>';
const MAIL_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>';

/** The shop's contact details, for « Mot de passe oublié ? » and the account's help blocks. */
export interface AccountHelp {
  phone: string;
  phoneHref: string;
  email: string;
  /** `/contact` when the site has that page, else ''. */
  contactHref: string;
}

/** Reads `section.help` (built by `planToTemplateView()`), defensively. */
export function accountHelp(section: Record<string, unknown> | undefined): AccountHelp {
  const help = (section?.help ?? {}) as Partial<Record<keyof AccountHelp, unknown>>;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return {
    phone: text(help.phone),
    phoneHref: text(help.phoneHref),
    email: text(help.email),
    contactHref: text(help.contactHref),
  };
}

interface FieldOptions {
  full?: boolean;
  hint?: string;
  /** A password field with the « Afficher » button (shown by the runtime). */
  password?: boolean;
  /** HTML put right of the label (« Mot de passe oublié ? »). */
  aside?: string;
}

/** One field of an account form; ids are `sf-<form>-<name>`. */
export function accountField(
  form: string,
  name: string,
  label: string,
  attrs: string,
  { full = false, hint = '', password = false, aside = '' }: FieldOptions = {},
): string {
  const id = `sf-${form}-${name}`;
  const described = hint ? ` aria-describedby="${id}-hint"` : '';
  const input = `<input class="sf-input" id="${id}" name="${name}" ${attrs}${described}>`;
  const control = password
    ? `<div class="sf-password">${input}<button class="sf-password__toggle" type="button" aria-controls="${id}" aria-pressed="false" data-sf-reveal hidden>${EYE_ICON}<span class="sf-visually-hidden">Afficher le mot de passe</span></button></div>`
    : input;
  const labelHtml = aside
    ? `<div class="sf-field__labelrow"><label for="${id}">${label}</label>${aside}</div>`
    : `<label for="${id}">${label}</label>`;
  const help = hint ? `<p class="sf-field__hint" id="${id}-hint">${hint}</p>` : '';
  return `<div class="sf-field${full ? ' sf-field--full' : ''}">${labelHtml}${control}${help}</div>`;
}

const L = CUSTOMER_LIMITS;
const PASSWORD_HINT = `Au moins ${L.passwordMin} caractères.`;

/** The forced password change after the owner's temporary password (`mustChangePassword`). */
function passwordChangeHtml(): string {
  return `<section class="sf-card sf-auth__card sf-auth__change" data-sf-password-change tabindex="-1" aria-labelledby="sf-change-title" hidden>
    <div class="sf-auth__head">
      <h2 class="sf-auth__title" id="sf-change-title">Choisissez un nouveau mot de passe</h2>
      <p class="sf-auth__intro">${CUSTOMER_MESSAGES.passwordChangeRequired}</p>
    </div>
    <form class="sf-auth__form" data-sf-change-form novalidate>
      ${accountField('change', 'currentPassword', 'Mot de passe temporaire', `type="password" autocomplete="current-password" required maxlength="${L.passwordMax}"`, { password: true, hint: 'Celui que la boutique vous a donné.' })}
      ${accountField('change', 'newPassword', 'Nouveau mot de passe', `type="password" autocomplete="new-password" required minlength="${L.passwordMin}" maxlength="${L.passwordMax}"`, { password: true, hint: PASSWORD_HINT })}
      <button class="sf-btn sf-btn--solid sf-auth__submit" type="submit">Enregistrer et continuer</button>
      <div class="sf-form__status" role="status" aria-live="polite"></div>
    </form>
    <p class="sf-auth__switch"><button class="sf-textlink" type="button" data-sf-logout>Se déconnecter</button></p>
  </section>`;
}

/** « Mot de passe oublié ? »: the shop's contact details (decision `customer-password-reset`). */
function forgotDialogHtml(help: AccountHelp): string {
  const ways = [
    help.phone && help.phoneHref
      ? `<li><a class="sf-auth__way" href="tel:${escapeHtml(help.phoneHref)}">${PHONE_ICON}<span>${escapeHtml(help.phone)}</span></a></li>`
      : '',
    help.email
      ? `<li><a class="sf-auth__way" href="mailto:${escapeHtml(help.email)}">${MAIL_ICON}<span>${escapeHtml(help.email)}</span></a></li>`
      : '',
  ].join('');
  const page = help.contactHref
    ? `<a class="sf-btn sf-btn--outline" href="${escapeHtml(help.contactHref)}">Page contact</a>`
    : '';
  return `<div class="sf-menu sf-menu--search sf-menu--dialog" id="${FORGOT_ID}" data-sf="menu" data-sf-any-width hidden>
  <div class="sf-menu__panel" role="dialog" aria-modal="true" aria-labelledby="sf-forgot-title" aria-describedby="sf-forgot-text">
    <div class="sf-menu__head">
      <p class="sf-menu__title" id="sf-forgot-title">Mot de passe oublié ?</p>
      <button class="sf-icon-btn" type="button" data-sf-close>
        ${CLOSE_ICON}
        <span class="sf-visually-hidden">Fermer</span>
      </button>
    </div>
    <div class="sf-dialog__body">
      <p id="sf-forgot-text">${CUSTOMER_MESSAGES.forgotPassword}</p>
      ${ways ? `<ul class="sf-auth__ways">${ways}</ul>` : ''}
      <div class="sf-dialog__actions">${page}<button class="sf-btn sf-btn--solid" type="button" data-sf-close>J’ai compris</button></div>
    </div>
  </div>
</div>`;
}

/**
 * `/connexion` (`data-sf="login-page"`), Boutique Lina's `login.html` with its two cards side by
 * side (stacked on phones, decision `shop-customer-accounts`): « Connexion » and « Créer un
 * compte » (privacy consent linked to the legal page, version `SHOP_PRIVACY_VERSION`), the forced
 * password change after a temporary password, and the « Mot de passe oublié ? » window. The runtime
 * sends a logged-in customer on to `?retour=` (a path of the site) or « Mon compte ».
 */
export function loginPageHtml(
  siteId: string,
  section: Record<string, unknown> | undefined,
): string {
  const help = accountHelp(section);
  const shopName = typeof section?.shopName === 'string' ? section.shopName : '';
  const forgot = `<button class="sf-textlink sf-auth__forgot" type="button" data-sf-open="${FORGOT_ID}">Mot de passe oublié ?</button>`;
  const login = [
    accountField(
      'login',
      'email',
      'Adresse e-mail',
      `type="email" autocomplete="username" required maxlength="${L.emailMax}"`,
    ),
    accountField(
      'login',
      'password',
      'Mot de passe',
      `type="password" autocomplete="current-password" required maxlength="${L.passwordMax}"`,
      { password: true, aside: forgot },
    ),
  ].join('\n      ');
  const signup = [
    `<div class="sf-auth__pair">`,
    accountField(
      'signup',
      'firstName',
      'Prénom',
      `type="text" autocomplete="given-name" required maxlength="${L.nameMax}"`,
    ),
    accountField(
      'signup',
      'lastName',
      'Nom',
      `type="text" autocomplete="family-name" required maxlength="${L.nameMax}"`,
    ),
    `</div>`,
    accountField(
      'signup',
      'email',
      'Adresse e-mail',
      `type="email" autocomplete="email" required maxlength="${L.emailMax}"`,
    ),
    accountField(
      'signup',
      'phone',
      'Téléphone',
      `type="tel" autocomplete="tel" required maxlength="${L.phoneMax}"`,
      { hint: 'Un numéro français, pour convenir de la livraison ou du retrait.' },
    ),
    accountField(
      'signup',
      'password',
      'Mot de passe',
      `type="password" autocomplete="new-password" required minlength="${L.passwordMin}" maxlength="${L.passwordMax}"`,
      { password: true, hint: PASSWORD_HINT },
    ),
  ].join('\n      ');
  return `<div class="sf-auth" data-sf="login-page" data-site="${escapeHtml(siteId)}">
  <noscript><p class="sf-alert sf-alert--info">${ACCOUNT_TEXTS.noScript}</p></noscript>
  <div class="sf-auth__notice" data-sf-auth-notice role="status" aria-live="polite"></div>
  <div class="sf-auth__grid" data-sf-auth-forms>
  <section class="sf-card sf-auth__card" id="sf-login" tabindex="-1" aria-labelledby="sf-login-title">
    <div class="sf-auth__head">
      ${shopName ? `<p class="sf-eyebrow">${escapeHtml(shopName)}</p>` : ''}
      <h1 class="sf-auth__title" id="sf-login-title">Connexion</h1>
      <p class="sf-auth__intro">Accédez à votre espace pour suivre vos commandes et gérer votre adresse de livraison.</p>
    </div>
    <form class="sf-auth__form" data-sf-login-form novalidate>
      ${login}
      <button class="sf-btn sf-btn--solid sf-auth__submit" type="submit">Se connecter</button>
      <div class="sf-form__status" role="status" aria-live="polite"></div>
    </form>
    <p class="sf-auth__switch">Nouveau client ? <a href="#sf-signup" data-sf-focus>Créez un compte</a></p>
  </section>
  <section class="sf-card sf-auth__card" id="sf-signup" tabindex="-1" aria-labelledby="sf-signup-title">
    <div class="sf-auth__head">
      <p class="sf-eyebrow">Nouveau client</p>
      <h2 class="sf-auth__title" id="sf-signup-title">Créer un compte</h2>
      <p class="sf-auth__intro">En une minute, pour commander plus vite et retrouver vos commandes. Commander sans compte reste possible.</p>
    </div>
    <form class="sf-auth__form" data-sf-signup-form novalidate>
      ${signup}
      <div class="sf-field">
        <label class="sf-check sf-check--top" for="sf-signup-acceptPrivacy"><input id="sf-signup-acceptPrivacy" name="acceptPrivacy" type="checkbox" required> <span>J’accepte la <a href="${SHOP_PRIVACY_PATH}" target="_blank" rel="noopener">politique de confidentialité<span class="sf-visually-hidden"> (nouvel onglet)</span></a> de la boutique et le traitement de mes données pour gérer mon compte et mes commandes.</span></label>
      </div>
      <input type="hidden" name="privacyVersion" value="${SHOP_PRIVACY_VERSION}">
      <button class="sf-btn sf-btn--solid sf-auth__submit" type="submit">Créer mon compte</button>
      <div class="sf-form__status" role="status" aria-live="polite"></div>
    </form>
    <p class="sf-auth__switch">Déjà client ? <a href="#sf-login" data-sf-focus>Connectez-vous</a></p>
  </section>
  </div>
  ${passwordChangeHtml()}
</div>
${forgotDialogHtml(help)}`;
}
