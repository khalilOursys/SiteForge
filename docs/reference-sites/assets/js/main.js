/**
 * ==============================================================================
 * Lina — Mode & Vêtements (Static HTML/CSS/JS Template)
 * Assets: assets/js/main.js
 * 
 * Bibliothèques: jQuery 3.x + Bootstrap 5.x Bundle
 * Marché: Tunisie (Prix en TND, Paiement à la livraison)
 * 
 * FONCTIONNALITÉS AJAX & PANIER:
 *   - Gestion complète de l'ajout au panier AJAX (WooCommerce & Statique)
 *   - Prévention de soumission standard (e.preventDefault())
 *   - Parsing de la réponse JSON du serveur
 *   - Mise à jour manuelle des compteurs (.cart-count & .cart-count-badge)
 *   - Mise à jour du HTML du mini-panier (via response.fragments ou response.cart_html)
 *   - Ouverture automatique du mini-panier Bootstrap Offcanvas
 *   - console.log(response) dans le callback success pour débuggage
 *   - Variations dynamiques Taille (XS..XXL) × Couleur (Hex)
 *   - Zoom sur image principale (Single Product)
 *   - Sticky Add to Cart mobile
 *   - Popup Newsletter différée (15s, sessionStorage)
 * ==============================================================================
 */

(function ($) {
  'use strict';

  // Sécurisation de la référence Bootstrap globale
  var bootstrap = window.bootstrap;

  /**
   * Notification Toast non-bloquante (remplace window.alert pour la compatibilité iFrame)
   */
  function showToastNotification(message, type) {
    type = type || 'dark';
    var $container = $('#linaToastContainer');
    if (!$container.length) {
      $container = $('<div id="linaToastContainer" class="toast-container position-fixed bottom-0 end-0 p-3" style="z-index: 9999;"></div>');
      $('body').append($container);
    }
    var bgClass = type === 'success' ? 'bg-dark text-white border-0' : (type === 'danger' ? 'bg-danger text-white border-0' : 'bg-dark text-white border-0');
    var $toast = $(`
      <div class="toast align-items-center ${bgClass} shadow-lg rounded-0 mb-2" role="alert" aria-live="assertive" aria-atomic="true">
        <div class="d-flex">
          <div class="toast-body small py-2 px-3">${message}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Fermer"></button>
        </div>
      </div>
    `);
    $container.append($toast);
    var bs = window.bootstrap || bootstrap;
    if (bs && bs.Toast) {
      try {
        var toastInst = new bs.Toast($toast[0], { delay: 4000 });
        toastInst.show();
        $toast.on('hidden.bs.toast', function () {
          $(this).remove();
        });
        return;
      } catch (e) {}
    }
    setTimeout(function () {
      $toast.fadeOut(300, function () { $(this).remove(); });
    }, 3500);
  }

  // Remplacement sécurisé de window.alert pour éviter les erreurs de bac à sable (iFrame)
  try {
    window.alert = function (msg) {
      showToastNotification(msg, 'dark');
    };
  } catch (err) {}

  // ----------------------------------------------------------------------------
  // 1. CONFIGURATION & ÉTAT GLOBAL (PANIER LOCALSTORAGE)
  // ----------------------------------------------------------------------------
  const LINA_CONFIG = {
    brandName: 'Lina',
    currency: 'TND',
    freeShippingThreshold: 150.0, // Seuil pour livraison gratuite en dinars tunisiens
    standardShippingCost: 7.0,    // Frais standard de livraison en Tunisie
    newsletterDelayMs: 15000,     // 15 secondes pour le popup newsletter
    cartStorageKey: 'lina_ecommerce_cart',
    newsletterSessionKey: 'lina_newsletter_shown_session'
  };

  /**
   * Modèle de données par défaut du panier
   */
  let cartState = {
    items: [],
    subtotal: 0.0
  };

  /**
   * Charger le panier depuis localStorage
   */
  function loadCart() {
    try {
      const stored = localStorage.getItem(LINA_CONFIG.cartStorageKey);
      if (stored) {
        cartState = JSON.parse(stored);
      }
    } catch (e) {
      console.warn('Impossible de charger le panier depuis localStorage', e);
    }
    updateCartUI();
  }

  /**
   * Sauvegarder le panier dans localStorage
   */
  function saveCart() {
    try {
      localStorage.setItem(LINA_CONFIG.cartStorageKey, JSON.stringify(cartState));
    } catch (e) {
      console.warn('Impossible de sauvegarder le panier dans localStorage', e);
    }
    updateCartUI();
  }

  /**
   * Formater un prix en dinars tunisiens (TND)
   */
  function formatPrice(amount) {
    return Number(amount).toFixed(2) + ' ' + LINA_CONFIG.currency;
  }

  // ----------------------------------------------------------------------------
  // 2. GESTION DU MINI-PANIER (OFFCANVAS) & LIVRAISON GRATUITE
  // ----------------------------------------------------------------------------
  function updateCartUI() {
    let totalItems = 0;
    let subtotal = 0;

    cartState.items.forEach(function (item) {
      totalItems += item.quantity;
      subtotal += item.price * item.quantity;
    });

    cartState.subtotal = subtotal;

    // Mise à jour de tous les sélecteurs de compteurs (.cart-count & .cart-count-badge)
    $('.cart-count, .cart-count-badge').text(totalItems);

    // Mise à jour de la barre de livraison gratuite
    const $shippingBarText = $('#miniCartShippingText');
    const $shippingProgressBar = $('#miniCartProgressBar');
    
    if ($shippingBarText.length && $shippingProgressBar.length) {
      if (subtotal >= LINA_CONFIG.freeShippingThreshold) {
        $shippingBarText.html('Félicitations ! Vous bénéficiez de la <strong>livraison gratuite</strong> en Tunisie.');
        $shippingProgressBar.css('width', '100%').addClass('bg-success');
      } else {
        const remaining = (LINA_CONFIG.freeShippingThreshold - subtotal).toFixed(2);
        const percent = Math.min(100, Math.round((subtotal / LINA_CONFIG.freeShippingThreshold) * 100));
        $shippingBarText.html('Plus que <strong>' + remaining + ' ' + LINA_CONFIG.currency + '</strong> pour profiter de la livraison gratuite !');
        $shippingProgressBar.css('width', percent + '%').removeClass('bg-success');
      }
    }

    // Rendu des articles dans le mini-panier
    const $cartItemsContainer = $('#miniCartItemsContainer');
    const $cartEmptyMsg = $('#miniCartEmptyMessage');
    const $cartFooter = $('#miniCartFooter');
    const $subtotalDisplay = $('#miniCartSubtotal');

    if ($cartItemsContainer.length) {
      if (cartState.items.length === 0) {
        $cartItemsContainer.empty();
        if ($cartEmptyMsg.length) $cartEmptyMsg.removeClass('d-none');
        if ($cartFooter.length) $cartFooter.addClass('d-none');
      } else {
        if ($cartEmptyMsg.length) $cartEmptyMsg.addClass('d-none');
        if ($cartFooter.length) $cartFooter.removeClass('d-none');

        let html = '';
        cartState.items.forEach(function (item, index) {
          html += `
            <div class="mini-cart-item" data-cart-index="${index}">
              <img src="${item.image}" alt="${item.title}" class="mini-cart-item__img" />
              <div class="mini-cart-item__details">
                <div class="d-flex justify-content-between align-items-start">
                  <h4 class="mini-cart-item__title">${item.title}</h4>
                  <button type="button" class="btn btn-link text-muted p-0 border-0 btn-remove-cart-item" data-cart-index="${index}" aria-label="Supprimer ${item.title}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                  </button>
                </div>
                <div class="mini-cart-item__variant">
                  <span>Taille: <strong>${item.size || 'M'}</strong></span>
                  <span class="mx-1">•</span>
                  <span>Couleur: <strong>${item.colorName || 'Defaut'}</strong></span>
                </div>
                <div class="d-flex justify-content-between align-items-center mt-2">
                  <div class="qty-selector">
                    <button type="button" class="qty-btn btn-cart-qty-decrease" data-cart-index="${index}" aria-label="Diminuer">-</button>
                    <input type="text" class="qty-input" value="${item.quantity}" readonly aria-label="Quantite" />
                    <button type="button" class="qty-btn btn-cart-qty-increase" data-cart-index="${index}" aria-label="Augmenter">+</button>
                  </div>
                  <div class="mini-cart-item__price">${formatPrice(item.price * item.quantity)}</div>
                </div>
              </div>
            </div>
          `;
        });
        $cartItemsContainer.html(html);
        if ($subtotalDisplay.length) {
          $subtotalDisplay.text(formatPrice(subtotal));
        }
      }
    }

    $(document).trigger('lina:cartUpdated', [cartState]);
  }

  /**
   * Ouvrir le tiroir Offcanvas Mini-Panier
   */
  function openMiniCart() {
    const miniCartEl = document.getElementById('miniCartOffcanvas');
    if (miniCartEl && window.bootstrap) {
      const offcanvasInstance = bootstrap.Offcanvas.getOrCreateInstance(miniCartEl);
      offcanvasInstance.show();
    }
  }

  /**
   * Ajouter un produit au panier (mécanisme de stockage local)
   */
  function addToCart(product) {
    const existingIndex = cartState.items.findIndex(function (item) {
      return item.id === product.id && item.size === product.size && item.color === product.color;
    });

    if (existingIndex > -1) {
      cartState.items[existingIndex].quantity += product.quantity;
    } else {
      cartState.items.push(product);
    }

    saveCart();
    openMiniCart();
  }

  // Événements d'interaction avec le mini-panier
  $(document).on('click', '.btn-remove-cart-item', function (e) {
    e.preventDefault();
    const index = $(this).data('cart-index');
    if (index !== undefined && cartState.items[index]) {
      cartState.items.splice(index, 1);
      saveCart();
    }
  });

  $(document).on('click', '.btn-cart-qty-increase', function (e) {
    e.preventDefault();
    const index = $(this).data('cart-index');
    if (index !== undefined && cartState.items[index]) {
      cartState.items[index].quantity += 1;
      saveCart();
    }
  });

  $(document).on('click', '.btn-cart-qty-decrease', function (e) {
    e.preventDefault();
    const index = $(this).data('cart-index');
    if (index !== undefined && cartState.items[index]) {
      if (cartState.items[index].quantity > 1) {
        cartState.items[index].quantity -= 1;
      } else {
        cartState.items.splice(index, 1);
      }
      saveCart();
    }
  });

  // ----------------------------------------------------------------------------
  // 3. FONCTION PRINCIPALE : GESTION AJAX DE L'AJOUT AU PANIER (SINGLE PRODUCT)
  // ----------------------------------------------------------------------------
  /**
   * Gère l'événement d'ajout au panier AJAX sur la page produit (product.html)
   * et formulaires WooCommerce (.single_add_to_cart_button / #productMainAddToCartBtn)
   */
  function handleAjaxAddToCart(e) {
    // 1. Empêcher la soumission normale du formulaire qui rechargerait la page
    e.preventDefault();

    const $button = $(this);
    const $form = $button.closest('form');

    // Récupérer les données sélectionnées sur la page produit
    const productId = $form.find('[name="add-to-cart"]').val() || 
                      $form.find('[name="product_id"]').val() || 
                      $('#singleProductForm').data('product-id') || '1';

    const quantity = parseInt($('#singleQtyInput').val() || $form.find('input[name="quantity"]').val(), 10) || 1;
    const size = $('#productSelectedSize').text().trim() || 'M';
    const color = $('#productSelectedColor').text().trim() || 'Sable';
    const colorHex = $('.swatch-colors-list .swatch-color-btn.active').data('color-hex') || '#dfd7ca';
    const productTitle = $('h1').first().text().trim() || 'Robe Chemise Lin Sable';
    const productImage = $('#mainProductImage').attr('src') || '';
    const productPrice = parseFloat($('.product-summary .fs-3').text().replace(/[^0-9.]/g, '')) || 149.00;

    // Déterminer l'endpoint AJAX (WordPress admin-ajax.php, endpoint WooCommerce, ou fallback)
    const ajaxUrl = (typeof lina_ajax_object !== 'undefined' && lina_ajax_object.ajax_url)
      ? lina_ajax_object.ajax_url
      : ((typeof wc_add_to_cart_params !== 'undefined') ? wc_add_to_cart_params.wc_ajax_url.toString().replace('%%endpoint%%', 'add_to_cart') : null);

    const postData = {
      action: 'lina_ajax_add_to_cart',
      product_id: productId,
      quantity: quantity,
      attribute_size: size,
      attribute_color: color,
      nonce: (typeof lina_ajax_object !== 'undefined') ? lina_ajax_object.nonce : ''
    };

    // État visuel de chargement sur le bouton
    const originalBtnText = $button.html();
    $button.prop('disabled', true).html('Ajout en cours...');

    if (ajaxUrl) {
      // ------------------------------------------------------------------------
      // A. REQUÊTE $.ajax VERS LE BACKEND WORDPRESS / WOOCOMMERCE
      // ------------------------------------------------------------------------
      $.ajax({
        url: ajaxUrl,
        type: 'POST',
        data: postData,
        dataType: 'json',
        success: function (response) {
          // 1. Console.log pour le débuggage de la réponse serveur
          console.log('WooCommerce AJAX Response (lina_ajax_add_to_cart):', response);

          // 2. Parser la réponse et mettre à jour le compteur d'articles dans l'en-tête
          if (response && response.cart_count !== undefined) {
            $('.cart-count, .cart-count-badge').text(response.cart_count);
          }

          // 3. Mettre à jour le HTML du mini-panier (via response.fragments ou response.cart_html)
          if (response && response.fragments) {
            $.each(response.fragments, function (selector, content) {
              $(selector).replaceWith(content);
            });
          } else if (response && response.cart_html) {
            $('#miniCartItemsContainer').html(response.cart_html);
          }

          if (response && response.subtotal_html) {
            $('#miniCartSubtotal').html(response.subtotal_html);
          }

          // 4. Déclencher les événements WooCommerce standards pour synchronisation
          $(document.body).trigger('added_to_cart', [response.fragments, response.cart_hash, $button]);
          $(document.body).trigger('wc_fragment_refresh');

          // 5. Ouvrir automatiquement le mini-panier Offcanvas
          openMiniCart();
        },
        error: function (xhr, status, error) {
          console.error('Erreur lors de l\'appel AJAX Add to Cart:', status, error, xhr.responseText);
          showToastNotification('Impossible d\'ajouter l\'article au panier pour le moment.', 'danger');
        },
        complete: function () {
          $button.prop('disabled', false).html(originalBtnText);
        }
      });
    } else {
      // ------------------------------------------------------------------------
      // B. MODE TEMPLATE STATIQUE (Simulation fidèle de la réponse AJAX du serveur)
      // ------------------------------------------------------------------------
      setTimeout(function () {
        // Enregistrer l'article dans l'état local du panier
        addToCart({
          id: productId,
          title: productTitle,
          price: productPrice,
          image: productImage,
          size: size,
          color: colorHex,
          colorName: color,
          quantity: quantity
        });

        // Calculer le total d'articles mis à jour
        let totalCount = 0;
        cartState.items.forEach(function (it) { totalCount += it.quantity; });

        // Simuler la structure exacte de la réponse JSON WooCommerce
        const simulatedResponse = {
          status: 'success',
          cart_count: totalCount,
          subtotal: formatPrice(cartState.subtotal),
          added_item: {
            id: productId,
            title: productTitle,
            size: size,
            color: color,
            quantity: quantity
          }
        };

        // 1. Console.log pour débugger
        console.log('Static Template AJAX Simulation (Add to Cart):', simulatedResponse);

        // 2. Mettre à jour manuellement le compteur dans l'en-tête
        $('.cart-count, .cart-count-badge').text(simulatedResponse.cart_count);

        // 3. Ouvrir le mini-panier offcanvas
        openMiniCart();

        $button.prop('disabled', false).html(originalBtnText);
      }, 150);
    }
  }

  // Lier la fonction d'ajout au panier aux boutons de la page produit et formulaires
  $(document).on('click', '#productMainAddToCartBtn, .single_add_to_cart_button', handleAjaxAddToCart);
  $(document).on('submit', '#singleProductForm, form.cart', function (e) {
    handleAjaxAddToCart.call($(this).find(':submit')[0] || $('#productMainAddToCartBtn')[0], e);
  });

  // Bouton commande directe (1 clic Cash on Delivery)
  $(document).on('click', '#productDirectCheckoutBtn', function (e) {
    e.preventDefault();
    const productId = $('#singleProductForm').data('product-id') || '1';
    const quantity = parseInt($('#singleQtyInput').val(), 10) || 1;
    const size = $('#productSelectedSize').text().trim() || 'M';
    const color = $('#productSelectedColor').text().trim() || 'Sable';
    const colorHex = $('.swatch-colors-list .swatch-color-btn.active').data('color-hex') || '#dfd7ca';
    const productTitle = $('h1').first().text().trim() || 'Robe Chemise Lin Sable';
    const productImage = $('#mainProductImage').attr('src') || '';
    const productPrice = parseFloat($('.product-summary .fs-3').text().replace(/[^0-9.]/g, '')) || 149.00;

    addToCart({
      id: productId,
      title: productTitle,
      price: productPrice,
      image: productImage,
      size: size,
      color: colorHex,
      colorName: color,
      quantity: quantity
    });

    window.location.href = 'checkout.html';
  });

  // ----------------------------------------------------------------------------
  // 4. EXTRACTION DES DONNÉES PRODUIT (DATA-ATTRIBUTES DES CARTES)
  // ----------------------------------------------------------------------------
  function extractProductCardData($card) {
    let sizes = [];
    let colors = [];

    try {
      const rawSizes = $card.attr('data-product-sizes');
      if (rawSizes) sizes = JSON.parse(rawSizes);
    } catch (e) {
      sizes = [{ size: 'S', in_stock: true }, { size: 'M', in_stock: true }, { size: 'L', in_stock: true }];
    }

    try {
      const rawColors = $card.attr('data-product-colors');
      if (rawColors) colors = JSON.parse(rawColors);
    } catch (e) {
      colors = [{ color: 'Noir', hex: '#111111', in_stock: true, image: '' }, { color: 'Beige', hex: '#dfd7ca', in_stock: true, image: '' }];
    }

    return {
      id: $card.attr('data-product-id') || '0',
      title: $card.attr('data-product-title') || 'Produit Lina',
      price: parseFloat($card.attr('data-product-price')) || 89.0,
      oldPrice: parseFloat($card.attr('data-product-old-price')) || 0,
      image: $card.attr('data-product-image') || '',
      description: $card.attr('data-product-description') || 'Pièce intemporelle conçue avec des matières nobles.',
      sizes: sizes,
      colors: colors
    };
  }

  // ----------------------------------------------------------------------------
  // 5. MODALE QUICK VIEW (APERÇU RAPIDE DYNAMIQUE)
  // ----------------------------------------------------------------------------
  $(document).on('click', '.btn-quick-view', function (e) {
    e.preventDefault();
    const $card = $(this).closest('.product-card');
    const data = extractProductCardData($card);

    const $modal = $('#quickViewModal');
    if (!$modal.length) return;

    $modal.find('.quick-view-img').attr('src', data.image).attr('alt', data.title);
    $modal.find('.quick-view-title').text(data.title);
    $modal.find('.quick-view-price-current').text(formatPrice(data.price));
    
    if (data.oldPrice > data.price) {
      $modal.find('.quick-view-price-old').text(formatPrice(data.oldPrice)).show();
    } else {
      $modal.find('.quick-view-price-old').hide();
    }

    $modal.find('.quick-view-description').text(data.description);
    $modal.find('.quick-view-sku').text('SKU-' + data.id.padStart(4, '0'));
    $modal.find('.quick-view-qty-input').val(1);
    $modal.find('.quick-view-more-link').attr('href', `product.html?id=${data.id}`);

    let sizesHtml = '';
    data.sizes.forEach(function (s, idx) {
      const isSelected = idx === 0 && s.in_stock ? 'active' : '';
      const isDisabled = !s.in_stock ? 'disabled' : '';
      sizesHtml += `
        <button type="button" 
                class="swatch-size-btn ${isSelected} ${isDisabled}" 
                data-size="${s.size}" 
                ${!s.in_stock ? 'disabled aria-disabled="true"' : 'aria-checked="' + (isSelected ? 'true' : 'false') + '"'}
                role="radio"
                tabindex="0">
          ${s.size}
        </button>
      `;
    });
    $modal.find('.quick-view-sizes').html(sizesHtml);
    $modal.find('.quick-view-selected-size-label').text(data.sizes[0] ? data.sizes[0].size : 'M');

    let colorsHtml = '';
    data.colors.forEach(function (c, idx) {
      const isSelected = idx === 0 && c.in_stock ? 'active' : '';
      const isDisabled = !c.in_stock ? 'disabled' : '';
      colorsHtml += `
        <button type="button" 
                class="swatch-color-btn ${isSelected} ${isDisabled}" 
                style="background-color: ${c.hex};" 
                data-color="${c.color}" 
                data-color-hex="${c.hex}" 
                data-color-img="${c.image || ''}" 
                title="${c.color}" 
                ${!c.in_stock ? 'disabled aria-disabled="true"' : 'aria-checked="' + (isSelected ? 'true' : 'false') + '"'}
                role="radio"
                tabindex="0">
        </button>
      `;
    });
    $modal.find('.quick-view-colors').html(colorsHtml);
    $modal.find('.quick-view-selected-color-label').text(data.colors[0] ? data.colors[0].color : 'Standard');

    $modal.data('productData', data);

    if (window.bootstrap) {
      const modalInstance = bootstrap.Modal.getOrCreateInstance($modal[0]);
      modalInstance.show();
    }
  });

  $(document).on('click', '#quickViewModal .swatch-size-btn:not(.disabled)', function () {
    const $this = $(this);
    $this.siblings().removeClass('active').attr('aria-checked', 'false');
    $this.addClass('active').attr('aria-checked', 'true');
    $('#quickViewModal .quick-view-selected-size-label').text($this.data('size'));
  });

  $(document).on('click', '#quickViewModal .swatch-color-btn:not(.disabled)', function () {
    const $this = $(this);
    $this.siblings().removeClass('active').attr('aria-checked', 'false');
    $this.addClass('active').attr('aria-checked', 'true');
    $('#quickViewModal .quick-view-selected-color-label').text($this.data('color'));

    const colorImg = $this.data('color-img');
    if (colorImg) {
      $('#quickViewModal .quick-view-img').attr('src', colorImg);
    }
  });

  $(document).on('click', '#quickViewModal .btn-qv-qty-decrease', function () {
    const $input = $('#quickViewModal .quick-view-qty-input');
    const val = parseInt($input.val(), 10) || 1;
    if (val > 1) $input.val(val - 1);
  });

  $(document).on('click', '#quickViewModal .btn-qv-qty-increase', function () {
    const $input = $('#quickViewModal .quick-view-qty-input');
    const val = parseInt($input.val(), 10) || 1;
    $input.val(val + 1);
  });

  $(document).on('click', '#quickViewModal .btn-quick-view-add-to-cart', function (e) {
    e.preventDefault();
    const $modal = $('#quickViewModal');
    const productData = $modal.data('productData');
    if (!productData) return;

    const selectedSize = $modal.find('.swatch-size-btn.active').data('size') || 'M';
    const selectedColor = $modal.find('.swatch-color-btn.active').data('color') || 'Standard';
    const selectedColorHex = $modal.find('.swatch-color-btn.active').data('color-hex') || '#000000';
    const qty = parseInt($modal.find('.quick-view-qty-input').val(), 10) || 1;

    addToCart({
      id: productData.id,
      title: productData.title,
      price: productData.price,
      image: productData.image,
      size: selectedSize,
      color: selectedColorHex,
      colorName: selectedColor,
      quantity: qty
    });

    if (window.bootstrap) {
      const modalInstance = bootstrap.Modal.getInstance($modal[0]);
      if (modalInstance) modalInstance.hide();
    }
  });

  // ----------------------------------------------------------------------------
  // 6. MODALE QUICK ADD (AJOUT RAPIDE DYNAMIQUE)
  // ----------------------------------------------------------------------------
  $(document).on('click', '.btn-quick-add', function (e) {
    e.preventDefault();
    const $card = $(this).closest('.product-card');
    const data = extractProductCardData($card);

    const $modal = $('#quickAddModal');
    if (!$modal.length) return;

    $modal.find('.quick-add-thumb').attr('src', data.image).attr('alt', data.title);
    $modal.find('.quick-add-title').text(data.title);
    $modal.find('.quick-add-price').text(formatPrice(data.price));

    let sizesHtml = '';
    data.sizes.forEach(function (s, idx) {
      const isSelected = idx === 0 && s.in_stock ? 'active' : '';
      const isDisabled = !s.in_stock ? 'disabled' : '';
      sizesHtml += `
        <button type="button" 
                class="swatch-size-btn ${isSelected} ${isDisabled}" 
                data-size="${s.size}" 
                ${!s.in_stock ? 'disabled aria-disabled="true"' : 'aria-checked="' + (isSelected ? 'true' : 'false') + '"'}
                role="radio">
          ${s.size}
        </button>
      `;
    });
    $modal.find('.quick-add-sizes').html(sizesHtml);
    $modal.find('.quick-add-selected-size-label').text(data.sizes[0] ? data.sizes[0].size : 'M');

    let colorsHtml = '';
    data.colors.forEach(function (c, idx) {
      const isSelected = idx === 0 && c.in_stock ? 'active' : '';
      const isDisabled = !c.in_stock ? 'disabled' : '';
      colorsHtml += `
        <button type="button" 
                class="swatch-color-btn ${isSelected} ${isDisabled}" 
                style="background-color: ${c.hex};" 
                data-color="${c.color}" 
                data-color-hex="${c.hex}" 
                title="${c.color}" 
                ${!c.in_stock ? 'disabled aria-disabled="true"' : 'aria-checked="' + (isSelected ? 'true' : 'false') + '"'}
                role="radio">
        </button>
      `;
    });
    $modal.find('.quick-add-colors').html(colorsHtml);
    $modal.find('.quick-add-selected-color-label').text(data.colors[0] ? data.colors[0].color : 'Standard');

    $modal.data('productData', data);

    if (window.bootstrap) {
      const modalInstance = bootstrap.Modal.getOrCreateInstance($modal[0]);
      modalInstance.show();
    }
  });

  $(document).on('click', '#quickAddModal .swatch-size-btn:not(.disabled)', function () {
    const $this = $(this);
    $this.siblings().removeClass('active').attr('aria-checked', 'false');
    $this.addClass('active').attr('aria-checked', 'true');
    $('#quickAddModal .quick-add-selected-size-label').text($this.data('size'));
  });

  $(document).on('click', '#quickAddModal .swatch-color-btn:not(.disabled)', function () {
    const $this = $(this);
    $this.siblings().removeClass('active').attr('aria-checked', 'false');
    $this.addClass('active').attr('aria-checked', 'true');
    $('#quickAddModal .quick-add-selected-color-label').text($this.data('color'));
  });

  $(document).on('click', '#quickAddModal .btn-quick-add-submit', function (e) {
    e.preventDefault();
    const $modal = $('#quickAddModal');
    const productData = $modal.data('productData');
    if (!productData) return;

    const selectedSize = $modal.find('.swatch-size-btn.active').data('size') || 'M';
    const selectedColor = $modal.find('.swatch-color-btn.active').data('color') || 'Standard';
    const selectedColorHex = $modal.find('.swatch-color-btn.active').data('color-hex') || '#000000';

    addToCart({
      id: productData.id,
      title: productData.title,
      price: productData.price,
      image: productData.image,
      size: selectedSize,
      color: selectedColorHex,
      colorName: selectedColor,
      quantity: 1
    });

    if (window.bootstrap) {
      const modalInstance = bootstrap.Modal.getInstance($modal[0]);
      if (modalInstance) modalInstance.hide();
    }
  });

  // ----------------------------------------------------------------------------
  // 7. ZOOM DE L'IMAGE PRINCIPALE (SINGLE PRODUCT PAGE - product.html)
  // ----------------------------------------------------------------------------
  function initProductZoom() {
    const $zoomWrap = $('.product-gallery__main-wrap');
    const $zoomImg = $('.product-gallery__main-img');

    if (!$zoomWrap.length || !$zoomImg.length) return;

    $zoomWrap.on('mousemove', function (e) {
      if ($(window).width() < 992) return;

      const offset = $zoomWrap.offset();
      const x = ((e.pageX - offset.left) / $zoomWrap.width()) * 100;
      const y = ((e.pageY - offset.top) / $zoomWrap.height()) * 100;

      $zoomImg.css({
        'transform-origin': `${x}% ${y}%`,
        'transform': 'scale(1.8)'
      });
    });

    $zoomWrap.on('mouseleave', function () {
      $zoomImg.css({
        'transform': 'scale(1)'
      });
    });

    $('.product-gallery__thumb-item').on('click', function () {
      const $this = $(this);
      const targetSrc = $this.data('full-img') || $this.attr('src');

      $('.product-gallery__thumb-item').removeClass('active');
      $this.addClass('active');

      $zoomImg.fadeOut(150, function () {
        $zoomImg.attr('src', targetSrc).fadeIn(150);
      });
    });
  }

  // ----------------------------------------------------------------------------
  // 8. BARRE D'AJOUT COLLANTE MOBILE (STICKY CART SUR product.html)
  // ----------------------------------------------------------------------------
  function initStickyCartMobile() {
    const $stickyCart = $('.sticky-add-to-cart');
    const $mainAddBtn = $('#productMainAddToCartBtn');

    if (!$stickyCart.length || !$mainAddBtn.length) return;

    function checkStickyVisibility() {
      if ($(window).width() >= 992) {
        $stickyCart.addClass('is-hidden');
        return;
      }

      const mainBtnOffset = $mainAddBtn.offset().top + $mainAddBtn.outerHeight();
      const scrollPos = $(window).scrollTop();

      if (scrollPos > mainBtnOffset) {
        $stickyCart.removeClass('is-hidden');
      } else {
        $stickyCart.addClass('is-hidden');
      }
    }

    $(window).on('scroll resize', checkStickyVisibility);
    checkStickyVisibility();

    $stickyCart.find('.btn-sticky-add').on('click', function (e) {
      e.preventDefault();
      $mainAddBtn.trigger('click');
    });
  }

  // ----------------------------------------------------------------------------
  // 9. POPUP NEWSLETTER DIFFÉRÉE (15 SECONDES, SESSIONSTORAGE)
  // ----------------------------------------------------------------------------
  function initNewsletterPopup() {
    var hasBeenShown = true;
    try {
      hasBeenShown = sessionStorage.getItem(LINA_CONFIG.newsletterSessionKey);
    } catch (e) {
      hasBeenShown = true;
    }
    var $modal = $('#newsletterModal');
    var bs = window.bootstrap || bootstrap;

    if (!hasBeenShown && $modal.length && bs && bs.Modal) {
      setTimeout(function () {
        try {
          var modalInstance = bs.Modal.getOrCreateInstance($modal[0]);
          modalInstance.show();
          try {
            sessionStorage.setItem(LINA_CONFIG.newsletterSessionKey, 'true');
          } catch (e) {}
        } catch (err) {}
      }, LINA_CONFIG.newsletterDelayMs);
    }

    $('.newsletter-form').on('submit', function (e) {
      e.preventDefault();
      var $input = $(this).find('input[type="email"]');
      var email = $input.val().trim();

      if (email) {
        showToastNotification('Merci pour votre inscription ! Votre code promo BIENVENUE10 a été activé pour votre commande.', 'success');
        $input.val('');
        var bsInst = window.bootstrap || bootstrap;
        if ($modal.length && bsInst && bsInst.Modal) {
          try {
            var modalInstance = bsInst.Modal.getInstance($modal[0]);
            if (modalInstance) modalInstance.hide();
          } catch (err) {}
        }
      }
    });
  }

  // ----------------------------------------------------------------------------
  // 10. NAVIGATION DESKTOP & CLICS SUR LIENS PARENTS DU MENU
  // ----------------------------------------------------------------------------
  function initHeaderNavigation() {
    // Permet aux liens parents 'Boutique' et 'Femme' de naviguer directement vers leur href au clic sur Desktop (>= 992px)
    $(document).on('click', '.main-nav .nav-item.dropdown > a, .main-nav .dropdown-submenu > a', function (e) {
      if (window.innerWidth >= 992) {
        var href = $(this).attr('href');
        if (href && href !== '#' && href !== 'javascript:void(0);') {
          window.location.href = href;
        }
      }
    });

    // Correctif menu : le menu s'ouvre au survol et au clavier (CSS :hover / :focus-within) ;
    // on tient aria-expanded à jour pour les lecteurs d'écran (il restait toujours à "false").
    var menuItems = '.main-nav .nav-item.dropdown, .main-nav .dropdown-submenu';
    $(document).on('mouseenter focusin', menuItems, function (e) {
      // Un déplacement du focus à l'intérieur du même menu (ex. retour sur « Boutique »
      // après Échap) ne doit pas le rouvrir.
      if (e.type === 'focusin' && this.contains(e.relatedTarget)) return;
      $(this).removeClass('is-closed');
      $(this).children('a').attr('aria-expanded', 'true');
    });
    $(document).on('mouseleave focusout', menuItems, function (e) {
      if (e.type === 'focusout' && this.contains(e.relatedTarget)) return;
      if (e.type === 'mouseleave' && this.contains(document.activeElement)) return;
      $(this).removeClass('is-closed');
      $(this).children('a').attr('aria-expanded', 'false');
    });

    // Échap ferme le menu ouvert au clavier et rend le focus au lien « Boutique ».
    // Écouteur en phase de capture : le code clavier des dropdowns Bootstrap (Échap, flèches)
    // attend data-bs-toggle="dropdown", que ce menu au survol n'utilise pas, et plantait
    // (« Cannot read properties of undefined (reading 'parentNode') ») ; on lui cache ces touches.
    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      var item = e.target.closest ? e.target.closest('.main-nav .nav-item.dropdown') : null;
      if (!item) return;
      e.stopPropagation();
      if (e.key !== 'Escape') return;
      var $item = $(item);
      $item.addClass('is-closed');
      $item.find('[aria-expanded]').attr('aria-expanded', 'false');
      $item.children('a').trigger('focus');
    }, true);
  }

  // ----------------------------------------------------------------------------
  // 11. FILTRAGE DYNAMIQUE DE LA PAGE CATÉGORIE VIA PARAMÈTRES D'URL
  // ----------------------------------------------------------------------------
  function initCategoryFiltering() {
    // Exécuter uniquement sur la page catalogue category.html
    var isCategoryPage = window.location.pathname.includes('category') || $('#categoryProductsGrid').length > 0 || $('.category-page').length > 0;
    if (!isCategoryPage) return;

    var $productCards = $('.product-card');
    if (!$productCards.length) return;

    const urlParams = new URLSearchParams(window.location.search);
    const rawGender = urlParams.get('gender') || urlParams.get('genre') || '';
    const rawType = urlParams.get('type') || urlParams.get('cat') || urlParams.get('categorie') || '';

    const genderParam = rawGender.toLowerCase().trim();
    let typeParam = rawType.toLowerCase().trim();

    // Normalisation des alias courants (pluriels et variations orthographiques)
    if (typeParam === 'robes') typeParam = 'robe';
    if (typeParam === 'tshirts' || typeParam === 't-shirt' || typeParam === 't-shirts') typeParam = 'tshirt';
    if (typeParam === 'pantalons') typeParam = 'pantalon';
    if (typeParam === 'accessoires') typeParam = 'accessoire';
    if (typeParam === 'chemises') typeParam = 'chemise';
    if (typeParam === 'vestes') typeParam = 'veste';
    if (typeParam === 'manteaux') typeParam = 'manteau';
    if (typeParam === 'jupes') typeParam = 'robe';

    // Mettre à jour les titres et fils d'ariane selon les paramètres
    updateCategoryHeader(genderParam, typeParam);

    let matchCount = 0;
    const hasFilter = Boolean(genderParam || typeParam);

    $productCards.each(function () {
      const $card = $(this);
      const $column = $card.closest('.col-6, .col-md-4, .col-lg-3, .col-lg-4');
      const productGender = ($card.attr('data-gender') || 'femme').toLowerCase().trim();
      const productType = ($card.attr('data-type') || '').toLowerCase().trim();

      let matchesGender = true;
      if (genderParam) {
        matchesGender = (productGender === genderParam || productGender.includes(genderParam) || productGender === 'unisex');
      }

      let matchesType = true;
      if (typeParam) {
        matchesType = (productType === typeParam || productType.includes(typeParam));
      }

      if (matchesGender && matchesType) {
        $column.removeClass('d-none').show();
        matchCount++;
      } else {
        $column.addClass('d-none').hide();
      }
    });

    // Mettre à jour l'indicateur textuel de nombre de produits
    const $countDisplays = $('.category-product-count, .toolbar-product-count');
    if ($countDisplays.length) {
      $countDisplays.html('Affichage de <strong>' + matchCount + '</strong> produit' + (matchCount > 1 ? 's' : ''));
    }
    // Mise à jour de tout élément mentionnant "Affichage de"
    $('.text-muted.small').each(function () {
      const text = $(this).text();
      if (text.includes('Affichage de') && text.includes('produit')) {
        $(this).html('Affichage de <strong>' + matchCount + '</strong> produit' + (matchCount > 1 ? 's' : ''));
      }
    });

    // Gérer l'état sans résultat
    let $noResults = $('#noCategoryProductsMessage');
    if (matchCount === 0) {
      if (!$noResults.length) {
        $noResults = $(`
          <div id="noCategoryProductsMessage" class="col-12 text-center py-5">
            <p class="text-muted fs-5 mb-3">Aucun produit ne correspond à ces critères dans cette catégorie.</p>
            <a href="category.html" class="btn btn-dark">Voir tous les produits</a>
          </div>
        `);
        $productCards.first().closest('.row').append($noResults);
      }
      $noResults.show();
    } else if ($noResults.length) {
      $noResults.hide();
    }

    // Mettre à jour les pilules de filtres actifs
    renderActiveFilterPills(genderParam, typeParam, hasFilter);
  }

  function updateCategoryHeader(gender, type) {
    const $title = $('h1').first();
    const $breadcrumbActive = $('.breadcrumb-item.active');

    let titleText = 'Toute la Collection';
    let breadcrumbText = 'Boutique';

    if (gender === 'femme' && type === 'tshirt') {
      titleText = 'T-Shirts Femme';
      breadcrumbText = 'T-shirts Femme';
    } else if (gender === 'femme' && type === 'robe') {
      titleText = 'Robes Femme';
      breadcrumbText = 'Robes Femme';
    } else if (gender === 'femme' && type === 'pantalon') {
      titleText = 'Pantalons Femme';
      breadcrumbText = 'Pantalons Femme';
    } else if (gender === 'femme' && type === 'accessoire') {
      titleText = 'Accessoires Femme';
      breadcrumbText = 'Accessoires Femme';
    } else if (gender === 'femme') {
      titleText = 'Vestiaire Femme';
      breadcrumbText = 'Femme';
    } else if (type === 'tshirt') {
      titleText = 'T-Shirts';
      breadcrumbText = 'T-shirts';
    } else if (type === 'robe') {
      titleText = 'Robes';
      breadcrumbText = 'Robes';
    } else if (type === 'pantalon') {
      titleText = 'Pantalons';
      breadcrumbText = 'Pantalons';
    } else if (type === 'accessoire') {
      titleText = 'Accessoires';
      breadcrumbText = 'Accessoires';
    }

    if ($title.length && window.location.pathname.includes('category.html')) {
      $title.text(titleText);
    }
    if ($breadcrumbActive.length && window.location.pathname.includes('category.html')) {
      $breadcrumbActive.text(breadcrumbText);
    }
  }

  function renderActiveFilterPills(gender, type, hasFilter) {
    const $container = $('.active-filters-container, .d-flex.flex-wrap.gap-2.align-items-center.mb-4');
    if (!$container.length) return;

    if (!hasFilter) {
      $container.html(`
        <span class="small text-muted me-1">Filtres actifs :</span>
        <span class="small text-muted">Tous les produits affichés</span>
      `);
      return;
    }

    let pillsHtml = '<span class="small text-muted me-1">Filtres actifs :</span>';

    if (gender) {
      const genderLabel = gender.charAt(0).toUpperCase() + gender.slice(1);
      const removeGenderUrl = type ? `category.html?type=${type}` : 'category.html';
      pillsHtml += `
        <span class="badge bg-white text-dark border p-2 small d-inline-flex align-items-center gap-1">
          Genre : ${genderLabel}
          <a href="${removeGenderUrl}" class="text-muted text-decoration-none ms-1" aria-label="Supprimer le filtre genre">&times;</a>
        </span>
      `;
    }

    if (type) {
      let typeLabel = type.charAt(0).toUpperCase() + type.slice(1);
      if (type === 'tshirt') typeLabel = 'T-shirts';
      if (type === 'robe') typeLabel = 'Robes';
      if (type === 'pantalon') typeLabel = 'Pantalons';
      if (type === 'accessoire') typeLabel = 'Accessoires';

      const removeTypeUrl = gender ? `category.html?gender=${gender}` : 'category.html';
      pillsHtml += `
        <span class="badge bg-white text-dark border p-2 small d-inline-flex align-items-center gap-1">
          Type : ${typeLabel}
          <a href="${removeTypeUrl}" class="text-muted text-decoration-none ms-1" aria-label="Supprimer le filtre type">&times;</a>
        </span>
      `;
    }

    pillsHtml += `<a href="category.html" class="small text-muted text-decoration-underline ms-2">Effacer tout</a>`;
    $container.html(pillsHtml);
  }

  // ----------------------------------------------------------------------------
  // 11. BASCULE CONNEXION / INSCRIPTION (LOGIN & REGISTER TOGGLE)
  // ----------------------------------------------------------------------------
  function initLoginToggle() {
    var loginWrapper = document.getElementById('loginFormWrapper');
    var registerWrapper = document.getElementById('registerFormWrapper');
    var switchToRegisterBtn = document.getElementById('switchToRegister');
    var switchToLoginBtn = document.getElementById('switchToLogin');

    if (!loginWrapper || !registerWrapper) return;

    function showRegister() {
      loginWrapper.classList.add('d-none');
      registerWrapper.classList.remove('d-none');
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, null, '#register');
      }
    }

    function showLogin() {
      registerWrapper.classList.add('d-none');
      loginWrapper.classList.remove('d-none');
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, null, '#login');
      }
    }

    if (switchToRegisterBtn) {
      switchToRegisterBtn.addEventListener('click', function (e) {
        e.preventDefault();
        showRegister();
      });
    }

    if (switchToLoginBtn) {
      switchToLoginBtn.addEventListener('click', function (e) {
        e.preventDefault();
        showLogin();
      });
    }

    // Vérifier l'ancre d'URL au chargement (#register)
    if (window.location.hash === '#register') {
      showRegister();
    } else {
      showLogin();
    }
  }

  // ----------------------------------------------------------------------------
  // 12. INITIALISATION GÉNÉRALE AU CHARGEMENT DU DOM
  // ----------------------------------------------------------------------------
  $(document).ready(function () {
    loadCart();
    initHeaderNavigation();
    initCategoryFiltering();
    initProductZoom();
    initStickyCartMobile();
    initNewsletterPopup();
    initLoginToggle();

    $(window).on('scroll', function () {
      if ($(this).scrollTop() > 30) {
        $('.site-header').addClass('scrolled');
      } else {
        $('.site-header').removeClass('scrolled');
      }
    });

    $(document).on('keydown', function (e) {
      if (e.key === 'Escape') {
        $('.dropdown-menu').removeClass('show');
      }
    });

    // Rafraîchir les carrousels Bootstrap lorsqu'un onglet de rayon parent est affiché
    $('button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
      const targetSelector = $(e.target).data('bs-target') || $(e.target).attr('href');
      if (targetSelector) {
        const $targetPane = $(targetSelector);
        const carouselEl = $targetPane.find('.carousel')[0];
        if (carouselEl && window.bootstrap && window.bootstrap.Carousel) {
          const inst = window.bootstrap.Carousel.getOrCreateInstance(carouselEl);
          if (inst) inst.cycle();
        }
      }
    });

    // Exposer l'API du panier globalement pour les scripts de page
    window.LinaCart = {
      addToCart: addToCart,
      updateCartUI: updateCartUI,
      openMiniCart: openMiniCart,
      getState: function () { return cartState; },
      initLoginToggle: initLoginToggle
    };
  });
})(jQuery);
