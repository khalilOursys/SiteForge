# Document de Transition & Handoff Technique — Phase 2 : Intégration WordPress & WooCommerce

**Projet** : Boutique Lina — Prêt-à-porter & Mode Minimaliste  
**Marché Cible** : Tunisie (Devise : TND, Paiement : Espèces à la livraison / Cash on Delivery, Délais : 24-48h)  
**Framework Front-End Phase 1** : HTML5 Sémantique, CSS3 (Custom Properties + Bootstrap 5.3 CDN), jQuery 3.7.1  
**Plateforme Cible Phase 2** : WordPress 6.x + WooCommerce (sans constructeur lourd, aucun plugin superflu)

---

## 1. Table de Correspondance des Templates (HTML -> PHP WordPress / WooCommerce)

Chaque fichier HTML développé en Phase 1 est structuré pour correspondre directement à la hiérarchie standard des templates de thème WordPress et aux surcharges de templates WooCommerce (`yourtheme/woocommerce/`).

| Fichier HTML Phase 1    | Template WordPress / WooCommerce Cible           | Rôle & Spécificités d'Intégration                                                                                                                                       |
| :---------------------- | :----------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`index.html`**        | `front-page.php`                                 | Page d'accueil : Hero slider/banner, grille catégories, grille de 12 produits phares avec requêtes WP_Query (`post_type => 'product'`), modales Quick View / Quick Add. |
| **`about.html`**        | `page-about.php` (ou `page-templates/about.php`) | Histoire de la marque Lina, atelier de Tunis, confection locale et valeurs éco-responsables.                                                                            |
| **`category.html`**     | `woocommerce/archive-product.php`                | Catalogue produits & taxonomies (`product_cat`, `pa_genre`, `pa_type`). Filtres URL gérés nativement ou via `WC_Query`.                                                 |
| **`product.html`**      | `woocommerce/single-product.php`                 | Fiche produit variable : sélecteur de variations `pa_taille` × `pa_couleur`, zoom d'image, bouton d'ajout au panier AJAX et bouton express COD.                         |
| **`cart.html`**         | `woocommerce/cart/cart.php`                      | Panier d'achat : jauge de livraison gratuite (150 TND), table responsive d'articles, gestion des codes promos (`BIENVENUE10`), calcul dynamique.                        |
| **`checkout.html`**     | `woocommerce/checkout/form-checkout.php`         | Tunnel de commande en 1 page : liste déroulante des **24 gouvernorats tunisiens**, validation stricte du téléphone portable `+216`, passerelle COD activée par défaut.  |
| **`confirmation.html`** | `woocommerce/checkout/thankyou.php`              | Page de remerciement et reçu : statut de commande, pipeline d'expédition à 4 étapes, rappel du règlement en espèces au livreur, fonction `window.print()`.              |
| **`account.html`**      | `woocommerce/myaccount/my-account.php`           | Tableau de bord client (layout 2 colonnes 25%/75%) : `dashboard.php`, `orders.php`, `my-address.php`, `form-edit-account.php`.                                          |
| **`login.html`**        | `woocommerce/myaccount/form-login.php`           | Page d'authentification centrée avec bascule JS sans rechargement entre Connexion et Inscription, et modale `form-lost-password.php`.                                   |
| **`contact.html`**      | `page-contact.php`                               | Atelier des Berges du Lac à Tunis, hotline `+216 71 000 000`, lien WhatsApp direct `wa.me/216...`, formulaire de contact.                                               |
| **`faq.html`**          | `page-faq.php`                                   | Foire aux questions avec filtre en direct en JavaScript et 6 catégories tunisiennes (Livraison 24-48h, Cash on Delivery, Retours 14j, Tailles, Lin).                    |
| **`legal.html`**        | `page-legal.php`                                 | Conditions Générales de Vente tunisiennes, politique de confidentialité conforme à la Loi n° 2004-63, mentions légales SARL.                                            |
| **Partials d'en-tête**  | `header.php`                                     | Barre d'annonce supérieure, navigation principale avec menu déroulant hover-bridge, déclencheurs recherche et mini-panier offcanvas.                                    |
| **Partials de pied**    | `footer.php`                                     | Footer à 5 colonnes, copyright, barres d'informations devises, modales transversales (Quick View, Guide des tailles, Newsletter).                                       |

---

## 2. Déclaration des Menus (`register_nav_menus`) & Walker Personnalisé

Pour conserver le comportement interactif desktop/mobile validé en Phase 1 (menus déroulants au survol sur PC avec liens parents cliquables, et chevrons de bascule Bootstrap sur mobile), déclarez les emplacements de menus dans `functions.php` :

```php
function lina_register_menus() {
    register_nav_menus(array(
        'primary'      => __('Menu Principal Bureau', 'lina'),
        'mobile'       => __('Menu Mobile Offcanvas', 'lina'),
        'footer_col_1' => __('Footer - Boutique', 'lina'),
        'footer_col_2' => __('Footer - Aide', 'lina'),
        'footer_col_3' => __('Footer - Informations', 'lina'),
    ));
}
add_action('after_setup_theme', 'lina_register_menus');
```

### Walker Bootstrap 5 avec Liens Parents Cliquables (`Lina_Walker_Nav_Menu`)

Sur WooCommerce, les catégories parentes (ex: _« Boutique »_, _« Femme »_) doivent rediriger vers la page d'archive correspondante tout en ouvrant le sous-menu au survol. Le walker personnalisé doit préserver l'attribut `href` sur les balises `<a>` des éléments ayant des sous-menus :

```php
class Lina_Walker_Nav_Menu extends Walker_Nav_Menu {
    function start_el(&$output, $item, $depth = 0, $args = null, $id = 0) {
        $has_children = in_array('menu-item-has-children', $item->classes);
        $classes = empty($item->classes) ? array() : (array) $item->classes;

        if ($depth === 0) {
            $classes[] = 'nav-item';
            if ($has_children) $classes[] = 'dropdown';
        } elseif ($depth === 1 && $has_children) {
            $classes[] = 'dropdown-submenu';
        }

        $class_names = join(' ', apply_filters('nav_menu_css_class', array_filter($classes), $item, $args, $depth));
        $output .= '<li class="' . esc_attr($class_names) . '">';

        $atts = array();
        $atts['title']  = !empty($item->attr_title) ? $item->attr_title : '';
        $atts['target'] = !empty($item->target)     ? $item->target     : '';
        $atts['rel']    = !empty($item->xfn)        ? $item->xfn        : '';
        $atts['href']   = !empty($item->url)        ? $item->url        : '';

        if ($depth === 0) {
            $atts['class'] = 'main-nav__link' . ($has_children ? ' dropdown-toggle' : '');
            if ($item->current) $atts['class'] .= ' active';
        } else {
            $atts['class'] = 'dropdown-item' . ($has_children ? ' dropdown-toggle d-flex justify-content-between align-items-center' : '');
        }

        $attributes = '';
        foreach ($atts as $attr => $value) {
            if (!empty($value)) {
                $attributes .= ' ' . $attr . '="' . esc_attr($value) . '"';
            }
        }

        $title = apply_filters('the_title', $item->title, $item->ID);
        $item_output = $args->before;
        $item_output .= '<a' . $attributes . '>';
        $item_output .= $args->link_before . $title . $args->link_after;
        if ($has_children) {
            $item_output .= ' <svg class="chevron-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>';
        }
        $item_output .= '</a>';
        $item_output .= $args->after;

        $output .= apply_filters('walker_nav_menu_start_el', $item_output, $item, $depth, $args);
    }
}
```

---

## 3. Ajout au Panier en AJAX & Fragments WooCommerce

Pour éviter le rechargement de page lors de l'ajout d'un produit (sur la fiche produit, en Quick Add ou en grille catalogue), surchargez l'endpoint AJAX standard :

### PHP : `functions.php`

```php
add_action('wp_ajax_woocommerce_ajax_add_to_cart', 'lina_ajax_add_to_cart');
add_action('wp_ajax_nopriv_woocommerce_ajax_add_to_cart', 'lina_ajax_add_to_cart');

function lina_ajax_add_to_cart() {
    $product_id = apply_filters('woocommerce_add_to_cart_product_id', absint($_POST['product_id']));
    $quantity = empty($_POST['quantity']) ? 1 : wc_stock_amount($_POST['quantity']);
    $variation_id = absint($_POST['variation_id']);
    $variations = !empty($_POST['variation']) ? (array) $_POST['variation'] : array();

    $passed_validation = apply_filters('woocommerce_add_to_cart_validation', true, $product_id, $quantity, $variation_id, $variations);

    if ($passed_validation && WC()->cart->add_to_cart($product_id, $quantity, $variation_id, $variations)) {
        do_action('woocommerce_ajax_added_to_cart', $product_id);

        if ('yes' === get_option('woocommerce_cart_redirect_after_add')) {
            wc_add_to_cart_message(array($product_id => $quantity), true);
        }

        WC_AJAX::get_refreshed_fragments();
    } else {
        $data = array(
            'error' => true,
            'product_url' => apply_filters('woocommerce_cart_redirect_after_error', get_permalink($product_id), $product_id)
        );
        wp_send_json($data);
    }
    wp_die();
}

// Mise à jour automatique des fragments du mini-panier
add_filter('woocommerce_add_to_cart_fragments', 'lina_cart_count_fragments');
function lina_cart_count_fragments($fragments) {
    $fragments['span.cart-count-badge'] = '<span class="cart-count-badge">' . WC()->cart->get_cart_contents_count() . '</span>';
    $fragments['span.mini-cart-header-count'] = '<span class="mini-cart-header-count">' . WC()->cart->get_cart_contents_count() . '</span>';
    $fragments['span.mini-cart-subtotal'] = '<span class="mini-cart-subtotal">' . WC()->cart->get_cart_subtotal() . '</span>';
    return $fragments;
}
```

---

## 4. Configuration des Attributs & Variations de Produits

En Phase 1, chaque produit dispose de déclinaisons de **Taille** et de **Couleur**. Dans WooCommerce, configurez ces attributs globaux dans _Produits > Attributs_ :

1. **`pa_taille` (Taille)** :
   - Type : _Texte / Boutons sélecteurs_
   - Valeurs : `XS`, `S`, `M`, `L`, `XL`, `XXL`
2. **`pa_couleur` (Couleur)** :
   - Type : _Sélecteur de couleur (Color Swatch)_
   - Valeurs :
     - Blanc Pur (`#FFFFFF`)
     - Noir Profond (`#111111`)
     - Beige Lin / Sable (`#DFD7CA`)
     - Terre Cuite / Terracotta (`#A95C42`)
     - Olive Clair (`#8B9474`)
     - Bleu Méditerranée (`#3C5A72`)

### Remplacement des sélecteurs par des pastilles dans `single-product.php`

Utilisez le hook `woocommerce_dropdown_variation_attribute_options_html` pour générer les pastilles graphiques (`swatch-pill` et `color-dot`) au lieu des listes déroulantes brutes.

---

## 5. Configuration Spécifique au Marché Tunisien (Cash on Delivery & Gouvernorats)

### 1. Forcer la passerelle Cash on Delivery (COD)

Activez le moyen de paiement `cod` dans _WooCommerce > Réglages > Paiements_ :

- **Titre** : _Paiement en espèces à la livraison (Cash on Delivery)_
- **Description** : _Réglez le montant exact en Dinars Tunisiens (TND) directement au livreur lors de la réception de votre colis à votre domicile._
- **Instructions** : _Merci de préparer le montant exact en espèces pour faciliter la transaction avec le transporteur._

### 2. Surcharge des gouvernorats tunisiens dans `functions.php`

Pour garantir que les 24 gouvernorats tunisiens s'affichent correctement dans les sélecteurs de facturation et de livraison :

```php
add_filter('woocommerce_states', 'lina_tunisia_governorates');
function lina_tunisia_governorates($states) {
    $states['TN'] = array(
        'TN-11' => 'Tunis',
        'TN-12' => 'Ariana',
        'TN-13' => 'Ben Arous',
        'TN-14' => 'Manouba',
        'TN-21' => 'Nabeul',
        'TN-22' => 'Zaghouan',
        'TN-23' => 'Bizerte',
        'TN-31' => 'Béja',
        'TN-32' => 'Jendouba',
        'TN-33' => 'Le Kef',
        'TN-34' => 'Siliana',
        'TN-41' => 'Kairouan',
        'TN-42' => 'Kasserine',
        'TN-43' => 'Sidi Bouzid',
        'TN-51' => 'Sousse',
        'TN-52' => 'Monastir',
        'TN-53' => 'Mahdia',
        'TN-61' => 'Sfax',
        'TN-71' => 'Gafsa',
        'TN-72' => 'Tozeur',
        'TN-73' => 'Kébili',
        'TN-81' => 'Gabès',
        'TN-82' => 'Médenine',
        'TN-83' => 'Tataouine',
    );
    return $states;
}
```

### 3. Règle de livraison gratuite à partir de 150 TND

Dans _WooCommerce > Réglages > Expédition > Zones d'expédition (Tunisie)_ :

1. Méthode 1 : **Livraison gratuite** avec condition _« Un montant minimum de commande »_ fixé à `150.00`.
2. Méthode 2 : **Forfait de livraison** fixé à `7.00` TND (affiché uniquement si le panier est inférieur à 150 TND).

---

## 6. Enregistrement des Assets (`wp_enqueue_scripts`)

Dans le fichier `functions.php` du thème sur-mesure, chargez les feuilles de styles et scripts validés :

```php
function lina_enqueue_scripts() {
    // Bootstrap 5.3 CSS
    wp_enqueue_style('bootstrap', 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css', array(), '5.3.3');

    // Style personnalisé de la marque Lina
    wp_enqueue_style('lina-style', get_template_directory_uri() . './assets/css/style.css', array('bootstrap'), '1.0.0');

    // jQuery (inclus par défaut avec WordPress)
    wp_enqueue_script('jquery');

    // Bootstrap 5.3 Bundle JS
    wp_enqueue_script('bootstrap-bundle', 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js', array('jquery'), '5.3.3', true);

    // Script principal Lina
    wp_enqueue_script('lina-main', get_template_directory_uri() . './assets/js/main.js', array('jquery', 'bootstrap-bundle'), '1.0.0', true);

    // Injection des variables AJAX WooCommerce pour le frontend
    wp_localize_script('lina-main', 'wc_cart_params', array(
        'ajax_url'    => admin_url('admin-ajax.php'),
        'wc_ajax_url' => WC_AJAX::get_endpoint('%%endpoint%%'),
        'cart_url'    => wc_get_cart_url(),
        'checkout_url'=> wc_get_checkout_url(),
    ));
}
add_action('wp_enqueue_scripts', 'lina_enqueue_scripts');
```

---

## 7. Checklist Finale de Déploiement Phase 2

- [ ] Installer WordPress 6.x et activer WooCommerce (unique plugin requis).
- [ ] Créer le dossier du thème : `wp-content/themes/lina-theme/`.
- [ ] Copier `./assets/css/style.css` et `./assets/js/main.js` dans le thème.
- [ ] Activer la devise **TND** (Dinar Tunisien) et le format décimal à 3 chiffres (`150,000 TND`).
- [ ] Activer la passerelle de paiement **Cash on Delivery (Espèces à la livraison)**.
- [ ] Configurer la zone d'expédition **Tunisie** avec seuil gratuit à **150 TND** et forfait de **7 TND**.
- [ ] Créer les attributs globaux `pa_taille` et `pa_couleur`.
- [ ] Déclarer les menus `primary`, `mobile` et `footer` et assigner `Lina_Walker_Nav_Menu`.
- [ ] Tester le flux complet : Accueil -> Archive Catégorie -> Fiche Produit -> Ajout Panier AJAX -> Tunnel de Commande COD -> Confirmation de commande.

Ce document constitue la feuille de route intégrale et définitive pour une conversion sans friction de la maquette statique vers un thème WooCommerce haut de gamme.
