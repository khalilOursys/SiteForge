import type { SiteDesignFiles } from '@siteforge/shared';

// The stub's custom designs (step 37, T071, decision `design-model`): used when `GEMINI_API_KEY`
// is unset or `SITE_GENERATOR=stub` (dev, the e2e tests). Three hand-written layouts (their own
// skeleton, hero, about, services, contact, call-to-action and footer) and four style moods,
// picked from the business name and the number of designs already made, so two sites of one
// sector differ and each new request for a site gives another design. They reuse the standard
// template's tested components (`sf-` classes: menu, dropdown, slider, buttons) and add their own
// `dz-` classes; the blocks they leave out (shop, account, legal, FAQ) are the standard ones.
// Every combination passes `checkDesignTemplate()` and comes out of the cleaning unchanged (unit
// tests in `stub-designs.spec.ts`).

/** The site's header: the standard one's structure (tested menu and dropdown), a design class. */
function header(modifier: string): string {
  return `<header class="sf-header dz-header dz-header--${modifier}" data-sf="header">
  <div class="sf-container sf-header__bar dz-header__bar">
    <button class="sf-header__toggle sf-icon-btn" type="button" aria-controls="sf-menu" aria-expanded="false" data-sf-open="sf-menu">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
      <span class="sf-visually-hidden">Ouvrir le menu</span>
    </button>
    <a class="sf-logo dz-logo" href="/">
      {{#if site.logo}}<img class="sf-logo__img" src="{{url site.logo}}" alt="{{site.logoAlt}}">{{else}}<span class="sf-logo__name">{{site.name}}</span>{{/if}}
    </a>
    <nav class="sf-nav dz-nav" aria-label="Navigation principale">
      <ul class="sf-nav__list">
        {{#each nav}}{{#if this.menu}}
        <li class="sf-dropdown" data-sf="dropdown" data-sf-float>
          <a class="sf-nav__link" href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a>
          <button class="sf-dropdown__toggle" type="button" aria-expanded="false" aria-controls="sf-shopmenu" data-sf-toggle><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg><span class="sf-visually-hidden">Catégories de la boutique</span></button>
          <div class="sf-dropdown__panel" id="sf-shopmenu">
            <ul class="sf-dropdown__list">
              {{#each this.menu}}<li><a class="sf-dropdown__link" href="{{url this.href}}">{{this.name}}</a>{{#if this.subs}}<ul class="sf-dropdown__subs">{{#each this.subs}}<li><a class="sf-dropdown__link sf-dropdown__link--sub" href="{{url this.href}}">{{this.name}}</a></li>{{/each}}</ul>{{/if}}</li>{{/each}}
            </ul>
            <a class="sf-dropdown__all" href="{{url this.href}}">Tous les produits</a>
          </div>
        </li>
        {{else}}<li><a class="sf-nav__link" href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a></li>{{/if}}{{/each}}
      </ul>
    </nav>
    <div class="sf-header__actions">
      {{#if contact.phone}}
      <a class="sf-icon-btn sf-header__call" href="tel:{{contact.phoneHref}}">
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>
        <span class="sf-visually-hidden">Appeler le {{contact.phone}}</span>
      </a>
      {{/if}}
      {{#if site.shop}}{{> search}}{{> account-link}}{{> cart}}{{/if}}
    </div>
  </div>
</header>`;
}

/** The mobile menu, as the standard template's. */
const MOBILE_MENU = `<div class="sf-menu" id="sf-menu" data-sf="menu" hidden>
  <div class="sf-menu__panel" role="dialog" aria-modal="true" aria-labelledby="sf-menu-title">
    <div class="sf-menu__head">
      <p class="sf-menu__title" id="sf-menu-title">Menu</p>
      <button class="sf-icon-btn" type="button" data-sf-close>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>
        <span class="sf-visually-hidden">Fermer le menu</span>
      </button>
    </div>
    <ul class="sf-menu__list">
      {{#each nav}}{{#if this.menu}}
      <li class="sf-menu__group" data-sf="dropdown">
        <div class="sf-menu__row">
          <a class="sf-menu__link" href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a>
          <button class="sf-icon-btn sf-menu__expand" type="button" aria-expanded="false" aria-controls="sf-shopmenu-m" data-sf-toggle><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg><span class="sf-visually-hidden">Catégories de la boutique</span></button>
        </div>
        <ul class="sf-menu__sub" id="sf-shopmenu-m">
          {{#each this.menu}}<li><a class="sf-menu__sublink" href="{{url this.href}}">{{this.name}}</a></li>{{/each}}
          <li><a class="sf-menu__sublink sf-menu__sublink--all" href="{{url this.href}}">Tous les produits</a></li>
        </ul>
      </li>
      {{else}}<li><a class="sf-menu__link" href="{{url this.href}}" aria-current="{{this.current}}">{{this.label}}</a></li>{{/if}}{{/each}}
    </ul>
    {{#if site.shop}}<a class="sf-btn sf-btn--solid sf-menu__account" href="/compte">Mon compte</a>{{/if}}
    {{#if contact}}
    <div class="sf-menu__contact">
      {{#if contact.phone}}<a href="tel:{{contact.phoneHref}}">{{contact.phone}}</a>{{/if}}
      {{#if contact.email}}<a href="mailto:{{contact.email}}">{{contact.email}}</a>{{/if}}
    </div>
    {{/if}}
  </div>
</div>`;

const ANNOUNCEMENT = `{{#if announcement}}
<aside class="sf-announce dz-announce" aria-label="Informations pratiques">
  <p class="sf-container sf-announce__text">
    {{#if announcement.city}}<span>{{announcement.city}}</span>{{/if}}
    {{#if announcement.phone}}<span>Appelez-nous au <a href="tel:{{announcement.phoneHref}}">{{announcement.phone}}</a></span>{{/if}}
  </p>
</aside>
{{/if}}`;

const PAGE_BAND = `{{#if pageBand}}
<div class="sf-pageband dz-pageband">
  <div class="sf-container">
    <nav class="sf-crumbs" aria-label="Fil d’Ariane">
      <ol class="sf-crumbs__list">
        {{#each pageBand.breadcrumbs}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
        <li><span aria-current="page">{{pageBand.label}}</span></li>
      </ol>
    </nav>
    <h1 class="sf-pageband__title">{{pageBand.title}}</h1>
    {{#if pageBand.intro}}<p class="sf-pageband__intro">{{pageBand.intro}}</p>{{/if}}
  </div>
</div>
{{/if}}`;

const REASSURANCE = `{{#if reassurance}}
<section class="sf-reassure dz-reassure" id="sf-reassure" aria-labelledby="sf-reassure-title">
  <h2 class="sf-visually-hidden" id="sf-reassure-title">Nos engagements</h2>
  <ul class="sf-container sf-reassure__list">
    {{#each reassurance}}
    <li class="sf-reassure__item">
      {{> icon}}
      <div>
        <h3 class="sf-reassure__title">{{this.title}}</h3>
        {{#if this.text}}<p class="sf-reassure__text">{{this.text}}</p>{{/if}}
      </div>
    </li>
    {{/each}}
  </ul>
</section>
{{/if}}`;

/** The page skeleton: the reassurance strip before or after the sections. */
function skeleton(layout: StubLayout): string {
  const before = layout.reassuranceFirst ? REASSURANCE : '';
  const after = layout.reassuranceFirst ? '' : REASSURANCE;
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{{> head}}
</head>
<body class="sf dz dz--${layout.id}" data-theme="{{theme}}">
<a class="sf-skip" href="#sf-main">Aller au contenu</a>
${ANNOUNCEMENT}
${header(layout.header)}
${MOBILE_MENU}
{{#if site.shop}}{{> shop-dialogs}}{{/if}}
<main id="sf-main" tabindex="-1">
${PAGE_BAND}
${before}
{{> sections}}
${after}
</main>
{{> footer}}
</body>
</html>
`;
}

/** The hero: 1 to 3 slides (decision `lina-hero-slides`), the standard slider when several. */
const HERO = `{{#define hero}}
<section class="sf-hero dz-hero" id="{{section.anchor}}">
  {{#if section.multiple}}
  <div class="sf-slider sf-hero__slider" data-sf="slider" data-sf-loop data-sf-dot-label="Diapositive" role="region" aria-roledescription="carrousel" aria-label="À la une">
    <div class="sf-slider__track sf-hero__track" data-sf-track>
      {{#each section.slides}}
      <div class="sf-hero__slide" id="{{this.anchor}}" role="group" aria-roledescription="diapositive" aria-label="{{this.label}}">{{> hero-slide}}</div>
      {{/each}}
    </div>
    <div class="sf-slider__nav sf-hero__nav">
      <button class="sf-slider__btn sf-hero__arrow sf-hero__arrow--prev" type="button" data-sf-prev aria-label="Diapositive précédente"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m15 18-6-6 6-6"/></svg></button>
      <button class="sf-slider__btn sf-hero__arrow sf-hero__arrow--next" type="button" data-sf-next aria-label="Diapositive suivante"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
    <div class="sf-slider__dots sf-hero__dots" data-sf-dots></div>
  </div>
  {{else}}
  {{#each section.slides}}{{> hero-slide}}{{/each}}
  {{/if}}
</section>
{{#if section.highlights}}
<div class="dz-highlights">
  <h2 class="sf-visually-hidden">Nos points forts</h2>
  <ul class="sf-container dz-highlights__list">
    {{#each section.highlights}}
    <li class="dz-highlight">
      <h3 class="dz-highlight__title">{{this.title}}</h3>
      {{#if this.text}}<p class="dz-highlight__text">{{this.text}}</p>{{/if}}
    </li>
    {{/each}}
  </ul>
</div>
{{/if}}
{{/define}}`;

const SLIDE_TITLE = `{{#if this.first}}<h1 class="dz-slide__title">{{this.title}}</h1>{{else}}<h2 class="dz-slide__title">{{this.title}}</h2>{{/if}}
    {{#if this.subtitle}}<p class="dz-slide__lead">{{this.subtitle}}</p>{{/if}}
    <div class="dz-slide__actions">
      {{#if this.ctaLabel}}<a class="sf-btn sf-btn--solid" href="{{url this.ctaHref}}">{{this.ctaLabel}}</a>{{/if}}
      {{#if this.moreLabel}}<a class="sf-btn sf-btn--outline" href="{{url this.moreHref}}">{{this.moreLabel}}</a>{{/if}}
    </div>`;

const PICTURE = `{{#if this.image}}<img src="{{url this.image}}" alt="{{this.imageAlt}}" loading="{{this.loading}}">{{else}}{{> placeholder}}{{/if}}`;

/** Text beside the picture (one under the other on a phone). */
const SLIDE_SPLIT = `{{#define hero-slide}}
<div class="dz-slide dz-slide--split">
  <div class="sf-container dz-slide__grid">
    <div class="dz-slide__text">
      {{#if site.tagline}}<p class="sf-eyebrow">{{site.tagline}}</p>{{/if}}
      ${SLIDE_TITLE}
    </div>
    <div class="dz-slide__media sf-media">${PICTURE}</div>
  </div>
</div>
{{/define}}`;

/** A centred title on a plain band, the picture under it. */
const SLIDE_STACKED = `{{#define hero-slide}}
<div class="dz-slide dz-slide--stacked">
  <div class="sf-container dz-slide__text">
    {{#if site.tagline}}<p class="sf-eyebrow">{{site.tagline}}</p>{{/if}}
    ${SLIDE_TITLE}
  </div>
  <div class="sf-container"><div class="dz-slide__media sf-media">${PICTURE}</div></div>
</div>
{{/define}}`;

/** The picture full width, the text in a card over its lower part (under it on a phone). */
const SLIDE_CARD = `{{#define hero-slide}}
<div class="dz-slide dz-slide--card">
  <div class="dz-slide__media sf-media">${PICTURE}</div>
  <div class="sf-container">
    <div class="dz-slide__text dz-slide__card">
      {{#if site.tagline}}<p class="sf-eyebrow">{{site.tagline}}</p>{{/if}}
      ${SLIDE_TITLE}
    </div>
  </div>
</div>
{{/define}}`;

const SECTION_HEADING = `<div class="dz-heading">
      <p class="sf-eyebrow">{{section.eyebrow}}</p>
      <h2 class="sf-title">{{section.title}}</h2>
      {{#if section.intro}}<p class="dz-heading__intro">{{section.intro}}</p>{{/if}}
    </div>`;

const ABOUT_EXTRAS = `{{#if section.quote}}
      <blockquote class="sf-quote">
        <p class="sf-quote__text">{{section.quote.title}}</p>
        {{#if section.quote.text}}<p class="sf-quote__cite">{{section.quote.text}}</p>{{/if}}
      </blockquote>
      {{/if}}
      {{#if section.cards}}
      <ul class="dz-points">
        {{#each section.cards}}<li class="dz-point"><h3 class="dz-point__title">{{this.title}}</h3>{{#if this.text}}<p class="dz-point__text">{{this.text}}</p>{{/if}}</li>{{/each}}
      </ul>
      {{/if}}
      {{#if section.values}}
      <ul class="dz-points">
        {{#each section.values}}<li class="dz-point"><h3 class="dz-point__title">{{this.title}}</h3>{{#if this.text}}<p class="dz-point__text">{{this.text}}</p>{{/if}}</li>{{/each}}
      </ul>
      {{/if}}
      {{#if section.moreHref}}<p class="dz-more"><a class="sf-btn sf-btn--outline" href="{{url section.moreHref}}">En savoir plus</a></p>{{/if}}`;

const ABOUT_PICTURE = `{{#if section.image}}<img src="{{url section.image}}" alt="{{section.imageAlt}}">{{else}}{{> placeholder}}{{/if}}`;

/** Picture and text side by side, the picture on the right. */
const ABOUT_SIDE = `{{#define about}}
<section class="sf-section dz-about dz-about--side" id="{{section.anchor}}">
  <div class="sf-container dz-about__grid">
    <div class="dz-about__text">
      <p class="sf-eyebrow">{{section.eyebrow}}</p>
      <h2 class="sf-title">{{section.title}}</h2>
      <div class="sf-prose">{{#each section.paragraphs}}<p>{{this}}</p>{{/each}}</div>
      ${ABOUT_EXTRAS}
    </div>
    <div class="dz-about__media sf-media">${ABOUT_PICTURE}</div>
  </div>
</section>
{{/define}}`;

/** A wide picture, then the text in a narrow column. */
const ABOUT_WIDE = `{{#define about}}
<section class="sf-section dz-about dz-about--wide" id="{{section.anchor}}">
  <div class="sf-container">
    <div class="dz-about__media sf-media">${ABOUT_PICTURE}</div>
    <div class="dz-about__text">
      <p class="sf-eyebrow">{{section.eyebrow}}</p>
      <h2 class="sf-title">{{section.title}}</h2>
      <div class="sf-prose">{{#each section.paragraphs}}<p>{{this}}</p>{{/each}}</div>
      ${ABOUT_EXTRAS}
    </div>
  </div>
</section>
{{/define}}`;

const SERVICES_MORE = `{{#if section.moreHref}}<p class="dz-more"><a class="sf-btn sf-btn--outline" href="{{url section.moreHref}}">Voir toutes nos prestations</a></p>{{/if}}`;

/** Numbered tiles in a grid. */
const SERVICES_TILES = `{{#define services}}
<section class="sf-section dz-services dz-services--tiles" id="{{section.anchor}}">
  <div class="sf-container">
    ${SECTION_HEADING}
    <ul class="dz-tiles">
      {{#each section.items}}
      <li class="dz-tile">
        <span class="dz-tile__number" aria-hidden="true">{{@number}}</span>
        <h3 class="dz-tile__title">{{this.title}}</h3>
        {{#if this.description}}<p class="dz-tile__text">{{this.description}}</p>{{/if}}
        {{#if this.price}}<p class="sf-chip">{{this.price}}</p>{{/if}}
      </li>
      {{/each}}
    </ul>
    ${SERVICES_MORE}
  </div>
</section>
{{/define}}`;

/** One row per service, the price on the right. */
const SERVICES_ROWS = `{{#define services}}
<section class="sf-section dz-services dz-services--rows" id="{{section.anchor}}">
  <div class="sf-container dz-services__grid">
    ${SECTION_HEADING}
    <ol class="dz-rows">
      {{#each section.items}}
      <li class="dz-row">
        <div class="dz-row__text">
          <h3 class="dz-row__title">{{this.title}}</h3>
          {{#if this.description}}<p class="dz-row__desc">{{this.description}}</p>{{/if}}
        </div>
        {{#if this.price}}<p class="dz-row__price">{{this.price}}</p>{{/if}}
      </li>
      {{/each}}
    </ol>
    ${SERVICES_MORE}
  </div>
</section>
{{/define}}`;

const CONTACT_DETAILS = `<ul class="dz-details">
        {{#if section.phone}}<li class="dz-detail"><span class="dz-detail__label">Téléphone</span><a class="dz-detail__value" href="tel:{{section.phoneHref}}">{{section.phone}}</a></li>{{/if}}
        {{#if section.email}}<li class="dz-detail"><span class="dz-detail__label">E-mail</span><a class="dz-detail__value" href="mailto:{{section.email}}">{{section.email}}</a></li>{{/if}}
        {{#if section.address}}<li class="dz-detail"><span class="dz-detail__label">Adresse</span><span class="dz-detail__value">{{section.address}}</span></li>{{/if}}
        {{#if section.hours}}<li class="dz-detail"><span class="dz-detail__label">Horaires</span><span class="dz-detail__value">{{section.hours}}</span></li>{{/if}}
        {{#if whatsapp}}<li class="dz-detail"><span class="dz-detail__label">WhatsApp</span><a class="dz-detail__value" href="{{url whatsapp.href}}" target="_blank" rel="noopener noreferrer">{{whatsapp.number}}</a></li>{{/if}}
      </ul>`;

/** The details beside the form (the form first on a phone in `formFirst`). */
function contact(formFirst: boolean): string {
  const form = `<div class="dz-contact__form">{{> contact-form}}</div>`;
  const details = `<div class="dz-contact__details">${CONTACT_DETAILS}</div>`;
  return `{{#define contact}}
<section class="sf-section dz-contact" id="{{section.anchor}}">
  <div class="sf-container">
    ${SECTION_HEADING}
    <div class="dz-contact__grid">
      ${formFirst ? form + details : details + form}
    </div>
  </div>
</section>
{{/define}}`;
}

const CTA = `{{#define cta}}
<section class="dz-cta" id="{{section.anchor}}">
  <div class="sf-container dz-cta__inner">
    <div>
      <p class="sf-eyebrow dz-cta__eyebrow">{{section.eyebrow}}</p>
      <h2 class="dz-cta__title">{{section.title}}</h2>
      {{#if section.intro}}<p class="dz-cta__text">{{section.intro}}</p>{{/if}}
    </div>
    <div class="dz-cta__actions">
      <a class="sf-btn sf-btn--light" href="{{url section.ctaHref}}">{{section.ctaLabel}}</a>
      {{#if section.moreLabel}}<a class="sf-btn sf-btn--ghost" href="{{url section.moreHref}}">{{section.moreLabel}}</a>{{/if}}
    </div>
  </div>
</section>
{{/define}}`;

const FOOTER_LINKS = `{{#if shopMenu}}
      <nav class="dz-footer__col" aria-labelledby="dz-footer-shop">
        <h2 class="dz-footer__title" id="dz-footer-shop">Boutique</h2>
        <ul class="dz-footer__list">
          {{#each shopMenu}}<li><a class="dz-footer__link" href="{{url this.href}}">{{this.name}}</a></li>{{/each}}
          <li><a class="dz-footer__link" href="/boutique">Tous les produits</a></li>
        </ul>
      </nav>
      {{/if}}
      <nav class="dz-footer__col" aria-labelledby="dz-footer-pages">
        <h2 class="dz-footer__title" id="dz-footer-pages">Informations</h2>
        <ul class="dz-footer__list">
          {{#each nav}}<li><a class="dz-footer__link" href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
          {{#each infoLinks}}<li><a class="dz-footer__link" href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
        </ul>
      </nav>
      {{#if contact}}
      <div class="dz-footer__col">
        <h2 class="dz-footer__title">Contact</h2>
        <ul class="dz-footer__list">
          {{#if contact.address}}<li>{{contact.address}}</li>{{/if}}
          {{#if contact.phone}}<li><a class="dz-footer__link" href="tel:{{contact.phoneHref}}">{{contact.phone}}</a></li>{{/if}}
          {{#if contact.email}}<li><a class="dz-footer__link" href="mailto:{{contact.email}}">{{contact.email}}</a></li>{{/if}}
          {{#if contact.hours}}<li>{{contact.hours}}</li>{{/if}}
        </ul>
      </div>
      {{/if}}`;

const FOOTER_BOTTOM = `<div class="dz-footer__bottom">
      <p>© {{site.year}} {{site.name}}. Tous droits réservés.</p>
      <nav aria-label="Informations légales">
        <ul class="dz-footer__legal">
          {{#each legalLinks}}<li><a class="dz-footer__link" href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
        </ul>
      </nav>
    </div>`;

const FOOTER_BRAND = `<div class="dz-footer__brand">
        {{#if site.logo}}<img class="dz-footer__logo" src="{{url site.logo}}" alt="{{site.logoAlt}}">{{/if}}
        <p class="dz-footer__name">{{site.name}}</p>
        {{#if section.text}}<p class="dz-footer__text">{{section.text}}</p>{{/if}}
        {{> socials}}
      </div>`;

/** `columns`: the brand in the first column; `centered`: the brand centred above the links. */
function footer(kind: 'columns' | 'centered'): string {
  const top = kind === 'centered' ? FOOTER_BRAND : '';
  const first = kind === 'columns' ? FOOTER_BRAND : '';
  return `{{#define footer}}
<footer class="dz-footer dz-footer--${kind}" id="{{section.anchor}}">
  <div class="sf-container">
    ${top}
    <div class="dz-footer__grid">
      ${first}
      ${FOOTER_LINKS}
    </div>
    ${FOOTER_BOTTOM}
  </div>
</footer>
{{/define}}`;
}

interface StubLayout {
  id: string;
  /** The header's modifier class (`dz-header--…`), styled by the layout's CSS. */
  header: string;
  reassuranceFirst: boolean;
  blocks: string[];
  css: string;
}

/** CSS shared by the three layouts: the `dz-` components. */
const COMMON_CSS = `.dz-heading{max-width:44rem;margin:0 0 2.5rem;}
.dz-heading__intro{color:var(--sf-ink-muted);margin-top:.75rem;}
.dz-more{margin-top:2rem;}
.dz-slide{position:relative;}
.dz-slide__title{font-family:var(--sf-font-heading);font-weight:var(--sf-display-weight);font-size:clamp(2rem,5vw,3.5rem);line-height:1.1;letter-spacing:var(--sf-heading-tracking);text-transform:var(--sf-heading-case);margin:.5rem 0 1rem;}
.dz-slide__lead{font-size:1.125rem;color:var(--sf-ink-muted);max-width:36rem;}
.dz-slide__actions{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:1.75rem;}
.dz-slide__media{overflow:hidden;border-radius:var(--sf-radius-image);background:var(--sf-surface-deep);}
.dz-slide__media img,.dz-about__media img{display:block;width:100%;height:100%;object-fit:cover;}
.dz-highlights{background:var(--sf-surface-alt);border-block:1px solid var(--sf-border);}
.dz-highlights__list{display:grid;gap:1.5rem;padding-block:2rem;list-style:none;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));}
.dz-highlight__title{font-size:1rem;font-weight:600;}
.dz-highlight__text{color:var(--sf-ink-muted);font-size:.9375rem;margin-top:.25rem;}
.dz-about__grid{display:grid;gap:2.5rem;align-items:center;}
.dz-about__media{overflow:hidden;border-radius:var(--sf-radius-image);aspect-ratio:var(--sf-ratio-about);background:var(--sf-surface-deep);}
.dz-points{display:grid;gap:1rem;list-style:none;padding:0;margin-top:1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));}
.dz-point{border-top:2px solid var(--sf-primary);padding-top:.75rem;}
.dz-point__title{font-size:1rem;font-weight:600;}
.dz-point__text{color:var(--sf-ink-muted);font-size:.9375rem;margin-top:.25rem;}
.dz-tiles{display:grid;gap:1.25rem;list-style:none;padding:0;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));}
.dz-tile{background:var(--sf-surface);border:1px solid var(--sf-border);border-radius:var(--sf-radius);padding:1.75rem;}
.dz-tile__number{display:block;font-family:var(--sf-font-heading);font-size:1.75rem;color:var(--sf-accent-ink);margin-bottom:.75rem;}
.dz-tile__title{font-size:1.125rem;font-weight:600;margin-bottom:.5rem;}
.dz-tile__text{color:var(--sf-ink-muted);}
.dz-services__grid{display:grid;gap:2rem;}
.dz-rows{list-style:none;padding:0;border-top:1px solid var(--sf-border);}
.dz-row{display:flex;justify-content:space-between;align-items:baseline;gap:1rem;padding:1.25rem 0;border-bottom:1px solid var(--sf-border);}
.dz-row__title{font-size:1.125rem;font-weight:600;}
.dz-row__desc{color:var(--sf-ink-muted);margin-top:.25rem;}
.dz-row__price{font-weight:600;white-space:nowrap;}
.dz-contact__grid{display:grid;gap:2rem;}
.dz-details{list-style:none;padding:0;display:grid;gap:1rem;}
.dz-detail{display:flex;flex-direction:column;gap:.25rem;padding:1rem 1.25rem;border:1px solid var(--sf-border);border-radius:var(--sf-radius);background:var(--sf-surface);}
.dz-detail__label{font-size:.8125rem;text-transform:uppercase;letter-spacing:.08em;color:var(--sf-ink-muted);}
.dz-detail__value{font-weight:600;color:var(--sf-ink);overflow-wrap:anywhere;}
a.dz-detail__value{display:inline-block;min-height:44px;line-height:44px;}
.dz-cta{background:var(--sf-band);color:var(--sf-on-band);padding-block:clamp(3rem,7vw,5rem);}
.dz-cta__inner{display:grid;gap:1.5rem;align-items:center;}
.dz-cta__eyebrow{color:var(--sf-on-band);opacity:.85;}
.dz-cta__title{font-family:var(--sf-font-heading);font-size:clamp(1.75rem,4vw,2.5rem);line-height:1.15;color:var(--sf-on-band);}
.dz-cta__text{margin-top:.75rem;max-width:36rem;}
.dz-cta__actions{display:flex;flex-wrap:wrap;gap:.75rem;}
.dz-footer{background:var(--sf-surface-alt);border-top:1px solid var(--sf-border);padding-top:3.5rem;}
.dz-footer__grid{display:grid;gap:2rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));}
.dz-footer__name{font-family:var(--sf-font-heading);font-size:1.25rem;font-weight:var(--sf-heading-weight);}
.dz-footer__text{color:var(--sf-ink-muted);margin-top:.5rem;}
.dz-footer__logo{max-height:56px;width:auto;margin-bottom:.75rem;}
.dz-footer__title{font-size:.875rem;text-transform:uppercase;letter-spacing:.08em;margin-bottom:.75rem;}
.dz-footer__list,.dz-footer__legal{list-style:none;padding:0;color:var(--sf-ink-muted);}
.dz-footer__link{display:inline-block;min-width:44px;min-height:44px;line-height:44px;color:var(--sf-ink);}
.dz-footer__bottom{display:flex;flex-wrap:wrap;justify-content:space-between;gap:1rem;margin-top:2.5rem;padding-block:1.25rem;border-top:1px solid var(--sf-border);color:var(--sf-ink-muted);font-size:.875rem;}
.dz-footer__legal{display:flex;flex-wrap:wrap;gap:0 1.25rem;}
@media (min-width:768px){
.dz-about__grid{grid-template-columns:1fr 1fr;}
.dz-contact__grid{grid-template-columns:2fr 3fr;}
.dz-cta__inner{grid-template-columns:2fr 1fr;}
.dz-cta__actions{justify-content:flex-end;}
}`;

/** « Atelier »: split hero, side about, tiles, columns footer; reassurance after the sections. */
const ATELIER: StubLayout = {
  id: 'atelier',
  header: 'line',
  reassuranceFirst: false,
  blocks: [HERO, SLIDE_SPLIT, ABOUT_SIDE, SERVICES_TILES, contact(false), CTA, footer('columns')],
  css: `.dz-header--line{border-bottom:1px solid var(--sf-border);}
.dz-slide--split{background:var(--sf-surface-alt);padding-block:clamp(2.5rem,6vw,5rem);}
.dz-slide__grid{display:grid;gap:2rem;align-items:center;}
.dz-slide--split .dz-slide__media{aspect-ratio:4 / 3;}
@media (min-width:768px){.dz-slide__grid{grid-template-columns:1fr 1fr;}}`,
};

/** « Galerie »: stacked hero, wide about, rows, centred footer; reassurance under the hero. */
const GALERIE: StubLayout = {
  id: 'galerie',
  header: 'center',
  reassuranceFirst: true,
  blocks: [HERO, SLIDE_STACKED, ABOUT_WIDE, SERVICES_ROWS, contact(true), CTA, footer('centered')],
  css: `.dz-slide--stacked{text-align:center;padding-top:clamp(2.5rem,6vw,4.5rem);}
.dz-slide--stacked .dz-slide__lead{margin-inline:auto;}
.dz-slide--stacked .dz-slide__actions{justify-content:center;}
.dz-slide--stacked .dz-slide__media{aspect-ratio:21 / 9;margin-top:2.5rem;}
.dz-about--wide .dz-about__media{aspect-ratio:var(--sf-ratio-wide);margin-bottom:2.5rem;}
.dz-about--wide .dz-about__text{max-width:46rem;margin-inline:auto;}
.dz-footer--centered .dz-footer__brand{text-align:center;margin-bottom:2.5rem;}
.dz-footer--centered .sf-socials{justify-content:center;}
@media (min-width:992px){
.dz-header--center .dz-nav{margin-inline:auto;}
.dz-services__grid{grid-template-columns:1fr 2fr;align-items:start;}
}`,
};

/** « Horizon »: picture hero with a text card, side about, rows, columns footer. */
const HORIZON: StubLayout = {
  id: 'horizon',
  header: 'band',
  reassuranceFirst: false,
  blocks: [HERO, SLIDE_CARD, ABOUT_SIDE, SERVICES_ROWS, contact(false), CTA, footer('columns')],
  css: `.dz-header--band{box-shadow:var(--sf-shadow);}
.dz-slide--card .dz-slide__media{aspect-ratio:16 / 9;max-height:70vh;border-radius:0;width:100%;}
.dz-slide__card{background:var(--sf-surface);border:1px solid var(--sf-border);border-radius:var(--sf-radius);padding:1.75rem;margin-top:-3rem;position:relative;max-width:40rem;box-shadow:var(--sf-shadow);}
.dz-slide--card{padding-bottom:2.5rem;}
@media (max-width:767px){.dz-slide__card{margin-top:1rem;}}`,
};

export const STUB_LAYOUTS: readonly StubLayout[] = [ATELIER, GALERIE, HORIZON];

/**
 * Style moods over the theme (shape, case and spacing only: the colours stay the theme's and the
 * client's palette, so the contrast the standard template passes stays the same).
 */
export const STUB_MOODS: readonly { id: string; css: string }[] = [
  {
    id: 'doux',
    css: `:root{--sf-radius:14px;--sf-radius-button:999px;--sf-radius-image:22px;--sf-button-case:none;--sf-button-tracking:.01em;--sf-nav-case:none;}`,
  },
  {
    id: 'net',
    css: `:root{--sf-radius:0px;--sf-radius-button:0px;--sf-radius-image:0px;--sf-button-case:uppercase;--sf-button-tracking:.1em;--sf-nav-case:uppercase;--sf-heading-case:uppercase;--sf-heading-tracking:.02em;}
.dz-tile,.dz-detail{border-width:2px;}`,
  },
  {
    id: 'ample',
    css: `:root{--sf-space:clamp(5rem,10vw,8rem);--sf-radius:6px;--sf-radius-button:6px;--sf-radius-image:6px;}
.dz-heading{margin-bottom:3.5rem;}
.dz-slide__title{font-size:clamp(2.25rem,6vw,4.25rem);}`,
  },
  {
    id: 'carte',
    css: `:root{--sf-radius:10px;--sf-radius-button:10px;--sf-radius-image:10px;}
.dz-tile,.dz-detail{box-shadow:var(--sf-shadow);border-color:transparent;}
.dz-point{border-top:0;border-left:3px solid var(--sf-primary);padding:0 0 0 .75rem;}`,
  },
];

/** FNV-1a of a text, for a stable pick. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) {
    value ^= char.codePointAt(0)!;
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

/**
 * The stub's design number `index` (0, 1, 2…: the designs already made for the site) for a
 * business: the layout and mood start from the name's hash and move on with each new design, so
 * the 12 combinations come round before any repeats.
 */
export function stubDesign(businessName: string, index: number): SiteDesignFiles & { id: string } {
  const start = hash(businessName.trim().toLowerCase());
  const combos = STUB_LAYOUTS.length * STUB_MOODS.length;
  const combo = (start + Math.max(0, index)) % combos;
  const layout = STUB_LAYOUTS[combo % STUB_LAYOUTS.length];
  const mood = STUB_MOODS[Math.floor(combo / STUB_LAYOUTS.length)];
  return {
    id: `${layout.id}-${mood.id}`,
    html: `${skeleton(layout)}${layout.blocks.join('\n')}\n`,
    css: `${COMMON_CSS}\n${layout.css}\n${mood.css}\n`,
  };
}
