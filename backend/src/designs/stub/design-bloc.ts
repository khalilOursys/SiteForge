import {
  crumbs,
  infoCss,
  infoDefines,
  MENU_ICON,
  mobileMenu,
  navItems,
  NEXT_ICON,
  pageBand,
  PHONE_ICON,
  PREV_ICON,
  reassurance,
  SKIP_LINK,
} from './stub-blocks';
import type { StubDesignSource } from './stub-designs';

// Stub design « bloc » (step 37, T071, part H): a poster. Thick black borders and hard shadows,
// uppercase headings, the announcement on the client's primary colour, the logo in a black block
// and a « Menu » text button, the hero's huge title above a framed picture, highlights as numbered
// boxes, services as boxes with a black price tag, categories as a board of large rows, product
// cards with a hard shadow, the filters on the right, a black footer with the name across it.

const P = 'bk';

const HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{{> head}}
</head>
<body class="dz dz--bloc" data-theme="{{theme}}">
${SKIP_LINK}
{{#if announcement}}
<aside class="bk-strip" aria-label="Informations pratiques">
  <p>{{#if announcement.city}}<span>{{announcement.city}}</span>{{/if}}{{#if announcement.phone}}<span>Appelez-nous au <a href="tel:{{announcement.phoneHref}}">{{announcement.phone}}</a></span>{{/if}}</p>
</aside>
{{/if}}
<header class="bk-head" data-sf="header">
  <a class="bk-head__brand" href="/">{{#if site.logo}}<img src="{{url site.logo}}" alt="{{site.logoAlt}}">{{else}}<span>{{site.name}}</span>{{/if}}</a>
  <nav class="bk-nav" aria-label="Navigation principale">
    <ul class="bk-nav__list">
      ${navItems(P)}
    </ul>
  </nav>
  <div class="bk-head__tools">
    {{#if contact.phone}}<a class="bk-head__phone" href="tel:{{contact.phoneHref}}">${PHONE_ICON}<span class="sf-visually-hidden">Appeler le {{contact.phone}}</span></a>{{/if}}
    {{#if site.shop}}{{> search}}{{> account-link}}{{> cart}}{{/if}}
  </div>
  <button class="bk-head__menu" type="button" aria-controls="sf-menu" aria-expanded="false" data-sf-open="sf-menu">${MENU_ICON}<span>Menu</span></button>
</header>
${mobileMenu(P)}
{{#if site.shop}}{{> shop-dialogs}}{{/if}}
<main id="sf-main" tabindex="-1">
${pageBand(P)}
{{> sections}}
${reassurance(P)}
</main>
{{> footer}}

{{#define hero}}
<section class="bk-hero" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  {{#if section.multiple}}
  <div class="bk-hero__slider" data-sf="slider" data-sf-loop data-sf-dot-label="Diapositive" role="region" aria-roledescription="carrousel" aria-label="À la une">
    <div class="bk-hero__track" data-sf-track>
      {{#each section.slides}}
      <div class="bk-hero__slide" id="{{this.anchor}}" role="group" aria-roledescription="diapositive" aria-label="{{this.label}}">{{> hero-slide}}</div>
      {{/each}}
    </div>
    <div class="bk-hero__bar">
      <div class="bk-dots" data-sf-dots></div>
      <div class="bk-arrows" data-sf-nav>
        <button class="bk-square" type="button" data-sf-prev aria-label="Diapositive précédente">${PREV_ICON}</button>
        <button class="bk-square" type="button" data-sf-next aria-label="Diapositive suivante">${NEXT_ICON}</button>
      </div>
    </div>
  </div>
  {{else}}
  {{#each section.slides}}{{> hero-slide}}{{/each}}
  {{/if}}
  {{#if section.highlights}}
  <h2 class="sf-visually-hidden">Nos points forts</h2>
  <ol class="bk-boxes">
    {{#each section.highlights}}
    <li class="bk-box">
      <h3>{{this.title}}</h3>
      {{#if this.text}}<p>{{this.text}}</p>{{/if}}
    </li>
    {{/each}}
  </ol>
  {{/if}}
</section>
{{/define}}

{{#define hero-slide}}
<div class="bk-slide">
  <div class="bk-slide__text">
    {{#if site.tagline}}<p class="bk-tag">{{site.tagline}}</p>{{/if}}
    {{#if this.first}}<h1 class="bk-slide__title">{{this.title}}</h1>{{else}}<h2 class="bk-slide__title">{{this.title}}</h2>{{/if}}
    {{#if this.subtitle}}<p class="bk-slide__lead">{{this.subtitle}}</p>{{/if}}
    <div class="bk-actions">
      {{#if this.ctaLabel}}<a class="bk-button" href="{{url this.ctaHref}}">{{this.ctaLabel}}</a>{{/if}}
      {{#if this.moreLabel}}<a class="bk-button bk-button--ghost" href="{{url this.moreHref}}">{{this.moreLabel}}</a>{{/if}}
    </div>
  </div>
  <div class="bk-frame bk-slide__media">{{#if this.image}}<img src="{{url this.image}}" alt="{{this.imageAlt}}" loading="{{this.loading}}">{{else}}{{> placeholder}}{{/if}}</div>
</div>
{{/define}}

{{#define about}}
<section class="bk-about" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="bk-frame bk-about__media" data-sf="reveal" data-sf-anim="slide-left">{{#if section.image}}<img src="{{url section.image}}" alt="{{section.imageAlt}}">{{else}}{{> placeholder}}{{/if}}</div>
  <div class="bk-about__card">
    <p class="bk-tag">{{section.eyebrow}}</p>
    <h2 class="bk-title">{{section.title}}</h2>
    {{#each section.paragraphs}}<p>{{this}}</p>{{/each}}
    {{#if section.moreHref}}<a class="bk-button" href="{{url section.moreHref}}">En savoir plus</a>{{/if}}
  </div>
  {{#if section.values}}
  <ol class="bk-boxes bk-about__values">
    {{#each section.values}}
    <li class="bk-box">
      <h3>{{this.title}}</h3>
      {{#if this.text}}<p>{{this.text}}</p>{{/if}}
    </li>
    {{/each}}
  </ol>
  {{/if}}
</section>
{{/define}}

{{#define services}}
<section class="bk-services" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="bk-heading">
    <p class="bk-tag">{{section.eyebrow}}</p>
    <h2 class="bk-title">{{section.title}}</h2>
    {{#if section.intro}}<p class="bk-heading__intro">{{section.intro}}</p>{{/if}}
  </div>
  <ul class="bk-services__grid" data-sf="reveal" data-sf-anim="stagger">
    {{#each section.items}}
    <li class="bk-service">
      <h3>{{this.title}}</h3>
      {{#if this.description}}<p>{{this.description}}</p>{{/if}}
      {{#if this.price}}<p class="bk-service__price">{{this.price}}</p>{{/if}}
    </li>
    {{/each}}
  </ul>
  {{#if section.moreHref}}<a class="bk-button" href="{{url section.moreHref}}">Voir toutes nos prestations</a>{{/if}}
</section>
{{/define}}

{{#define contact}}
<section class="bk-contact" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="bk-heading">
    <p class="bk-tag">{{section.eyebrow}}</p>
    <h2 class="bk-title">{{section.title}}</h2>
    {{#if section.intro}}<p class="bk-heading__intro">{{section.intro}}</p>{{/if}}
  </div>
  <div class="bk-contact__grid">
    <ul class="bk-contact__rows">
      {{#if section.phone}}<li><span class="bk-contact__label">Téléphone</span> <span class="bk-contact__value"><a href="tel:{{section.phoneHref}}">{{section.phone}}</a>{{#if section.hours}} <span>{{section.hours}}</span>{{/if}}</span></li>{{/if}}
      {{#if section.email}}<li><span class="bk-contact__label">E-mail</span> <span class="bk-contact__value"><a href="mailto:{{section.email}}">{{section.email}}</a></span></li>{{/if}}
      {{#if section.address}}<li><span class="bk-contact__label">Adresse</span> <span class="bk-contact__value">{{section.address}}</span></li>{{/if}}
      {{#if whatsapp}}<li><span class="bk-contact__label">WhatsApp</span> <span class="bk-contact__value"><a href="{{url whatsapp.href}}" target="_blank" rel="noopener noreferrer">{{whatsapp.number}}</a></span></li>{{/if}}
      {{#if section.hours}}{{#if section.phone}}{{else}}<li><span class="bk-contact__label">Horaires</span> <span class="bk-contact__value">{{section.hours}}</span></li>{{/if}}{{/if}}
    </ul>
    <div class="bk-contact__form">{{> contact-form}}</div>
  </div>
</section>
{{/define}}

{{#define cta}}
<section class="bk-cta" id="{{section.anchor}}">
  <p class="bk-cta__eyebrow">{{section.eyebrow}}</p>
  <h2 class="bk-cta__title">{{section.title}}</h2>
  {{#if section.intro}}<p class="bk-cta__text">{{section.intro}}</p>{{/if}}
  <div class="bk-actions">
    <a class="bk-button bk-button--paper" href="{{url section.ctaHref}}">{{section.ctaLabel}}</a>
    {{#if section.moreLabel}}<a class="bk-button bk-button--line" href="{{url section.moreHref}}">{{section.moreLabel}}</a>{{/if}}
  </div>
</section>
{{/define}}

{{#define footer}}
<footer class="bk-foot" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="bk-foot__grid">
    <div class="bk-foot__brand">
      {{#if site.logo}}<img class="bk-foot__logo" src="{{url site.logo}}" alt="{{site.logoAlt}}">{{/if}}
      {{#if section.text}}<p>{{section.text}}</p>{{/if}}
      {{> socials}}
    </div>
    {{#if shopMenu}}
    <nav class="bk-foot__col" aria-labelledby="sf-footer-shop">
      <h2 id="sf-footer-shop">Boutique</h2>
      <ul>
        {{#each shopMenu}}<li><a href="{{url this.href}}">{{this.name}}</a></li>{{/each}}
        <li><a href="/boutique">Tous les produits</a></li>
      </ul>
    </nav>
    {{/if}}
    <nav class="bk-foot__col" aria-labelledby="sf-footer-pages">
      <h2 id="sf-footer-pages">Informations</h2>
      <ul>
        {{#each nav}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
        {{#each infoLinks}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
      </ul>
    </nav>
    {{#if contact}}
    <div class="bk-foot__col">
      <h2>Contact</h2>
      <ul>
        {{#if contact.address}}<li>{{contact.address}}</li>{{/if}}
        {{#if contact.phone}}<li><a href="tel:{{contact.phoneHref}}">{{contact.phone}}</a></li>{{/if}}
        {{#if contact.email}}<li><a href="mailto:{{contact.email}}">{{contact.email}}</a></li>{{/if}}
        {{#if contact.hours}}<li>Horaires : {{contact.hours}}</li>{{/if}}
      </ul>
    </div>
    {{/if}}
  </div>
  <p class="bk-foot__name">{{site.name}}</p>
  <div class="bk-foot__base">
    <nav aria-label="Informations légales">
      <ul>
        {{#each legalLinks}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
      </ul>
    </nav>
    <p>© {{site.year}} {{site.name}}. Tous droits réservés.</p>
    {{#if site.domain}}<p>{{site.domain}}</p>{{/if}}
  </div>
</footer>
{{/define}}

{{#define product-card}}
<li class="bk-card" data-sf-card>
  <div class="bk-card__media">
    {{#if this.image}}<img class="bk-card__img" src="{{url this.image}}" alt="{{this.imageAlt}}" loading="lazy">{{#if this.image2}}<img class="bk-card__img2" src="{{url this.image2}}" alt="" loading="lazy">{{/if}}{{else}}{{> placeholder}}{{/if}}
  </div>
  <div class="bk-card__flags">
    {{#if this.discount}}<span class="bk-flag bk-flag--sale"><span class="sf-visually-hidden">Remise </span>{{this.discount}}</span>{{/if}}
    {{#if this.isNew}}<span class="bk-flag">Nouveau</span>{{/if}}
    {{#if this.inStock}}{{else}}<span class="bk-flag bk-flag--out">Épuisé</span>{{/if}}
  </div>
  <div class="bk-card__body">
    {{#if this.category}}<p class="bk-card__cat">{{this.category}}</p>{{/if}}
    <h3 class="bk-card__name"><a href="{{url this.href}}">{{this.name}}</a></h3>
    <p class="bk-card__price"><span>{{this.price}}</span>{{#if this.compareAt}} <s><span class="sf-visually-hidden">au lieu de </span>{{this.compareAt}}</s>{{/if}}</p>
  </div>
  <div class="bk-card__actions">{{> quick-add}}{{> quick-view}}</div>
</li>
{{/define}}

{{#define categories}}
<section class="bk-board" id="{{section.anchor}}">
  <div class="bk-heading">
    <p class="bk-tag">{{section.eyebrow}}</p>
    <h2 class="bk-title">{{section.title}}</h2>
  </div>
  <ul class="bk-board__rows">
    {{#each section.categories}}
    <li class="bk-board__row">
      <div class="bk-board__thumb">{{#if this.image}}<img src="{{url this.image}}" alt="" loading="lazy">{{else}}{{> placeholder}}{{/if}}</div>
      <h3 class="bk-board__name"><a href="{{url this.href}}">{{this.name}}</a></h3>
      {{#if this.description}}<p class="bk-board__desc">{{this.description}}</p>{{/if}}
      <span class="bk-board__count">{{this.countLabel}}</span>
    </li>
    {{/each}}
  </ul>
  <a class="bk-button" href="{{url section.href}}">Tous les produits</a>
</section>
{{/define}}

{{#define shop}}
<section class="bk-shop" id="{{section.anchor}}">
  <div class="bk-heading">
    <p class="bk-tag">{{section.eyebrow}}</p>
    <h2 class="bk-title">{{section.title}}</h2>
    <p class="bk-heading__intro">{{section.intro}}</p>
  </div>
  <ul class="bk-grid">
    {{#each section.products}}{{> product-card}}{{/each}}
  </ul>
  <a class="bk-button" href="{{url section.href}}">Voir toute la boutique</a>
</section>
{{/define}}

{{#define arrivals}}
<section class="bk-new" id="{{section.anchor}}">
  <div data-sf="tabs">
    <div class="bk-heading">
      <p class="bk-tag">{{section.eyebrow}}</p>
      <h2 class="bk-title" id="{{section.anchor}}-title">{{section.title}}</h2>
      <p class="bk-heading__intro">{{section.intro}}</p>
    </div>
    {{#if section.tabs}}
    <div class="bk-tabs" role="tablist" aria-labelledby="{{section.anchor}}-title" data-sf-tablist hidden>
      {{#each section.categories}}<button class="bk-tab" type="button" role="tab" id="{{this.tabId}}" aria-controls="{{this.panelId}}" aria-selected="{{#if this.selected}}true{{else}}false{{/if}}">{{this.name}} <span>{{this.count}}</span></button>{{/each}}
    </div>
    {{/if}}
    {{#each section.categories}}
    <div class="bk-new__panel" id="{{this.panelId}}" data-sf-tabpanel>
      <div class="bk-rail" data-sf="slider">
        <div class="bk-rail__bar">
          <p class="bk-rail__label">{{this.label}}</p>
          <div class="bk-arrows" data-sf-nav>
            <button class="bk-square" type="button" data-sf-prev aria-label="Produits précédents">${PREV_ICON}</button>
            <button class="bk-square" type="button" data-sf-next aria-label="Produits suivants">${NEXT_ICON}</button>
          </div>
        </div>
        <ul class="bk-rail__track" data-sf-track>
          {{#each this.products}}{{> product-card}}{{/each}}
        </ul>
        <div class="bk-dots" data-sf-dots></div>
      </div>
      <a class="bk-button bk-button--ghost" href="{{url this.href}}">Tout le rayon {{this.name}}</a>
    </div>
    {{/each}}
  </div>
</section>
{{/define}}

{{#define brands}}
<section class="bk-brands" id="{{section.anchor}}">
  <div class="bk-rail" data-sf="slider">
    <div class="bk-heading">
      <p class="bk-tag">{{section.eyebrow}}</p>
      <h2 class="bk-title" id="{{section.anchor}}-title">{{section.title}}</h2>
      <p class="bk-heading__intro">{{section.intro}}</p>
    </div>
    <div class="bk-rail__bar">
      <div class="bk-dots" data-sf-dots></div>
      <div class="bk-arrows" data-sf-nav>
        <button class="bk-square" type="button" data-sf-prev aria-label="Marques précédentes">${PREV_ICON}</button>
        <button class="bk-square" type="button" data-sf-next aria-label="Marques suivantes">${NEXT_ICON}</button>
      </div>
    </div>
    <ul class="bk-rail__track" data-sf-track tabindex="0" aria-labelledby="{{section.anchor}}-title">
      {{#each section.brands}}
      <li class="bk-brand">
        <div class="bk-brand__media">{{#if this.image}}<img src="{{url this.image}}" alt="{{this.imageAlt}}" loading="lazy">{{else}}{{> placeholder}}{{/if}}</div>
        <span class="bk-brand__initials" aria-hidden="true">{{this.initials}}</span>
        <h3>{{this.name}}</h3>
        {{#if this.text}}<p>{{this.text}}</p>{{/if}}
        {{#if this.place}}<p class="bk-brand__place">{{this.place}}</p>{{/if}}
      </li>
      {{/each}}
    </ul>
  </div>
</section>
{{/define}}

{{#define listing}}
<section class="bk-listing" id="{{section.anchor}}">
  ${crumbs(P, 'section.breadcrumbs', '{{section.title}}')}
  <div class="bk-listing__top">
    <h1 class="bk-listing__title">{{section.title}}</h1>
    {{#if section.intro}}<p class="bk-heading__intro">{{section.intro}}</p>{{/if}}
  </div>
  {{#if section.shopEmpty}}
  <div class="bk-panel">
    <h2>Aucun produit en vente pour le moment</h2>
    <p>Revenez bientôt : la boutique se prépare.</p>
  </div>
  {{else}}
  <div class="bk-listing__layout">
    <div class="bk-listing__main">
      <div class="bk-listing__tools">
        <p class="bk-listing__count">Affichage de <strong>{{section.countLabel}}</strong></p>
        <button class="bk-listing__open bk-button bk-button--ghost" type="button" aria-controls="sf-filterpanel" aria-expanded="false" data-sf-open="sf-filterpanel">Filtres</button>
        {{> shop-sort}}
      </div>
      <div class="bk-listing__active">
        <span>Filtres actifs :</span>
        {{#if section.activeFilters}}
        <ul>
          {{#each section.activeFilters}}<li><a href="{{url this.href}}"><span>{{this.label}}</span><span aria-hidden="true">×</span><span class="sf-visually-hidden"> (retirer)</span></a></li>{{/each}}
        </ul>
        <a class="bk-listing__reset" href="{{url section.resetHref}}">Tout effacer</a>
        {{else}}
        <span>Tous les produits affichés</span>
        {{/if}}
      </div>
      <h2 class="sf-visually-hidden">Produits</h2>
      {{#if section.empty}}
      <div class="bk-panel">
        <h3>Aucun produit ne correspond à vos filtres</h3>
        <p>Essayez un autre mot-clé, ou <a href="{{url section.resetHref}}">réinitialisez les filtres</a>.</p>
      </div>
      {{else}}
      <ul class="bk-grid bk-grid--three">
        {{#each section.products}}{{> product-card}}{{/each}}
      </ul>
      {{/if}}
    </div>
    <div class="bk-listing__side" id="sf-filterpanel" data-sf="drawer">
      <div class="bk-listing__panel" role="region" aria-labelledby="sf-filterpanel-title">
        <div class="bk-listing__panelhead">
          <h2 id="sf-filterpanel-title">Filtres</h2>
          <button class="bk-square bk-listing__close" type="button" data-sf-close><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg><span class="sf-visually-hidden">Fermer les filtres</span></button>
        </div>
        <a class="bk-listing__reset" href="{{url section.resetHref}}">Réinitialiser</a>
        <nav class="bk-listing__cats" aria-labelledby="sf-filter-cats">
          <h3 id="sf-filter-cats">Catégories</h3>
          <ul>
            {{#each section.categories}}<li data-sf-sub="{{#if this.sub}}true{{else}}false{{/if}}"><a href="{{url this.href}}" aria-current="{{this.current}}"><span>{{this.name}}</span> <span>({{this.count}})</span></a></li>{{/each}}
          </ul>
        </nav>
        {{> shop-filters}}
      </div>
    </div>
  </div>
  {{/if}}
</section>
{{/define}}

{{#define product}}
<section class="bk-product" id="{{section.anchor}}">
  ${crumbs(P, 'section.breadcrumbs', '{{section.title}}')}
  <div class="bk-product__grid">
    <div class="bk-product__gallery" data-sf="gallery">
      <div class="bk-frame">{{#if section.product.image}}<img class="bk-product__main" src="{{url section.product.image}}" alt="{{section.product.imageAlt}}" data-sf-gallery-main>{{else}}{{> placeholder}}{{/if}}</div>
      {{#if section.product.gallery}}
      <ul class="bk-product__thumbs">
        {{#each section.product.images}}
        <li><button class="bk-product__thumb" type="button" aria-label="{{this.label}}" aria-pressed="{{#if @first}}true{{else}}false{{/if}}" data-alt="{{this.alt}}" data-sf-gallery-thumb><img src="{{url this.url}}" alt=""></button></li>
        {{/each}}
      </ul>
      {{/if}}
    </div>
    <div class="bk-product__info">
      <div class="bk-card__flags bk-product__flags">
        {{#if section.product.discount}}<span class="bk-flag bk-flag--sale"><span class="sf-visually-hidden">Remise </span>{{section.product.discount}}</span>{{/if}}
        {{#if section.product.isNew}}<span class="bk-flag">Nouveau</span>{{/if}}
        {{#if section.product.inStock}}{{else}}<span class="bk-flag bk-flag--out">Épuisé</span>{{/if}}
      </div>
      {{#if section.product.categoryLine}}<p class="bk-tag">{{section.product.categoryLine}}</p>{{/if}}
      <h1 class="bk-product__title">{{section.title}}</h1>
      <p class="bk-product__price"><span>{{section.product.price}}</span>{{#if section.product.compareAt}} <s><span class="sf-visually-hidden">au lieu de </span>{{section.product.compareAt}}</s>{{/if}}</p>
      {{#if section.product.saving}}<p class="bk-product__saving">{{section.product.saving}}</p>{{/if}}
      {{> add-to-cart}}
      <p class="bk-product__stock" data-sf-stock="{{#if section.product.inStock}}in{{else}}out{{/if}}">{{section.product.stockLabel}}</p>
      <div class="bk-product__acc" data-sf="accordion">
        {{#if section.product.paragraphs}}
        <details open>
          <summary>Description</summary>
          {{#each section.product.paragraphs}}<p>{{this}}</p>{{/each}}
        </details>
        {{/if}}
        {{#each section.info}}
        <details>
          <summary>{{this.title}}</summary>
          <p>{{this.text}}</p>
        </details>
        {{/each}}
      </div>
    </div>
  </div>
  {{#if section.related}}
  <div class="bk-more">
    <div class="bk-heading">
      <h2 class="bk-title">Vous aimerez aussi</h2>
    </div>
    <ul class="bk-grid">
      {{#each section.related}}{{> product-card}}{{/each}}
    </ul>
    <a class="bk-button" href="{{url section.relatedHref}}">{{section.relatedLinkLabel}}</a>
  </div>
  {{/if}}
</section>
{{/define}}

{{#define cart}}
<section class="bk-cart" id="{{section.anchor}}">
  ${crumbs(P, 'section.breadcrumbs', 'Panier')}
  <div class="bk-listing__top">
    <h1 class="bk-listing__title">{{section.title}}</h1>
    <p class="bk-cart__count" data-sf-cart-countline></p>
  </div>
  {{> cart-page}}
  <a class="bk-button bk-button--ghost bk-cart__back" href="{{url section.shopHref}}"><span aria-hidden="true">←</span> Continuer mes achats</a>
  {{#if section.suggestions}}
  <div class="bk-more">
    <div class="bk-heading">
      <h2 class="bk-title">Vous pourriez aussi aimer</h2>
    </div>
    <ul class="bk-grid">
      {{#each section.suggestions}}{{> product-card}}{{/each}}
    </ul>
    <a class="bk-button" href="{{url section.shopHref}}">Voir toute la boutique</a>
  </div>
  {{/if}}
</section>
{{/define}}

${infoDefines(P)}
</body>
</html>
`;

const ROOT = `--sf-surface:#fffdf5;--sf-surface-alt:#f1ecdc;--sf-ink:#111111;--sf-ink-muted:#404040;--sf-line:#111111;--dz-card:#ffffff;--dz-field:#ffffff;--dz-radius:0;--dz-btn-radius:0;--dz-border:3px;--dz-btn-case:uppercase;--bk-head:'Lexend Variable',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--bk-body:'Barlow',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--bk-shadow:6px 6px 0 #111111;--bk-wrap:min(78rem,100% - 2rem);`;

const CSS = `*,*::before,*::after{box-sizing:border-box;}
html{scroll-behavior:smooth;}
body{margin:0;font-family:var(--bk-body);font-size:1.0625rem;line-height:1.55;color:var(--sf-ink);background:var(--sf-surface);overflow-x:hidden;}
img{display:block;max-width:100%;height:auto;}
svg{width:1.5rem;height:1.5rem;fill:none;stroke:currentColor;stroke-width:2.25;stroke-linecap:square;stroke-linejoin:miter;}
h1,h2,h3{font-family:var(--bk-head);font-weight:800;line-height:1.05;text-transform:uppercase;margin:0 0 .75rem;overflow-wrap:anywhere;}
p{margin:0 0 1rem;}
a{color:var(--sf-ink);text-decoration-thickness:2px;text-underline-offset:3px;}
:focus-visible{outline:3px solid var(--sf-ink);outline-offset:3px;box-shadow:0 0 0 6px var(--sf-surface);}
.sf-btn,.sf-quickadd__btn,.sf-quickview-btn{border-width:3px;}
.sf-skip{padding:.75rem 1rem;color:var(--sf-surface);background:var(--sf-ink);}
.bk-title{font-size:clamp(2rem,6vw,3.75rem);}
.bk-tag{display:inline-block;margin:0 0 1rem;padding:.25rem .625rem;font-size:.875rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--sf-surface);background:var(--sf-ink);}
.bk-tag:empty{display:none;}
.bk-actions{display:flex;flex-wrap:wrap;gap:1rem;}
.bk-button{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-height:48px;min-width:44px;padding:.75rem 1.5rem;font-family:var(--bk-head);font-weight:800;letter-spacing:.04em;text-transform:uppercase;text-decoration:none;color:var(--sf-on-primary);background:var(--sf-primary);border:3px solid var(--sf-ink);box-shadow:4px 4px 0 var(--sf-ink);}
.bk-button:hover{transform:translate(2px,2px);box-shadow:2px 2px 0 var(--sf-ink);}
.bk-button--ghost{color:var(--sf-ink);background:var(--dz-card);}
.bk-button--paper{color:var(--sf-ink);background:var(--sf-surface);}
.bk-button--line{color:var(--sf-surface);background:var(--sf-ink);border-color:var(--sf-surface);box-shadow:none;}
.bk-square{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;padding:0;color:var(--sf-ink);background:var(--dz-card);border:3px solid var(--sf-ink);cursor:pointer;}
.bk-square:disabled{opacity:.4;}
.bk-frame{border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);background:var(--dz-card);}
.bk-frame img,.bk-frame .sf-ph{width:100%;object-fit:cover;}
.bk-heading{margin-bottom:2rem;}
.bk-heading__intro{max-width:40rem;font-size:1.1875rem;}
.bk-heading__intro:empty{display:none;}
.bk-panel{padding:2rem;background:var(--dz-card);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);}
main>section{width:var(--bk-wrap);margin-inline:auto;padding-block:clamp(2.5rem,7vw,5rem);}
main>section>.bk-button{margin-top:2rem;}

.bk-strip{color:var(--sf-on-primary);background:var(--sf-primary);border-bottom:3px solid var(--sf-ink);font-weight:700;}
.bk-strip p{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.25rem 1.5rem;width:var(--bk-wrap);margin:0 auto;padding:.5rem 0;}
.bk-strip a{color:var(--sf-on-primary);}
.bk-head{position:sticky;top:0;z-index:40;display:flex;align-items:stretch;gap:0;background:var(--sf-surface);border-bottom:3px solid var(--sf-ink);}
.bk-head.is-scrolled{box-shadow:0 6px 0 rgba(17,17,17,.12);}
.bk-head__brand{display:inline-flex;align-items:center;flex:0 1 auto;min-width:0;min-height:56px;padding:.5rem 1rem;font-family:var(--bk-head);font-size:clamp(1rem,4vw,1.5rem);font-weight:800;text-transform:uppercase;text-decoration:none;color:var(--sf-surface);background:var(--sf-ink);}
.bk-head__brand span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
.bk-head__brand img{max-height:2.75rem;width:auto;background:var(--sf-surface);padding:.25rem;}
.bk-nav{display:none;}
.bk-nav__list{display:flex;align-items:stretch;height:100%;margin:0;padding:0;list-style:none;}
.bk-nav__item{position:relative;display:flex;align-items:center;border-right:3px solid var(--sf-ink);}
.bk-nav__item>a{display:inline-flex;align-items:center;min-height:56px;padding:0 1.25rem;font-family:var(--bk-head);font-weight:700;text-transform:uppercase;text-decoration:none;color:var(--sf-ink);}
.bk-nav__item>a[aria-current=page]{color:var(--sf-surface);background:var(--sf-ink);}
.bk-nav__toggle{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;margin-right:.375rem;padding:0;color:var(--sf-ink);background:none;border:0;cursor:pointer;}
.bk-nav__panel{position:absolute;top:100%;left:-3px;z-index:30;min-width:16rem;padding:.75rem 1rem;background:var(--dz-card);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);}
.bk-nav__panel ul{margin:0;padding:0;list-style:none;}
.bk-nav__panel a{display:flex;align-items:center;min-height:44px;font-weight:700;color:var(--sf-ink);text-decoration:none;}
.bk-nav__panel a:hover{text-decoration:underline;}
.bk-head__tools{display:flex;align-items:center;margin-left:auto;padding-inline:.25rem;}
.bk-head__phone{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;color:var(--sf-ink);}
.bk-head__tools .sf-header__account,.bk-head__phone{display:none;}
.bk-head__menu{display:inline-flex;align-items:center;gap:.5rem;min-height:44px;padding:0 1rem;font-family:var(--bk-head);font-size:1rem;font-weight:800;text-transform:uppercase;color:var(--sf-ink);background:var(--sf-surface-alt);border:0;border-left:3px solid var(--sf-ink);cursor:pointer;}
@media (min-width:576px){.bk-head__tools .sf-header__account,.bk-head__phone{display:inline-flex;}}
@media (min-width:992px){.bk-nav{display:block;}.bk-head__menu{display:none;}}
.bk-drawer__panel{border-right:3px solid var(--sf-ink);}
.bk-drawer a{font-family:var(--bk-head);font-weight:800;text-transform:uppercase;}

.bk-band{background:var(--sf-surface-alt);border-bottom:3px solid var(--sf-ink);}
.bk-band__inner{width:var(--bk-wrap);margin-inline:auto;padding-block:2rem 3rem;}
.bk-band__title{font-size:clamp(2.75rem,11vw,7rem);margin-bottom:1rem;}
.bk-band__intro{max-width:42rem;font-size:1.25rem;margin:0;}
.bk-crumbs a{font-weight:700;}

.bk-slide{display:grid;gap:2rem;}
@media (min-width:992px){.bk-slide{grid-template-columns:minmax(0,7fr) minmax(0,5fr);align-items:end;}}
.bk-slide__title{font-size:clamp(2.25rem,10vw,5.25rem);letter-spacing:-.03em;margin-bottom:1.25rem;overflow-wrap:break-word;hyphens:auto;}
.bk-slide__lead{max-width:36rem;font-size:1.25rem;font-weight:500;}
.bk-slide__media img,.bk-slide__media .sf-ph{aspect-ratio:4/5;max-height:34rem;}
.bk-hero__track{display:grid;grid-auto-flow:column;grid-auto-columns:100%;padding:0 8px 8px 0;}
.bk-hero__bar,.bk-rail__bar{display:flex;align-items:center;justify-content:space-between;gap:1rem;margin-block:1rem;}
.bk-arrows{display:flex;gap:.5rem;margin-left:auto;}
.bk-dots{display:flex;flex-wrap:wrap;}
.sf-slider__dot{position:relative;width:44px;height:44px;padding:0;background:none;border:0;cursor:pointer;}
.sf-slider__dot::before{content:"";position:absolute;top:50%;left:50%;width:.875rem;height:.875rem;transform:translate(-50%,-50%);border:3px solid var(--sf-ink);}
.sf-slider__dot[aria-current=true]::before{background:var(--sf-ink);}
.bk-boxes{display:grid;gap:1rem;margin:3rem 0 0;padding:0;list-style:none;counter-reset:bk;}
@media (min-width:768px){.bk-boxes{grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));}}
.bk-box{padding:1.25rem;background:var(--dz-card);border:3px solid var(--sf-ink);counter-increment:bk;}
.bk-box::before{content:counter(bk);display:inline-flex;align-items:center;justify-content:center;width:2.5rem;height:2.5rem;margin-bottom:.75rem;font-family:var(--bk-head);font-weight:800;color:var(--sf-surface);background:var(--sf-ink);}
.bk-box h3{font-size:1.25rem;}
.bk-box p{margin:0;}

.bk-about{display:grid;gap:2rem;}
@media (min-width:992px){.bk-about{grid-template-columns:minmax(0,5fr) minmax(0,7fr);align-items:center;}.bk-about__card{margin-left:-4rem;position:relative;}.bk-about__values{grid-column:1/-1;}}
.bk-about__media img,.bk-about__media .sf-ph{aspect-ratio:1;}
.bk-about__card{padding:clamp(1.5rem,4vw,2.5rem);background:var(--dz-card);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);}

.bk-services__grid{display:grid;gap:1.25rem;margin:0;padding:0;list-style:none;}
@media (min-width:768px){.bk-services__grid{grid-template-columns:repeat(2,minmax(0,1fr));}}
.bk-service{position:relative;padding:1.5rem 1.5rem 1.25rem;background:var(--dz-card);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);}
.bk-service h3{font-size:1.5rem;}
.bk-service p{margin:0 0 .75rem;}
.bk-service__price{display:inline-block;margin:0 !important;padding:.25rem .75rem;font-family:var(--bk-head);font-weight:800;color:var(--sf-surface);background:var(--sf-ink);}

.bk-contact__grid{display:grid;gap:2rem;}
@media (min-width:992px){.bk-contact__grid{grid-template-columns:minmax(0,5fr) minmax(0,7fr);align-items:start;}}
.bk-contact__rows{margin:0;padding:0;list-style:none;border:3px solid var(--sf-ink);background:var(--dz-card);}
.bk-contact__rows li{display:grid;gap:.25rem;padding:1rem 1.25rem;border-bottom:3px solid var(--sf-ink);}
.bk-contact__rows li:last-child{border-bottom:0;}
.bk-contact__label{font-family:var(--bk-head);font-size:.875rem;font-weight:800;text-transform:uppercase;}
.bk-contact__value{font-size:1.1875rem;overflow-wrap:anywhere;}
.bk-contact__form .sf-form{margin-top:0;box-shadow:var(--bk-shadow);}

.bk-cta{text-align:left;color:var(--sf-on-primary);background:var(--sf-primary);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);padding:clamp(2rem,6vw,4rem) clamp(1.25rem,5vw,3.5rem) !important;margin-block:2.5rem;}
.bk-cta__eyebrow{font-weight:700;text-transform:uppercase;letter-spacing:.08em;}
.bk-cta__title{font-size:clamp(2.25rem,8vw,5rem);}
.bk-cta__text{max-width:40rem;font-size:1.1875rem;}

.bk-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.25rem .875rem;margin:0;padding:0 6px 6px 0;list-style:none;}
@media (min-width:992px){.bk-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:2rem 1.5rem;}.bk-grid--three{grid-template-columns:repeat(3,minmax(0,1fr));}}
.bk-card{position:relative;display:flex;flex-direction:column;min-width:0;background:var(--dz-card);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);}
.bk-card__media{position:relative;border-bottom:3px solid var(--sf-ink);}
.bk-card__media img,.bk-card__media .sf-ph{width:100%;aspect-ratio:1;object-fit:cover;}
.bk-card__img2{position:absolute;inset:0;height:100%;opacity:0;}
.bk-card:hover .bk-card__img2{opacity:1;}
.bk-card__flags{position:absolute;top:-3px;right:-3px;display:flex;flex-direction:column;align-items:flex-end;}
.bk-product__flags{position:static;flex-direction:row;gap:.25rem;margin-bottom:.75rem;}
.bk-flag{padding:.25rem .5rem;font-family:var(--bk-head);font-size:.8125rem;font-weight:800;text-transform:uppercase;color:var(--sf-surface);background:var(--sf-ink);}
.bk-flag--sale{color:var(--sf-on-primary);background:var(--sf-primary);border:3px solid var(--sf-ink);}
.bk-flag--out{color:var(--sf-ink);background:var(--sf-surface);border:3px solid var(--sf-ink);}
.bk-card__body{display:flex;flex-direction:column;gap:.25rem;flex:1;padding:.875rem;}
.bk-card__cat{margin:0;font-size:.875rem;font-weight:700;text-transform:uppercase;}
.bk-card__name{margin:0;font-size:1.0625rem;line-height:1.2;}
.bk-card__name a{text-decoration:none;color:var(--sf-ink);}
.bk-card__name a:hover{text-decoration:underline;}
.bk-card__price{margin:.25rem 0 0;font-family:var(--bk-head);font-size:1.375rem;font-weight:800;}
.bk-card__price s{display:block;font-size:.9375rem;font-weight:500;color:var(--sf-ink-muted);}
.bk-card__actions{display:grid;border-top:3px solid var(--sf-ink);}
.bk-card__actions .sf-quickadd__btn,.bk-card__actions .sf-quickview-btn{width:100%;border:0;border-radius:0;box-shadow:none;}
.bk-card__actions .sf-quickview-btn{border-top:3px solid var(--sf-ink);}

.bk-board__rows{margin:0 0 1rem;padding:0;list-style:none;border-top:3px solid var(--sf-ink);}
.bk-board__row{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.25rem 1rem;align-items:center;padding:1.25rem 0;border-bottom:3px solid var(--sf-ink);}
.bk-board__thumb{display:none;}
@media (min-width:768px){.bk-board__row{grid-template-columns:6rem minmax(0,1fr) auto;}.bk-board__thumb{display:block;grid-row:span 2;border:3px solid var(--sf-ink);}.bk-board__thumb img,.bk-board__thumb .sf-ph{width:100%;aspect-ratio:1;object-fit:cover;}}
.bk-board__name{margin:0;font-size:clamp(1.75rem,6vw,3.25rem);}
.bk-board__name a{text-decoration:none;color:var(--sf-ink);}
.bk-board__name a:hover{text-decoration:underline;}
.bk-board__desc{grid-column:1;margin:0;}
@media (min-width:768px){.bk-board__desc{grid-column:2;}}
.bk-board__count{grid-row:1;grid-column:-2;justify-self:end;padding:.25rem .625rem;font-weight:800;text-transform:uppercase;color:var(--sf-surface);background:var(--sf-ink);}

.bk-tabs{display:flex;flex-wrap:wrap;margin-bottom:1.5rem;border:3px solid var(--sf-ink);width:fit-content;max-width:100%;}
.bk-tab{display:inline-flex;align-items:center;gap:.5rem;min-height:48px;padding:.5rem 1.25rem;font-family:var(--bk-head);font-size:1rem;font-weight:800;text-transform:uppercase;color:var(--sf-ink);background:var(--dz-card);border:0;border-right:3px solid var(--sf-ink);cursor:pointer;}
.bk-tab:last-child{border-right:0;}
.bk-tab[aria-selected=true]{color:var(--sf-surface);background:var(--sf-ink);}
.bk-rail__label{margin:0;font-family:var(--bk-head);font-weight:800;text-transform:uppercase;}
.bk-rail__track{display:grid;grid-auto-flow:column;grid-auto-columns:76%;gap:1.25rem;margin:0;padding:0 8px 8px 0;list-style:none;}
@media (min-width:768px){.bk-rail__track{grid-auto-columns:calc((100% - 3.75rem) / 4);}}
.bk-new__panel>.bk-button{margin-top:1.5rem;}
.bk-brand{display:flex;flex-direction:column;gap:.25rem;padding:1rem;background:var(--dz-card);border:3px solid var(--sf-ink);}
.bk-brand__media img,.bk-brand__media .sf-ph{width:100%;aspect-ratio:3/2;object-fit:cover;border:3px solid var(--sf-ink);}
.bk-brand__initials{font-family:var(--bk-head);font-size:2rem;font-weight:800;}
.bk-brand h3,.bk-brand p{margin:0;}

.bk-listing__top{margin-bottom:1.5rem;}
.bk-listing__title{font-size:clamp(2.5rem,10vw,6rem);margin:0 0 .5rem;}
.bk-listing__layout{display:grid;gap:2rem;}
@media (min-width:992px){.bk-listing__layout{grid-template-columns:minmax(0,1fr) 17rem;align-items:start;}.bk-listing__open,.bk-listing__close{display:none !important;}.bk-listing__panel{position:sticky;top:5rem;}}
.bk-listing__panel{display:grid;gap:1rem;padding:1.25rem;background:var(--dz-card);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);}
.bk-listing__side.is-active{background:rgba(17,17,17,.6);}
.bk-listing__side.is-active .bk-listing__panel{width:min(22rem,90vw);min-height:100%;margin-left:auto;box-shadow:none;}
.bk-listing__panelhead{display:flex;align-items:center;justify-content:space-between;gap:1rem;}
.bk-listing__panelhead h2{margin:0;font-size:1.5rem;}
.bk-listing__reset{display:inline-flex;align-items:center;min-height:44px;font-weight:700;color:var(--sf-ink);}
.bk-listing__cats h3{font-size:1rem;}
.bk-listing__cats ul{margin:0;padding:0;list-style:none;border-top:3px solid var(--sf-ink);}
.bk-listing__cats li{border-bottom:1px solid var(--sf-ink);}
.bk-listing__cats li[data-sf-sub=true]{padding-left:1rem;}
.bk-listing__cats a{display:flex;align-items:center;justify-content:space-between;gap:.5rem;min-height:44px;font-weight:600;color:var(--sf-ink);text-decoration:none;}
.bk-listing__cats a[aria-current=page]{font-weight:800;text-decoration:underline;}
.bk-listing__tools{display:flex;flex-wrap:wrap;align-items:center;gap:.75rem 1rem;padding:.75rem 1rem;margin-bottom:1rem;background:var(--sf-surface-alt);border:3px solid var(--sf-ink);}
.bk-listing__count{margin:0 auto 0 0;}
.bk-listing__active{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;margin-bottom:1.5rem;font-weight:600;}
.bk-listing__active ul{display:flex;flex-wrap:wrap;gap:.5rem;margin:0;padding:0;list-style:none;}
.bk-listing__active li a{display:inline-flex;align-items:center;gap:.5rem;min-height:44px;padding:0 .75rem;font-weight:700;color:var(--sf-surface);background:var(--sf-ink);text-decoration:none;}

.bk-product__grid{display:grid;gap:2.5rem;}
@media (min-width:992px){.bk-product__grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start;}}
.bk-product__main,.bk-product__gallery .sf-ph{aspect-ratio:1;}
.bk-product__thumbs{display:flex;flex-wrap:wrap;gap:.75rem;margin:1.25rem 0 0;padding:0;list-style:none;}
.bk-product__thumb{width:68px;height:68px;padding:0;background:var(--dz-card);border:3px solid var(--sf-ink);cursor:pointer;}
.bk-product__thumb[aria-pressed=true]{box-shadow:4px 4px 0 var(--sf-ink);}
.bk-product__thumb img{width:100%;height:100%;object-fit:cover;}
.bk-product__info{padding:clamp(1.25rem,4vw,2rem);background:var(--dz-card);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);}
.bk-product__title{font-size:clamp(2rem,6vw,3.5rem);}
.bk-product__price{font-family:var(--bk-head);font-size:2rem;font-weight:800;}
.bk-product__price s{font-size:1.125rem;font-weight:500;color:var(--sf-ink-muted);}
.bk-product__saving{display:inline-block;padding:.25rem .625rem;font-weight:800;color:var(--sf-surface);background:var(--sf-ink);}
.bk-product__stock{margin-top:1rem;font-weight:800;text-transform:uppercase;}
.bk-product__acc{margin-top:1.5rem;border-top:3px solid var(--sf-ink);}
.bk-product__acc details{border-bottom:3px solid var(--sf-ink);}
.bk-product__acc summary{display:flex;align-items:center;justify-content:space-between;min-height:52px;font-family:var(--bk-head);font-weight:800;text-transform:uppercase;cursor:pointer;list-style:none;}
.bk-product__acc summary::-webkit-details-marker{display:none;}
.bk-product__acc summary::after{content:"+";font-size:1.75rem;}
.bk-product__acc details[open] summary::after{content:"−";}
.bk-more{margin-top:4rem;}
.bk-more>.bk-button{margin-top:2rem;}
.bk-cart__count{font-weight:700;}
.bk-cart__count:empty{display:none;}
.bk-cart__back{margin-top:1.5rem;}
.bk-cart .sf-summary{box-shadow:var(--bk-shadow);}

.bk-promise{width:var(--bk-wrap);margin:0 auto 3rem;}
.bk-promise__list{display:grid;margin:0;padding:0;list-style:none;border:3px solid var(--sf-ink);background:var(--sf-surface-alt);}
@media (min-width:768px){.bk-promise__list{grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));}}
.bk-promise__item{padding:1.25rem;border-bottom:3px solid var(--sf-ink);}
@media (min-width:768px){.bk-promise__item{border-bottom:0;border-right:3px solid var(--sf-ink);}.bk-promise__item:last-child{border-right:0;}}
.bk-promise__item:last-child{border-bottom:0;}
.bk-promise__title{margin:.5rem 0 .25rem;font-size:1.0625rem;}
.bk-promise__text{margin:0;}

.bk-foot{color:var(--sf-surface);background:var(--sf-ink);}
.bk-foot a{color:var(--sf-surface);}
.bk-foot__grid{display:grid;gap:2rem;width:var(--bk-wrap);margin-inline:auto;padding-block:3rem 2rem;}
@media (min-width:768px){.bk-foot__grid{grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));}}
.bk-foot__logo{max-height:3.5rem;width:auto;margin-bottom:1rem;padding:.25rem;background:var(--sf-surface);}
.bk-foot__col{padding-top:1rem;border-top:3px solid var(--sf-surface);}
.bk-foot__col h2{margin:0 0 .5rem;font-size:1rem;letter-spacing:.06em;}
.bk-foot__col ul{margin:0;padding:0;list-style:none;}
.bk-foot__col a{display:inline-flex;align-items:center;min-height:44px;font-weight:600;text-decoration:none;}
.bk-foot__col a:hover{text-decoration:underline;}
.bk-foot__col li{overflow-wrap:anywhere;}
.bk-foot__name{width:var(--bk-wrap);margin:0 auto;font-family:var(--bk-head);font-size:clamp(2.5rem,12vw,9rem);font-weight:800;line-height:.95;text-transform:uppercase;overflow-wrap:anywhere;}
.bk-foot__base{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 1.5rem;width:var(--bk-wrap);margin:1.5rem auto 0;padding-block:1rem;border-top:3px solid var(--sf-surface);font-size:.9375rem;}
.bk-foot__base p{margin:0;}
.bk-foot__base ul{display:flex;flex-wrap:wrap;gap:0 1.25rem;margin:0;padding:0;list-style:none;}
.bk-foot__base a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;font-weight:600;}
${infoCss(P)}
.bk-crumbs li+li::before{content:"→";}
.bk-legal__toc,.bk-faq__help{background:var(--dz-card);border:3px solid var(--sf-ink);box-shadow:var(--bk-shadow);}
.bk-legal__part{border-bottom:3px solid var(--sf-ink);}
.bk-faq__item{border-bottom:3px solid var(--sf-ink);}
.bk-faq__topics a{font-weight:700;border:3px solid var(--sf-ink);}
.bk-lost__code{color:var(--sf-ink);}
`;

export const BLOC: StubDesignSource = { id: 'bloc', html: HTML, root: ROOT, css: CSS };
