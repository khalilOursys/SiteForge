// The shop customer's pages (step 38, T080, decisions `shop-customer-accounts`,
// `customer-password-reset`, `customer-account-optional`), as platform parts (decision
// `site-design-files`): `{{> login-page}}` on `/connexion` (Boutique Lina's `login.html`) and
// `{{> account-page}}` on `/compte` (`account.html`). These
// are shells: the forms are static HTML here, and the runtime (`frontend/src/site-runtime/
// account.ts`) checks the session, sends the forms to `/api/public/sites/<id>/account/…` and
// writes the customer's data with `textContent` only. Only fixed text and escaped values here.
import {
  ACCOUNT_ORDERS_PATH,
  ACCOUNT_PATH,
  ACCOUNT_TABS,
  ACCOUNT_TEXTS,
  CUSTOMER_LIMITS,
  CUSTOMER_MESSAGES,
  LOGIN_PATH,
  RETURN_PARAM,
  SHOP_PRIVACY_PATH,
  SHOP_PRIVACY_VERSION,
  type AccountTab,
} from './customer-rules.js';
import { CHECKOUT_PATH, SHOP_PATH } from './shop-view.js';
import { escapeHtml } from './template.js';

const FORGOT_ID = 'sf-forgot';

const EYE_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const CLOSE_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const PHONE_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>';
const MAIL_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>';

const USER_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';

/**
 * The Pack 2 header's account link (Boutique Lina's « Mon compte client »), to `/compte`. The
 * page is the same for everyone (no session read server-side): the runtime shows « Mon compte »
 * to a logged-in customer and sends a visitor on to `/connexion?retour=/compte`.
 */
export function accountLinkHtml(): string {
  return `<a class="sf-icon-btn sf-header__account" href="${ACCOUNT_PATH}">
  ${USER_ICON}
  <span class="sf-visually-hidden">Mon compte</span>
</a>`;
}

/** The order page's login link: `/connexion?retour=/commande`. */
export const CHECKOUT_LOGIN_HREF = `${LOGIN_PATH}?${RETURN_PARAM}=${encodeURIComponent(CHECKOUT_PATH)}`;

/**
 * The account box at the top of `/commande` (decision `customer-account-optional`): « Déjà
 * client ? Se connecter » for a visitor (the guest form stays), swapped by the runtime for « Vous
 * commandez avec votre compte » when a customer is logged in (the form is then pre-filled).
 */
export function checkoutAccountHtml(): string {
  return `<div class="sf-checkout-account" data-sf-checkout-account>
      ${USER_ICON}
      <p data-sf-checkout-guest>Déjà client ? <a class="sf-textlink" href="${CHECKOUT_LOGIN_HREF}">Se connecter</a> pour retrouver vos coordonnées et suivre la commande dans « Mes commandes ». Vous pouvez aussi commander sans compte.</p>
      <p data-sf-checkout-member hidden>Vous commandez avec votre compte <strong data-sf-checkout-name></strong> : vos coordonnées sont remplies, la commande apparaîtra dans <a class="sf-textlink" href="${ACCOUNT_ORDERS_PATH}">« Mes commandes »</a>.</p>
    </div>`;
}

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

/**
 * The new password from the e-mailed link (`/connexion#reinitialiser=<token>`, step 28): shown by
 * the runtime in place of the two cards.
 */
function passwordResetHtml(): string {
  return `<section class="sf-card sf-auth__card sf-auth__change" data-sf-password-reset tabindex="-1" aria-labelledby="sf-reset-title" hidden>
    <div class="sf-auth__head">
      <h1 class="sf-auth__title" id="sf-reset-title">Nouveau mot de passe</h1>
      <p class="sf-auth__intro">Choisissez le mot de passe de votre compte. Vous vous connecterez ensuite avec lui.</p>
    </div>
    <form class="sf-auth__form" data-sf-reset-form novalidate>
      ${accountField('reset', 'newPassword', 'Nouveau mot de passe', `type="password" autocomplete="new-password" required minlength="${L.passwordMin}" maxlength="${L.passwordMax}"`, { password: true, hint: PASSWORD_HINT })}
      <button class="sf-btn sf-btn--solid sf-auth__submit" type="submit">Enregistrer le mot de passe</button>
      <div class="sf-form__status" role="status" aria-live="polite"></div>
    </form>
    <p class="sf-auth__switch"><button class="sf-textlink" type="button" data-sf-reset-cancel>Retour à la connexion</button></p>
  </section>`;
}

/**
 * « Mot de passe oublié ? » (decision `customer-password-reset`): since step 28 a link by e-mail;
 * the shop's contact details stay for the owner's temporary password.
 */
function forgotDialogHtml(help: AccountHelp): string {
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
      <form class="sf-auth__form" data-sf-forgot-form novalidate>
        ${accountField('forgot', 'email', 'Adresse e-mail', `type="email" autocomplete="email" required maxlength="${L.emailMax}"`)}
        <button class="sf-btn sf-btn--solid sf-auth__submit" type="submit">Recevoir le lien</button>
        <div class="sf-form__status" role="status" aria-live="polite"></div>
      </form>
      <p>${CUSTOMER_MESSAGES.forgotPasswordFallback}</p>
      ${contactWaysHtml(help)}
      <div class="sf-dialog__actions">${page}<button class="sf-btn sf-btn--outline" type="button" data-sf-close>Fermer</button></div>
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
  ${passwordResetHtml()}
</div>
${forgotDialogHtml(help)}`;
}

const TAB_ICONS: Record<AccountTab, string> = {
  'tableau-de-bord':
    '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
  commandes:
    '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/></svg>',
  adresse:
    '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  details:
    '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
};
const LOGOUT_ICON =
  '<svg class="sf-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>';

const DELETE_ID = 'sf-account-delete';

/** The shop's phone and e-mail as links (`.sf-auth__ways`), '' when it has neither. */
function contactWaysHtml(help: AccountHelp): string {
  const ways = [
    help.phone && help.phoneHref
      ? `<li><a class="sf-auth__way" href="tel:${escapeHtml(help.phoneHref)}">${PHONE_ICON}<span>${escapeHtml(help.phone)}</span></a></li>`
      : '',
    help.email
      ? `<li><a class="sf-auth__way" href="mailto:${escapeHtml(help.email)}">${MAIL_ICON}<span>${escapeHtml(help.email)}</span></a></li>`
      : '',
  ].join('');
  return ways ? `<ul class="sf-auth__ways">${ways}</ul>` : '';
}

function tabPanel(tab: AccountTab, title: string, lead: string, body: string, hideTitle = false) {
  return `<section class="sf-acct__panel" id="sf-panel-${tab}" role="tabpanel" aria-labelledby="sf-tab-${tab}" tabindex="-1" data-sf-panel="${tab}"${tab === 'tableau-de-bord' ? '' : ' hidden'}>
      <h2 class="${hideTitle ? 'sf-visually-hidden' : 'sf-acct__heading'}">${title}</h2>
      ${lead ? `<p class="sf-acct__lead">${lead}</p>` : ''}
      ${body}
    </section>`;
}

/** « Tableau de bord »: three figures from our data, how-to and the help blocks. */
function dashboardHtml(help: AccountHelp, shopName: string): string {
  const stat = (label: string, value: string, hint: string) =>
    `<div class="sf-acct__stat"><p class="sf-acct__statlabel">${label}</p><p class="sf-acct__statvalue" ${value}>—</p><p class="sf-acct__stathint" ${hint}></p></div>`;
  const tabLink = (tab: AccountTab, text: string) =>
    `<a href="#${tab}" data-sf-tab-link="${tab}">${text}</a>`;
  const contact = help.contactHref
    ? `<a class="sf-btn sf-btn--outline sf-btn--sm" href="${escapeHtml(help.contactHref)}">Contacter la boutique</a>`
    : '';
  const who = shopName ? escapeHtml(shopName) : 'la boutique';
  return `<div class="sf-acct__stats">
        ${stat('Commandes', 'data-sf-account-field="orderCount"', 'data-sf-account-field="orderHint"')}
        ${stat('Dernière commande', 'data-sf-account-field="lastOrder"', 'data-sf-account-field="lastOrderHint"')}
        ${stat('Adresse de livraison', 'data-sf-account-field="addressCity"', 'data-sf-account-field="addressHint"')}
      </div>
      <div class="sf-acct__box">
        <h3 class="sf-acct__boxtitle">Gérer votre compte</h3>
        <p class="sf-acct__text">Depuis votre espace client, retrouvez vos ${tabLink('commandes', 'commandes')}, enregistrez votre ${tabLink('adresse', 'adresse de livraison')} pour commander plus vite, et modifiez vos ${tabLink('details', 'coordonnées et votre mot de passe')}.</p>
      </div>
      <div class="sf-acct__help">
        <div class="sf-acct__box">
          <h3 class="sf-acct__boxtitle">Une question sur une commande ?</h3>
          <p class="sf-acct__text">Contactez directement ${who}, en rappelant la référence de la commande.</p>
          ${contactWaysHtml(help)}
          ${contact}
        </div>
        <div class="sf-acct__box">
          <h3 class="sf-acct__boxtitle">Envie de continuer vos achats ?</h3>
          <p class="sf-acct__text">Connecté, votre formulaire de commande est déjà rempli avec vos coordonnées et votre adresse.</p>
          <a class="sf-btn sf-btn--outline sf-btn--sm" href="${SHOP_PATH}">Découvrir la boutique</a>
        </div>
      </div>`;
}

/** « Mes commandes »: the list (a table, cards on phones) and one order's detail. */
function ordersHtml(): string {
  return `<div data-sf-orders-list>
        <div class="sf-acct__empty" data-sf-orders-empty hidden>
          <p>${ACCOUNT_TEXTS.noOrders}</p>
          <a class="sf-btn sf-btn--solid sf-btn--sm" href="${SHOP_PATH}">Découvrir la boutique</a>
        </div>
        <table class="sf-acct__table" data-sf-orders-table hidden>
          <caption class="sf-visually-hidden">Vos commandes, de la plus récente à la plus ancienne</caption>
          <thead><tr><th scope="col">Commande</th><th scope="col">Date</th><th scope="col">Statut</th><th scope="col">Total</th><th scope="col"><span class="sf-visually-hidden">Détail</span></th></tr></thead>
          <tbody data-sf-orders-rows></tbody>
        </table>
        <template data-sf-order-row><tr><th scope="row" data-label="Commande" data-sf-o="reference"></th><td data-label="Date" data-sf-o="date"></td><td data-label="Statut"><span class="sf-badge sf-badge--new" data-sf-o="status"></span></td><td data-label="Total"><span><span data-sf-o="total"></span> <span class="sf-acct__muted" data-sf-o="count"></span></span></td><td class="sf-acct__action"><button class="sf-btn sf-btn--outline sf-btn--sm" type="button" data-sf-o="open">Détail<span class="sf-visually-hidden" data-sf-o="openLabel"></span></button></td></tr></template>
      </div>
      <div class="sf-acct__order" data-sf-order-detail tabindex="-1" hidden>
        <button class="sf-textlink" type="button" data-sf-order-back>← Retour à mes commandes</button>
        <h3 class="sf-acct__boxtitle">Commande <span data-sf-d="reference"></span></h3>
        <dl class="sf-acct__facts">
          <div><dt>Date</dt><dd data-sf-d="date"></dd></div>
          <div><dt>Statut</dt><dd data-sf-d="status"></dd></div>
          <div><dt>Total</dt><dd data-sf-d="total"></dd></div>
        </dl>
        <table class="sf-acct__table sf-acct__table--items">
          <caption class="sf-visually-hidden">Articles de la commande</caption>
          <thead><tr><th scope="col">Article</th><th scope="col">Prix unitaire</th><th scope="col">Quantité</th><th scope="col">Total</th></tr></thead>
          <tbody data-sf-d="items"></tbody>
        </table>
        <template data-sf-item-row><tr><th scope="row" data-label="Article" data-sf-i="name"></th><td data-label="Prix unitaire" data-sf-i="unitPrice"></td><td data-label="Quantité" data-sf-i="quantity"></td><td data-label="Total" data-sf-i="lineTotal"></td></tr></template>
        <div class="sf-acct__box">
          <h4 class="sf-acct__boxtitle">Livraison ou retrait</h4>
          <address class="sf-acct__address" data-sf-d="delivery"></address>
          <p class="sf-acct__text" data-sf-d="notes" hidden></p>
          <p class="sf-acct__text sf-acct__muted">La boutique vous recontacte pour convenir de la livraison ou du retrait, et du règlement.</p>
        </div>
      </div>`;
}

/** « Adresses de livraison »: the saved address and its form. */
function addressHtml(): string {
  const field = (name: string, label: string, attrs: string, full = false) =>
    accountField('address', name, label, attrs, { full });
  return `<div class="sf-acct__box">
        <div class="sf-acct__boxhead">
          <h3 class="sf-acct__boxtitle">Adresse de livraison</h3>
          <button class="sf-textlink" type="button" data-sf-address-edit aria-expanded="false" aria-controls="sf-address-form">Modifier</button>
        </div>
        <address class="sf-acct__address" data-sf-address-view hidden></address>
        <p class="sf-acct__text sf-acct__muted" data-sf-address-none>${ACCOUNT_TEXTS.noAddress}</p>
        <div class="sf-form__status" data-sf-address-status role="status" aria-live="polite"></div>
      </div>
      <form class="sf-acct__box sf-auth__form" id="sf-address-form" data-sf-address-form novalidate hidden>
        <h3 class="sf-acct__boxtitle">Votre adresse</h3>
        ${field('address', 'Adresse (numéro, rue, bâtiment, appartement)', `type="text" autocomplete="street-address" required maxlength="${L.addressMax}"`, true)}
        <div class="sf-auth__pair">
          ${field('postalCode', 'Code postal', `type="text" inputmode="numeric" autocomplete="postal-code" required maxlength="${L.postalCodeMax}"`)}
          ${field('city', 'Ville', `type="text" autocomplete="address-level2" required maxlength="${L.cityMax}"`)}
        </div>
        <div class="sf-acct__buttons">
          <button class="sf-btn sf-btn--solid" type="submit">Enregistrer l’adresse</button>
          <button class="sf-btn sf-btn--outline" type="button" data-sf-address-cancel>Annuler</button>
        </div>
        <div class="sf-form__status" role="status" aria-live="polite"></div>
      </form>`;
}

/** « Détails du compte »: details, password change and « Supprimer mon compte ». */
function detailsHtml(): string {
  return `<form class="sf-acct__box sf-auth__form" data-sf-details-form novalidate>
        <h3 class="sf-acct__boxtitle">Vos coordonnées</h3>
        <div class="sf-auth__pair">
          ${accountField('details', 'firstName', 'Prénom', `type="text" autocomplete="given-name" required maxlength="${L.nameMax}"`)}
          ${accountField('details', 'lastName', 'Nom', `type="text" autocomplete="family-name" required maxlength="${L.nameMax}"`)}
        </div>
        ${accountField('details', 'email', 'Adresse e-mail', `type="email" autocomplete="email" required maxlength="${L.emailMax}"`)}
        ${accountField('details', 'phone', 'Téléphone', `type="tel" autocomplete="tel" required maxlength="${L.phoneMax}"`)}
        ${accountField('details', 'currentPassword', 'Mot de passe actuel', `type="password" autocomplete="current-password" maxlength="${L.passwordMax}"`, { password: true, hint: 'Seulement pour changer d’adresse e-mail.' })}
        <button class="sf-btn sf-btn--solid sf-acct__submit" type="submit">Enregistrer les modifications</button>
        <div class="sf-form__status" role="status" aria-live="polite"></div>
      </form>
      <form class="sf-acct__box sf-auth__form" data-sf-password-form novalidate>
        <h3 class="sf-acct__boxtitle">Changer de mot de passe</h3>
        ${accountField('pwd', 'currentPassword', 'Mot de passe actuel', `type="password" autocomplete="current-password" required maxlength="${L.passwordMax}"`, { password: true })}
        ${accountField('pwd', 'newPassword', 'Nouveau mot de passe', `type="password" autocomplete="new-password" required minlength="${L.passwordMin}" maxlength="${L.passwordMax}"`, { password: true, hint: PASSWORD_HINT })}
        <button class="sf-btn sf-btn--solid sf-acct__submit" type="submit">Changer le mot de passe</button>
        <div class="sf-form__status" role="status" aria-live="polite"></div>
      </form>
      <div class="sf-acct__box sf-acct__danger">
        <h3 class="sf-acct__boxtitle">Supprimer mon compte</h3>
        <p class="sf-acct__text">Votre compte, vos coordonnées et votre adresse enregistrée sont effacés. Vos commandes restent chez la boutique, sans lien avec un compte.</p>
        <button class="sf-btn sf-btn--outline sf-acct__delete" type="button" data-sf-open="${DELETE_ID}">Supprimer mon compte</button>
      </div>`;
}

/** The confirmation window of « Supprimer mon compte » (the password asked again). */
function deleteDialogHtml(): string {
  return `<div class="sf-menu sf-menu--search sf-menu--dialog" id="${DELETE_ID}" data-sf="menu" data-sf-any-width hidden>
  <div class="sf-menu__panel" role="dialog" aria-modal="true" aria-labelledby="sf-delete-title" aria-describedby="sf-delete-text">
    <div class="sf-menu__head">
      <p class="sf-menu__title" id="sf-delete-title">Supprimer mon compte ?</p>
      <button class="sf-icon-btn" type="button" data-sf-close>
        ${CLOSE_ICON}
        <span class="sf-visually-hidden">Fermer</span>
      </button>
    </div>
    <form class="sf-dialog__body sf-auth__form" data-sf-delete-form novalidate>
      <p id="sf-delete-text">C’est définitif : votre compte et votre adresse enregistrée sont effacés. Saisissez votre mot de passe pour confirmer.</p>
      ${accountField('delete', 'password', 'Mot de passe', `type="password" autocomplete="current-password" required maxlength="${L.passwordMax}"`, { password: true })}
      <div class="sf-form__status" role="status" aria-live="polite"></div>
      <div class="sf-dialog__actions"><button class="sf-btn sf-btn--outline" type="button" data-sf-close>Annuler</button><button class="sf-btn sf-btn--solid sf-acct__confirm" type="submit">Supprimer définitivement</button></div>
    </form>
  </div>
</div>`;
}

/**
 * `/compte` (`data-sf="account-page"`), Boutique Lina's `account.html` (decision
 * `shop-customer-accounts`): the greeting with « Déconnexion », a side menu of four tabs
 * (`role="tablist"`, `/compte#commandes`…; a grid of buttons on phones) and their panels:
 * « Tableau de bord » (orders, last order, saved address, help), « Mes commandes » (a table,
 * cards on phones, with a detail), « Adresses de livraison » and « Détails du compte » (details,
 * password, « Supprimer mon compte »). France only: no « Gouvernorat », « +216 », cash-on-delivery
 * card or « Client vérifié » badge. Hidden until the runtime has loaded the account.
 */
export function accountPageHtml(
  siteId: string,
  section: Record<string, unknown> | undefined,
): string {
  const help = accountHelp(section);
  const shopName = typeof section?.shopName === 'string' ? section.shopName : '';
  const tabs = ACCOUNT_TABS.map(
    (tab, i) =>
      `<button class="sf-acct__tab" type="button" role="tab" id="sf-tab-${tab.id}" aria-controls="sf-panel-${tab.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-sf-tab="${tab.id}">${TAB_ICONS[tab.id]}<span class="sf-acct__tablabel">${tab.label}</span>${tab.id === 'commandes' ? '<span class="sf-acct__count" data-sf-account-field="orderCount">0</span>' : ''}</button>`,
  ).join('\n          ');
  const welcome = shopName
    ? `Bienvenue dans votre espace client ${escapeHtml(shopName)}.`
    : 'Bienvenue dans votre espace client.';
  return `<div class="sf-acct" data-sf="account-page" data-site="${escapeHtml(siteId)}">
  <noscript><p class="sf-alert sf-alert--info">${ACCOUNT_TEXTS.noScript}</p></noscript>
  <p class="sf-acct__loading" data-sf-account-loading hidden>${ACCOUNT_TEXTS.loading}</p>
  <div class="sf-auth__notice" data-sf-account-notice role="status" aria-live="polite"></div>
  <div class="sf-acct__main" data-sf-account-body hidden>
    <div class="sf-acct__hello">
      <div>
        <p class="sf-eyebrow">Espace client</p>
        <h1 class="sf-acct__title">Bonjour, <span data-sf-account-field="firstName"></span></h1>
        <p class="sf-acct__intro">${welcome} Suivez vos commandes et gérez vos coordonnées.</p>
      </div>
      <button class="sf-btn sf-btn--outline sf-btn--sm sf-acct__logout" type="button" data-sf-account-logout>${LOGOUT_ICON}<span>Déconnexion</span></button>
    </div>
    <div class="sf-acct__grid">
      <div class="sf-acct__side">
        <div class="sf-acct__tabs" role="tablist" aria-label="Mon compte">
          ${tabs}
        </div>
        <button class="sf-acct__tab sf-acct__tab--out" type="button" data-sf-account-logout>${LOGOUT_ICON}<span class="sf-acct__tablabel">Déconnexion</span></button>
      </div>
      <div class="sf-acct__panels">
    ${tabPanel('tableau-de-bord', 'Tableau de bord', '', dashboardHtml(help, shopName), true)}
    ${tabPanel('commandes', 'Historique de vos commandes', 'Les commandes passées en étant connecté à ce compte. Une commande passée sans compte n’apparaît pas ici.', ordersHtml())}
    ${tabPanel('adresse', 'Adresses de livraison', 'Votre adresse remplit le formulaire de commande quand vous êtes connecté.', addressHtml())}
    ${tabPanel('details', 'Détails du compte', 'Modifiez vos coordonnées et votre mot de passe.', detailsHtml())}
      </div>
    </div>
  </div>
</div>
${deleteDialogHtml()}`;
}
