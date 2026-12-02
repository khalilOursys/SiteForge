import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ChevronDown, ChevronRight, ShoppingBag } from 'lucide-react';
import type {
  CartItem,
  CatalogueProduct,
  GeneratedRoute,
  SiteProject,
  StoreFilters,
  StoreOrder,
} from '../types/builder';
import { formatEur, logoSrc, sanitizeHexColor } from '../lib/storage';
import {
  applyStoreFiltersAndSort,
  createDefaultRoute,
  getActiveProducts,
  getProductsForCategoryView,
  getProductsForSubcategoryView,
  getVisibleLevel1Categories,
  getVisibleSubcategories,
} from '../lib/storefront';
import { MotionBlock } from './MotionBlock';

interface GeneratedSiteViewProps {
  site: SiteProject;
  route: GeneratedRoute;
  onRouteChange: (next: GeneratedRoute) => void;
  cart: CartItem[];
  onAddToCart: (productId: string, qty: number) => void;
  onUpdateCartQty: (productId: string, delta: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onPlaceOrder: (customer: StoreOrder['customer']) => StoreOrder | null;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  lastOrderConfirmation: StoreOrder | null;
}

function EditorialSvg({
  title,
  primary,
  accent,
  variant,
}: {
  title: string;
  primary: string;
  accent: string;
  variant: 'hero' | 'about' | 'product';
}) {
  if (variant === 'product') {
    return (
      <svg viewBox="0 0 400 300" role="img" aria-label={title} className="h-full w-full block">
        <rect width="400" height="300" fill="#f1f5f9" />
        <rect x="36" y="34" width="328" height="232" rx="12" fill="#ffffff" stroke="#e2e8f0" />
        <circle cx="200" cy="132" r="46" fill={primary} opacity="0.14" />
        <rect x="168" y="102" width="64" height="64" rx="10" fill={accent} opacity="0.88" />
        <rect x="120" y="196" width="160" height="10" rx="5" fill="#cbd5e1" />
        <rect x="150" y="216" width="100" height="8" rx="4" fill="#e2e8f0" />
      </svg>
    );
  }
  if (variant === 'about') {
    return (
      <svg viewBox="0 0 640 400" role="img" aria-label={title} className="h-full w-full block">
        <rect width="640" height="400" fill="#f8fafc" />
        <rect x="44" y="44" width="260" height="312" rx="14" fill={primary} opacity="0.12" />
        <rect x="332" y="44" width="264" height="144" rx="14" fill={accent} opacity="0.18" />
        <rect x="332" y="212" width="264" height="144" rx="14" fill="#e2e8f0" opacity="0.7" />
        <circle cx="174" cy="176" r="54" fill={primary} opacity="0.85" />
        <rect x="114" y="252" width="120" height="14" rx="7" fill={primary} opacity="0.35" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 640 400" role="img" aria-label={title} className="h-full w-full block">
      <rect width="640" height="400" fill="#f8fafc" />
      <path d="M0 320 L220 190 L410 280 L640 120 L640 400 L0 400 Z" fill={primary} opacity="0.10" />
      <rect
        x="56"
        y="64"
        width="320"
        height="220"
        rx="16"
        fill="#ffffff"
        stroke="#e2e8f0"
        strokeWidth="2"
      />
      <rect x="84" y="96" width="140" height="16" rx="6" fill={primary} />
      <rect x="84" y="128" width="248" height="10" rx="5" fill="#cbd5e1" />
      <rect x="84" y="148" width="210" height="10" rx="5" fill="#e2e8f0" />
      <rect x="84" y="190" width="112" height="36" rx="8" fill={accent} />
      <circle cx="494" cy="176" r="78" fill={primary} opacity="0.14" />
      <circle cx="494" cy="176" r="42" fill={accent} opacity="0.85" />
    </svg>
  );
}

export function GeneratedSiteView({
  site,
  route,
  onRouteChange,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onRemoveFromCart,
  onPlaceOrder,
  onToast,
  lastOrderConfirmation,
}: GeneratedSiteViewProps) {
  const [filters, setFilters] = useState<StoreFilters>({
    search: '',
    sort: 'newest',
    inStockOnly: false,
  });
  const [pdpQty, setPdpQty] = useState(1);
  const [shopMenuOpen, setShopMenuOpen] = useState(false);
  const [activeParentMenuId, setActiveParentMenuId] = useState<string | null>(null);
  const shopMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!shopMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (shopMenuRef.current && !shopMenuRef.current.contains(e.target as Node)) {
        setShopMenuOpen(false);
        setActiveParentMenuId(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShopMenuOpen(false);
        setActiveParentMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [shopMenuOpen]);

  const plan = site.plan;
  if (!plan) {
    return (
      <div className="p-8 text-center">
        <h3 className="text-lg font-bold text-slate-900">Aucun plan de site généré</h3>
        <p className="mt-2 text-sm text-slate-600">
          Passez par l’étape 5 « Génération IA » pour créer le contenu et la palette de votre site.
        </p>
      </div>
    );
  }

  const primary = sanitizeHexColor(plan.palette?.primary, '#1d4ed8');
  const secondary = sanitizeHexColor(plan.palette?.secondary, '#0f172a');
  const accent = sanitizeHexColor(plan.palette?.accent, '#0f766e');
  const isEcommerce = site.pack === 'ecommerce';
  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const routeKey = `${route.page}-${route.categoryId || ''}-${route.subcategoryId || ''}-${route.productId || ''}`;
  const menuParentCategories = isEcommerce ? getVisibleLevel1Categories(site) : [];

  const navItems = [
    { key: 'accueil' as const, label: 'Accueil' },
    ...(isEcommerce ? [{ key: 'boutique' as const, label: 'Boutique' }] : []),
    { key: 'apropos' as const, label: 'À propos' },
    { key: 'services' as const, label: 'Services' },
    { key: 'contact' as const, label: 'Contact' },
  ];

  const isShopRoute = ['boutique', 'categorie', 'sous-categorie', 'produit'].includes(route.page);

  const closeShopMenu = () => {
    setShopMenuOpen(false);
    setActiveParentMenuId(null);
  };

  const navigate = (page: GeneratedRoute['page']) => {
    closeShopMenu();
    setFilters({ search: '', sort: 'newest', inStockOnly: false });
    onRouteChange({ ...createDefaultRoute(), page });
  };

  const openCategory = (categoryId: string) => {
    closeShopMenu();
    setFilters({ search: '', sort: 'newest', inStockOnly: false });
    onRouteChange({ ...createDefaultRoute(), page: 'categorie', categoryId });
  };

  const openSubcategory = (categoryId: string, subcategoryId: string) => {
    closeShopMenu();
    setFilters({ search: '', sort: 'newest', inStockOnly: false });
    onRouteChange({ ...createDefaultRoute(), page: 'sous-categorie', categoryId, subcategoryId });
  };

  const openProduct = (productId: string) => {
    closeShopMenu();
    setPdpQty(1);
    onRouteChange({ ...createDefaultRoute(), page: 'produit', productId, selectedImageIdx: 0 });
  };

  const renderProductCard = (product: CatalogueProduct, idx: number) => {
    const firstImg = product.images?.[0];
    const cat = site.categories.find((c) => c.id === product.categoryId);
    const hasOldPrice =
      product.compareAtPrice !== null && Number(product.compareAtPrice) > Number(product.price);

    return (
      <MotionBlock
        key={product.id}
        variant="card"
        interactive
        delay={idx * 0.055}
        className="group flex flex-col overflow-hidden rounded-xl border border-slate-900/10 bg-white shadow-xs transition-shadow duration-200 hover:shadow-md"
      >
        <button
          type="button"
          onClick={() => openProduct(product.id)}
          className="aspect-[4/3] w-full overflow-hidden border-b border-slate-900/10 bg-slate-50 cursor-pointer"
          aria-label={`Voir le produit ${product.name}`}
        >
          {firstImg?.dataUrl ? (
            <img
              src={firstImg.dataUrl}
              alt={firstImg.alt || product.name}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="h-full w-full transition-transform duration-300 group-hover:scale-105">
              <EditorialSvg
                title={product.name}
                primary={primary}
                accent={accent}
                variant="product"
              />
            </div>
          )}
        </button>

        <div className="flex flex-1 flex-col gap-2 p-4">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span>{cat ? cat.name : 'Catalogue'}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                product.stock > 0 ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'
              }
            >
              {product.stock > 0 ? `En stock (${product.stock})` : 'Rupture'}
            </span>
          </div>

          <h3 className="text-base font-semibold" style={{ color: secondary }}>
            <button
              type="button"
              onClick={() => openProduct(product.id)}
              className="text-left hover:underline cursor-pointer"
            >
              {product.name}
            </button>
          </h3>

          <div className="mt-auto flex items-baseline gap-2 pt-1 tabular-nums">
            <span className="text-base font-bold" style={{ color: secondary }}>
              {formatEur(product.price)}
            </span>
            {hasOldPrice && (
              <span className="text-xs text-slate-500 line-through">
                {formatEur(product.compareAtPrice!)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => openProduct(product.id)}
            className="mt-2 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 cursor-pointer"
          >
            Voir le produit
          </button>
        </div>
      </MotionBlock>
    );
  };

  const renderFilterBar = () => (
    <MotionBlock
      delay={0.05}
      className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-slate-900/10 bg-slate-50 p-4"
    >
      <div className="flex min-w-[180px] flex-1 flex-col gap-1">
        <label htmlFor="store-search" className="text-xs font-semibold text-slate-800">
          Rechercher
        </label>
        <input
          id="store-search"
          type="search"
          value={filters.search}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          placeholder="Nom ou description…"
          className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
        />
      </div>

      <div className="flex min-w-[175px] flex-col gap-1">
        <label htmlFor="store-sort" className="text-xs font-semibold text-slate-800">
          Trier par
        </label>
        <select
          id="store-sort"
          value={filters.sort}
          onChange={(e) =>
            setFilters((f) => ({ ...f, sort: e.target.value as StoreFilters['sort'] }))
          }
          className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
        >
          <option value="newest">Nouveautés</option>
          <option value="price-asc">Prix croissant</option>
          <option value="price-desc">Prix décroissant</option>
        </select>
      </div>

      <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm text-slate-800">
        <input
          type="checkbox"
          checked={filters.inStockOnly}
          onChange={(e) => setFilters((f) => ({ ...f, inStockOnly: e.target.checked }))}
          className="h-4 w-4 accent-blue-700"
        />
        <span>En stock uniquement</span>
      </label>
    </MotionBlock>
  );

  const handleCheckout = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const created = onPlaceOrder({
      name: String(fd.get('name') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
      address: String(fd.get('address') || '').trim(),
      postalCode: String(fd.get('postalCode') || '').trim(),
      city: String(fd.get('city') || '').trim(),
      notes: String(fd.get('notes') || '').trim(),
    });
    if (created) {
      e.currentTarget.reset();
    }
  };

  return (
    <div className="@container flex min-h-[600px] flex-col bg-white text-slate-900">
      {/* Generated Site Header */}
      <header className="relative z-30 flex flex-wrap items-center justify-between gap-4 border-b border-slate-900/10 bg-white/95 px-6 py-4 backdrop-blur">
        <button
          type="button"
          onClick={() => navigate('accueil')}
          className="flex items-center gap-3 text-left font-bold tracking-tight cursor-pointer"
          style={{ color: secondary, fontFamily: 'var(--font-display)' }}
        >
          {logoSrc(site.logo) && (
            <img
              src={logoSrc(site.logo)}
              alt={site.logo.alt || plan.businessName}
              className="h-9 w-auto max-w-[120px] object-contain"
            />
          )}
          <span className="text-lg whitespace-nowrap">{plan.businessName}</span>
        </button>

        <nav
          className="flex flex-wrap items-center gap-x-5 gap-y-1"
          aria-label="Navigation du site généré"
        >
          {navItems.map((item) => {
            const active = route.page === item.key || (item.key === 'boutique' && isShopRoute);

            if (item.key === 'boutique' && isEcommerce) {
              return (
                <div
                  key={item.key}
                  ref={shopMenuRef}
                  className="relative"
                  onMouseEnter={() => setShopMenuOpen(true)}
                  onMouseLeave={() => {
                    setShopMenuOpen(false);
                    setActiveParentMenuId(null);
                  }}
                >
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => navigate('boutique')}
                      className="border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                      style={{
                        borderColor: active ? primary : 'transparent',
                        color: active ? primary : '#475569',
                      }}
                    >
                      {item.label}
                    </button>
                    <button
                      type="button"
                      aria-expanded={shopMenuOpen}
                      aria-haspopup="menu"
                      aria-label="Afficher les catégories de la boutique"
                      onClick={() => {
                        setShopMenuOpen((prev) => !prev);
                        setActiveParentMenuId(null);
                      }}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                    >
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-150 ${
                          shopMenuOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {/* Level 1 Parent Category Sub-Menu */}
                  <AnimatePresence>
                    {shopMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.98 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        role="menu"
                        aria-label="Catégories de la boutique"
                        className="absolute left-0 top-full z-40 pt-2"
                      >
                        <div className="w-60 rounded-xl border border-slate-900/12 bg-white p-1.5 shadow-xl">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => navigate('boutique')}
                            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 cursor-pointer"
                          >
                            <span>Toute la boutique</span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {getActiveProducts(site).length}
                            </span>
                          </button>

                          <div className="my-1 border-t border-slate-100" />

                          {menuParentCategories.length === 0 ? (
                            <p className="px-3 py-2.5 text-xs leading-relaxed text-slate-500">
                              Aucune catégorie publiée. Ajoutez des catégories visibles avec des
                              produits actifs à l’étape 7.
                            </p>
                          ) : (
                            <div className="space-y-0.5">
                              {menuParentCategories.map((cat) => {
                                const childSubs = getVisibleSubcategories(site, cat.id);
                                const hasChildren = childSubs.length > 0;
                                const isCatActive = route.categoryId === cat.id;
                                const isSubOpen = activeParentMenuId === cat.id;
                                const catCount = getProductsForCategoryView(site, cat.id).length;

                                return (
                                  <div
                                    key={cat.id}
                                    className="relative"
                                    onMouseEnter={() =>
                                      setActiveParentMenuId(hasChildren ? cat.id : null)
                                    }
                                  >
                                    <div
                                      className={`flex items-center justify-between gap-1 rounded-lg transition-colors ${
                                        isSubOpen || isCatActive
                                          ? 'bg-slate-100/90'
                                          : 'hover:bg-slate-50'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => openCategory(cat.id)}
                                        className="flex flex-1 items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium cursor-pointer"
                                        style={{ color: isCatActive ? primary : '#0f172a' }}
                                      >
                                        <span className="truncate">{cat.name}</span>
                                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                                          {catCount}
                                        </span>
                                      </button>

                                      {hasChildren && (
                                        <button
                                          type="button"
                                          aria-expanded={isSubOpen}
                                          aria-label={`Sous-catégories de ${cat.name}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setActiveParentMenuId((curr) =>
                                              curr === cat.id ? null : cat.id,
                                            );
                                          }}
                                          className="mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-white hover:text-slate-900 cursor-pointer"
                                        >
                                          <ChevronRight
                                            className={`h-3.5 w-3.5 transition-transform duration-150 ${
                                              isSubOpen ? 'rotate-90 @xl:rotate-0' : ''
                                            }`}
                                            aria-hidden="true"
                                          />
                                        </button>
                                      )}
                                    </div>

                                    {/* Level 2 Child Subcategories Sub-Sub-Menu */}
                                    <AnimatePresence>
                                      {hasChildren && isSubOpen && (
                                        <motion.div
                                          initial={{ opacity: 0, x: -6 }}
                                          animate={{ opacity: 1, x: 0 }}
                                          exit={{ opacity: 0, x: -4 }}
                                          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                                          role="menu"
                                          aria-label={`Sous-catégories de ${cat.name}`}
                                          className="mt-1 ml-3 border-l border-slate-200 pl-2 @xl:absolute @xl:left-full @xl:top-0 @xl:z-50 @xl:mt-0 @xl:ml-0 @xl:border-l-0 @xl:pl-1.5"
                                        >
                                          <div className="space-y-0.5 py-0.5 @xl:w-56 @xl:rounded-xl @xl:border @xl:border-slate-900/12 @xl:bg-white @xl:p-1.5 @xl:shadow-xl">
                                            <div className="hidden px-3 py-1.5 text-[11px] font-semibold text-slate-400 @xl:block">
                                              {cat.name}
                                            </div>
                                            {childSubs.map((sub) => {
                                              const isSubActive = route.subcategoryId === sub.id;
                                              const subCount = getProductsForSubcategoryView(
                                                site,
                                                sub.id,
                                              ).length;
                                              return (
                                                <button
                                                  key={sub.id}
                                                  type="button"
                                                  role="menuitem"
                                                  onClick={() => openSubcategory(cat.id, sub.id)}
                                                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                                                    isSubActive
                                                      ? 'bg-slate-100 font-semibold'
                                                      : 'hover:bg-slate-50'
                                                  }`}
                                                  style={{
                                                    color: isSubActive ? primary : '#334155',
                                                  }}
                                                >
                                                  <span className="truncate">{sub.name}</span>
                                                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                                                    {subCount}
                                                  </span>
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </motion.div>
                                      )}
                                    </AnimatePresence>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            }

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className="border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                style={{
                  borderColor: active ? primary : 'transparent',
                  color: active ? primary : '#475569',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {isEcommerce && (
          <button
            type="button"
            onClick={() => navigate('panier')}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-transform hover:-translate-y-0.5 tabular-nums whitespace-nowrap cursor-pointer"
            style={{ backgroundColor: primary }}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>Panier ({cartCount})</span>
          </button>
        )}
      </header>

      {/* Main Content keyed by route so page navigation runs fresh block animations */}
      <div key={routeKey} className="flex-1">
        {route.page === 'accueil' && (
          <>
            <section className="border-b border-slate-900/10 bg-gradient-to-b from-slate-50 to-white">
              <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-8 px-6 py-12 md:grid-cols-12">
                <MotionBlock variant="hero" className="md:col-span-7">
                  <p className="mb-2 font-mono text-xs text-slate-500">{plan.tagline}</p>
                  <h1
                    className="mb-4 text-3xl font-bold leading-tight md:text-4xl"
                    style={{ color: secondary }}
                  >
                    {plan.pages.accueil.title}
                  </h1>
                  <p className="mb-6 max-w-prose text-base text-slate-600">
                    {plan.pages.accueil.subtitle}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => navigate(isEcommerce ? 'boutique' : 'services')}
                      className="min-h-[44px] rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5 cursor-pointer"
                      style={{ backgroundColor: primary }}
                    >
                      {plan.pages.accueil.ctaLabel || 'Découvrir'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('contact')}
                      className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-slate-50 cursor-pointer"
                      style={{ color: secondary }}
                    >
                      Nous contacter
                    </button>
                  </div>
                </MotionBlock>

                <MotionBlock variant="scale" delay={0.12} className="md:col-span-5">
                  <div className="aspect-[16/10] overflow-hidden rounded-xl border border-slate-900/10 bg-white shadow-sm">
                    {plan.pages.accueil.image ? (
                      <img
                        src={plan.pages.accueil.image}
                        alt={plan.pages.accueil.imageAlt || plan.pages.accueil.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <EditorialSvg
                        title={plan.pages.accueil.imageAlt || plan.businessName}
                        primary={primary}
                        accent={accent}
                        variant="hero"
                      />
                    )}
                  </div>
                </MotionBlock>
              </div>
            </section>

            <section className="mx-auto max-w-5xl px-6 py-10">
              <MotionBlock variant="subtle">
                <h2 className="mb-5 text-2xl font-bold" style={{ color: secondary }}>
                  Nos engagements
                </h2>
              </MotionBlock>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                {plan.pages.accueil.highlights.map((item, idx) => (
                  <MotionBlock
                    key={`${item.title}-${idx}`}
                    variant="card"
                    interactive
                    delay={idx * 0.07}
                    className="rounded-xl border border-slate-900/10 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm"
                  >
                    <div
                      className="mb-3 h-1 w-8 rounded-full"
                      style={{ backgroundColor: accent }}
                    />
                    <h3 className="mb-1.5 text-base font-bold" style={{ color: secondary }}>
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-600">{item.text}</p>
                  </MotionBlock>
                ))}
              </div>
            </section>

            {isEcommerce && getVisibleLevel1Categories(site).length > 0 && (
              <section className="mx-auto max-w-5xl px-6 pb-12">
                <div className="mb-5 flex items-center justify-between gap-4">
                  <h2 className="text-2xl font-bold" style={{ color: secondary }}>
                    Sélection boutique
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate('boutique')}
                    className="text-sm font-semibold underline underline-offset-4 cursor-pointer"
                    style={{ color: primary }}
                  >
                    Voir toute la boutique
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {getActiveProducts(site)
                    .slice(0, 3)
                    .map((p, idx) => renderProductCard(p, idx))}
                </div>
              </section>
            )}
          </>
        )}

        {route.page === 'apropos' && (
          <section className="mx-auto max-w-5xl px-6 py-10">
            <div className="mb-10 grid grid-cols-1 items-center gap-8 md:grid-cols-2">
              <MotionBlock variant="slide-left" className="space-y-4">
                <h1 className="text-3xl font-bold" style={{ color: secondary }}>
                  {plan.pages.apropos.title}
                </h1>
                <p className="whitespace-pre-line text-base leading-relaxed text-slate-600">
                  {plan.pages.apropos.story}
                </p>
              </MotionBlock>

              <MotionBlock variant="slide-right" delay={0.1}>
                <div className="aspect-[16/10] overflow-hidden rounded-xl border border-slate-900/10 bg-white shadow-sm">
                  {plan.pages.apropos.image ? (
                    <img
                      src={plan.pages.apropos.image}
                      alt={plan.pages.apropos.imageAlt || plan.pages.apropos.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <EditorialSvg
                      title={plan.pages.apropos.imageAlt || plan.pages.apropos.title}
                      primary={primary}
                      accent={accent}
                      variant="about"
                    />
                  )}
                </div>
              </MotionBlock>
            </div>

            <h2 className="mb-5 text-2xl font-bold" style={{ color: secondary }}>
              Nos valeurs
            </h2>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              {plan.pages.apropos.values.map((v, idx) => (
                <MotionBlock
                  key={`${v.title}-${idx}`}
                  variant="card"
                  interactive
                  delay={idx * 0.07}
                  className="rounded-xl border border-slate-900/10 bg-white p-5 shadow-xs"
                >
                  <div className="mb-3 h-1 w-8 rounded-full" style={{ backgroundColor: accent }} />
                  <h3 className="mb-1 text-base font-bold" style={{ color: secondary }}>
                    {v.title}
                  </h3>
                  <p className="text-sm text-slate-600">{v.text}</p>
                </MotionBlock>
              ))}
            </div>
          </section>
        )}

        {route.page === 'services' && (
          <section className="mx-auto max-w-5xl px-6 py-10">
            <MotionBlock variant="hero" className="mb-8 space-y-2">
              <h1 className="text-3xl font-bold" style={{ color: secondary }}>
                {plan.pages.services.title}
              </h1>
              <p className="max-w-2xl text-base text-slate-600">{plan.pages.services.intro}</p>
            </MotionBlock>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {plan.pages.services.items.map((item, idx) => (
                <MotionBlock
                  key={`${item.title}-${idx}`}
                  variant="card"
                  interactive
                  delay={idx * 0.07}
                  className="flex flex-col rounded-xl border border-slate-900/10 bg-white p-5 shadow-xs"
                >
                  <div className="mb-3 h-1 w-8 rounded-full" style={{ backgroundColor: accent }} />
                  <h2 className="mb-2 text-lg font-bold" style={{ color: secondary }}>
                    {item.title}
                  </h2>
                  <p className="flex-1 text-sm text-slate-600">{item.description}</p>
                  <div
                    className="mt-4 border-t border-slate-900/10 pt-3 text-sm font-semibold tabular-nums"
                    style={{ color: secondary }}
                  >
                    {item.priceHint || 'Sur devis'}
                  </div>
                </MotionBlock>
              ))}
            </div>

            <MotionBlock variant="subtle" delay={0.2} className="mt-8">
              <button
                type="button"
                onClick={() => navigate('contact')}
                className="min-h-[44px] rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: primary }}
              >
                Demander un renseignement
              </button>
            </MotionBlock>
          </section>
        )}

        {route.page === 'contact' && (
          <section className="mx-auto max-w-5xl px-6 py-10">
            <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-2">
              <MotionBlock variant="slide-left" className="space-y-4">
                <h1 className="text-3xl font-bold" style={{ color: secondary }}>
                  {plan.pages.contact.title}
                </h1>
                <p className="text-base text-slate-600">{plan.pages.contact.intro}</p>
                <div className="space-y-2.5 rounded-xl border border-slate-900/10 bg-slate-50 p-5 text-sm text-slate-700">
                  {plan.pages.contact.address && (
                    <div>
                      <strong className="text-slate-900">Adresse :</strong>{' '}
                      {plan.pages.contact.address}
                    </div>
                  )}
                  {plan.pages.contact.phone && (
                    <div>
                      <strong className="text-slate-900">Téléphone :</strong>{' '}
                      <span className="tabular-nums">{plan.pages.contact.phone}</span>
                    </div>
                  )}
                  {plan.pages.contact.email && (
                    <div>
                      <strong className="text-slate-900">E-mail :</strong>{' '}
                      {plan.pages.contact.email}
                    </div>
                  )}
                  <div>
                    <strong className="text-slate-900">Horaires :</strong>{' '}
                    {plan.pages.contact.hours}
                  </div>
                </div>
              </MotionBlock>

              <MotionBlock variant="slide-right" delay={0.1}>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    e.currentTarget.reset();
                    onToast('Message envoyé (simulation de formulaire de contact).', 'success');
                  }}
                  className="space-y-4 rounded-xl border border-slate-900/10 bg-white p-6 shadow-xs"
                >
                  <h2 className="text-lg font-bold" style={{ color: secondary }}>
                    Envoyer un message
                  </h2>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="gen-c-name" className="text-sm font-semibold">
                      Votre nom
                    </label>
                    <input
                      id="gen-c-name"
                      required
                      className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                      placeholder="Camille Martin"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="gen-c-email" className="text-sm font-semibold">
                      Votre e-mail
                    </label>
                    <input
                      id="gen-c-email"
                      type="email"
                      required
                      className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
                      placeholder="camille@exemple.fr"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="gen-c-msg" className="text-sm font-semibold">
                      Message
                    </label>
                    <textarea
                      id="gen-c-msg"
                      required
                      rows={4}
                      className="rounded-lg border border-slate-300 p-3 text-sm"
                      placeholder="Décrivez votre demande…"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] w-full rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: primary }}
                  >
                    Envoyer la demande
                  </button>
                </form>
              </MotionBlock>
            </div>
          </section>
        )}

        {route.page === 'boutique' &&
          isEcommerce &&
          (() => {
            const visibleCats = getVisibleLevel1Categories(site);
            return (
              <section className="mx-auto max-w-5xl px-6 py-10">
                <MotionBlock variant="hero" className="mb-6 space-y-1">
                  <h1 className="text-3xl font-bold" style={{ color: secondary }}>
                    Boutique
                  </h1>
                  <p className="text-sm text-slate-600">Parcourez nos catégories disponibles.</p>
                </MotionBlock>

                {visibleCats.length === 0 ? (
                  <MotionBlock className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                    <h2 className="text-lg font-bold text-slate-900">
                      Aucune catégorie publiée pour le moment
                    </h2>
                    <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
                      Ajoutez des catégories visibles contenant au moins un produit actif dans
                      l’étape 7 « Catalogue ». Les catégories vides ou masquées n’apparaissent pas
                      sur la boutique.
                    </p>
                  </MotionBlock>
                ) : (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleCats.map((cat, idx) => {
                      const count = getProductsForCategoryView(site, cat.id).length;
                      const subCount = getVisibleSubcategories(site, cat.id).length;
                      return (
                        <MotionBlock
                          key={cat.id}
                          variant="card"
                          interactive
                          delay={idx * 0.06}
                          className="group flex flex-col overflow-hidden rounded-xl border border-slate-900/10 bg-white shadow-xs transition-shadow hover:shadow-md"
                        >
                          <button
                            type="button"
                            onClick={() => openCategory(cat.id)}
                            className="aspect-[4/3] w-full overflow-hidden border-b border-slate-900/10 bg-slate-50 cursor-pointer"
                            aria-label={`Ouvrir la catégorie ${cat.name}`}
                          >
                            {cat.image ? (
                              <img
                                src={cat.image}
                                alt={cat.imageAlt || cat.name}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="h-full w-full transition-transform duration-300 group-hover:scale-105">
                                <EditorialSvg
                                  title={cat.name}
                                  primary={primary}
                                  accent={accent}
                                  variant="product"
                                />
                              </div>
                            )}
                          </button>
                          <div className="flex flex-1 flex-col gap-2 p-4">
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                              <span>
                                {count} produit{count > 1 ? 's' : ''}
                              </span>
                              {subCount > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {subCount} sous-catégorie{subCount > 1 ? 's' : ''}
                                  </span>
                                </>
                              )}
                            </div>
                            <h2 className="text-lg font-bold" style={{ color: secondary }}>
                              {cat.name}
                            </h2>
                            {cat.description && (
                              <p className="text-sm text-slate-600">{cat.description}</p>
                            )}
                            <button
                              type="button"
                              onClick={() => openCategory(cat.id)}
                              className="mt-auto min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
                            >
                              Explorer la catégorie
                            </button>
                          </div>
                        </MotionBlock>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })()}

        {route.page === 'categorie' &&
          isEcommerce &&
          (() => {
            const cat = getVisibleLevel1Categories(site).find((c) => c.id === route.categoryId);
            if (!cat) {
              return (
                <section className="mx-auto max-w-5xl px-6 py-10">
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                    <h2 className="text-lg font-bold">Catégorie indisponible</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Cette catégorie est masquée, vide ou n’existe plus.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('boutique')}
                      className="mt-4 min-h-[42px] rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: primary }}
                    >
                      Retour à la boutique
                    </button>
                  </div>
                </section>
              );
            }

            const visibleSubs = getVisibleSubcategories(site, cat.id);
            const filtered = applyStoreFiltersAndSort(
              getProductsForCategoryView(site, cat.id),
              filters,
            );

            return (
              <section className="mx-auto max-w-5xl px-6 py-10">
                <nav
                  className="mb-4 flex items-center gap-2 text-xs text-slate-500"
                  aria-label="Fil d'Ariane"
                >
                  <button
                    type="button"
                    onClick={() => navigate('boutique')}
                    className="underline cursor-pointer"
                    style={{ color: primary }}
                  >
                    Boutique
                  </button>
                  <span aria-hidden="true">/</span>
                  <span>{cat.name}</span>
                </nav>

                <MotionBlock variant="hero" className="mb-6 space-y-1">
                  <h1 className="text-3xl font-bold" style={{ color: secondary }}>
                    {cat.name}
                  </h1>
                  {cat.description && <p className="text-base text-slate-600">{cat.description}</p>}
                </MotionBlock>

                {visibleSubs.length > 0 && (
                  <div className="mb-8 space-y-3">
                    <h2 className="text-lg font-bold" style={{ color: secondary }}>
                      Sous-catégories
                    </h2>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {visibleSubs.map((sub, idx) => {
                        const subCount = getProductsForSubcategoryView(site, sub.id).length;
                        return (
                          <MotionBlock
                            key={sub.id}
                            delay={idx * 0.05}
                            className="flex flex-col gap-2 rounded-xl border border-slate-900/10 bg-white p-4 shadow-xs"
                          >
                            <div className="text-xs text-slate-500 tabular-nums">
                              {subCount} produit{subCount > 1 ? 's' : ''}
                            </div>
                            <h3 className="text-base font-bold" style={{ color: secondary }}>
                              {sub.name}
                            </h3>
                            {sub.description && (
                              <p className="text-sm text-slate-600">{sub.description}</p>
                            )}
                            <button
                              type="button"
                              onClick={() => openSubcategory(cat.id, sub.id)}
                              className="mt-auto min-h-[36px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                            >
                              Voir la sous-catégorie
                            </button>
                          </MotionBlock>
                        );
                      })}
                    </div>
                  </div>
                )}

                <h2 className="mb-3 text-lg font-bold tabular-nums" style={{ color: secondary }}>
                  Produits ({filtered.length})
                </h2>
                {renderFilterBar()}

                {filtered.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                    <h3 className="text-base font-bold">
                      Aucun produit ne correspond à vos filtres
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Essayez un autre mot-clé ou réinitialisez les filtres.
                    </p>
                    <button
                      type="button"
                      onClick={() => setFilters({ search: '', sort: 'newest', inStockOnly: false })}
                      className="mt-4 min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold cursor-pointer"
                    >
                      Réinitialiser les filtres
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {filtered.map((p, idx) => renderProductCard(p, idx))}
                  </div>
                )}
              </section>
            );
          })()}

        {route.page === 'sous-categorie' &&
          isEcommerce &&
          (() => {
            const sub = site.categories.find((c) => c.id === route.subcategoryId && c.parentId);
            const parent = sub ? site.categories.find((c) => c.id === sub.parentId) : null;
            const visible =
              sub &&
              parent &&
              parent.visible &&
              sub.visible &&
              getProductsForSubcategoryView(site, sub.id).length > 0;

            if (!visible || !sub || !parent) {
              return (
                <section className="mx-auto max-w-5xl px-6 py-10">
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                    <h2 className="text-lg font-bold">Sous-catégorie indisponible</h2>
                    <button
                      type="button"
                      onClick={() => navigate('boutique')}
                      className="mt-4 min-h-[42px] rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: primary }}
                    >
                      Retour à la boutique
                    </button>
                  </div>
                </section>
              );
            }

            const filtered = applyStoreFiltersAndSort(
              getProductsForSubcategoryView(site, sub.id),
              filters,
            );

            return (
              <section className="mx-auto max-w-5xl px-6 py-10">
                <nav
                  className="mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-500"
                  aria-label="Fil d'Ariane"
                >
                  <button
                    type="button"
                    onClick={() => navigate('boutique')}
                    className="underline cursor-pointer"
                    style={{ color: primary }}
                  >
                    Boutique
                  </button>
                  <span aria-hidden="true">/</span>
                  <button
                    type="button"
                    onClick={() => openCategory(parent.id)}
                    className="underline cursor-pointer"
                    style={{ color: primary }}
                  >
                    {parent.name}
                  </button>
                  <span aria-hidden="true">/</span>
                  <span>{sub.name}</span>
                </nav>

                <MotionBlock
                  variant="hero"
                  className="mb-6 flex flex-wrap items-start justify-between gap-4"
                >
                  <div className="space-y-1">
                    <h1 className="text-3xl font-bold" style={{ color: secondary }}>
                      {sub.name}
                    </h1>
                    {sub.description && (
                      <p className="text-base text-slate-600">{sub.description}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openCategory(parent.id)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retour à {parent.name}</span>
                  </button>
                </MotionBlock>

                {renderFilterBar()}

                {filtered.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                    <h3 className="text-base font-bold">Aucun produit trouvé</h3>
                    <button
                      type="button"
                      onClick={() => setFilters({ search: '', sort: 'newest', inStockOnly: false })}
                      className="mt-4 min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold cursor-pointer"
                    >
                      Réinitialiser les filtres
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {filtered.map((p, idx) => renderProductCard(p, idx))}
                  </div>
                )}
              </section>
            );
          })()}

        {route.page === 'produit' &&
          isEcommerce &&
          (() => {
            const product = getActiveProducts(site).find((p) => p.id === route.productId);
            if (!product) {
              return (
                <section className="mx-auto max-w-5xl px-6 py-10">
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                    <h2 className="text-lg font-bold">Produit introuvable</h2>
                    <button
                      type="button"
                      onClick={() => navigate('boutique')}
                      className="mt-4 min-h-[42px] rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: primary }}
                    >
                      Retour à la boutique
                    </button>
                  </div>
                </section>
              );
            }

            const cat = site.categories.find((c) => c.id === product.categoryId);
            const parentCat = cat?.parentId
              ? site.categories.find((c) => c.id === cat.parentId)
              : null;
            const activeImg =
              product.images?.[route.selectedImageIdx] || product.images?.[0] || null;
            const hasOldPrice =
              product.compareAtPrice !== null &&
              Number(product.compareAtPrice) > Number(product.price);

            return (
              <section className="mx-auto max-w-5xl px-6 py-10">
                <nav
                  className="mb-5 flex flex-wrap items-center gap-2 text-xs text-slate-500"
                  aria-label="Fil d'Ariane"
                >
                  <button
                    type="button"
                    onClick={() => navigate('boutique')}
                    className="underline cursor-pointer"
                    style={{ color: primary }}
                  >
                    Boutique
                  </button>
                  {parentCat && (
                    <>
                      <span aria-hidden="true">/</span>
                      <button
                        type="button"
                        onClick={() => openCategory(parentCat.id)}
                        className="underline cursor-pointer"
                        style={{ color: primary }}
                      >
                        {parentCat.name}
                      </button>
                    </>
                  )}
                  {cat && (
                    <>
                      <span aria-hidden="true">/</span>
                      <button
                        type="button"
                        onClick={() =>
                          parentCat ? openSubcategory(parentCat.id, cat.id) : openCategory(cat.id)
                        }
                        className="underline cursor-pointer"
                        style={{ color: primary }}
                      >
                        {cat.name}
                      </button>
                    </>
                  )}
                  <span aria-hidden="true">/</span>
                  <span>{product.name}</span>
                </nav>

                <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-2">
                  <MotionBlock variant="slide-left">
                    <div className="aspect-[4/3] overflow-hidden rounded-xl border border-slate-900/10 bg-slate-50 shadow-xs">
                      {activeImg?.dataUrl ? (
                        <img
                          src={activeImg.dataUrl}
                          alt={activeImg.alt || product.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <EditorialSvg
                          title={product.name}
                          primary={primary}
                          accent={accent}
                          variant="product"
                        />
                      )}
                    </div>

                    {product.images.length > 1 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {product.images.map((img, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => onRouteChange({ ...route, selectedImageIdx: idx })}
                            className="h-16 w-16 overflow-hidden rounded-lg border-2 cursor-pointer"
                            style={{
                              borderColor: idx === route.selectedImageIdx ? primary : '#e2e8f0',
                            }}
                            aria-label={`Afficher l'image ${idx + 1}`}
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.alt || product.name}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </MotionBlock>

                  <MotionBlock variant="slide-right" delay={0.08} className="space-y-4">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{cat ? cat.name : 'Boutique'}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          product.stock > 0
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-red-700'
                        }
                      >
                        {product.stock > 0
                          ? `En stock (${product.stock} disponible${product.stock > 1 ? 's' : ''})`
                          : 'Rupture de stock'}
                      </span>
                    </div>

                    <h1 className="text-3xl font-bold" style={{ color: secondary }}>
                      {product.name}
                    </h1>

                    <div className="flex items-baseline gap-3 tabular-nums">
                      <span className="text-2xl font-bold" style={{ color: secondary }}>
                        {formatEur(product.price)}
                      </span>
                      {hasOldPrice && (
                        <span className="text-base text-slate-500 line-through">
                          {formatEur(product.compareAtPrice!)}
                        </span>
                      )}
                    </div>

                    <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                      {product.description || 'Aucune description complémentaire.'}
                    </p>

                    <div className="flex flex-wrap items-end gap-3 pt-2">
                      <div className="flex w-24 flex-col gap-1">
                        <label htmlFor="pdp-qty" className="text-xs font-semibold">
                          Quantité
                        </label>
                        <input
                          id="pdp-qty"
                          type="number"
                          min={1}
                          max={Math.max(1, product.stock)}
                          value={pdpQty}
                          disabled={product.stock <= 0}
                          onChange={(e) =>
                            setPdpQty(Math.max(1, parseInt(e.target.value, 10) || 1))
                          }
                          className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={product.stock <= 0}
                        onClick={() => onAddToCart(product.id, pdpQty)}
                        className="min-h-[44px] flex-1 rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-transform hover:-translate-y-0.5 disabled:opacity-50 cursor-pointer"
                        style={{ backgroundColor: primary }}
                      >
                        {product.stock > 0 ? 'Ajouter au panier' : 'Indisponible'}
                      </button>
                    </div>

                    <p className="text-xs text-slate-500">
                      Paiement en ligne : Bientôt disponible. Commande enregistrée sans règlement en
                      version 1.
                    </p>
                  </MotionBlock>
                </div>
              </section>
            );
          })()}

        {route.page === 'panier' &&
          isEcommerce &&
          (() => {
            const productsById = new Map(site.products.map((p) => [p.id, p]));
            const lines = cart
              .map((entry) => {
                const prod = productsById.get(entry.productId);
                if (!prod) return null;
                const unitPrice = Number(prod.price) || 0;
                return {
                  product: prod,
                  quantity: entry.quantity,
                  unitPrice,
                  lineTotal: Math.round(unitPrice * entry.quantity * 100) / 100,
                };
              })
              .filter((x): x is NonNullable<typeof x> => Boolean(x));

            const grandTotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);

            return (
              <section className="mx-auto max-w-5xl px-6 py-10">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                  <h1 className="text-3xl font-bold" style={{ color: secondary }}>
                    Votre panier
                  </h1>
                  <button
                    type="button"
                    onClick={() => navigate('boutique')}
                    className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Continuer les achats
                  </button>
                </div>

                {lastOrderConfirmation && lastOrderConfirmation.siteId === site.id && (
                  <MotionBlock className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
                    <p className="font-bold">
                      Commande enregistrée — statut : {lastOrderConfirmation.status}
                    </p>
                    <p className="mt-1">
                      Référence <span className="font-mono">{lastOrderConfirmation.id}</span> ·
                      Total :{' '}
                      <strong className="tabular-nums">
                        {formatEur(lastOrderConfirmation.total)}
                      </strong>
                      . Merci {lastOrderConfirmation.customer.name}, votre commande a bien été
                      transmise sans paiement en ligne.
                    </p>
                  </MotionBlock>
                )}

                {lines.length === 0 ? (
                  <MotionBlock className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
                    <h2 className="text-lg font-bold">Votre panier est vide</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Ajoutez des articles depuis la boutique pour préparer votre commande.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('boutique')}
                      className="mt-4 min-h-[42px] rounded-lg px-5 py-2 text-sm font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: primary }}
                    >
                      Parcourir la boutique
                    </button>
                  </MotionBlock>
                ) : (
                  <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
                    <MotionBlock className="lg:col-span-7 space-y-3">
                      <div className="overflow-x-auto rounded-xl border border-slate-900/10 bg-white">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                            <tr>
                              <th className="px-4 py-3 font-semibold">Produit</th>
                              <th className="px-4 py-3 text-right font-semibold">Prix</th>
                              <th className="px-4 py-3 font-semibold">Quantité</th>
                              <th className="px-4 py-3 text-right font-semibold">Sous-total</th>
                              <th className="px-4 py-3"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {lines.map((line) => (
                              <tr key={line.product.id}>
                                <td className="px-4 py-3 font-semibold">{line.product.name}</td>
                                <td className="px-4 py-3 text-right tabular-nums">
                                  {formatEur(line.unitPrice)}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
                                    <button
                                      type="button"
                                      aria-label="Diminuer la quantité"
                                      onClick={() => onUpdateCartQty(line.product.id, -1)}
                                      className="h-8 w-8 font-bold hover:bg-slate-50 cursor-pointer"
                                    >
                                      −
                                    </button>
                                    <span className="min-w-[28px] text-center text-xs font-semibold tabular-nums">
                                      {line.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label="Augmenter la quantité"
                                      onClick={() => onUpdateCartQty(line.product.id, 1)}
                                      className="h-8 w-8 font-bold hover:bg-slate-50 cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-right font-semibold tabular-nums">
                                  {formatEur(line.lineTotal)}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => onRemoveFromCart(line.product.id)}
                                    className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                                  >
                                    Retirer
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot className="border-t border-slate-200 bg-slate-50 font-bold">
                            <tr>
                              <td colSpan={3} className="px-4 py-3">
                                Total TTC
                              </td>
                              <td className="px-4 py-3 text-right text-base tabular-nums">
                                {formatEur(grandTotal)}
                              </td>
                              <td></td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                      <p className="text-xs text-slate-500">
                        Le panier est conservé automatiquement dans votre navigateur (localStorage).
                      </p>
                    </MotionBlock>

                    <MotionBlock delay={0.08} className="lg:col-span-5">
                      <form
                        onSubmit={handleCheckout}
                        className="space-y-3.5 rounded-xl border border-slate-900/10 bg-white p-5 shadow-xs"
                      >
                        <h2 className="text-lg font-bold" style={{ color: secondary }}>
                          Finaliser la commande
                        </h2>
                        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950">
                          <strong>Paiement en ligne : Bientôt disponible.</strong> Commande
                          enregistrée sans paiement (statut « nouvelle »).
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="ord-name" className="text-xs font-semibold">
                            Nom complet *
                          </label>
                          <input
                            id="ord-name"
                            name="name"
                            required
                            className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                            placeholder="Claire Bernard"
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="ord-email" className="text-xs font-semibold">
                              E-mail *
                            </label>
                            <input
                              id="ord-email"
                              name="email"
                              type="email"
                              required
                              className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                              placeholder="claire@exemple.fr"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="ord-phone" className="text-xs font-semibold">
                              Téléphone *
                            </label>
                            <input
                              id="ord-phone"
                              name="phone"
                              type="tel"
                              required
                              className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                              placeholder="06 12 34 56 78"
                            />
                          </div>
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="ord-address" className="text-xs font-semibold">
                            Adresse *
                          </label>
                          <input
                            id="ord-address"
                            name="address"
                            required
                            className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                            placeholder="22 avenue Victor Hugo"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="ord-postal" className="text-xs font-semibold">
                              Code postal *
                            </label>
                            <input
                              id="ord-postal"
                              name="postalCode"
                              required
                              className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm tabular-nums"
                              placeholder="75016"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="ord-city" className="text-xs font-semibold">
                              Ville *
                            </label>
                            <input
                              id="ord-city"
                              name="city"
                              required
                              className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                              placeholder="Paris"
                            />
                          </div>
                        </div>
                        <div className="flex flex-col gap-1">
                          <label htmlFor="ord-notes" className="text-xs font-semibold">
                            Précisions (optionnel)
                          </label>
                          <textarea
                            id="ord-notes"
                            name="notes"
                            rows={2}
                            className="rounded-lg border border-slate-300 p-2.5 text-sm"
                            placeholder="Créneau de retrait, digicode…"
                          />
                        </div>
                        <button
                          type="submit"
                          className="min-h-[44px] w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
                          style={{ backgroundColor: primary }}
                        >
                          Valider la commande ({formatEur(grandTotal)})
                        </button>
                      </form>
                    </MotionBlock>
                  </div>
                )}
              </section>
            );
          })()}
      </div>

      {/* Generated Site Footer */}
      <footer className="border-t border-slate-900/10 bg-slate-50 px-6 py-5 text-xs text-slate-600">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <div>
            <strong className="text-slate-900">{plan.businessName}</strong>
            <span aria-hidden="true"> · </span>
            <span>{plan.tagline}</span>
          </div>
          <span className="font-mono">{site.domain?.fullDomain || 'mon-entreprise.fr'}</span>
        </div>
      </footer>
    </div>
  );
}
