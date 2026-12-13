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

// Stub design « kiosque » (step 37, T071, part H): an editorial page on warm paper. A two-row
// header (logo centred, the menu on its own ruled line), a split hero (text, then a framed
// picture), services as a numbered price list, categories as an index, product cards with the
// price after a dotted leader, a listing with its filters on the left, a large serif footer.

const P = 'kq';

const HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
{{> head}}
</head>
<body class="dz dz--kiosque" data-theme="{{theme}}">
${SKIP_LINK}
{{#if announcement}}
<aside class="kq-note" aria-label="Informations pratiques">
  <p>{{#if announcement.city}}<span>{{announcement.city}}</span>{{/if}}{{#if announcement.phone}}<span>Appelez-nous au <a href="tel:{{announcement.phoneHref}}">{{announcement.phone}}</a></span>{{/if}}</p>
</aside>
{{/if}}
<header class="kq-head" data-sf="header">
  <div class="kq-head__bar">
    <button class="kq-head__menu" type="button" aria-controls="sf-menu" aria-expanded="false" data-sf-open="sf-menu">${MENU_ICON}<span class="sf-visually-hidden">Ouvrir le menu</span></button>
    <a class="kq-head__brand" href="/">{{#if site.logo}}<img src="{{url site.logo}}" alt="{{site.logoAlt}}">{{else}}<span>{{site.name}}</span>{{/if}}</a>
    <div class="kq-head__tools">
      {{#if contact.phone}}<a class="kq-head__phone" href="tel:{{contact.phoneHref}}">${PHONE_ICON}<span class="sf-visually-hidden">Appeler le {{contact.phone}}</span></a>{{/if}}
      {{#if site.shop}}{{> search}}{{> account-link}}{{> cart}}{{/if}}
    </div>
  </div>
  <nav class="kq-nav" aria-label="Navigation principale">
    <ul class="kq-nav__list">
      ${navItems(P)}
    </ul>
  </nav>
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
<section class="kq-hero" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  {{#if section.multiple}}
  <div class="kq-hero__slider" data-sf="slider" data-sf-loop data-sf-dot-label="Diapositive" role="region" aria-roledescription="carrousel" aria-label="À la une">
    <div class="kq-hero__track" data-sf-track>
      {{#each section.slides}}
      <div class="kq-hero__slide" id="{{this.anchor}}" role="group" aria-roledescription="diapositive" aria-label="{{this.label}}">{{> hero-slide}}</div>
      {{/each}}
    </div>
    <div class="kq-hero__controls">
      <div class="kq-arrows" data-sf-nav>
        <button type="button" data-sf-prev aria-label="Diapositive précédente">${PREV_ICON}</button>
        <button type="button" data-sf-next aria-label="Diapositive suivante">${NEXT_ICON}</button>
      </div>
      <div class="kq-dots" data-sf-dots></div>
    </div>
  </div>
  {{else}}
  {{#each section.slides}}{{> hero-slide}}{{/each}}
  {{/if}}
  {{#if section.highlights}}
  <h2 class="sf-visually-hidden">Nos points forts</h2>
  <ol class="kq-hero__points">
    {{#each section.highlights}}
    <li>
      <h3>{{this.title}}</h3>
      {{#if this.text}}<p>{{this.text}}</p>{{/if}}
    </li>
    {{/each}}
  </ol>
  {{/if}}
</section>
{{/define}}

{{#define hero-slide}}
<article class="kq-slide">
  <div class="kq-slide__text">
    {{#if site.tagline}}<p class="kq-kicker">{{site.tagline}}</p>{{/if}}
    {{#if this.first}}<h1 class="kq-slide__title">{{this.title}}</h1>{{else}}<h2 class="kq-slide__title">{{this.title}}</h2>{{/if}}
    {{#if this.subtitle}}<p class="kq-slide__lead">{{this.subtitle}}</p>{{/if}}
    <div class="kq-actions">
      {{#if this.ctaLabel}}<a class="kq-button" href="{{url this.ctaHref}}">{{this.ctaLabel}}</a>{{/if}}
      {{#if this.moreLabel}}<a class="kq-more" href="{{url this.moreHref}}">{{this.moreLabel}}</a>{{/if}}
    </div>
  </div>
  <figure class="kq-slide__media">{{#if this.image}}<img src="{{url this.image}}" alt="{{this.imageAlt}}" loading="{{this.loading}}">{{else}}{{> placeholder}}{{/if}}</figure>
</article>
{{/define}}

{{#define about}}
<section class="kq-story" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="kq-story__media" data-sf="reveal" data-sf-anim="zoom">{{#if section.image}}<img src="{{url section.image}}" alt="{{section.imageAlt}}">{{else}}{{> placeholder}}{{/if}}</div>
  <div class="kq-story__text">
    <p class="kq-kicker">{{section.eyebrow}}</p>
    <h2 class="kq-title">{{section.title}}</h2>
    {{#each section.paragraphs}}<p>{{this}}</p>{{/each}}
    {{#if section.moreHref}}<a class="kq-more" href="{{url section.moreHref}}">En savoir plus</a>{{/if}}
  </div>
  {{#if section.values}}
  <ul class="kq-story__values">
    {{#each section.values}}
    <li>
      <h3>{{this.title}}</h3>
      {{#if this.text}}<p>{{this.text}}</p>{{/if}}
    </li>
    {{/each}}
  </ul>
  {{/if}}
</section>
{{/define}}

{{#define services}}
<section class="kq-carte" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="kq-sechead">
    <p class="kq-kicker">{{section.eyebrow}}</p>
    <h2 class="kq-title">{{section.title}}</h2>
    {{#if section.intro}}<p class="kq-sechead__intro">{{section.intro}}</p>{{/if}}
  </div>
  <ol class="kq-carte__list" data-sf="reveal" data-sf-anim="stagger">
    {{#each section.items}}
    <li class="kq-carte__row">
      <h3 class="kq-carte__name">{{this.title}}</h3>
      {{#if this.price}}<p class="kq-carte__price">{{this.price}}</p>{{/if}}
      {{#if this.description}}<p class="kq-carte__desc">{{this.description}}</p>{{/if}}
    </li>
    {{/each}}
  </ol>
  {{#if section.moreHref}}<a class="kq-more" href="{{url section.moreHref}}">Voir toutes nos prestations</a>{{/if}}
</section>
{{/define}}

{{#define contact}}
<section class="kq-contact" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="kq-contact__info">
    <p class="kq-kicker">{{section.eyebrow}}</p>
    <h2 class="kq-title">{{section.title}}</h2>
    {{#if section.intro}}<p>{{section.intro}}</p>{{/if}}
    <dl class="kq-contact__list">
      {{#if section.phone}}<div><dt>Téléphone</dt><dd><a href="tel:{{section.phoneHref}}">{{section.phone}}</a>{{#if section.hours}}<br><span>{{section.hours}}</span>{{/if}}</dd></div>{{/if}}
      {{#if section.email}}<div><dt>E-mail</dt><dd><a href="mailto:{{section.email}}">{{section.email}}</a></dd></div>{{/if}}
      {{#if section.address}}<div><dt>Adresse</dt><dd>{{section.address}}</dd></div>{{/if}}
      {{#if whatsapp}}<div><dt>WhatsApp</dt><dd><a href="{{url whatsapp.href}}" target="_blank" rel="noopener noreferrer">{{whatsapp.number}}</a></dd></div>{{/if}}
      {{#if section.hours}}{{#if section.phone}}{{else}}<div><dt>Horaires</dt><dd>{{section.hours}}</dd></div>{{/if}}{{/if}}
    </dl>
  </div>
  <div class="kq-contact__form">{{> contact-form}}</div>
</section>
{{/define}}

{{#define cta}}
<section class="kq-call" id="{{section.anchor}}">
  <div class="kq-call__inner">
    <p class="kq-kicker">{{section.eyebrow}}</p>
    <h2 class="kq-title">{{section.title}}</h2>
    {{#if section.intro}}<p>{{section.intro}}</p>{{/if}}
    <div class="kq-actions">
      <a class="kq-button" href="{{url section.ctaHref}}">{{section.ctaLabel}}</a>
      {{#if section.moreLabel}}<a class="kq-button kq-button--ghost" href="{{url section.moreHref}}">{{section.moreLabel}}</a>{{/if}}
    </div>
  </div>
</section>
{{/define}}

{{#define footer}}
<footer class="kq-foot" id="{{section.anchor}}" data-sf-variant="{{section.variant}}">
  <div class="kq-foot__top">
    <div class="kq-foot__brand">
      {{#if site.logo}}<img class="kq-foot__logo" src="{{url site.logo}}" alt="{{site.logoAlt}}">{{/if}}
      <p class="kq-foot__name">{{site.name}}</p>
      {{#if section.text}}<p class="kq-foot__text">{{section.text}}</p>{{/if}}
      {{> socials}}
    </div>
    <div class="kq-foot__cols">
      {{#if shopMenu}}
      <nav class="kq-foot__col" aria-labelledby="sf-footer-shop">
        <h2 id="sf-footer-shop">Boutique</h2>
        <ul>
          {{#each shopMenu}}<li><a href="{{url this.href}}">{{this.name}}</a></li>{{/each}}
          <li><a href="/boutique">Tous les produits</a></li>
        </ul>
      </nav>
      {{/if}}
      <nav class="kq-foot__col" aria-labelledby="sf-footer-pages">
        <h2 id="sf-footer-pages">Informations</h2>
        <ul>
          {{#each nav}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
          {{#each infoLinks}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
        </ul>
      </nav>
      {{#if contact}}
      <div class="kq-foot__col">
        <h2>Contact</h2>
        <ul class="kq-foot__contact">
          {{#if contact.address}}<li>{{contact.address}}</li>{{/if}}
          {{#if contact.phone}}<li><a href="tel:{{contact.phoneHref}}">{{contact.phone}}</a></li>{{/if}}
          {{#if contact.email}}<li><a href="mailto:{{contact.email}}">{{contact.email}}</a></li>{{/if}}
          {{#if contact.hours}}<li>Horaires : {{contact.hours}}</li>{{/if}}
        </ul>
      </div>
      {{/if}}
    </div>
  </div>
  <div class="kq-foot__base">
    <p>© {{site.year}} {{site.name}}. Tous droits réservés.</p>
    <nav aria-label="Informations légales">
      <ul>
        {{#each legalLinks}}<li><a href="{{url this.href}}">{{this.label}}</a></li>{{/each}}
      </ul>
    </nav>
    {{#if site.domain}}<p>{{site.domain}}</p>{{/if}}
  </div>
</footer>
{{/define}}

{{#define product-card}}
<li class="kq-card" data-sf-card>
  <div class="kq-card__media">
    {{#if this.image}}<img class="kq-card__img" src="{{url this.image}}" alt="{{this.imageAlt}}" loading="lazy">{{#if this.image2}}<img class="kq-card__img2" src="{{url this.image2}}" alt="" loading="lazy">{{/if}}{{else}}{{> placeholder}}{{/if}}
    <div class="kq-card__badges">
      {{#if this.discount}}<span class="kq-badge"><span class="sf-visually-hidden">Remise </span>{{this.discount}}</span>{{/if}}
      {{#if this.isNew}}<span class="kq-badge">Nouveau</span>{{/if}}
      {{#if this.inStock}}{{else}}<span class="kq-badge kq-badge--out">Épuisé</span>{{/if}}
    </div>
  </div>
  {{#if this.category}}<p class="kq-card__cat">{{this.category}}</p>{{/if}}
  <div class="kq-card__line">
    <h3 class="kq-card__name"><a href="{{url this.href}}">{{this.name}}</a></h3>
    <p class="kq-card__price"><span>{{this.price}}</span>{{#if this.compareAt}} <s><span class="sf-visually-hidden">au lieu de </span>{{this.compareAt}}</s>{{/if}}</p>
  </div>
  <div class="kq-card__actions">{{> quick-view}}{{> quick-add}}</div>
</li>
{{/define}}

{{#define categories}}
<section class="kq-index" id="{{section.anchor}}">
  <div class="kq-sechead kq-sechead--row">
    <div>
      <p class="kq-kicker">{{section.eyebrow}}</p>
      <h2 class="kq-title">{{section.title}}</h2>
    </div>
    <a class="kq-more" href="{{url section.href}}">Tous les produits</a>
  </div>
  <ul class="kq-index__list">
    {{#each section.categories}}
    <li class="kq-index__item">
      <div class="kq-index__thumb">{{#if this.image}}<img src="{{url this.image}}" alt="" loading="lazy">{{else}}{{> placeholder}}{{/if}}</div>
      <div class="kq-index__text">
        <h3 class="kq-index__name"><a href="{{url this.href}}">{{this.name}}</a></h3>
        <p class="kq-index__count">{{this.countLabel}}</p>
        {{#if this.description}}<p class="kq-index__desc">{{this.description}}</p>{{/if}}
      </div>
    </li>
    {{/each}}
  </ul>
</section>
{{/define}}

{{#define shop}}
<section class="kq-shelf" id="{{section.anchor}}">
  <div class="kq-sechead">
    <p class="kq-kicker">{{section.eyebrow}}</p>
    <h2 class="kq-title">{{section.title}}</h2>
    <p class="kq-sechead__intro">{{section.intro}}</p>
  </div>
  <ul class="kq-grid">
    {{#each section.products}}{{> product-card}}{{/each}}
  </ul>
  <a class="kq-button kq-button--ghost" href="{{url section.href}}">Voir toute la boutique</a>
</section>
{{/define}}

{{#define arrivals}}
<section class="kq-new" id="{{section.anchor}}">
  <div data-sf="tabs">
    <div class="kq-sechead">
      <p class="kq-kicker">{{section.eyebrow}}</p>
      <h2 class="kq-title" id="{{section.anchor}}-title">{{section.title}}</h2>
      <p class="kq-sechead__intro">{{section.intro}}</p>
    </div>
    {{#if section.tabs}}
    <div class="kq-tabs" role="tablist" aria-labelledby="{{section.anchor}}-title" data-sf-tablist hidden>
      {{#each section.categories}}<button class="kq-tab" type="button" role="tab" id="{{this.tabId}}" aria-controls="{{this.panelId}}" aria-selected="{{#if this.selected}}true{{else}}false{{/if}}">{{this.name}} <span>{{this.count}}</span></button>{{/each}}
    </div>
    {{/if}}
    {{#each section.categories}}
    <div class="kq-new__panel" id="{{this.panelId}}" data-sf-tabpanel>
      <div class="kq-rail" data-sf="slider">
        <div class="kq-rail__head">
          <p class="kq-rail__label">{{this.label}}</p>
          <div class="kq-arrows" data-sf-nav>
            <button type="button" data-sf-prev aria-label="Produits précédents">${PREV_ICON}</button>
            <button type="button" data-sf-next aria-label="Produits suivants">${NEXT_ICON}</button>
          </div>
        </div>
        <ul class="kq-rail__track" data-sf-track>
          {{#each this.products}}{{> product-card}}{{/each}}
        </ul>
        <div class="kq-dots" data-sf-dots></div>
      </div>
      <a class="kq-more" href="{{url this.href}}">Tout le rayon {{this.name}}</a>
    </div>
    {{/each}}
  </div>
</section>
{{/define}}

{{#define brands}}
<section class="kq-makers" id="{{section.anchor}}">
  <div class="kq-rail" data-sf="slider">
    <div class="kq-rail__head">
      <div class="kq-sechead">
        <p class="kq-kicker">{{section.eyebrow}}</p>
        <h2 class="kq-title" id="{{section.anchor}}-title">{{section.title}}</h2>
        <p class="kq-sechead__intro">{{section.intro}}</p>
      </div>
      <div class="kq-arrows" data-sf-nav>
        <button type="button" data-sf-prev aria-label="Marques précédentes">${PREV_ICON}</button>
        <button type="button" data-sf-next aria-label="Marques suivantes">${NEXT_ICON}</button>
      </div>
    </div>
    <ul class="kq-rail__track" data-sf-track tabindex="0" aria-labelledby="{{section.anchor}}-title">
      {{#each section.brands}}
      <li class="kq-maker">
        <div class="kq-maker__media">{{#if this.image}}<img src="{{url this.image}}" alt="{{this.imageAlt}}" loading="lazy">{{else}}{{> placeholder}}{{/if}}</div>
        <span class="kq-maker__initials" aria-hidden="true">{{this.initials}}</span>
        <h3>{{this.name}}</h3>
        {{#if this.text}}<p>{{this.text}}</p>{{/if}}
        {{#if this.place}}<p class="kq-maker__place">{{this.place}}</p>{{/if}}
      </li>
      {{/each}}
    </ul>
    <div class="kq-dots" data-sf-dots></div>
  </div>
</section>
{{/define}}

{{#define listing}}
<section class="kq-list" id="{{section.anchor}}">
  ${crumbs(P, 'section.breadcrumbs', '{{section.title}}')}
  <div class="kq-list__head">
    <h1 class="kq-list__title">{{section.title}}</h1>
    {{#if section.intro}}<p>{{section.intro}}</p>{{/if}}
  </div>
  {{#if section.shopEmpty}}
  <div class="kq-list__empty">
    <h2>Aucun produit en vente pour le moment</h2>
    <p>Revenez bientôt : la boutique se prépare.</p>
  </div>
  {{else}}
  <div class="kq-list__layout">
    <div class="kq-list__side" id="sf-filterpanel" data-sf="drawer">
      <div class="kq-list__panel" role="region" aria-labelledby="sf-filterpanel-title">
        <div class="kq-list__panelhead">
          <h2 id="sf-filterpanel-title">Filtres</h2>
          <a class="kq-more" href="{{url section.resetHref}}">Réinitialiser</a>
          <button class="kq-list__close" type="button" data-sf-close><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg><span class="sf-visually-hidden">Fermer les filtres</span></button>
        </div>
        <nav class="kq-list__cats" aria-labelledby="sf-filter-cats">
          <h3 id="sf-filter-cats">Catégories</h3>
          <ul>
            {{#each section.categories}}<li data-sf-sub="{{#if this.sub}}true{{else}}false{{/if}}"><a href="{{url this.href}}" aria-current="{{this.current}}"><span>{{this.name}}</span> <span>({{this.count}})</span></a></li>{{/each}}
          </ul>
        </nav>
        {{> shop-filters}}
      </div>
    </div>
    <div class="kq-list__main">
      <div class="kq-list__bar">
        <p class="kq-list__count">Affichage de <strong>{{section.countLabel}}</strong></p>
        <button class="kq-list__open kq-button kq-button--ghost" type="button" aria-controls="sf-filterpanel" aria-expanded="false" data-sf-open="sf-filterpanel">Filtres</button>
        {{> shop-sort}}
      </div>
      <div class="kq-list__active">
        <span>Filtres actifs :</span>
        {{#if section.activeFilters}}
        <ul>
          {{#each section.activeFilters}}<li><a href="{{url this.href}}"><span>{{this.label}}</span><span aria-hidden="true">×</span><span class="sf-visually-hidden"> (retirer)</span></a></li>{{/each}}
        </ul>
        <a class="kq-more" href="{{url section.resetHref}}">Tout effacer</a>
        {{else}}
        <span>Tous les produits affichés</span>
        {{/if}}
      </div>
      <h2 class="sf-visually-hidden">Produits</h2>
      {{#if section.empty}}
      <div class="kq-list__none">
        <h3>Aucun produit ne correspond à vos filtres</h3>
        <p>Essayez un autre mot-clé, ou <a href="{{url section.resetHref}}">réinitialisez les filtres</a>.</p>
      </div>
      {{else}}
      <ul class="kq-grid kq-grid--three">
        {{#each section.products}}{{> product-card}}{{/each}}
      </ul>
      {{/if}}
    </div>
  </div>
  {{/if}}
</section>
{{/define}}

{{#define product}}
<section class="kq-item" id="{{section.anchor}}">
  ${crumbs(P, 'section.breadcrumbs', '{{section.title}}')}
  <div class="kq-item__layout">
    <div class="kq-item__gallery" data-sf="gallery">
      {{#if section.product.image}}<img class="kq-item__main" src="{{url section.product.image}}" alt="{{section.product.imageAlt}}" data-sf-gallery-main>{{else}}{{> placeholder}}{{/if}}
      {{#if section.product.gallery}}
      <ul class="kq-item__thumbs">
        {{#each section.product.images}}
        <li><button class="kq-item__thumb" type="button" aria-label="{{this.label}}" aria-pressed="{{#if @first}}true{{else}}false{{/if}}" data-alt="{{this.alt}}" data-sf-gallery-thumb><img src="{{url this.url}}" alt=""></button></li>
        {{/each}}
      </ul>
      {{/if}}
    </div>
    <div class="kq-item__info">
      <div class="kq-card__badges kq-item__badges">
        {{#if section.product.discount}}<span class="kq-badge"><span class="sf-visually-hidden">Remise </span>{{section.product.discount}}</span>{{/if}}
        {{#if section.product.isNew}}<span class="kq-badge">Nouveau</span>{{/if}}
        {{#if section.product.inStock}}{{else}}<span class="kq-badge kq-badge--out">Épuisé</span>{{/if}}
      </div>
      {{#if section.product.categoryLine}}<p class="kq-kicker">{{section.product.categoryLine}}</p>{{/if}}
      <h1 class="kq-item__title">{{section.title}}</h1>
      <p class="kq-item__price"><span>{{section.product.price}}</span>{{#if section.product.compareAt}} <s><span class="sf-visually-hidden">au lieu de </span>{{section.product.compareAt}}</s>{{/if}}</p>
      {{#if section.product.saving}}<p class="kq-item__saving">{{section.product.saving}}</p>{{/if}}
      {{> add-to-cart}}
      <p class="kq-item__stock" data-sf-stock="{{#if section.product.inStock}}in{{else}}out{{/if}}">{{section.product.stockLabel}}</p>
      <div class="kq-item__details" data-sf="accordion">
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
  <div class="kq-item__related">
    <div class="kq-sechead kq-sechead--row">
      <h2 class="kq-title">Vous aimerez aussi</h2>
      <a class="kq-more" href="{{url section.relatedHref}}">{{section.relatedLinkLabel}}</a>
    </div>
    <ul class="kq-grid">
      {{#each section.related}}{{> product-card}}{{/each}}
    </ul>
  </div>
  {{/if}}
</section>
{{/define}}

{{#define cart}}
<section class="kq-basket" id="{{section.anchor}}">
  ${crumbs(P, 'section.breadcrumbs', 'Panier')}
  <div class="kq-basket__head">
    <h1 class="kq-list__title">{{section.title}}</h1>
    <p class="kq-basket__count" data-sf-cart-countline></p>
    <a class="kq-more" href="{{url section.shopHref}}"><span aria-hidden="true">←</span> Continuer mes achats</a>
  </div>
  {{> cart-page}}
  {{#if section.suggestions}}
  <div class="kq-item__related">
    <div class="kq-sechead kq-sechead--row">
      <h2 class="kq-title">Vous pourriez aussi aimer</h2>
      <a class="kq-more" href="{{url section.shopHref}}">Voir toute la boutique</a>
    </div>
    <ul class="kq-grid">
      {{#each section.suggestions}}{{> product-card}}{{/each}}
    </ul>
  </div>
  {{/if}}
</section>
{{/define}}

${infoDefines(P)}
</body>
</html>
`;

const ROOT = `--sf-surface:#faf6ef;--sf-surface-alt:#f0e8da;--sf-ink:#221d17;--sf-ink-muted:#5b5148;--sf-line:#d6c9b4;--dz-card:#fffdf9;--dz-field:#ffffff;--dz-radius:2px;--dz-btn-radius:0;--dz-border:1px;--dz-btn-case:none;--kq-serif:'Fraunces Variable',Georgia,'Times New Roman',serif;--kq-sans:'Mulish Variable',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--kq-wrap:min(74rem,100% - 2.5rem);`;

const CSS = `*,*::before,*::after{box-sizing:border-box;}
html{scroll-behavior:smooth;}
body{margin:0;font-family:var(--kq-sans);font-size:1.0625rem;line-height:1.65;color:var(--sf-ink);background:var(--sf-surface);overflow-x:hidden;}
img{display:block;max-width:100%;height:auto;}
svg{width:1.5rem;height:1.5rem;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;}
h1,h2,h3{font-family:var(--kq-serif);font-weight:600;line-height:1.15;margin:0 0 .75rem;}
p{margin:0 0 1rem;}
a{color:var(--sf-ink);text-underline-offset:4px;text-decoration-thickness:1px;}
:focus-visible{outline:2px solid var(--sf-ink);outline-offset:3px;}
button{font-family:inherit;font-size:inherit;}
.sf-skip{padding:.75rem 1rem;color:var(--sf-surface);background:var(--sf-ink);}
.kq-kicker{margin:0 0 .5rem;font-size:.875rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--sf-ink-muted);}
.kq-title{font-size:clamp(1.75rem,4vw,2.75rem);}
.kq-more{display:inline-flex;align-items:center;gap:.375rem;min-height:44px;min-width:44px;font-weight:700;color:var(--sf-ink);text-decoration:underline;text-decoration-color:var(--sf-primary);text-decoration-thickness:2px;}
.kq-actions{display:flex;flex-wrap:wrap;align-items:center;gap:1rem 1.5rem;}
.kq-sechead{margin-bottom:2rem;max-width:44rem;}
.kq-sechead--row{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:1rem;max-width:none;border-bottom:1px solid var(--sf-ink);padding-bottom:1rem;}
.kq-sechead--row .kq-title{margin:0;}
.kq-sechead__intro{color:var(--sf-ink-muted);}
.kq-sechead__intro:empty{display:none;}
main>section{width:var(--kq-wrap);margin-inline:auto;padding-block:clamp(2.5rem,6vw,4.5rem);}
main>section+section{border-top:1px solid var(--sf-line);}

.kq-note{color:var(--sf-surface);background:var(--sf-ink);font-size:.875rem;}
.kq-note p{display:flex;flex-wrap:wrap;justify-content:center;gap:.25rem 1.5rem;margin:0;padding:.5rem 1rem;}
.kq-note a{color:var(--sf-surface);}
.kq-head{background:var(--sf-surface);border-bottom:1px solid var(--sf-ink);}
.kq-head__bar{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:.5rem;width:var(--kq-wrap);margin-inline:auto;padding-block:.5rem;}
.kq-head__menu{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;color:var(--sf-ink);background:none;border:1px solid var(--sf-ink);cursor:pointer;}
.kq-head__brand{justify-self:center;display:inline-flex;align-items:center;min-height:44px;min-width:0;max-width:100%;font-family:var(--kq-serif);font-size:clamp(1.375rem,4vw,2.5rem);font-weight:600;letter-spacing:-.01em;text-decoration:none;color:var(--sf-ink);}
.kq-head__brand span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
.kq-head__brand img{max-height:3.5rem;width:auto;}
.kq-head__tools{display:flex;align-items:center;}
.kq-head__phone{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;color:var(--sf-ink);}
.kq-head__tools .sf-header__search,.kq-head__tools .sf-header__account{display:none;}
.kq-nav{display:none;border-top:1px solid var(--sf-line);}
.kq-nav__list{display:flex;justify-content:center;flex-wrap:wrap;gap:0 2rem;margin:0;padding:0;list-style:none;}
.kq-nav__item{position:relative;display:flex;align-items:center;}
.kq-nav__item>a{display:inline-flex;align-items:center;min-height:48px;font-size:.9375rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;text-decoration:none;color:var(--sf-ink);}
.kq-nav__item>a[aria-current=page]{text-decoration:underline;text-decoration-color:var(--sf-primary);text-decoration-thickness:2px;text-underline-offset:6px;}
.kq-nav__toggle{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;color:var(--sf-ink);background:none;border:0;cursor:pointer;}
.kq-nav__toggle svg{width:1rem;height:1rem;}
.kq-nav__panel{position:absolute;top:100%;left:50%;z-index:30;min-width:16rem;padding:1rem 1.25rem;transform:translateX(-50%);background:var(--dz-card);border:1px solid var(--sf-ink);}
.kq-nav__panel ul{margin:0;padding:0;list-style:none;}
.kq-nav__panel a{display:flex;align-items:center;min-height:44px;color:var(--sf-ink);text-decoration:none;}
.kq-nav__panel .kq-sublist a{font-size:.9375rem;}
.kq-nav__all{font-weight:700;border-top:1px solid var(--sf-line);}
@media (min-width:576px){.kq-head__tools .sf-header__search,.kq-head__tools .sf-header__account{display:inline-flex;}}
@media (min-width:992px){.kq-head__bar{grid-template-columns:1fr auto 1fr;padding-block:1rem;}.kq-head__menu{visibility:hidden;}.kq-head__tools{justify-self:end;}.kq-nav{display:block;}}
.kq-drawer__panel{font-family:var(--kq-serif);font-size:1.125rem;}

.kq-band{background:var(--sf-surface-alt);border-bottom:1px solid var(--sf-ink);}
.kq-band__inner{width:var(--kq-wrap);margin-inline:auto;padding-block:2rem 2.5rem;}
.kq-band__title{font-size:clamp(2.25rem,6vw,4rem);margin-bottom:.5rem;}
.kq-band__intro{max-width:40rem;font-size:1.125rem;color:var(--sf-ink-muted);margin:0;}

.kq-hero{padding-top:clamp(1.5rem,4vw,3rem);}
.kq-slide{display:grid;gap:2rem;align-items:center;}
@media (min-width:992px){.kq-slide{grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:4rem;}}
.kq-slide__title{font-size:clamp(2.5rem,7vw,4.75rem);letter-spacing:-.02em;margin-bottom:1rem;}
.kq-slide__lead{font-size:1.25rem;color:var(--sf-ink-muted);max-width:34rem;}
.kq-slide__media{margin:0;padding:.75rem;border:1px solid var(--sf-ink);background:var(--dz-card);}
.kq-slide__media img,.kq-slide__media .sf-ph{width:100%;aspect-ratio:4/3;object-fit:cover;}
.kq-hero__track{display:grid;grid-auto-flow:column;grid-auto-columns:100%;}
.kq-hero__controls{display:flex;align-items:center;justify-content:space-between;gap:1rem;margin-top:1.5rem;}
.kq-arrows{display:flex;gap:.5rem;}
.kq-arrows button{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;padding:0;color:var(--sf-ink);background:none;border:1px solid var(--sf-ink);border-radius:50%;cursor:pointer;}
.kq-arrows button:disabled{opacity:.4;}
.kq-dots{display:flex;flex-wrap:wrap;}
.sf-slider__dot{position:relative;width:44px;height:44px;padding:0;background:none;border:0;cursor:pointer;}
.sf-slider__dot::before{content:"";position:absolute;inset:50% auto auto 50%;width:.625rem;height:.625rem;transform:translate(-50%,-50%);border:1px solid var(--sf-ink);border-radius:50%;}
.sf-slider__dot[aria-current=true]::before{background:var(--sf-ink);}
.kq-hero__points{display:grid;gap:1.5rem;margin:3rem 0 0;padding:1.5rem 0 0;list-style:none;border-top:1px solid var(--sf-ink);counter-reset:kq;}
@media (min-width:768px){.kq-hero__points{grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));}}
.kq-hero__points li{counter-increment:kq;}
.kq-hero__points li::before{content:counter(kq,decimal-leading-zero);display:block;font-family:var(--kq-serif);font-size:2rem;color:var(--sf-ink-muted);}
.kq-hero__points h3{font-size:1.25rem;margin-bottom:.25rem;}
.kq-hero__points p{margin:0;color:var(--sf-ink-muted);}

.kq-story{display:grid;gap:2rem;}
@media (min-width:992px){.kq-story{grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:4rem;align-items:start;}}
.kq-story__media img,.kq-story__media .sf-ph{width:100%;aspect-ratio:4/5;object-fit:cover;border:1px solid var(--sf-ink);}
.kq-story__text p:not(.kq-kicker){font-size:1.125rem;}
.kq-story__values{grid-column:1/-1;display:grid;gap:0;margin:0;padding:0;list-style:none;border-top:1px solid var(--sf-ink);}
@media (min-width:768px){.kq-story__values{grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));}}
.kq-story__values li{padding:1.25rem 1.25rem 1.25rem 0;border-bottom:1px solid var(--sf-line);}
.kq-story__values h3{font-size:1.375rem;}
.kq-story__values p{margin:0;color:var(--sf-ink-muted);}

.kq-carte__list{margin:0 0 1.5rem;padding:0;list-style:none;counter-reset:kq;}
.kq-carte__row{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.25rem 1rem;align-items:baseline;padding:1.25rem 0;border-bottom:1px solid var(--sf-line);counter-increment:kq;}
.kq-carte__row::before{content:counter(kq,decimal-leading-zero);grid-row:span 3;font-family:var(--kq-serif);font-size:1.5rem;color:var(--sf-ink-muted);}
.kq-carte__name{margin:0;font-size:1.375rem;min-width:0;overflow-wrap:anywhere;}
.kq-carte__price{margin:0;font-weight:700;min-width:0;overflow-wrap:anywhere;}
.kq-carte__desc{grid-column:2/-1;margin:0;min-width:0;color:var(--sf-ink-muted);overflow-wrap:anywhere;}
@media (min-width:576px){.kq-carte__row{grid-template-columns:auto minmax(0,1fr) auto;}.kq-carte__row::before{grid-row:span 2;}.kq-carte__price{white-space:nowrap;}}

.kq-contact{display:grid;gap:2.5rem;}
@media (min-width:992px){.kq-contact{grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:4rem;}}
.kq-contact__list{display:grid;gap:0;margin:1.5rem 0 0;border-top:1px solid var(--sf-ink);}
.kq-contact__list div{display:grid;grid-template-columns:7.5rem 1fr;gap:1rem;padding:.875rem 0;border-bottom:1px solid var(--sf-line);}
.kq-contact__list dt{font-weight:700;}
.kq-contact__list dd{margin:0;overflow-wrap:anywhere;}
.kq-contact__form .sf-form{margin-top:0;}

.kq-call{text-align:center;}
.kq-call__inner{max-width:46rem;margin-inline:auto;padding:clamp(2rem,5vw,3.5rem) 1.5rem;border-block:4px double var(--sf-ink);}
.kq-call .kq-actions{justify-content:center;}

.kq-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2rem 1rem;margin:0 0 2rem;padding:0;list-style:none;}
@media (min-width:992px){.kq-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:2.5rem 1.5rem;}.kq-grid--three{grid-template-columns:repeat(3,minmax(0,1fr));}}
.kq-card{display:flex;flex-direction:column;gap:.5rem;min-width:0;}
.kq-card__media{position:relative;border:1px solid var(--sf-line);background:var(--dz-card);}
.kq-card__media img,.kq-card__media .sf-ph{width:100%;aspect-ratio:1;object-fit:cover;}
.kq-card__img2{position:absolute;inset:0;height:100%;opacity:0;transition:opacity .3s;}
.kq-card:hover .kq-card__img2{opacity:1;}
.kq-card__badges{position:absolute;top:.5rem;left:.5rem;display:flex;flex-wrap:wrap;gap:.25rem;}
.kq-item__badges{position:static;margin-bottom:.5rem;}
.kq-badge{padding:.125rem .5rem;font-size:.8125rem;font-weight:700;color:var(--sf-surface);background:var(--sf-ink);}
.kq-badge--out{color:var(--sf-ink);background:var(--dz-card);border:1px solid var(--sf-ink);}
.kq-card__cat{margin:0;font-size:.8125rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--sf-ink-muted);}
.kq-card__line{display:flex;align-items:baseline;gap:.5rem;}
.kq-card__line::after{content:"";order:1;flex:1;min-width:1rem;border-bottom:1px dotted var(--sf-ink-muted);}
.kq-card__name{order:0;margin:0;font-size:1.125rem;min-width:0;overflow-wrap:anywhere;}
.kq-card__name a{text-decoration:none;color:var(--sf-ink);}
.kq-card__name a:hover{text-decoration:underline;}
.kq-card__price{order:2;margin:0;font-weight:700;white-space:nowrap;}
.kq-card__price s{display:block;font-size:.875rem;}
.kq-card__actions{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:auto;}
.kq-card__actions .sf-quickview-btn,.kq-card__actions .sf-quickadd__btn{padding:.5rem .75rem;font-size:.9375rem;}
.kq-card__actions .sf-quickview-btn__text{display:none;}
@media (min-width:576px){.kq-card__actions .sf-quickview-btn__text{display:inline;}}
.kq-card__actions .sf-quickadd{flex:1;}
.kq-card__actions .sf-quickadd__btn{width:100%;}

.kq-index__list{display:grid;gap:0;margin:0;padding:0;list-style:none;}
@media (min-width:768px){.kq-index__list{grid-template-columns:1fr 1fr;column-gap:3rem;}}
.kq-index__item{display:grid;grid-template-columns:5.5rem 1fr;gap:1rem;align-items:center;padding:1.25rem 0;border-bottom:1px solid var(--sf-line);}
.kq-index__thumb img,.kq-index__thumb .sf-ph{width:100%;aspect-ratio:1;object-fit:cover;border-radius:50%;}
.kq-index__name{margin:0;font-size:1.625rem;}
.kq-index__name a{color:var(--sf-ink);text-decoration:none;}
.kq-index__count{margin:0;font-size:.875rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--sf-ink-muted);}
.kq-index__desc{margin:.25rem 0 0;color:var(--sf-ink-muted);}

.kq-tabs{display:flex;flex-wrap:wrap;gap:0 1.5rem;margin-bottom:1.5rem;border-bottom:1px solid var(--sf-line);}
.kq-tab{min-height:48px;padding:.5rem 0;font-weight:700;color:var(--sf-ink-muted);background:none;border:0;border-bottom:3px solid transparent;cursor:pointer;}
.kq-tab[aria-selected=true]{color:var(--sf-ink);border-bottom-color:var(--sf-ink);}
.kq-rail__head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:1rem;margin-bottom:1rem;}
.kq-rail__label{margin:0;font-family:var(--kq-serif);font-size:1.375rem;}
.kq-rail__track{display:grid;grid-auto-flow:column;grid-auto-columns:72%;gap:1rem;margin:0;padding:0 0 .5rem;list-style:none;}
@media (min-width:768px){.kq-rail__track{grid-auto-columns:calc((100% - 3rem) / 4);}}
.kq-maker{display:grid;gap:.25rem;padding:1rem;background:var(--dz-card);border:1px solid var(--sf-line);}
.kq-maker__media img,.kq-maker__media .sf-ph{width:100%;aspect-ratio:3/2;object-fit:cover;}
.kq-maker__initials{font-family:var(--kq-serif);font-size:1.5rem;color:var(--sf-ink-muted);}
.kq-maker h3{margin:0;font-size:1.25rem;}
.kq-maker p{margin:0;}
.kq-maker__place{font-size:.875rem;color:var(--sf-ink-muted);}

.kq-list__head{margin-bottom:1.5rem;}
.kq-list__title{font-size:clamp(2.25rem,6vw,3.75rem);margin-bottom:.5rem;}
.kq-list__empty,.kq-list__none{padding:2rem;background:var(--sf-surface-alt);}
.kq-list__layout{display:grid;gap:2rem;}
@media (min-width:992px){.kq-list__layout{grid-template-columns:16rem minmax(0,1fr);gap:3rem;align-items:start;}.kq-list__open,.kq-list__close{display:none !important;}}
.kq-list__panel{display:grid;gap:1.25rem;}
.kq-list__side.is-active{background:rgba(0,0,0,.5);}
.kq-list__side.is-active .kq-list__panel{width:min(22rem,90vw);min-height:100%;padding:1.25rem;background:var(--sf-surface);}
.kq-list__panelhead{display:flex;align-items:center;gap:1rem;border-bottom:1px solid var(--sf-ink);}
.kq-list__panelhead h2{margin:0 auto 0 0;font-size:1.5rem;}
.kq-list__close{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;color:var(--sf-ink);background:none;border:1px solid var(--sf-ink);cursor:pointer;}
.kq-list__cats h3{font-size:1.125rem;}
.kq-list__cats ul{margin:0;padding:0;list-style:none;}
.kq-list__cats li[data-sf-sub=true]{padding-left:1rem;}
.kq-list__cats a{display:flex;align-items:center;justify-content:space-between;gap:.5rem;min-height:44px;color:var(--sf-ink);text-decoration:none;}
.kq-list__cats a[aria-current=page]{font-weight:700;text-decoration:underline;}
.kq-list__bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem 1rem;padding-bottom:1rem;margin-bottom:1rem;border-bottom:1px solid var(--sf-line);}
.kq-list__count{margin:0;}
.kq-list__active{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem;margin-bottom:1.5rem;color:var(--sf-ink-muted);}
.kq-list__active ul{display:flex;flex-wrap:wrap;gap:.5rem;margin:0;padding:0;list-style:none;}
.kq-list__active li a{display:inline-flex;align-items:center;gap:.5rem;min-height:44px;padding:.25rem .75rem;color:var(--sf-ink);border:1px solid var(--sf-ink);text-decoration:none;}

.kq-item__layout{display:grid;gap:2rem;}
@media (min-width:992px){.kq-item__layout{grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:4rem;align-items:start;}}
.kq-item__gallery{display:grid;gap:.75rem;}
.kq-item__main,.kq-item__gallery>.sf-ph{width:100%;aspect-ratio:1;object-fit:cover;border:1px solid var(--sf-line);}
.kq-item__thumbs{display:flex;flex-wrap:wrap;gap:.5rem;margin:0;padding:0;list-style:none;}
.kq-item__thumb{width:64px;height:64px;padding:0;background:none;border:1px solid var(--sf-line);cursor:pointer;}
.kq-item__thumb[aria-pressed=true]{border:2px solid var(--sf-ink);}
.kq-item__thumb img{width:100%;height:100%;object-fit:cover;}
.kq-item__title{font-size:clamp(2rem,5vw,3.25rem);}
.kq-item__price{font-size:1.5rem;font-weight:700;}
.kq-item__price s{font-size:1.125rem;font-weight:400;color:var(--sf-ink-muted);}
.kq-item__saving{font-weight:700;}
.kq-item__stock{margin-top:1rem;font-weight:700;}
.kq-item__stock[data-sf-stock=out]{color:#8a1c14;}
.kq-item__details{margin-top:1.5rem;border-top:1px solid var(--sf-ink);}
.kq-item__details details{border-bottom:1px solid var(--sf-line);}
.kq-item__details summary{display:flex;align-items:center;justify-content:space-between;min-height:48px;font-family:var(--kq-serif);font-size:1.25rem;cursor:pointer;list-style:none;}
.kq-item__details summary::-webkit-details-marker{display:none;}
.kq-item__details summary::after{content:"+";font-size:1.5rem;}
.kq-item__details details[open] summary::after{content:"−";}
.kq-item__related{margin-top:4rem;}
.kq-basket__head{display:flex;flex-wrap:wrap;align-items:baseline;gap:.5rem 1.5rem;}
.kq-basket__head h1{flex-basis:100%;}
.kq-basket__count{margin:0;color:var(--sf-ink-muted);}
.kq-basket__count:empty{display:none;}

.kq-promise{width:var(--kq-wrap);margin-inline:auto;padding-block:2.5rem;border-top:1px solid var(--sf-ink);}
.kq-promise__list{display:grid;gap:1.5rem;margin:0;padding:0;list-style:none;}
@media (min-width:768px){.kq-promise__list{grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:0;}.kq-promise__item{padding-inline:1.5rem;border-left:1px solid var(--sf-line);}.kq-promise__item:first-child{border-left:0;padding-left:0;}}
.kq-promise__title{margin:.5rem 0 .25rem;font-size:1.125rem;}
.kq-promise__text{margin:0;color:var(--sf-ink-muted);}

.kq-foot{margin-top:2rem;color:var(--sf-ink);background:var(--sf-surface-alt);border-top:1px solid var(--sf-ink);}
.kq-foot__top{display:grid;gap:2.5rem;width:var(--kq-wrap);margin-inline:auto;padding-block:3rem;}
@media (min-width:992px){.kq-foot__top{grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:4rem;}}
.kq-foot__logo{max-height:4rem;width:auto;margin-bottom:.75rem;}
.kq-foot__name{margin:0 0 .5rem;font-family:var(--kq-serif);font-size:clamp(2rem,5vw,3rem);line-height:1.1;}
.kq-foot__text{color:var(--sf-ink-muted);}
.kq-foot__cols{display:grid;gap:2rem;}
@media (min-width:768px){.kq-foot__cols{grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));}}
.kq-foot__col h2{margin:0 0 .5rem;font-family:var(--kq-sans);font-size:.875rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase;}
.kq-foot__col ul{margin:0;padding:0;list-style:none;}
.kq-foot__col a{display:inline-flex;align-items:center;min-height:44px;color:var(--sf-ink);text-decoration:none;}
.kq-foot__col a:hover{text-decoration:underline;}
.kq-foot__contact li{padding-block:.25rem;overflow-wrap:anywhere;}
.kq-foot__base{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 1.5rem;width:var(--kq-wrap);margin-inline:auto;padding-block:1rem;border-top:1px solid var(--sf-ink);font-size:.9375rem;}
.kq-foot__base p{margin:0;}
.kq-foot__base ul{display:flex;flex-wrap:wrap;gap:0 1.25rem;margin:0;padding:0;list-style:none;}
.kq-foot__base a{display:inline-flex;align-items:center;min-height:44px;min-width:44px;color:var(--sf-ink);}
${infoCss(P)}
.kq-lost__title,.kq-faq h2{font-family:var(--kq-serif);}
`;

export const KIOSQUE: StubDesignSource = { id: 'kiosque', html: HTML, root: ROOT, css: CSS };
