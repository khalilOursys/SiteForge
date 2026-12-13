// The stub designs' CSS for the platform parts (step 37, T071, part H): the contact form, the
// Pack 2 header icons, search window, mini-cart, quick view and quick add, filters and sort,
// purchase form, cart, order form and confirmation, login and account pages, all written by
// `shared/src/site-parts.ts` and `account-parts.ts` with their own `sf-` classes. Under a custom
// design nothing styles them but the design (decision `design-full`), so each stub design appends
// this sheet to its own and sets its variables in `:root`:
//   --sf-surface, --sf-surface-alt, --sf-ink, --sf-ink-muted, --sf-line (colours),
//   --dz-card (a box's background), --dz-field (a field's background), --dz-radius (boxes),
//   --dz-btn-radius (buttons), --dz-border (a box's border width), --dz-btn-case (text-transform),
//   and optionally (step 43 part B, soft defaults otherwise) --dz-shadow (boxes), --dz-shadow-sm
//   (a button's hover), --dz-shadow-lg (windows), --dz-window-radius (windows).
// Gemini's designs write their own (part I); the stub shares one so its three looks stay readable
// on every page, and they still differ by these variables and their own rules after this sheet.

/**
 * The sheet in sections, one per group of platform parts: the Gemini calls of part I each get the
 * sections of their blocks as an example of the platform's `sf-` classes (`design-calls.ts`).
 */
export const STUB_PARTS_SECTIONS = {
  /** Buttons, icon buttons, the cart count, links, eyebrow, picture placeholder, form fields (the contact form), alerts and tags. */
  common: `
.sf-btn,.sf-quickadd__btn,.sf-quickview-btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-height:44px;min-width:44px;padding:.625rem 1.25rem;font-family:inherit;font-size:inherit;font-weight:600;line-height:1.2;text-align:center;text-decoration:none;text-transform:var(--dz-btn-case);border:2px solid transparent;border-radius:var(--dz-btn-radius);cursor:pointer;transition:transform .2s ease,box-shadow .2s ease,background-color .2s ease,border-color .2s ease;}
.sf-btn:focus-visible,.sf-quickadd__btn:focus-visible,.sf-quickview-btn:focus-visible,.sf-icon-btn:focus-visible{outline:2px solid currentColor;outline-offset:3px;}
.sf-btn--solid,.sf-quickadd__btn{color:var(--sf-on-primary);background:var(--sf-primary);border-color:var(--sf-primary);}
.sf-btn--solid:hover,.sf-quickadd__btn:hover{transform:translateY(-1px);box-shadow:var(--dz-shadow-sm,0 6px 16px -6px color-mix(in srgb,var(--sf-primary) 60%,transparent));}
.sf-btn--outline,.sf-quickview-btn{color:var(--sf-ink);background:transparent;border-color:var(--sf-ink);}
.sf-btn--outline:hover,.sf-quickview-btn:hover{background:var(--sf-surface-alt);}
.sf-btn:active,.sf-quickadd__btn:active{transform:none;}
.sf-btn--sm{padding:.5rem .875rem;}
.sf-btn[disabled],.sf-btn[aria-disabled=true]{opacity:.65;cursor:not-allowed;}
.sf-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;min-width:44px;padding:0;color:inherit;background:none;border:0;border-radius:var(--dz-btn-radius);cursor:pointer;position:relative;text-decoration:none;}
.sf-icon-btn svg{width:1.375rem;height:1.375rem;}
.sf-cart__count{position:absolute;top:2px;right:0;min-width:1.25rem;height:1.25rem;padding:0 .25rem;font-size:.75rem;font-weight:700;line-height:1.25rem;text-align:center;color:var(--sf-on-primary);background:var(--sf-primary);border-radius:999px;}
.sf-textlink{color:inherit;text-decoration:underline;text-underline-offset:3px;}
.sf-eyebrow{font-size:.875rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--sf-ink-muted);}
.sf-ph{display:block;width:100%;height:auto;max-height:24rem;color:var(--sf-ink-muted);background:var(--sf-surface-alt);}
.sf-ph__bg{fill:var(--sf-surface-alt);}
.sf-ph__p,.sf-ph__a{fill:currentColor;fill-opacity:.3;}
.sf-ph__ps,.sf-ph__as{fill:none;stroke:currentColor;}
.sf-icon{width:1.75rem;height:1.75rem;}
.sf-input,.sf-sort__select,.sf-qty__input{display:block;width:100%;min-height:44px;padding:.625rem .75rem;font-family:inherit;font-size:inherit;color:var(--sf-ink);background:var(--dz-field);border:1px solid var(--sf-ink-muted);border-radius:var(--dz-radius);}
textarea.sf-input{min-height:8rem;resize:vertical;}
.sf-input,.sf-sort__select{transition:border-color .15s ease,box-shadow .15s ease;}
.sf-input:hover,.sf-sort__select:hover{border-color:var(--sf-ink);}
.sf-input:focus-visible,.sf-sort__select:focus-visible,.sf-qty__input:focus-visible{outline:2px solid var(--sf-ink);outline-offset:2px;box-shadow:0 0 0 5px color-mix(in srgb,var(--sf-ink) 12%,transparent);}
[aria-invalid=true]{border-color:#b3261e;box-shadow:0 0 0 1px #b3261e;}
.sf-field{display:flex;flex-direction:column;gap:.375rem;min-width:0;}
.sf-field label,.sf-field__labelrow{font-weight:600;}
.sf-field__labelrow{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem;}
.sf-field__hint,.sf-form__note,.sf-summary__fine,.sf-summary__hint{font-size:.875rem;color:var(--sf-ink-muted);}
.sf-summary__hint{display:block;font-weight:400;}
.sf-form__grid{display:grid;gap:1rem;}
@media (min-width:768px){.sf-form__grid{grid-template-columns:1fr 1fr;}.sf-field--full{grid-column:1/-1;}}
.sf-form{display:grid;gap:1rem;margin-top:1.5rem;padding:clamp(1.25rem,3vw,2rem);background:var(--dz-card);border:var(--dz-border) solid var(--sf-line);border-radius:var(--dz-radius);box-shadow:var(--dz-shadow,0 1px 2px rgb(0 0 0/.04),0 8px 24px -12px rgb(0 0 0/.14));}
.sf-form__title{margin:0;}
.sf-form__foot{display:flex;flex-wrap:wrap;align-items:center;gap:1rem;}
.sf-form__honeypot{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden;}
.sf-form__status:empty{display:none;}
.sf-form__status{margin-top:.75rem;}
.sf-check{display:flex;align-items:flex-start;gap:.625rem;min-height:44px;padding:.625rem 0;cursor:pointer;}
.sf-check input{flex:none;width:1.25rem;height:1.25rem;margin:.125rem 0 0;accent-color:var(--sf-primary);}
.sf-alert,.sf-notice,.sf-buy__note,.sf-checkout-account,.sf-auth__notice{display:flex;align-items:flex-start;gap:.75rem;padding:.875rem 1rem;color:var(--sf-ink);background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
.sf-alert p,.sf-notice p,.sf-buy__note p,.sf-checkout-account p{margin:0;}
.sf-alert--error{border-color:#b3261e;}
.sf-alert--error::before{content:"!";flex:none;width:1.5rem;height:1.5rem;font-weight:700;line-height:1.5rem;text-align:center;color:#fff;background:#b3261e;border-radius:50%;}
.sf-notice svg,.sf-buy__note svg,.sf-checkout-account svg{flex:none;}
.sf-toast .sf-alert{margin:0;box-shadow:0 8px 24px rgba(0,0,0,.25);}
.sf-tag{display:inline-block;padding:.25rem .625rem;font-size:.75rem;font-weight:700;letter-spacing:.02em;color:var(--sf-ink);background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-radius:999px;}
.sf-tag--ok{color:#0f5132;background:#d1e7dd;border-color:#a3cfbb;}
`,
  /**
   * The Pack 2 windows (step 43 part B, « soft & premium »): a dimmed, blurred backdrop; the search
   * as a top sheet with a large field, the mini-cart as a full-height drawer on the right, the quick
   * view, quick add and dialogs centred (a bottom sheet under 576 px), each with an entrance
   * animation only when the visitor accepts motion.
   */
  windows: `
.sf-menu{background:color-mix(in srgb,var(--sf-ink) 45%,transparent);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);}
.sf-menu__panel{position:relative;color:var(--sf-ink);background:var(--sf-surface);box-shadow:var(--dz-shadow-lg,0 1px 2px rgb(0 0 0/.06),0 12px 24px -8px rgb(0 0 0/.14),0 32px 64px -16px rgb(0 0 0/.3));}
.sf-menu__head{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding-bottom:.75rem;margin-bottom:1.25rem;border-bottom:1px solid var(--sf-line);}
.sf-menu__title{margin:0;font-size:1.25rem;font-weight:700;}
.sf-menu__panel .sf-icon-btn{border-radius:999px;transition:background-color .2s ease;}
.sf-menu__panel .sf-icon-btn:hover{background:var(--sf-surface-alt);}
.sf-menu--search:not(.sf-menu--dialog) .sf-menu__panel{width:100%;padding:clamp(1rem,3vw,2rem) clamp(1rem,4vw,3rem) clamp(1.5rem,4vw,2.5rem);border-radius:0 0 var(--dz-window-radius,var(--dz-radius)) var(--dz-window-radius,var(--dz-radius));}
.sf-menu--search:not(.sf-menu--dialog) .sf-menu__head{max-width:44rem;margin-inline:auto;}
.sf-searchform{display:flex;flex-wrap:wrap;gap:.75rem;max-width:44rem;margin-inline:auto;}
.sf-searchform .sf-input{flex:1 1 14rem;min-height:56px;padding-inline:1.25rem;font-size:1.125rem;border-radius:var(--dz-btn-radius);}
.sf-searchform .sf-btn{min-height:56px;padding-inline:1.75rem;}
.sf-menu--end .sf-menu__panel{display:flex;flex-direction:column;width:min(26rem,calc(100% - 2rem));min-height:100%;margin-left:auto;padding:1.25rem 1.5rem 1.5rem;border-radius:var(--dz-window-radius,var(--dz-radius)) 0 0 var(--dz-window-radius,var(--dz-radius));}
.sf-menu--end .sf-minicart{display:flex;flex:1;flex-direction:column;}
.sf-minicart__lines{display:grid;gap:.75rem;align-content:start;}
.sf-minicart__row,.sf-minicart__list>li{display:flex;align-items:center;gap:.875rem;padding-bottom:.875rem;border-bottom:1px solid var(--sf-line);}
.sf-minicart__row img,.sf-cartline__thumb,.sf-summary__thumb{flex:none;width:4rem;height:4rem;object-fit:cover;border-radius:var(--dz-radius);background:var(--sf-surface-alt);}
.sf-minicart__info{flex:1;min-width:0;}
.sf-minicart__foot{display:grid;gap:.625rem;margin-top:auto;padding-top:1.25rem;border-top:1px solid var(--sf-line);}
.sf-minicart__subtotal{display:flex;justify-content:space-between;margin:0 0 .5rem;font-size:1.125rem;}
.sf-minicart__remove,.sf-cartactions__clear{min-width:44px;min-height:44px;color:var(--sf-ink);background:none;border:0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;font-family:inherit;font-size:inherit;}
.sf-menu--quickview,.sf-menu--quickadd,.sf-menu--dialog{display:grid;padding:1rem;}
.sf-menu--quickview .sf-menu__panel,.sf-menu--quickadd .sf-menu__panel,.sf-menu--dialog .sf-menu__panel{width:min(56rem,100%);margin:auto;padding:clamp(1.25rem,3vw,2rem);border-radius:var(--dz-window-radius,var(--dz-radius));}
.sf-menu--quickadd .sf-menu__panel,.sf-menu--dialog .sf-menu__panel{width:min(28rem,100%);}
@media (max-width:575.98px){.sf-menu--quickview,.sf-menu--quickadd,.sf-menu--dialog{padding:1rem 0 0;}.sf-menu--quickview .sf-menu__panel,.sf-menu--quickadd .sf-menu__panel,.sf-menu--dialog .sf-menu__panel{width:100%;margin:auto 0 0;padding-bottom:1.75rem;border-radius:var(--dz-window-radius,var(--dz-radius)) var(--dz-window-radius,var(--dz-radius)) 0 0;}}
.sf-quickview{display:grid;gap:1.5rem;}
@media (min-width:768px){.sf-quickview{grid-template-columns:1fr 1fr;align-items:start;}}
.sf-quickview__close{position:absolute;top:.75rem;right:.75rem;z-index:1;background:var(--sf-surface);}
.sf-quickview__img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:var(--dz-radius);}
.sf-quickview__body{display:grid;gap:.625rem;align-content:start;}
.sf-quickview__body>*{margin:0;}
.sf-quickview__title{padding-right:2.5rem;}
.sf-quickview__price,.sf-quickaddwin__price{font-size:1.25rem;font-weight:700;}
.sf-quickview__category{font-size:.875rem;color:var(--sf-ink-muted);}
.sf-quickview__more a{display:inline-flex;align-items:center;gap:.375rem;min-height:44px;color:inherit;}
.sf-quickaddwin__product{display:flex;gap:1rem;align-items:center;margin-bottom:1.25rem;}
.sf-quickaddwin__thumb{flex:none;width:5rem;overflow:hidden;border-radius:var(--dz-radius);}
.sf-quickaddwin__name{margin:0 0 .25rem;font-weight:700;}
.sf-quickaddwin__price{margin:0;}
.sf-quickaddwin__buy{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.75rem;align-items:center;}
.sf-quickaddwin__label,.sf-quickaddwin__buy .sf-form__status{grid-column:1/-1;font-weight:600;}
.sf-dialog__body{display:grid;gap:1rem;}
.sf-dialog__actions{display:flex;flex-wrap:wrap;gap:.5rem;}
@keyframes dz-fade{from{opacity:0;}}
@keyframes dz-pop{from{opacity:0;transform:translateY(16px) scale(.97);}}
@keyframes dz-from-bottom{from{transform:translateY(100%);}}
@keyframes dz-from-right{from{transform:translateX(100%);}}
@keyframes dz-from-top{from{transform:translateY(-100%);}}
@media (prefers-reduced-motion:no-preference){.sf-menu{animation:dz-fade .2s ease-out;}.sf-menu--quickview .sf-menu__panel,.sf-menu--quickadd .sf-menu__panel,.sf-menu--dialog .sf-menu__panel{animation:dz-pop .28s cubic-bezier(.22,1,.36,1);}.sf-menu--end .sf-menu__panel{animation:dz-from-right .32s cubic-bezier(.22,1,.36,1);}.sf-menu--search:not(.sf-menu--dialog) .sf-menu__panel{animation:dz-from-top .3s cubic-bezier(.22,1,.36,1);}}
@media (max-width:575.98px) and (prefers-reduced-motion:no-preference){.sf-menu--quickview .sf-menu__panel,.sf-menu--quickadd .sf-menu__panel,.sf-menu--dialog .sf-menu__panel{animation:dz-from-bottom .32s cubic-bezier(.22,1,.36,1);}}
`,
  /** Product cards (badges, old price, quick add), the purchase form and its quantity. */
  product: `
.sf-media{position:relative;}
.sf-product__badges{position:absolute;top:.5rem;left:.5rem;display:flex;flex-wrap:wrap;gap:.25rem;}
.sf-badge{display:inline-block;padding:.25rem .625rem;font-size:.75rem;font-weight:700;letter-spacing:.02em;line-height:1.2;color:#fff;background:#1d1d1d;border-radius:var(--dz-btn-radius);}
.sf-badge--sale{color:var(--sf-on-primary);background:var(--sf-primary);}
.sf-product__old{color:var(--sf-ink-muted);font-weight:400;}
.sf-quickadd{margin:0;}
.sf-quickview-btn svg{width:1.125rem;height:1.125rem;}
.sf-buy{display:grid;gap:.75rem;}
.sf-buy__row{display:flex;flex-wrap:wrap;gap:.75rem;align-items:stretch;}
.sf-buy__submit,.sf-buy__now{flex:1 1 12rem;}
.sf-qty{display:inline-flex;align-items:center;justify-self:start;width:max-content;max-width:100%;padding:2px;border:1px solid var(--sf-ink-muted);border-radius:var(--dz-btn-radius);overflow:hidden;background:var(--dz-field);}
.sf-qty__btn{min-width:44px;min-height:44px;font-family:inherit;font-size:1.25rem;line-height:1;color:var(--sf-ink);background:none;border:0;border-radius:var(--dz-btn-radius);cursor:pointer;transition:background-color .15s ease;}
.sf-qty__btn:hover{background:var(--sf-surface-alt);}
.sf-qty__input{width:3rem;min-height:44px;padding:0;font-weight:600;border:0;border-radius:0;background:transparent;text-align:center;-moz-appearance:textfield;appearance:textfield;}
.sf-qty__input::-webkit-inner-spin-button,.sf-qty__input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0;}
.sf-pdp__dot{display:inline-block;width:.625rem;height:.625rem;margin-right:.5rem;border-radius:50%;background:#1e7b45;}
`,
  /** The listing filters and sort. */
  filters: `
.sf-filters{display:grid;gap:1.25rem;}
.sf-filterwidget{display:grid;gap:.5rem;padding-bottom:1.25rem;border-bottom:1px solid var(--sf-line);}
.sf-filterwidget--last{border-bottom:0;}
.sf-filterwidget__title{margin:0;font-size:1rem;font-weight:700;}
.sf-filters__submit{justify-self:start;}
.sf-sort{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;}
.sf-sort__label{font-weight:600;}
.sf-sort__select{width:auto;}
`,
  /** The cart page and the order summary. */
  cart: `
.sf-cartpage{display:grid;gap:1.5rem;margin-top:1.5rem;}
@media (min-width:992px){.sf-cartpage{grid-template-columns:minmax(0,2fr) minmax(16rem,1fr);align-items:start;}}
.sf-cartpage__loading{color:var(--sf-ink-muted);}
.sf-cartpage__empty,.sf-empty{display:grid;justify-items:start;gap:.75rem;padding:1.5rem;background:var(--dz-card);border:var(--dz-border) solid var(--sf-line);border-radius:var(--dz-radius);}
.sf-empty__title{margin:0;font-size:1.25rem;}
.sf-carttable{width:100%;border-collapse:collapse;}
.sf-carttable th,.sf-carttable td{padding:.75rem .5rem;text-align:left;vertical-align:middle;border-bottom:1px solid var(--sf-line);}
.sf-carttable__product{display:flex;align-items:center;gap:.75rem;}
.sf-carttable__product a{color:inherit;}
@media (max-width:767.98px){.sf-carttable thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);}.sf-carttable,.sf-carttable tbody,.sf-carttable tr,.sf-carttable td{display:block;width:100%;}.sf-carttable tr{padding:.75rem 0;border-bottom:1px solid var(--sf-line);}.sf-carttable td{border:0;padding:.25rem 0;}.sf-carttable td[data-label]::before{content:attr(data-label) " : ";font-weight:600;}}
.sf-stepper{display:inline-flex;align-items:center;border:1px solid var(--sf-ink-muted);border-radius:var(--dz-btn-radius);background:var(--dz-field);}
.sf-stepper button{min-width:44px;min-height:44px;padding:0;font-family:inherit;font-size:1.25rem;color:var(--sf-ink);background:none;border:0;cursor:pointer;}
.sf-stepper button:disabled{opacity:.45;cursor:not-allowed;}
.sf-stepper output{min-width:2rem;text-align:center;font-weight:700;}
.sf-carttable__item{display:flex;align-items:center;gap:.75rem;}
.sf-cartline__name{margin:0 0 .25rem;font-weight:700;}
.sf-cartactions{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.75rem;margin-top:1rem;}
.sf-summary{display:grid;gap:1rem;align-content:start;padding:1.5rem;background:var(--dz-card);border:var(--dz-border) solid var(--sf-line);border-radius:var(--dz-radius);box-shadow:var(--dz-shadow,0 1px 2px rgb(0 0 0/.04),0 8px 24px -12px rgb(0 0 0/.14));}
.sf-summary__head{display:flex;align-items:baseline;justify-content:space-between;gap:1rem;}
.sf-summary__title{margin:0;font-size:1.25rem;}
.sf-summary__rows{display:grid;gap:.5rem;margin:0;}
.sf-summary__row{display:flex;justify-content:space-between;gap:1rem;}
.sf-summary__row dt{font-weight:400;}
.sf-summary__row dd{margin:0;font-weight:600;text-align:right;}
.sf-summary__row--total{padding-top:.75rem;border-top:1px solid var(--sf-line);font-size:1.125rem;}
.sf-summary__cta{width:100%;}
.sf-summary__assure{display:grid;gap:.5rem;margin:0;padding:0;list-style:none;font-size:.9375rem;}
.sf-summary__assure li{display:flex;align-items:center;gap:.5rem;}
.sf-summary__lines{display:grid;gap:.75rem;margin:0;padding:0;list-style:none;}
.sf-summary__line{display:flex;align-items:center;gap:.75rem;}
.sf-summary__lineinfo{flex:1;min-width:0;}
.sf-summary__linemeta{font-size:.875rem;color:var(--sf-ink-muted);}
.sf-summary__back{display:inline-flex;align-items:center;min-height:44px;color:inherit;}
`,
  /** The order form, payment options and the confirmation. */
  checkout: `
.sf-checkoutpage{margin-top:1rem;}
.sf-checkoutpage__body{display:grid;gap:1.25rem;}
.sf-checkoutpage__grid{display:grid;gap:1.5rem;}
@media (min-width:992px){.sf-checkoutpage__grid{grid-template-columns:minmax(0,2fr) minmax(18rem,1fr);align-items:start;}}
.sf-order{display:grid;gap:1.25rem;}
.sf-card{display:grid;gap:1rem;padding:clamp(1.25rem,3vw,1.75rem);background:var(--dz-card);border:var(--dz-border) solid var(--sf-line);border-radius:var(--dz-radius);box-shadow:var(--dz-shadow,0 1px 2px rgb(0 0 0/.04),0 8px 24px -12px rgb(0 0 0/.14));}
.sf-card__title{display:flex;align-items:center;gap:.75rem;margin:0;font-size:1.25rem;}
.sf-card__num{display:inline-flex;align-items:center;justify-content:center;width:2rem;height:2rem;font-size:1rem;color:var(--sf-on-primary);background:var(--sf-primary);border-radius:50%;}
.sf-payopts{display:grid;gap:.75rem;margin:0;padding:0;list-style:none;}
.sf-payopt{display:flex;gap:.75rem;padding:1rem;border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
.sf-payopt.is-selected{border:2px solid var(--sf-ink);}
.sf-payopt.is-disabled{color:var(--sf-ink-muted);}
.sf-payopt__mark{flex:none;width:1.25rem;height:1.25rem;margin-top:.125rem;border:2px solid currentColor;border-radius:50%;}
.sf-payopt.is-selected .sf-payopt__mark{box-shadow:inset 0 0 0 4px var(--dz-card);background:var(--sf-ink);}
.sf-payopt__title{margin:0;font-weight:700;}
.sf-payopt__text{margin:.25rem 0 0;}
.sf-confirm{display:grid;gap:1.25rem;}
.sf-confirm__card{padding:1.5rem;background:var(--dz-card);border:var(--dz-border) solid var(--sf-line);border-radius:var(--dz-radius);box-shadow:var(--dz-shadow,0 1px 2px rgb(0 0 0/.04),0 8px 24px -12px rgb(0 0 0/.14));}
.sf-confirm__facts{display:grid;gap:.5rem;}
.sf-confirm__actions,.sf-steps{display:flex;flex-wrap:wrap;gap:.75rem;}
.sf-steps{margin:0;padding:0;list-style:none;}
.sf-steps__item{display:flex;align-items:center;gap:.5rem;}
.sf-steps__dot{width:.75rem;height:.75rem;border-radius:50%;background:var(--sf-ink);}
`,
  /** The login and sign-up page. */
  login: `
.sf-auth{display:grid;gap:1.5rem;margin-top:1rem;}
.sf-auth__head{max-width:44rem;}
.sf-auth__title{margin:0 0 .5rem;}
.sf-auth__grid{display:grid;gap:1.5rem;}
@media (min-width:992px){.sf-auth__grid{grid-template-columns:1fr 1fr;align-items:start;}}
.sf-auth__card{display:grid;gap:1rem;padding:clamp(1.25rem,3vw,2rem);background:var(--dz-card);border:var(--dz-border) solid var(--sf-line);border-radius:var(--dz-radius);box-shadow:var(--dz-shadow,0 1px 2px rgb(0 0 0/.04),0 8px 24px -12px rgb(0 0 0/.14));}
.sf-auth__form{display:grid;gap:1rem;}
.sf-auth__pair{display:grid;gap:1rem;}
@media (min-width:576px){.sf-auth__pair{grid-template-columns:1fr 1fr;}}
.sf-auth__submit{width:100%;}
.sf-auth__ways{display:grid;gap:.5rem;margin:0;padding:0;list-style:none;}
.sf-auth__way{display:flex;align-items:center;gap:.5rem;}
.sf-auth__way{display:inline-flex;align-items:center;gap:.5rem;min-height:44px;color:inherit;}
.sf-auth__forgot,.sf-auth__change{display:inline-flex;align-items:center;min-height:44px;padding:0;font-family:inherit;font-size:inherit;color:inherit;background:none;border:0;text-decoration:underline;cursor:pointer;}
.sf-password{position:relative;display:flex;}
.sf-password .sf-input{padding-right:3.5rem;}
.sf-password__toggle{position:absolute;top:0;right:0;min-width:44px;min-height:44px;padding:0 .5rem;font-family:inherit;font-size:inherit;color:var(--sf-ink);background:none;border:0;cursor:pointer;}
`,
  /** The customer account page. */
  account: `
.sf-acct{display:grid;gap:1.5rem;margin-top:1rem;}
.sf-acct__heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;}
.sf-acct__hello,.sf-acct__title{margin:0;}
.sf-acct__grid{display:grid;gap:1.5rem;}
@media (min-width:992px){.sf-acct__grid{grid-template-columns:16rem minmax(0,1fr);align-items:start;}}
.sf-acct__tabs{display:grid;gap:.25rem;margin:0;padding:0;list-style:none;}
@media (max-width:991.98px){.sf-acct__tabs{grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));}}
.sf-acct__tab{display:flex;align-items:center;gap:.5rem;width:100%;min-height:44px;padding:.625rem .875rem;font-family:inherit;font-size:inherit;text-align:left;color:var(--sf-ink);background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);cursor:pointer;text-decoration:none;}
.sf-acct__tab[aria-selected=true],.sf-acct__tab[aria-current=page]{border:2px solid var(--sf-ink);font-weight:700;}
.sf-acct__panels,.sf-acct__main,.sf-acct__panel{display:grid;gap:1.25rem;min-width:0;}
.sf-acct__box{display:grid;gap:.75rem;padding:1.25rem;background:var(--dz-card);border:var(--dz-border) solid var(--sf-line);border-radius:var(--dz-radius);box-shadow:var(--dz-shadow,0 1px 2px rgb(0 0 0/.04),0 8px 24px -12px rgb(0 0 0/.14));}
.sf-acct__boxhead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem;}
.sf-acct__boxtitle{margin:0;font-size:1.125rem;}
.sf-acct__stats{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));}
.sf-acct__stat{padding:1rem;background:var(--sf-surface-alt);border-radius:var(--dz-radius);}
.sf-acct__statvalue{display:block;font-size:1.5rem;font-weight:700;}
.sf-acct__statlabel,.sf-acct__stathint,.sf-acct__muted,.sf-acct__help{color:var(--sf-ink-muted);}
.sf-acct__facts{display:grid;gap:.5rem;margin:0;}
.sf-acct__facts dd{margin:0;}
.sf-acct__table{width:100%;border-collapse:collapse;}
.sf-acct__table th,.sf-acct__table td{padding:.625rem .5rem;text-align:left;border-bottom:1px solid var(--sf-line);}
@media (max-width:767.98px){.sf-acct__table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);}.sf-acct__table,.sf-acct__table tbody,.sf-acct__table tr,.sf-acct__table td{display:block;width:100%;}.sf-acct__table tr{padding:.5rem 0;border-bottom:1px solid var(--sf-line);}.sf-acct__table td{border:0;padding:.25rem 0;}.sf-acct__table td[data-label]::before{content:attr(data-label) " : ";font-weight:600;}}
.sf-acct__buttons{display:flex;flex-wrap:wrap;gap:.5rem;}
.sf-acct__danger{border-color:#b3261e;}
.sf-acct__logout,.sf-acct__action,.sf-acct__delete{min-height:44px;}
.sf-acct__loading{color:var(--sf-ink-muted);}
`,
} as const;

export type StubPartsSection = keyof typeof STUB_PARTS_SECTIONS;

export const STUB_PARTS_CSS = Object.values(STUB_PARTS_SECTIONS).join('\n');
