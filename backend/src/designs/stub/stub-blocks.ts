// Blocks the three stub designs write with the same structure, each under its own class prefix
// (step 37, T071, part H): the mobile menu, the breadcrumbs, the information pages (legal, FAQ,
// not found) and the pages that are mostly a platform part (order, login, account). The designs
// differ in everything a visitor sees first (header, hero, cards, footer, shop listing, product,
// cart: `design-*.ts`); here they differ by their CSS. The markup follows the neutral contract
// (`shared/templates/design-contract.html`): same markers, parts and view values.

const CLOSE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg>';
const CHEVRON_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6" /></svg>';
export const MENU_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 6h18M3 12h18M3 18h18" /></svg>';
export const PHONE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg>';
export const PREV_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m15 18-6-6 6-6" /></svg>';
export const NEXT_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 18 6-6-6-6" /></svg>';

/** The skip link (platform class `sf-skip`, placed by `platform.css`). */
export const SKIP_LINK = '<a class="sf-skip" href="#sf-main">Aller au contenu</a>';

/** A breadcrumb trail: the links of `list`, then the current page `current` (a marker). */
export function crumbs(p: string, list: string, current: string): string {
  return `<nav class="${p}-crumbs" aria-label="Fil d’Ariane">
    <ol>
      {{#each ${list}}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
      <li><span aria-current="page">${current}</span></li>
    </ol>
  </nav>`;
}

/** The header's « Boutique » categories (`this.menu` of a nav item), as nested lists. */
function shopMenuItems(p: string): string {
  return `{{#each this.menu}}<li><a href="{{url this.href}}">{{this.name}}</a>{{#if this.subs}}<ul class="${p}-sublist">{{#each this.subs}}<li><a href="{{url this.href}}">{{this.name}}</a></li>{{/each}}</ul>{{/if}}</li>{{/each}}`;
}

/** The header's navigation list items (with the Pack 2 dropdown). */
export function navItems(p: string): string {
  return `{{#each nav}}{{#if this.menu}}
      <li class="${p}-nav__item" data-sf="dropdown" data-sf-float>
        <a href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a>
        <button class="${p}-nav__toggle" type="button" aria-expanded="false" aria-controls="sf-shopmenu" data-sf-toggle>${CHEVRON_ICON}<span class="sf-visually-hidden">Catégories de la boutique</span></button>
        <div class="${p}-nav__panel" id="sf-shopmenu" data-sf-panel>
          <ul>
            ${shopMenuItems(p)}
          </ul>
          <a class="${p}-nav__all" href="{{url this.href}}">Tous les produits</a>
        </div>
      </li>
      {{else}}<li class="${p}-nav__item"><a href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a></li>{{/if}}{{/each}}`;
}

/** The mobile menu (data-sf="menu", id sf-menu): its first child is the dialog panel. */
export function mobileMenu(p: string): string {
  return `<div class="${p}-drawer" id="sf-menu" data-sf="menu" hidden>
  <div class="${p}-drawer__panel" role="dialog" aria-modal="true" aria-labelledby="sf-menu-title">
    <div class="${p}-drawer__head">
      <p class="${p}-drawer__title" id="sf-menu-title">Menu</p>
      <button class="${p}-drawer__close" type="button" data-sf-close>${CLOSE_ICON}<span class="sf-visually-hidden">Fermer le menu</span></button>
    </div>
    <ul class="${p}-drawer__list">
      {{#each nav}}{{#if this.menu}}
      <li data-sf="dropdown">
        <a href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a>
        <button class="${p}-drawer__toggle" type="button" aria-expanded="false" aria-controls="sf-shopmenu-m" data-sf-toggle>${CHEVRON_ICON}<span class="sf-visually-hidden">Catégories de la boutique</span></button>
        <ul class="${p}-drawer__sub" id="sf-shopmenu-m" data-sf-panel>
          ${shopMenuItems(p)}
          <li><a href="{{url this.href}}">Tous les produits</a></li>
        </ul>
      </li>
      {{else}}<li><a href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a></li>{{/if}}{{/each}}
    </ul>
    {{#if site.shop}}<a class="${p}-drawer__account" href="/compte">Mon compte</a>{{/if}}
    {{#if contact}}
    <div class="${p}-drawer__contact">
      {{#if contact.phone}}<a href="tel:{{contact.phoneHref}}">{{contact.phone}}</a>{{/if}}
      {{#if contact.email}}<a href="mailto:{{contact.email}}">{{contact.email}}</a>{{/if}}
    </div>
    {{/if}}
  </div>
</div>`;
}

/** The inner pages' band: breadcrumbs, the page's h1 and its intro. */
export function pageBand(p: string): string {
  return `{{#if pageBand}}
<div class="${p}-band">
  <div class="${p}-band__inner">
    ${crumbs(p, 'pageBand.breadcrumbs', '{{pageBand.label}}')}
    <h1 class="${p}-band__title">{{pageBand.title}}</h1>
    {{#if pageBand.intro}}<p class="${p}-band__intro">{{pageBand.intro}}</p>{{/if}}
  </div>
</div>
{{/if}}`;
}

/** The reassurance strip the client fills in Step 6. */
export function reassurance(p: string): string {
  return `{{#if reassurance}}
<section class="${p}-promise" aria-labelledby="sf-reassure-title">
  <h2 class="sf-visually-hidden" id="sf-reassure-title">Nos engagements</h2>
  <ul class="${p}-promise__list">
    {{#each reassurance}}
    <li class="${p}-promise__item">
      {{> icon}}
      <h3 class="${p}-promise__title">{{this.title}}</h3>
      {{#if this.text}}<p class="${p}-promise__text">{{this.text}}</p>{{/if}}
    </li>
    {{/each}}
  </ul>
</section>
{{/if}}`;
}

/** The fragments and information blocks, in the design's prefix. */
export function infoDefines(p: string): string {
  return `{{#define socials}}
{{#if socials}}
<ul class="${p}-socials" aria-label="Réseaux sociaux">
  {{#each socials}}<li><a href="{{url this.href}}" target="_blank" rel="noopener noreferrer" aria-label="{{this.name}}" title="{{this.label}}">{{> icon}}</a></li>{{/each}}
</ul>
{{/if}}
{{/define}}

{{#define notfound}}
<section class="${p}-lost" id="{{section.anchor}}">
  ${crumbs(p, 'section.breadcrumbs', '{{section.title}}')}
  <p class="${p}-lost__code" aria-hidden="true">404</p>
  <h1 class="${p}-lost__title">{{section.title}}</h1>
  <p class="${p}-lost__text">{{section.intro}}</p>
  <a class="${p}-button" href="{{url section.homeHref}}">Retour à l’accueil</a>
</section>
{{/define}}

{{#define legal}}
<section class="${p}-legal" id="{{section.anchor}}">
  <nav class="${p}-legal__toc" aria-labelledby="sf-legal-toc">
    <p class="${p}-legal__toctitle" id="sf-legal-toc">Sommaire</p>
    <ol>
      {{#each section.sections}}<li><a href="#{{this.id}}">{{this.number}}. {{this.short}}</a></li>{{/each}}
    </ol>
  </nav>
  <div class="${p}-legal__body">
    {{#if section.email}}
    <div class="${p}-legal__ask">
      <p>Une question ?</p>
      {{#if section.phone}}<a href="tel:{{section.phoneHref}}">{{section.phone}}</a>{{/if}}
      <a href="mailto:{{section.email}}">{{section.email}}</a>
    </div>
    {{/if}}
    {{#each section.sections}}
    <article class="${p}-legal__part" id="{{this.id}}" aria-labelledby="sf-legal-{{this.id}}">
      <h2 id="sf-legal-{{this.id}}">{{this.number}}. {{this.title}}</h2>
      {{#each this.articles}}
      <h3>{{this.title}}</h3>
      {{#each this.paragraphs}}<p>{{> legal-text}}</p>{{/each}}
      {{#if this.facts}}<dl>{{#each this.facts}}<div><dt>{{this.label}}</dt><dd>{{> legal-text}}</dd></div>{{/each}}</dl>{{/if}}
      {{#if this.list}}<ul>{{#each this.list}}<li>{{> legal-text}}</li>{{/each}}</ul>{{/if}}
      {{/each}}
    </article>
    {{/each}}
  </div>
</section>
{{/define}}

{{#define legal-text}}{{#each this.parts}}{{#if this.todo}}<mark class="${p}-todo">{{this.text}}</mark>{{else}}{{#if this.strong}}<strong>{{this.text}}</strong>{{else}}{{this.text}}{{/if}}{{/if}}{{/each}}{{/define}}

{{#define faq}}
<section class="${p}-faq" id="{{section.anchor}}">
  {{#if section.topics}}
  <nav class="${p}-faq__topics" aria-label="Thèmes des questions">
    <ul>
      {{#each section.groups}}<li><a href="#{{this.anchor}}">{{this.title}}</a></li>{{/each}}
    </ul>
  </nav>
  {{/if}}
  {{#each section.groups}}
  <section class="${p}-faq__group" id="{{this.anchor}}" aria-labelledby="{{this.anchor}}-title">
    <h2 id="{{this.anchor}}-title">{{this.title}}</h2>
    <div class="${p}-faq__list" data-sf="accordion">
      {{#each this.items}}
      <details class="${p}-faq__item">
        <summary>{{this.question}}</summary>
        <div class="${p}-faq__answer">{{#each this.paragraphs}}<p>{{this}}</p>{{/each}}</div>
      </details>
      {{/each}}
    </div>
  </section>
  {{/each}}
  <div class="${p}-faq__help">
    <h2>Vous ne trouvez pas votre réponse ?</h2>
    <p>Écrivez-nous ou appelez-nous : nous vous répondons rapidement.</p>
    <div class="${p}-faq__actions">
      {{#if section.contactHref}}<a class="${p}-button" href="{{url section.contactHref}}">Nous écrire</a>{{/if}}
      {{#if section.whatsappHref}}<a class="${p}-button ${p}-button--ghost" href="{{url section.whatsappHref}}" target="_blank" rel="noopener noreferrer">WhatsApp</a>{{/if}}
      {{#if section.phone}}<a class="${p}-button ${p}-button--ghost" href="tel:{{section.phoneHref}}">{{section.phone}}</a>{{/if}}
    </div>
  </div>
</section>
{{/define}}

{{#define checkout}}
<section class="${p}-page" id="{{section.anchor}}">
  ${crumbs(p, 'section.breadcrumbs', '{{section.title}}')}
  <h1 class="sf-visually-hidden">{{section.title}}</h1>
  {{> checkout-page}}
</section>
{{/define}}

{{#define login}}
<section class="${p}-page" id="{{section.anchor}}">
  ${crumbs(p, 'section.breadcrumbs', '{{section.title}}')}
  {{> login-page}}
</section>
{{/define}}

{{#define account}}
<section class="${p}-page" id="{{section.anchor}}">
  ${crumbs(p, 'section.breadcrumbs', '{{section.title}}')}
  {{> account-page}}
</section>
{{/define}}`;
}

/**
 * The CSS of the blocks above (menu, breadcrumbs, band, reassurance, socials, information pages)
 * through the design's variables; each design adds its own rules after it.
 */
export function infoCss(p: string): string {
  return `
.${p}-drawer{background:rgba(0,0,0,.5);}
.${p}-drawer__panel{display:flex;flex-direction:column;gap:.75rem;width:min(24rem,88vw);min-height:100%;padding:1.25rem;color:var(--sf-ink);background:var(--sf-surface);}
.${p}-drawer__head{display:flex;align-items:center;justify-content:space-between;gap:1rem;}
.${p}-drawer__title{margin:0;font-weight:700;font-size:1.25rem;}
.${p}-drawer__close,.${p}-drawer__toggle{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;color:var(--sf-ink);background:none;border:1px solid var(--sf-line);border-radius:var(--dz-btn-radius);cursor:pointer;}
.${p}-drawer__list{display:grid;margin:0;padding:0;list-style:none;}
.${p}-drawer__list>li{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;border-bottom:1px solid var(--sf-line);}
.${p}-drawer a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;color:var(--sf-ink);text-decoration:none;}
.${p}-drawer a[aria-current=page]{font-weight:700;text-decoration:underline;text-underline-offset:4px;}
.${p}-drawer__sub{width:100%;margin:0;padding:0 0 .5rem 1rem;list-style:none;}
.${p}-drawer__sub ul,.${p}-sublist{margin:0;padding:0 0 0 1rem;list-style:none;}
.${p}-drawer__contact{display:grid;margin-top:auto;padding-top:1rem;border-top:1px solid var(--sf-line);}
.${p}-crumbs ol{display:flex;flex-wrap:wrap;align-items:center;gap:0 .5rem;margin:0 0 1rem;padding:0;list-style:none;font-size:.9375rem;color:var(--sf-ink-muted);}
.${p}-crumbs li{display:inline-flex;align-items:center;gap:.5rem;}
.${p}-crumbs li+li::before{content:"/";color:var(--sf-ink-muted);}
.${p}-crumbs a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;color:var(--sf-ink);}
.${p}-crumbs span[aria-current]{color:var(--sf-ink-muted);}
.${p}-socials{display:flex;flex-wrap:wrap;gap:.5rem;margin:0;padding:0;list-style:none;}
.${p}-socials a{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;color:inherit;border:1px solid currentColor;border-radius:var(--dz-btn-radius);}
.${p}-socials svg{width:1.25rem;height:1.25rem;}
.${p}-button{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-height:44px;min-width:44px;padding:.75rem 1.5rem;font-weight:700;line-height:1.2;text-align:center;text-decoration:none;text-transform:var(--dz-btn-case);color:var(--sf-on-primary);background:var(--sf-primary);border:2px solid var(--sf-primary);border-radius:var(--dz-btn-radius);}
.${p}-button--ghost{color:var(--sf-ink);background:transparent;border-color:var(--sf-ink);}
.${p}-page,.${p}-lost,.${p}-legal,.${p}-faq{width:min(72rem,100% - 2.5rem);margin-inline:auto;padding-block:2rem 3.5rem;}
.${p}-lost{text-align:center;}
.${p}-lost .${p}-crumbs ol{justify-content:center;}
.${p}-lost__code{margin:0;font-size:clamp(4rem,14vw,8rem);font-weight:800;line-height:1;color:var(--sf-ink-muted);}
.${p}-legal{display:grid;gap:2rem;}
@media (min-width:992px){.${p}-legal{grid-template-columns:16rem minmax(0,1fr);align-items:start;}.${p}-legal__toc{position:sticky;top:6rem;}}
.${p}-legal__toc{padding:1.25rem;background:var(--sf-surface-alt);border-radius:var(--dz-radius);}
.${p}-legal__toctitle{margin:0 0 .5rem;font-weight:700;}
.${p}-legal__toc ol{margin:0;padding:0;list-style:none;}
.${p}-legal__toc a{display:flex;align-items:center;min-height:44px;color:var(--sf-ink);}
.${p}-legal__ask{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1rem;margin-bottom:1.5rem;padding:1rem 1.25rem;border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
.${p}-legal__ask p{margin:0;font-weight:700;}
.${p}-legal__ask a{display:inline-flex;align-items:center;min-height:44px;color:var(--sf-ink);}
.${p}-legal__part{padding-bottom:1.5rem;margin-bottom:1.5rem;border-bottom:1px solid var(--sf-line);overflow-wrap:anywhere;}
.${p}-legal__part h2{font-size:1.5rem;}
.${p}-legal__part h3{font-size:1.125rem;margin-top:1.25rem;}
.${p}-legal__part dl{display:grid;gap:.5rem;margin:0 0 1rem;}
.${p}-legal__part dl div{display:grid;gap:.125rem;}
@media (min-width:768px){.${p}-legal__part dl div{grid-template-columns:14rem 1fr;gap:1rem;}}
.${p}-legal__part dt{font-weight:700;}
.${p}-legal__part dd{margin:0;}
.${p}-legal__part ul{padding-left:1.25rem;}
.${p}-todo{color:var(--sf-ink);background:var(--sf-surface-alt);outline:1px dashed var(--sf-ink-muted);}
.${p}-faq{display:grid;gap:2rem;max-width:56rem;}
.${p}-faq__topics ul{display:flex;flex-wrap:wrap;gap:.5rem;margin:0;padding:0;list-style:none;}
.${p}-faq__topics a{display:inline-flex;align-items:center;min-height:44px;padding:.5rem 1rem;color:var(--sf-ink);border:1px solid var(--sf-line);border-radius:var(--dz-btn-radius);text-decoration:none;}
.${p}-faq__group h2{margin-bottom:.75rem;}
.${p}-faq__item{border-bottom:1px solid var(--sf-line);}
.${p}-faq__item summary{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:44px;padding:.875rem 0;font-weight:700;cursor:pointer;list-style:none;}
.${p}-faq__item summary::-webkit-details-marker{display:none;}
.${p}-faq__item summary::after{content:"+";flex:none;font-size:1.5rem;line-height:1;}
.${p}-faq__item[open] summary::after{content:"−";}
.${p}-faq__answer{padding-bottom:1rem;}
.${p}-faq__help{padding:1.5rem;background:var(--sf-surface-alt);border-radius:var(--dz-radius);}
.${p}-faq__actions{display:flex;flex-wrap:wrap;gap:.75rem;}
`;
}
