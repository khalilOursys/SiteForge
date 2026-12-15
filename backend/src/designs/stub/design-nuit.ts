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

// Stub design « nuit » (step 37, T071, part H): a dark, rounded page. A floating pill header
// (logo, menu, icons, the menu button last), the hero as one large card with its picture under a
// dark veil and the text centred at the bottom, highlights as chips, services and values as tiles,
// contact details as cards above a wide form, product cards with a rounded picture and pill
// buttons, the filters above the products (no sidebar), the product's picture on the right, a
// narrow centred cart, and a footer card with everything centred.

const P = 'nt';

const HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{{> head}}
</head>
<body class="dz dz--nuit" data-theme="{{theme}}">
${SKIP_LINK}
{{#if announcement}}
<aside class="nt-top" aria-label="Informations pratiques">
  <p>{{#if announcement.city}}<span>{{announcement.city}}</span>{{/if}}{{#if announcement.phone}}<span>Appelez-nous au <a href="tel:{{announcement.phoneHref}}">{{announcement.phone}}</a></span>{{/if}}</p>
</aside>
{{/if}}
<header class="nt-head" data-sf="header">
  <div class="nt-head__pill">
    <a class="nt-head__brand" href="/">{{#if site.logo}}<img src="{{url site.logo}}" alt="{{site.logoAlt}}">{{else}}<span>{{site.name}}</span>{{/if}}</a>
    <nav class="nt-nav" aria-label="Navigation principale">
      <ul class="nt-nav__list">
        ${navItems(P)}
      </ul>
    </nav>
    <div class="nt-head__tools">
      {{#if contact.phone}}<a class="nt-head__phone" href="tel:{{contact.phoneHref}}">${PHONE_ICON}<span class="sf-visually-hidden">Appeler le {{contact.phone}}</span></a>{{/if}}
      {{#if site.shop}}{{> search}}{{> account-link}}{{> cart}}{{/if}}
      <button class="nt-head__menu" type="button" aria-controls="sf-menu" aria-expanded="false" data-sf-open="sf-menu">${MENU_ICON}<span class="sf-visually-hidden">Ouvrir le menu</span></button>
    </div>
  </div>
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
<section class="nt-hero" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  {{#if section.multiple}}
  <div class="nt-hero__slider" data-sf="slider" data-sf-loop data-sf-dot-label="Diapositive" role="region" aria-roledescription="carrousel" aria-label="À la une">
    <div class="nt-hero__track" data-sf-track>
      {{#each section.slides}}
      <div class="nt-hero__slide" id="{{this.anchor}}" role="group" aria-roledescription="diapositive" aria-label="{{this.label}}">{{> hero-slide}}</div>
      {{/each}}
    </div>
    <div class="nt-hero__nav" data-sf-nav>
      <button class="nt-round" type="button" data-sf-prev aria-label="Diapositive précédente">${PREV_ICON}</button>
      <button class="nt-round" type="button" data-sf-next aria-label="Diapositive suivante">${NEXT_ICON}</button>
    </div>
    <div class="nt-dots" data-sf-dots></div>
  </div>
  {{else}}
  {{#each section.slides}}{{> hero-slide}}{{/each}}
  {{/if}}
  {{#if section.highlights}}
  <h2 class="sf-visually-hidden">Nos points forts</h2>
  <ul class="nt-chips">
    {{#each section.highlights}}
    <li class="nt-chip">
      <h3>{{this.title}}</h3>
      {{#if this.text}}<p>{{this.text}}</p>{{/if}}
    </li>
    {{/each}}
  </ul>
  {{/if}}
</section>
{{/define}}

{{#define hero-slide}}
<div class="nt-slide">
  <div class="nt-slide__media">{{#if this.image}}<img src="{{url this.image}}" alt="{{this.imageAlt}}" loading="{{this.loading}}">{{else}}{{> placeholder}}{{/if}}</div>
  <div class="nt-slide__body">
    {{#if site.tagline}}<p class="nt-pill">{{site.tagline}}</p>{{/if}}
    {{#if this.first}}<h1 class="nt-slide__title">{{this.title}}</h1>{{else}}<h2 class="nt-slide__title">{{this.title}}</h2>{{/if}}
    {{#if this.subtitle}}<p class="nt-slide__lead">{{this.subtitle}}</p>{{/if}}
    <div class="nt-actions">
      {{#if this.ctaLabel}}<a class="nt-button" href="{{url this.ctaHref}}">{{this.ctaLabel}}</a>{{/if}}
      {{#if this.moreLabel}}<a class="nt-button nt-button--ghost" href="{{url this.moreHref}}">{{this.moreLabel}}</a>{{/if}}
    </div>
  </div>
</div>
{{/define}}

{{#define about}}
<section class="nt-about" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="nt-about__head" data-sf="reveal" data-sf-anim="fade">
    <p class="nt-pill">{{section.eyebrow}}</p>
    <h2 class="nt-title">{{section.title}}</h2>
  </div>
  <div class="nt-about__body">
    {{#each section.paragraphs}}<p>{{this}}</p>{{/each}}
    {{#if section.moreHref}}<a class="nt-button nt-button--ghost" href="{{url section.moreHref}}">En savoir plus</a>{{/if}}
  </div>
  <div class="nt-about__media">{{#if section.image}}<img src="{{url section.image}}" alt="{{section.imageAlt}}">{{else}}{{> placeholder}}{{/if}}</div>
  {{#if section.values}}
  <ul class="nt-tiles" data-sf="reveal" data-sf-anim="stagger">
    {{#each section.values}}
    <li class="nt-tile">
      <h3>{{this.title}}</h3>
      {{#if this.text}}<p>{{this.text}}</p>{{/if}}
    </li>
    {{/each}}
  </ul>
  {{/if}}
</section>
{{/define}}

{{#define services}}
<section class="nt-services" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="nt-head2">
    <p class="nt-pill">{{section.eyebrow}}</p>
    <h2 class="nt-title">{{section.title}}</h2>
    {{#if section.intro}}<p class="nt-head2__intro">{{section.intro}}</p>{{/if}}
  </div>
  <ul class="nt-tiles" data-sf="reveal" data-sf-anim="stagger">
    {{#each section.items}}
    <li class="nt-tile nt-tile--service">
      <h3>{{this.title}}</h3>
      {{#if this.description}}<p>{{this.description}}</p>{{/if}}
      {{#if this.price}}<p class="nt-tile__price">{{this.price}}</p>{{/if}}
    </li>
    {{/each}}
  </ul>
  {{#if section.moreHref}}<div class="nt-center"><a class="nt-button" href="{{url section.moreHref}}">Voir toutes nos prestations</a></div>{{/if}}
</section>
{{/define}}

{{#define contact}}
<section class="nt-contact" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="nt-head2">
    <p class="nt-pill">{{section.eyebrow}}</p>
    <h2 class="nt-title">{{section.title}}</h2>
    {{#if section.intro}}<p class="nt-head2__intro">{{section.intro}}</p>{{/if}}
  </div>
  <ul class="nt-contact__cards">
    {{#if section.phone}}<li><span class="nt-contact__label">Téléphone</span> <a href="tel:{{section.phoneHref}}">{{section.phone}}</a>{{#if section.hours}} <span class="nt-contact__more">{{section.hours}}</span>{{/if}}</li>{{/if}}
    {{#if section.email}}<li><span class="nt-contact__label">E-mail</span> <a href="mailto:{{section.email}}">{{section.email}}</a></li>{{/if}}
    {{#if section.address}}<li><span class="nt-contact__label">Adresse</span> <span>{{section.address}}</span></li>{{/if}}
    {{#if whatsapp}}<li><span class="nt-contact__label">WhatsApp</span> <a href="{{url whatsapp.href}}" target="_blank" rel="noopener noreferrer">{{whatsapp.number}}</a></li>{{/if}}
    {{#if section.hours}}{{#if section.phone}}{{else}}<li><span class="nt-contact__label">Horaires</span> <span>{{section.hours}}</span></li>{{/if}}{{/if}}
  </ul>
  <div class="nt-contact__form">{{> contact-form}}</div>
</section>
{{/define}}

{{#define cta}}
<section class="nt-cta" id="{{section.anchor}}">
  <p class="nt-pill">{{section.eyebrow}}</p>
  <h2 class="nt-title">{{section.title}}</h2>
  {{#if section.intro}}<p class="nt-cta__text">{{section.intro}}</p>{{/if}}
  <div class="nt-actions">
    <a class="nt-button" href="{{url section.ctaHref}}">{{section.ctaLabel}}</a>
    {{#if section.moreLabel}}<a class="nt-button nt-button--ghost" href="{{url section.moreHref}}">{{section.moreLabel}}</a>{{/if}}
  </div>
</section>
{{/define}}

{{#define footer}}
<footer class="nt-foot" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="nt-foot__card">
    <div class="nt-foot__brand">
      {{#if site.logo}}<img class="nt-foot__logo" src="{{url site.logo}}" alt="{{site.logoAlt}}">{{/if}}
      <p class="nt-foot__name">{{site.name}}</p>
      {{#if section.text}}<p class="nt-foot__text">{{section.text}}</p>{{/if}}
      {{> socials}}
    </div>
    {{#if shopMenu}}
    <nav class="nt-foot__row" aria-labelledby="sf-footer-shop">
      <h2 id="sf-footer-shop">Boutique</h2>
      <ul>
        {{#each shopMenu}}<li><a href="{{url this.href}}">{{this.name}}</a></li>{{/each}}
        <li><a href="/boutique">Tous les produits</a></li>
      </ul>
    </nav>
    {{/if}}
    <nav class="nt-foot__row" aria-labelledby="sf-footer-pages">
      <h2 id="sf-footer-pages">Informations</h2>
      <ul>
        {{#each nav}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
        {{#each infoLinks}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
      </ul>
    </nav>
    {{#if contact}}
    <div class="nt-foot__row">
      <h2>Contact</h2>
      <ul>
        {{#if contact.address}}<li><span>{{contact.address}}</span></li>{{/if}}
        {{#if contact.phone}}<li><a href="tel:{{contact.phoneHref}}">{{contact.phone}}</a></li>{{/if}}
        {{#if contact.email}}<li><a href="mailto:{{contact.email}}">{{contact.email}}</a></li>{{/if}}
        {{#if contact.hours}}<li><span>Horaires : {{contact.hours}}</span></li>{{/if}}
      </ul>
    </div>
    {{/if}}
  </div>
  <div class="nt-foot__legal">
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
<li class="nt-prod" data-sf-card>
  <div class="nt-prod__media">
    {{#if this.image}}<img class="nt-prod__img" src="{{url this.image}}" alt="{{this.imageAlt}}" loading="lazy">{{#if this.image2}}<img class="nt-prod__img2" src="{{url this.image2}}" alt="" loading="lazy">{{/if}}{{else}}{{> placeholder}}{{/if}}
    <div class="nt-prod__badges">
      {{#if this.discount}}<span class="nt-badge nt-badge--sale"><span class="sf-visually-hidden">Remise </span>{{this.discount}}</span>{{/if}}
      {{#if this.isNew}}<span class="nt-badge">Nouveau</span>{{/if}}
      {{#if this.inStock}}{{else}}<span class="nt-badge">Épuisé</span>{{/if}}
    </div>
  </div>
  <div class="nt-prod__body">
    {{#if this.category}}<p class="nt-prod__cat">{{this.category}}</p>{{/if}}
    <h3 class="nt-prod__name"><a href="{{url this.href}}">{{this.name}}</a></h3>
    <p class="nt-prod__price"><span>{{this.price}}</span>{{#if this.compareAt}} <s><span class="sf-visually-hidden">au lieu de </span>{{this.compareAt}}</s>{{/if}}</p>
    <div class="nt-prod__actions">{{> quick-view}}{{> quick-add}}</div>
  </div>
</li>
{{/define}}

{{#define categories}}
<section class="nt-cats" id="{{section.anchor}}">
  <div class="nt-head2">
    <p class="nt-pill">{{section.eyebrow}}</p>
    <h2 class="nt-title">{{section.title}}</h2>
  </div>
  <ul class="nt-cats__grid">
    {{#each section.categories}}
    <li class="nt-cat">
      <div class="nt-cat__media">{{#if this.image}}<img src="{{url this.image}}" alt="" loading="lazy">{{else}}{{> placeholder}}{{/if}}</div>
      <div class="nt-cat__bar">
        <h3 class="nt-cat__name"><a href="{{url this.href}}">{{this.name}}</a></h3>
        <span class="nt-cat__count">{{this.countLabel}}</span>
      </div>
      {{#if this.description}}<p class="nt-cat__desc">{{this.description}}</p>{{/if}}
    </li>
    {{/each}}
  </ul>
  <div class="nt-center"><a class="nt-button nt-button--ghost" href="{{url section.href}}">Tous les produits</a></div>
</section>
{{/define}}

{{#define shop}}
<section class="nt-shop" id="{{section.anchor}}">
  <div class="nt-head2">
    <p class="nt-pill">{{section.eyebrow}}</p>
    <h2 class="nt-title">{{section.title}}</h2>
    <p class="nt-head2__intro">{{section.intro}}</p>
  </div>
  <ul class="nt-grid">
    {{#each section.products}}{{> product-card}}{{/each}}
  </ul>
  <div class="nt-center"><a class="nt-button" href="{{url section.href}}">Voir toute la boutique</a></div>
</section>
{{/define}}

{{#define arrivals}}
<section class="nt-new" id="{{section.anchor}}">
  <div data-sf="tabs">
    <div class="nt-head2">
      <p class="nt-pill">{{section.eyebrow}}</p>
      <h2 class="nt-title" id="{{section.anchor}}-title">{{section.title}}</h2>
      <p class="nt-head2__intro">{{section.intro}}</p>
    </div>
    {{#if section.tabs}}
    <div class="nt-tabs" role="tablist" aria-labelledby="{{section.anchor}}-title" data-sf-tablist hidden>
      {{#each section.categories}}<button class="nt-tab" type="button" role="tab" id="{{this.tabId}}" aria-controls="{{this.panelId}}" aria-selected="{{#if this.selected}}true{{else}}false{{/if}}">{{this.name}} <span>{{this.count}}</span></button>{{/each}}
    </div>
    {{/if}}
    {{#each section.categories}}
    <div class="nt-new__panel" id="{{this.panelId}}" data-sf-tabpanel>
      <div class="nt-rail" data-sf="slider">
        <p class="sf-visually-hidden">{{this.label}}</p>
        <ul class="nt-rail__track" data-sf-track>
          {{#each this.products}}{{> product-card}}{{/each}}
        </ul>
        <div class="nt-rail__foot">
          <div class="nt-dots" data-sf-dots></div>
          <div class="nt-rail__nav" data-sf-nav>
            <button class="nt-round" type="button" data-sf-prev aria-label="Produits précédents">${PREV_ICON}</button>
            <button class="nt-round" type="button" data-sf-next aria-label="Produits suivants">${NEXT_ICON}</button>
          </div>
        </div>
      </div>
      <div class="nt-center"><a class="nt-button nt-button--ghost" href="{{url this.href}}">Tout le rayon {{this.name}}</a></div>
    </div>
    {{/each}}
  </div>
</section>
{{/define}}

{{#define brands}}
<section class="nt-brands" id="{{section.anchor}}">
  <div class="nt-rail" data-sf="slider">
    <div class="nt-head2">
      <p class="nt-pill">{{section.eyebrow}}</p>
      <h2 class="nt-title" id="{{section.anchor}}-title">{{section.title}}</h2>
      <p class="nt-head2__intro">{{section.intro}}</p>
    </div>
    <ul class="nt-rail__track" data-sf-track tabindex="0" aria-labelledby="{{section.anchor}}-title">
      {{#each section.brands}}
      <li class="nt-brand">
        <div class="nt-brand__media">{{#if this.image}}<img src="{{url this.image}}" alt="{{this.imageAlt}}" loading="lazy">{{else}}{{> placeholder}}{{/if}}</div>
        <span class="nt-brand__initials" aria-hidden="true">{{this.initials}}</span>
        <h3>{{this.name}}</h3>
        {{#if this.text}}<p>{{this.text}}</p>{{/if}}
        {{#if this.place}}<p class="nt-brand__place">{{this.place}}</p>{{/if}}
      </li>
      {{/each}}
    </ul>
    <div class="nt-rail__foot">
      <div class="nt-dots" data-sf-dots></div>
      <div class="nt-rail__nav" data-sf-nav>
        <button class="nt-round" type="button" data-sf-prev aria-label="Marques précédentes">${PREV_ICON}</button>
        <button class="nt-round" type="button" data-sf-next aria-label="Marques suivantes">${NEXT_ICON}</button>
      </div>
    </div>
  </div>
</section>
{{/define}}

{{#define listing}}
<section class="nt-listing" id="{{section.anchor}}">
  <div class="nt-listing__intro">
    ${crumbs(P, 'section.breadcrumbs', '{{section.title}}')}
    <h1 class="nt-listing__title">{{section.title}}</h1>
    {{#if section.intro}}<p class="nt-head2__intro">{{section.intro}}</p>{{/if}}
  </div>
  {{#if section.shopEmpty}}
  <div class="nt-box">
    <h2>Aucun produit en vente pour le moment</h2>
    <p>Revenez bientôt : la boutique se prépare.</p>
  </div>
  {{else}}
  <div class="nt-toolbar">
    <p class="nt-toolbar__count">Affichage de <strong>{{section.countLabel}}</strong></p>
    <button class="nt-toolbar__filters nt-button nt-button--ghost" type="button" aria-controls="sf-filterpanel" aria-expanded="false" data-sf-open="sf-filterpanel">Filtres</button>
    {{> shop-sort}}
  </div>
  <div class="nt-filters" id="sf-filterpanel" data-sf="drawer">
    <div class="nt-filters__panel" role="region" aria-labelledby="sf-filterpanel-title">
      <div class="nt-filters__head">
        <h2 id="sf-filterpanel-title">Filtres</h2>
        <a class="nt-filters__reset" href="{{url section.resetHref}}">Réinitialiser</a>
        <button class="nt-round nt-filters__close" type="button" data-sf-close><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg><span class="sf-visually-hidden">Fermer les filtres</span></button>
      </div>
      <nav class="nt-filters__cats" aria-labelledby="sf-filter-cats">
        <h3 id="sf-filter-cats">Catégories</h3>
        <ul>
          {{#each section.categories}}<li data-sf-sub="{{#if this.sub}}true{{else}}false{{/if}}"><a href="{{url this.href}}" aria-current="{{this.current}}"><span>{{this.name}}</span> <span>({{this.count}})</span></a></li>{{/each}}
        </ul>
      </nav>
      {{> shop-filters}}
    </div>
  </div>
  <div class="nt-active">
    <span>Filtres actifs :</span>
    {{#if section.activeFilters}}
    <ul>
      {{#each section.activeFilters}}<li><a href="{{url this.href}}"><span>{{this.label}}</span><span aria-hidden="true">×</span><span class="sf-visually-hidden"> (retirer)</span></a></li>{{/each}}
    </ul>
    <a class="nt-filters__reset" href="{{url section.resetHref}}">Tout effacer</a>
    {{else}}
    <span>Tous les produits affichés</span>
    {{/if}}
  </div>
  <h2 class="sf-visually-hidden">Produits</h2>
  {{#if section.empty}}
  <div class="nt-box">
    <h3>Aucun produit ne correspond à vos filtres</h3>
    <p>Essayez un autre mot-clé, ou <a href="{{url section.resetHref}}">réinitialisez les filtres</a>.</p>
  </div>
  {{else}}
  <ul class="nt-grid">
    {{#each section.products}}{{> product-card}}{{/each}}
  </ul>
  {{/if}}
  {{/if}}
</section>
{{/define}}

{{#define product}}
<section class="nt-product" id="{{section.anchor}}">
  ${crumbs(P, 'section.breadcrumbs', '{{section.title}}')}
  <div class="nt-product__grid">
    <div class="nt-product__gallery" data-sf="gallery">
      {{#if section.product.image}}<img class="nt-product__main" src="{{url section.product.image}}" alt="{{section.product.imageAlt}}" data-sf-gallery-main>{{else}}{{> placeholder}}{{/if}}
      {{#if section.product.gallery}}
      <ul class="nt-product__thumbs">
        {{#each section.product.images}}
        <li><button class="nt-product__thumb" type="button" aria-label="{{this.label}}" aria-pressed="{{#if @first}}true{{else}}false{{/if}}" data-alt="{{this.alt}}" data-sf-gallery-thumb><img src="{{url this.url}}" alt=""></button></li>
        {{/each}}
      </ul>
      {{/if}}
    </div>
    <div class="nt-product__info">
      <div class="nt-prod__badges nt-product__badges">
        {{#if section.product.discount}}<span class="nt-badge nt-badge--sale"><span class="sf-visually-hidden">Remise </span>{{section.product.discount}}</span>{{/if}}
        {{#if section.product.isNew}}<span class="nt-badge">Nouveau</span>{{/if}}
        {{#if section.product.inStock}}{{else}}<span class="nt-badge">Épuisé</span>{{/if}}
      </div>
      {{#if section.product.categoryLine}}<p class="nt-pill">{{section.product.categoryLine}}</p>{{/if}}
      <h1 class="nt-product__title">{{section.title}}</h1>
      <p class="nt-product__price"><span>{{section.product.price}}</span>{{#if section.product.compareAt}} <s><span class="sf-visually-hidden">au lieu de </span>{{section.product.compareAt}}</s>{{/if}}</p>
      {{#if section.product.saving}}<p class="nt-product__saving">{{section.product.saving}}</p>{{/if}}
      <div class="nt-product__buy">{{> add-to-cart}}</div>
      <p class="nt-product__stock" data-sf-stock="{{#if section.product.inStock}}in{{else}}out{{/if}}">{{section.product.stockLabel}}</p>
      <div class="nt-product__more" data-sf="accordion">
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
  <div class="nt-related">
    <div class="nt-head2">
      <h2 class="nt-title">Vous aimerez aussi</h2>
    </div>
    <ul class="nt-grid">
      {{#each section.related}}{{> product-card}}{{/each}}
    </ul>
    <div class="nt-center"><a class="nt-button nt-button--ghost" href="{{url section.relatedHref}}">{{section.relatedLinkLabel}}</a></div>
  </div>
  {{/if}}
</section>
{{/define}}

{{#define cart}}
<section class="nt-cart" id="{{section.anchor}}">
  <div class="nt-cart__intro">
    ${crumbs(P, 'section.breadcrumbs', 'Panier')}
    <h1 class="nt-listing__title">{{section.title}}</h1>
    <p class="nt-cart__count" data-sf-cart-countline></p>
    <a class="nt-button nt-button--ghost" href="{{url section.shopHref}}"><span aria-hidden="true">←</span> Continuer mes achats</a>
  </div>
  {{> cart-page}}
  {{#if section.suggestions}}
  <div class="nt-related">
    <div class="nt-head2">
      <h2 class="nt-title">Vous pourriez aussi aimer</h2>
    </div>
    <ul class="nt-grid">
      {{#each section.suggestions}}{{> product-card}}{{/each}}
    </ul>
    <div class="nt-center"><a class="nt-button nt-button--ghost" href="{{url section.shopHref}}">Voir toute la boutique</a></div>
  </div>
  {{/if}}
</section>
{{/define}}

${infoDefines(P)}
</body>
</html>
`;

const ROOT = `--sf-surface:#111317;--sf-surface-alt:#1b1e24;--sf-ink:#f2f0eb;--sf-ink-muted:#b3b8c2;--sf-line:#3a404b;--dz-card:#1b1e24;--dz-field:#0b0c0f;--dz-radius:20px;--dz-btn-radius:999px;--dz-border:1px;--dz-btn-case:none;--nt-head:'Archivo Variable',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--nt-body:'Inter Variable',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--nt-wrap:min(76rem,100% - 2rem);`;

const CSS = `*,*::before,*::after{box-sizing:border-box;}
html{scroll-behavior:smooth;color-scheme:dark;}
body{margin:0;font-family:var(--nt-body);font-size:1rem;line-height:1.6;color:var(--sf-ink);background:var(--sf-surface);overflow-x:hidden;}
img{display:block;max-width:100%;height:auto;}
svg{width:1.5rem;height:1.5rem;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;}
h1,h2,h3{font-family:var(--nt-head);font-weight:700;line-height:1.1;letter-spacing:-.02em;margin:0 0 .75rem;}
p{margin:0 0 1rem;}
a{color:var(--sf-ink);text-underline-offset:3px;}
:focus-visible{outline:3px solid var(--sf-ink);outline-offset:3px;}
.sf-skip{padding:.75rem 1rem;color:var(--sf-surface);background:var(--sf-ink);border-radius:999px;}
.nt-title{font-size:clamp(1.875rem,4.5vw,3rem);}
.nt-pill{display:inline-flex;align-items:center;margin:0 0 1rem;padding:.25rem .875rem;font-size:.875rem;font-weight:600;color:var(--sf-ink);background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-radius:999px;}
.nt-pill:empty{display:none;}
.nt-actions{display:flex;flex-wrap:wrap;gap:.75rem;}
.nt-center{display:flex;justify-content:center;margin-top:2rem;}
.nt-button{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-height:48px;min-width:44px;padding:.75rem 1.5rem;font-weight:700;text-decoration:none;color:var(--sf-on-primary);background:var(--sf-primary);border:2px solid var(--sf-primary);border-radius:999px;}
.nt-button--ghost{color:var(--sf-ink);background:transparent;border-color:var(--sf-line);}
.nt-round{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;padding:0;color:var(--sf-ink);background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-radius:50%;cursor:pointer;}
.nt-round:disabled{opacity:.4;}
.nt-head2{max-width:44rem;margin:0 auto 2.5rem;text-align:center;}
.nt-head2__intro{color:var(--sf-ink-muted);font-size:1.0625rem;}
.nt-head2__intro:empty{display:none;}
main>section{width:var(--nt-wrap);margin-inline:auto;padding-block:clamp(2.5rem,7vw,5rem);}
.nt-box{padding:2rem;text-align:center;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);}

.nt-top{font-size:.875rem;color:var(--sf-ink-muted);}
.nt-top p{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:.25rem 1.25rem;width:var(--nt-wrap);margin:0 auto;padding-top:.5rem;}
.nt-top a{color:var(--sf-ink);}
.nt-head{position:sticky;top:0;z-index:40;padding-top:.75rem;}
.nt-head__pill{display:flex;align-items:center;gap:.5rem;width:var(--nt-wrap);margin-inline:auto;padding:.375rem .5rem .375rem 1.25rem;background:rgba(27,30,36,.92);border:1px solid var(--sf-line);border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.35);}
.nt-head.is-scrolled .nt-head__pill{background:#1b1e24;}
.nt-head__brand{display:inline-flex;align-items:center;flex:1 1 auto;min-width:0;min-height:44px;font-family:var(--nt-head);font-size:1.25rem;font-weight:800;text-decoration:none;color:var(--sf-ink);}
.nt-head__brand span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
.nt-head__brand img{max-height:2.5rem;width:auto;}
.nt-nav{display:none;}
.nt-nav__list{display:flex;align-items:center;gap:.25rem;margin:0;padding:0;list-style:none;}
.nt-nav__item{position:relative;display:flex;align-items:center;}
.nt-nav__item>a{display:inline-flex;align-items:center;min-height:44px;padding:0 .875rem;font-weight:600;text-decoration:none;color:var(--sf-ink);border-radius:999px;}
.nt-nav__item>a:hover,.nt-nav__item>a[aria-current=page]{background:#2a2f38;}
.nt-nav__toggle{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;margin-left:-.5rem;color:var(--sf-ink);background:none;border:0;border-radius:50%;cursor:pointer;}
.nt-nav__toggle svg{width:1rem;height:1rem;}
.nt-nav__panel{position:absolute;top:calc(100% + .75rem);left:0;z-index:30;min-width:17rem;padding:1rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);box-shadow:0 18px 40px rgba(0,0,0,.45);}
.nt-nav__panel ul{margin:0;padding:0;list-style:none;}
.nt-nav__panel a{display:flex;align-items:center;min-height:44px;padding:0 .75rem;color:var(--sf-ink);text-decoration:none;border-radius:12px;}
.nt-nav__panel a:hover{background:#2a2f38;}
.nt-head__tools{display:flex;flex-shrink:0;align-items:center;gap:.125rem;}
.nt-head__phone{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;color:var(--sf-ink);border-radius:50%;}
.nt-head__tools .sf-icon-btn{border-radius:50%;}
.nt-head__tools .sf-header__account,.nt-head__phone{display:none;}
.nt-head__menu{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;color:var(--sf-on-primary);background:var(--sf-primary);border:0;border-radius:50%;cursor:pointer;}
@media (min-width:576px){.nt-head__tools .sf-header__account,.nt-head__phone{display:inline-flex;}}
@media (min-width:992px){.nt-nav{display:block;margin-inline:auto;}.nt-head__brand{flex:0 1 auto;min-width:44px;}.nt-head__menu{display:none;}}
.nt-drawer__panel{margin-left:auto;border-radius:24px 0 0 24px;background:var(--sf-surface-alt);}
.nt-drawer a{font-family:var(--nt-head);font-size:1.25rem;font-weight:700;}

.nt-band{position:relative;overflow:hidden;text-align:center;}
.nt-band::before{content:"";position:absolute;inset:-40% 15% auto;height:28rem;background:radial-gradient(closest-side,rgba(255,255,255,.08),transparent);pointer-events:none;}
.nt-band__inner{position:relative;width:var(--nt-wrap);margin-inline:auto;padding-block:3rem 1rem;}
.nt-band .nt-crumbs ol{justify-content:center;}
.nt-band__title{font-size:clamp(2.5rem,8vw,5rem);}
.nt-band__intro{max-width:40rem;margin:0 auto;font-size:1.125rem;color:var(--sf-ink-muted);}

.nt-hero{padding-top:1.5rem;}
.nt-slide{position:relative;display:flex;align-items:flex-end;min-height:clamp(30rem,78vh,44rem);overflow:hidden;background:var(--sf-surface-alt);border-radius:32px;}
.nt-slide__media{position:absolute;inset:0;}
.nt-slide__media img,.nt-slide__media .sf-ph{width:100%;height:100%;max-height:none;object-fit:cover;}
.nt-slide__media::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,rgba(10,11,14,.96) 15%,rgba(10,11,14,.7) 55%,rgba(10,11,14,.45));}
.nt-slide__body{position:relative;width:100%;max-width:52rem;margin-inline:auto;padding:clamp(1.5rem,5vw,3.5rem);text-align:center;}
.nt-slide__title{font-size:clamp(2.5rem,8vw,5.5rem);}
.nt-slide__lead{font-size:1.1875rem;color:#e4e2dc;}
.nt-slide .nt-actions{justify-content:center;}
.nt-slide .nt-pill{background:rgba(17,19,23,.85);}
.nt-hero__slider{position:relative;}
.nt-hero__track{display:grid;grid-auto-flow:column;grid-auto-columns:100%;border-radius:32px;}
.nt-hero__nav{position:absolute;top:1rem;right:1rem;display:flex;gap:.5rem;}
.nt-dots{display:flex;justify-content:center;flex-wrap:wrap;}
.sf-slider__dot{position:relative;width:44px;height:44px;padding:0;background:none;border:0;cursor:pointer;}
.sf-slider__dot::before{content:"";position:absolute;top:50%;left:50%;width:.5rem;height:.5rem;transform:translate(-50%,-50%);background:var(--sf-ink-muted);border-radius:999px;transition:width .2s;}
.sf-slider__dot[aria-current=true]::before{width:1.75rem;background:var(--sf-ink);}
.nt-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:.75rem;margin:2rem 0 0;padding:0;list-style:none;}
.nt-chip{display:flex;flex-direction:column;max-width:22rem;padding:.875rem 1.25rem;background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-radius:24px;}
.nt-chip h3{margin:0;font-size:1rem;}
.nt-chip p{margin:0;font-size:.9375rem;color:var(--sf-ink-muted);}

.nt-about{display:grid;gap:1.5rem 3rem;}
@media (min-width:992px){.nt-about{grid-template-columns:minmax(0,5fr) minmax(0,7fr);}.nt-about__media,.nt-about .nt-tiles{grid-column:1/-1;}}
.nt-about__body p{font-size:1.1875rem;color:#dcdad4;}
.nt-about__media img,.nt-about__media .sf-ph{width:100%;max-height:30rem;aspect-ratio:16/8;object-fit:cover;border-radius:var(--dz-radius);}
.nt-tiles{display:grid;gap:1rem;margin:0;padding:0;list-style:none;}
@media (min-width:768px){.nt-tiles{grid-template-columns:repeat(auto-fit,minmax(16rem,1fr));}}
.nt-tile{display:flex;flex-direction:column;gap:.5rem;padding:1.75rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
.nt-tile h3{margin:0;font-size:1.375rem;}
.nt-tile p{margin:0;color:var(--sf-ink-muted);}
.nt-tile--service{border-top:4px solid var(--sf-primary);}
.nt-tile__price{margin-top:auto !important;padding-top:1rem;font-weight:700;color:var(--sf-ink) !important;}

.nt-contact__cards{display:grid;gap:.75rem;margin:0 0 1.5rem;padding:0;list-style:none;}
@media (min-width:768px){.nt-contact__cards{grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));}}
.nt-contact__cards li{display:flex;flex-direction:column;gap:.125rem;padding:1.25rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);overflow-wrap:anywhere;}
.nt-contact__label{font-size:.875rem;color:var(--sf-ink-muted);}
.nt-contact__cards a{display:inline-flex;align-items:center;min-height:44px;font-size:1.125rem;font-weight:700;}
.nt-contact__more{color:var(--sf-ink-muted);}
.nt-contact__form .sf-form{margin-top:0;}

.nt-cta{text-align:center;}
.nt-cta{padding:clamp(2rem,6vw,4.5rem) clamp(1.25rem,5vw,4rem) !important;margin-block:2rem;background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-top:4px solid var(--sf-primary);border-radius:32px;}
.nt-cta__text{max-width:38rem;margin-inline:auto;color:var(--sf-ink-muted);}
.nt-cta .nt-actions{justify-content:center;}

.nt-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem;margin:0;padding:0;list-style:none;}
@media (min-width:992px){.nt-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:1.5rem;}}
.nt-prod{display:flex;flex-direction:column;min-width:0;padding:.5rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:24px;}
.nt-prod__media{position:relative;overflow:hidden;border-radius:18px;}
.nt-prod__media img,.nt-prod__media .sf-ph{width:100%;aspect-ratio:4/5;object-fit:cover;}
.nt-prod__img2{position:absolute;inset:0;height:100%;opacity:0;transition:opacity .3s;}
.nt-prod:hover .nt-prod__img2{opacity:1;}
.nt-prod__badges{position:absolute;top:.5rem;left:.5rem;display:flex;flex-wrap:wrap;gap:.25rem;}
.nt-product__badges{position:static;margin-bottom:.5rem;}
.nt-badge{padding:.25rem .625rem;font-size:.8125rem;font-weight:700;color:var(--sf-ink);background:#000000;border-radius:999px;}
.nt-badge--sale{color:var(--sf-on-primary);background:var(--sf-primary);}
.nt-prod__body{display:flex;flex-direction:column;gap:.375rem;flex:1;padding:.75rem .5rem .5rem;}
.nt-prod__cat{margin:0;font-size:.8125rem;color:var(--sf-ink-muted);}
.nt-prod__name{margin:0;font-size:1.0625rem;letter-spacing:0;overflow-wrap:anywhere;}
.nt-prod__name a{text-decoration:none;color:var(--sf-ink);}
.nt-prod__name a:hover{text-decoration:underline;}
.nt-prod__price{margin:0;font-size:1.125rem;font-weight:700;}
.nt-prod__price s{font-size:.875rem;font-weight:400;color:var(--sf-ink-muted);}
.nt-prod__actions{display:flex;flex-wrap:wrap;gap:.375rem;margin-top:auto;}
.nt-prod__actions .sf-quickview-btn{padding:0;width:44px;border-color:var(--sf-line);border-radius:50%;}
.nt-prod__actions .sf-quickview-btn__text{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;}
.nt-prod__actions .sf-quickadd{flex:1;}
.nt-prod__actions .sf-quickadd__btn{width:100%;padding:.5rem .75rem;}
.nt-prod{position:relative;}

.nt-cats__grid{display:grid;gap:1rem;margin:0;padding:0;list-style:none;}
@media (min-width:768px){.nt-cats__grid{grid-template-columns:repeat(2,minmax(0,1fr));}}
@media (min-width:1200px){.nt-cats__grid{grid-template-columns:repeat(3,minmax(0,1fr));}}
.nt-cat{overflow:hidden;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
.nt-cat__media img,.nt-cat__media .sf-ph{width:100%;aspect-ratio:16/10;object-fit:cover;}
.nt-cat__bar{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:1rem 1.25rem .25rem;}
.nt-cat__name{margin:0;font-size:1.375rem;}
.nt-cat__name a{color:var(--sf-ink);text-decoration:none;}
.nt-cat__count{flex:none;padding:.125rem .625rem;font-size:.875rem;color:var(--sf-ink);background:var(--sf-surface);border-radius:999px;}
.nt-cat__desc{margin:0;padding:0 1.25rem 1.25rem;color:var(--sf-ink-muted);}

.nt-tabs{display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem;margin-bottom:2rem;}
.nt-tab{display:inline-flex;align-items:center;gap:.5rem;min-height:44px;padding:.5rem 1.125rem;font-family:inherit;font-size:inherit;font-weight:600;color:var(--sf-ink);background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-radius:999px;cursor:pointer;}
.nt-tab span{color:var(--sf-ink-muted);}
.nt-tab[aria-selected=true]{color:var(--sf-surface);background:var(--sf-ink);border-color:var(--sf-ink);}
.nt-tab[aria-selected=true] span{color:var(--sf-surface);}
.nt-rail__track{display:grid;grid-auto-flow:column;grid-auto-columns:78%;gap:1rem;margin:0;padding:0;list-style:none;}
@media (min-width:768px){.nt-rail__track{grid-auto-columns:calc((100% - 2rem) / 3);}}
.nt-rail__foot{display:flex;align-items:center;justify-content:space-between;gap:1rem;margin-top:1rem;}
.nt-rail__nav{display:flex;gap:.5rem;margin-left:auto;}
.nt-brand{display:flex;flex-direction:column;gap:.25rem;padding:1.25rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
.nt-brand__media img,.nt-brand__media .sf-ph{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:14px;}
.nt-brand__initials{font-family:var(--nt-head);font-size:1.75rem;font-weight:800;color:var(--sf-ink-muted);}
.nt-brand h3{margin:0;}
.nt-brand p{margin:0;color:var(--sf-ink-muted);}

.nt-listing__intro{text-align:center;margin-bottom:2rem;}
.nt-listing__intro .nt-crumbs ol{justify-content:center;}
.nt-listing__title{font-size:clamp(2.25rem,7vw,4.25rem);}
.nt-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem 1rem;padding:.75rem 1rem;margin-bottom:1rem;background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-radius:999px;}
.nt-toolbar__count{margin:0 auto 0 .5rem;}
.nt-filters{margin-bottom:1rem;}
.nt-filters__panel{display:grid;gap:1.25rem;padding:1.5rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
@media (min-width:992px){.nt-filters__panel{grid-template-columns:16rem minmax(0,1fr);align-items:start;gap:1.25rem 2rem;}.nt-filters__head{grid-column:1/-1;}.nt-toolbar__filters,.nt-filters__close{display:none !important;}.nt-filters__panel .sf-filters{grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));align-items:start;}.nt-filters__panel .sf-filterwidget{border:0;padding:0;}}
.nt-filters.is-active{background:rgba(0,0,0,.6);}
.nt-filters.is-active .nt-filters__panel{width:min(24rem,92vw);min-height:100%;margin-left:auto;border-radius:24px 0 0 24px;}
.nt-filters__head{display:flex;align-items:center;gap:1rem;}
.nt-filters__head h2{margin:0 auto 0 0;font-size:1.5rem;}
.nt-filters__reset{display:inline-flex;align-items:center;min-height:44px;font-weight:600;color:var(--sf-ink);}
.nt-filters__cats h3{font-size:1.0625rem;}
.nt-filters__cats ul{margin:0;padding:0;list-style:none;}
.nt-filters__cats li[data-sf-sub=true]{padding-left:1rem;}
.nt-filters__cats a{display:flex;justify-content:space-between;align-items:center;gap:.5rem;min-height:44px;padding:0 .75rem;color:var(--sf-ink);text-decoration:none;border-radius:12px;}
.nt-filters__cats a[aria-current=page]{background:#2a2f38;font-weight:700;}
.nt-active{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;margin-bottom:1.5rem;color:var(--sf-ink-muted);}
.nt-active ul{display:flex;flex-wrap:wrap;gap:.5rem;margin:0;padding:0;list-style:none;}
.nt-active li a{display:inline-flex;align-items:center;gap:.5rem;min-height:44px;padding:0 1rem;color:var(--sf-ink);background:var(--sf-surface-alt);border-radius:999px;text-decoration:none;}

.nt-product__grid{display:grid;gap:2rem;}
@media (min-width:992px){.nt-product__grid{grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:3.5rem;align-items:start;}.nt-product__gallery{order:2;position:sticky;top:6rem;}}
.nt-product__gallery{display:grid;gap:.75rem;}
.nt-product__main,.nt-product__gallery>.sf-ph{width:100%;aspect-ratio:1;object-fit:cover;border-radius:28px;}
.nt-product__thumbs{display:flex;flex-wrap:wrap;gap:.5rem;margin:0;padding:0;list-style:none;}
.nt-product__thumb{width:68px;height:68px;padding:0;overflow:hidden;background:none;border:2px solid var(--sf-line);border-radius:16px;cursor:pointer;}
.nt-product__thumb[aria-pressed=true]{border-color:var(--sf-ink);}
.nt-product__thumb img{width:100%;height:100%;object-fit:cover;}
.nt-product__title{font-size:clamp(2rem,5vw,3.5rem);}
.nt-product__price{font-size:1.75rem;font-weight:800;}
.nt-product__price s{font-size:1.125rem;font-weight:400;color:var(--sf-ink-muted);}
.nt-product__buy{padding:1.25rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:var(--dz-radius);}
.nt-product__stock{margin-top:1rem;font-weight:600;}
.nt-product__more details{margin-top:.75rem;padding:0 1.25rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:18px;}
.nt-product__more summary{display:flex;align-items:center;justify-content:space-between;min-height:52px;font-weight:700;cursor:pointer;list-style:none;}
.nt-product__more summary::-webkit-details-marker{display:none;}
.nt-product__more summary::after{content:"+";font-size:1.5rem;}
.nt-product__more details[open] summary::after{content:"−";}
.nt-related{margin-top:4rem;}

.nt-cart{max-width:64rem;}
.nt-cart__intro{display:flex;flex-direction:column;align-items:center;text-align:center;margin-bottom:1rem;}
.nt-cart__count{color:var(--sf-ink-muted);}
.nt-cart__count:empty{display:none;}
.nt-cart .sf-cartpage{grid-template-columns:1fr;}
.nt-cart .sf-carttable{background:var(--dz-card);border-radius:var(--dz-radius);}

.nt-promise{width:var(--nt-wrap);margin:0 auto 2rem;}
.nt-promise__list{display:grid;gap:.75rem;margin:0;padding:0;list-style:none;}
@media (min-width:768px){.nt-promise__list{grid-template-columns:repeat(auto-fit,minmax(13rem,1fr));}}
.nt-promise__item{display:grid;grid-template-columns:auto 1fr;gap:0 1rem;align-items:center;padding:1.25rem;background:var(--sf-surface-alt);border-radius:var(--dz-radius);}
.nt-promise__item>svg{grid-row:span 2;width:2rem;height:2rem;}
.nt-promise__title{margin:0;font-size:1.0625rem;}
.nt-promise__text{margin:0;font-size:.9375rem;color:var(--sf-ink-muted);}

.nt-foot{width:var(--nt-wrap);margin:3rem auto 1.5rem;}
.nt-foot__card{display:grid;gap:2rem;justify-items:center;padding:clamp(2rem,5vw,3.5rem) 1.5rem;text-align:center;background:var(--sf-surface-alt);border:1px solid var(--sf-line);border-radius:32px;}
.nt-foot__logo{max-height:3.5rem;width:auto;margin:0 auto .75rem;}
.nt-foot__name{margin:0 0 .5rem;font-family:var(--nt-head);font-size:clamp(1.75rem,5vw,2.75rem);font-weight:800;}
.nt-foot__text{max-width:34rem;margin-inline:auto;color:var(--sf-ink-muted);}
.nt-foot__brand .nt-socials{justify-content:center;}
.nt-foot__row h2{margin:0 0 .25rem;font-size:.875rem;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--sf-ink-muted);}
.nt-foot__row ul{display:flex;flex-wrap:wrap;justify-content:center;gap:0 .25rem;margin:0;padding:0;list-style:none;}
.nt-foot__row a{display:inline-flex;align-items:center;min-height:44px;padding:0 .75rem;color:var(--sf-ink);text-decoration:none;border-radius:999px;}
.nt-foot__row a:hover{background:#2a2f38;}
.nt-foot__row span{display:inline-flex;align-items:center;min-height:44px;padding:0 .75rem;}
.nt-foot__legal{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:0 1.5rem;padding-top:1rem;font-size:.9375rem;color:var(--sf-ink-muted);text-align:center;}
.nt-foot__legal p{margin:0;}
.nt-foot__legal ul{display:flex;flex-wrap:wrap;justify-content:center;gap:0 1rem;margin:0;padding:0;list-style:none;}
.nt-foot__legal a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;color:var(--sf-ink);}
${infoCss(P)}
.nt-legal__toc,.nt-faq__help{background:var(--dz-card);border:1px solid var(--sf-line);}
.nt-faq__item{margin-bottom:.75rem;padding:0 1.25rem;background:var(--dz-card);border:1px solid var(--sf-line);border-radius:18px;}
.nt-lost__code{color:var(--sf-ink-muted);}
`;

export const NUIT: StubDesignSource = { id: 'nuit', html: HTML, root: ROOT, css: CSS };
