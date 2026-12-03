import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ChevronDown, ChevronRight, ShoppingBag } from 'lucide-react';
import {
  findSection,
  sectionVariant,
  type ContactMessageInput,
  type SectionType,
} from '@siteforge/shared';
import type {
  CartItem,
  OrderConfirmation,
  GeneratedRoute,
  SiteProject,
  StoreFilters,
  ShopOrder,
  ShopProduct,
} from '../types/builder';
import { formatEur, logoSrc } from '../lib/storage';
import { renderablePalette } from '../lib/palette';
import {
  applyStoreFiltersAndSort,
  createDefaultRoute,
  getActiveProducts,
  getProductsForCategoryView,
  getProductsForSubcategoryView,
  getVisibleLevel1Categories,
  getVisibleSubcategories,
  ORDER_STATUS_LABELS,
} from '../lib/storefront';
import { MotionBlock } from './MotionBlock';
import { SiteIllustration } from './sections/SiteIllustration';
import { darkerSurface, loadThemeFonts, siteThemeStyle, themeTokens } from './sections/themes';
import { FooterSection } from './sections/FooterSection';
import { PageRenderer, sectionAnchorId } from './sections/PageRenderer';
import type { SectionNavTarget } from './sections/types';

interface GeneratedSiteViewProps {
  site: SiteProject;
  route: GeneratedRoute;
  onRouteChange: (next: GeneratedRoute) => void;
  cart: CartItem[];
  onAddToCart: (productId: string, qty: number) => void;
  onUpdateCartQty: (productId: string, delta: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onPlaceOrder: (customer: ShopOrder['customer']) => Promise<ShopOrder | null>;
  /** Unused since the contact form reports inline (step 06); kept for the callers. */
  onToast?: (message: string, tone?: 'success' | 'error') => void;
  lastOrderConfirmation: OrderConfirmation | null;
  /**
   * Sends the vitrine's contact form (published viewer). Left out (Step 6 preview), the form is a
   * preview that sends nothing.
   */
  onSendContact?: (message: ContactMessageInput) => Promise<void>;
  /**
   * The page is the published site itself (public bundle): the content is the page's `<main>`,
   * with a skip link. Left out (Step 6 preview, already inside the builder's `<main>`), it's a div.
   */
  standalone?: boolean;
}

/**
 * Old route keys of the fixed four-page plan. They all show the single vitrine page now
 * (decision `page-structure`); the non-home ones scroll to their section.
 */
const VITRINE_ROUTES: Partial<Record<GeneratedRoute['page'], SectionType>> = {
  accueil: 'hero',
  apropos: 'about',
  services: 'services',
  contact: 'contact',
};

const SECTION_NAV_LABELS: Partial<Record<SectionType, string>> = {
  hero: 'Accueil',
  about: 'À propos',
  services: 'Services',
  contact: 'Contact',
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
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
  lastOrderConfirmation,
  onSendContact,
  standalone = false,
}: GeneratedSiteViewProps) {
  const [filters, setFilters] = useState<StoreFilters>({
    search: '',
    sort: 'newest',
    inStockOnly: false,
  });
  const [pdpQty, setPdpQty] = useState(1);
  const [placingOrder, setPlacingOrder] = useState(false);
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

  const anchorPrefix = `sf-section${useId().replace(/:/g, '')}`;
  const shopMenuId = `${anchorPrefix}-shop-menu`;
  const [activeSection, setActiveSection] = useState<SectionType>('hero');
  /** Section to scroll to once the vitrine page is shown (clicked from a shop route). */
  const pendingSectionRef = useRef<SectionType | null>(null);
  const isVitrineRoute = route.page in VITRINE_ROUTES;

  const scrollToSection = (type: SectionType) => {
    const section = site.plan ? findSection(site.plan, type) : undefined;
    if (!section) return;
    document
      .getElementById(sectionAnchorId(anchorPrefix, section))
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  };

  // After moving to the vitrine page (or opening it on an old route key such as 'contact'),
  // scroll to the requested section.
  useEffect(() => {
    if (!isVitrineRoute) return;
    const target = pendingSectionRef.current ?? VITRINE_ROUTES[route.page];
    pendingSectionRef.current = null;
    if (target && target !== 'hero') scrollToSection(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the route changes
  }, [route.page]);

  // Step 35: the site theme (the client's choice, else the sector's own) and its fonts.
  const theme = site.plan?.theme ?? site.plan?.sector ?? 'general';
  useEffect(() => {
    void loadThemeFonts(theme);
  }, [theme]);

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

  const tokens = themeTokens(theme);
  // T025: the colors are darkened, if needed, to keep text readable (at least 4.5:1) on the
  // theme's surfaces (step 35: against the darker of the two).
  const { primary, secondary, accent } = renderablePalette(
    plan.palette,
    undefined,
    darkerSurface(tokens),
  );
  const centeredHeader = tokens.header === 'centered';
  const isEcommerce = site.pack === 'ecommerce';
  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  // The whole vitrine is one page: one key, so moving between its sections doesn't replay it.
  const routeKey = isVitrineRoute
    ? 'vitrine'
    : `${route.page}-${route.categoryId || ''}-${route.subcategoryId || ''}-${route.productId || ''}`;
  const vitrinePage = plan.pages[0];
  const footer = findSection(plan, 'footer');
  const domain = site.domain?.fullDomain || 'mon-entreprise.fr';
  const menuParentCategories = isEcommerce ? getVisibleLevel1Categories(site) : [];

  // One entry per section of the page (in plan order), « Boutique » second on a Pack 2 site.
  const sectionNavItems = (vitrinePage?.sections ?? []).flatMap((section) => {
    const label = SECTION_NAV_LABELS[section.type];
    return label ? [{ key: section.type as SectionNavTarget, label }] : [];
  });
  const navItems: { key: SectionNavTarget; label: string }[] = isEcommerce
    ? [
        ...sectionNavItems.slice(0, 1),
        { key: 'boutique', label: 'Boutique' },
        ...sectionNavItems.slice(1),
      ]
    : sectionNavItems;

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

  /** Nav and section buttons: scroll to a section of the vitrine page, or open the shop. */
  const navigateTo = (target: SectionNavTarget) => {
    if (target === 'boutique') {
      navigate('boutique');
      return;
    }
    closeShopMenu();
    setActiveSection(target);
    if (isVitrineRoute) {
      scrollToSection(target);
    } else {
      pendingSectionRef.current = target;
      navigate('accueil');
    }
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

  const renderProductCard = (product: ShopProduct, idx: number) => {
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
          {firstImg?.url ? (
            <img
              src={firstImg.url}
              alt={firstImg.alt || product.name}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="h-full w-full transition-transform duration-300 group-hover:scale-105">
              <SiteIllustration motif={tokens.motif} primary={primary} accent={accent} />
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
            className="mt-2 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 cursor-pointer"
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
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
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
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
        >
          <option value="newest">Nouveautés</option>
          <option value="price-asc">Prix croissant</option>
          <option value="price-desc">Prix décroissant</option>
        </select>
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-800">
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

  const handleCheckout = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (placingOrder) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    setPlacingOrder(true);
    const created = await onPlaceOrder({
      name: String(fd.get('name') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
      address: String(fd.get('address') || '').trim(),
      postalCode: String(fd.get('postalCode') || '').trim(),
      city: String(fd.get('city') || '').trim(),
      notes: String(fd.get('notes') || '').trim(),
    });
    setPlacingOrder(false);
    if (created) form.reset();
  };

  // Landmark of the route content: `main` on the published site, a plain div in the preview.
  const Content = standalone ? 'main' : 'div';
  const contentId = `${anchorPrefix}-contenu`;

  return (
    <div
      className="site-root @container flex min-h-[600px] flex-col"
      data-site-theme={theme}
      style={siteThemeStyle(tokens, { primary, secondary, accent })}
    >
      {standalone && (
        <a
          href={`#${contentId}`}
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:shadow-lg"
          style={{ color: secondary }}
        >
          Aller au contenu
        </a>
      )}
      {/* Generated Site Header */}
      <header
        className={`site-rule relative z-30 flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-6 py-4 ${
          centeredHeader ? 'flex-col justify-center' : 'justify-between'
        }`}
        style={{ backgroundColor: 'var(--site-surface)' }}
      >
        <button
          type="button"
          onClick={() => navigateTo('hero')}
          className={`site-heading flex min-h-11 items-center gap-3 cursor-pointer ${
            centeredHeader ? 'flex-col text-center' : 'text-left'
          }`}
          style={{ color: secondary }}
        >
          {logoSrc(site.logo) && (
            <img
              src={logoSrc(site.logo)}
              alt={site.logo.alt || plan.businessName}
              className="h-9 w-auto max-w-[120px] object-contain"
            />
          )}
          <span className={centeredHeader ? 'text-2xl' : 'text-xl whitespace-nowrap'}>
            {plan.businessName}
          </span>
        </button>

        <nav
          className={`flex flex-wrap items-center gap-x-6 gap-y-1 ${centeredHeader ? 'justify-center' : ''}`}
          aria-label="Navigation du site généré"
        >
          {navItems.map((item) => {
            const active = isShopRoute ? item.key === 'boutique' : item.key === activeSection;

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
                      className="inline-flex min-h-11 items-center border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                      style={{
                        borderColor: active ? primary : 'transparent',
                        color: active ? primary : 'var(--site-ink-muted)',
                      }}
                    >
                      {item.label}
                    </button>
                    <button
                      type="button"
                      aria-expanded={shopMenuOpen}
                      aria-controls={shopMenuId}
                      aria-label="Afficher les catégories de la boutique"
                      onClick={() => {
                        setShopMenuOpen((prev) => !prev);
                        setActiveParentMenuId(null);
                      }}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 @xl:h-6 @xl:w-6 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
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
                        id={shopMenuId}
                        aria-label="Catégories de la boutique"
                        className="absolute left-0 top-full z-40 pt-2"
                      >
                        <div className="w-60 rounded-xl border border-slate-900/12 bg-white p-1.5 shadow-xl">
                          <button
                            type="button"
                            onClick={() => navigate('boutique')}
                            className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 cursor-pointer"
                          >
                            <span>Toute la boutique</span>
                            <span className="font-mono text-xs text-slate-600 tabular-nums">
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
                                        onClick={() => openCategory(cat.id)}
                                        className="flex min-h-11 flex-1 items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium cursor-pointer"
                                        style={{ color: isCatActive ? primary : '#0f172a' }}
                                      >
                                        <span className="truncate">{cat.name}</span>
                                        <span className="font-mono text-xs text-slate-600 tabular-nums">
                                          {catCount}
                                        </span>
                                      </button>

                                      {hasChildren && (
                                        <button
                                          type="button"
                                          aria-expanded={isSubOpen}
                                          aria-controls={`${shopMenuId}-${cat.id}`}
                                          aria-label={`Sous-catégories de ${cat.name}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setActiveParentMenuId((curr) =>
                                              curr === cat.id ? null : cat.id,
                                            );
                                          }}
                                          className="mr-1 inline-flex h-11 w-11 shrink-0 @xl:h-7 @xl:w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-white hover:text-slate-900 cursor-pointer"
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
                                          id={`${shopMenuId}-${cat.id}`}
                                          aria-label={`Sous-catégories de ${cat.name}`}
                                          className="mt-1 ml-3 border-l border-slate-200 pl-2 @xl:absolute @xl:left-full @xl:top-0 @xl:z-50 @xl:mt-0 @xl:ml-0 @xl:border-l-0 @xl:pl-1.5"
                                        >
                                          <div className="space-y-0.5 py-0.5 @xl:w-56 @xl:rounded-xl @xl:border @xl:border-slate-900/12 @xl:bg-white @xl:p-1.5 @xl:shadow-xl">
                                            <div className="hidden px-3 py-1.5 text-xs font-semibold text-slate-500 @xl:block">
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
                                                  onClick={() => openSubcategory(cat.id, sub.id)}
                                                  className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                                                    isSubActive
                                                      ? 'bg-slate-100 font-semibold'
                                                      : 'hover:bg-slate-50'
                                                  }`}
                                                  style={{
                                                    color: isSubActive ? primary : '#334155',
                                                  }}
                                                >
                                                  <span className="truncate">{sub.name}</span>
                                                  <span className="font-mono text-xs text-slate-600 tabular-nums">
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
                onClick={() => navigateTo(item.key)}
                className="inline-flex min-h-11 items-center border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                style={{
                  borderColor: active ? primary : 'transparent',
                  color: active ? primary : 'var(--site-ink-muted)',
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
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-transform hover:-translate-y-0.5 tabular-nums whitespace-nowrap cursor-pointer"
            style={{ backgroundColor: primary }}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span>Panier ({cartCount})</span>
          </button>
        )}
      </header>

      {/* Main Content keyed by route so page navigation runs fresh block animations */}
      <Content key={routeKey} id={contentId} tabIndex={-1} className="flex-1 outline-none">
        {isVitrineRoute && vitrinePage && (
          <PageRenderer
            plan={plan}
            page={vitrinePage}
            palette={{ primary, secondary, accent }}
            tokens={tokens}
            footerLinks={navItems.map((item) => ({ label: item.label, target: item.key }))}
            anchorPrefix={anchorPrefix}
            onNavigate={navigateTo}
            ctaTarget={isEcommerce ? 'boutique' : 'services'}
            domain={domain}
            onSendContact={onSendContact}
            afterSection={(section) =>
              section.type === 'hero' &&
              isEcommerce &&
              getVisibleLevel1Categories(site).length > 0 ? (
                <section className="mx-auto max-w-5xl px-6 pb-12">
                  <div className="mb-5 flex items-center justify-between gap-4">
                    <h2 className="text-2xl font-bold" style={{ color: secondary }}>
                      Sélection boutique
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('boutique')}
                      className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 cursor-pointer"
                      style={{ color: primary }}
                    >
                      Voir toute la boutique
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-5 @2xl:grid-cols-2 @5xl:grid-cols-3">
                    {getActiveProducts(site)
                      .slice(0, 3)
                      .map((p, idx) => renderProductCard(p, idx))}
                  </div>
                </section>
              ) : null
            }
          />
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
                            {cat.imageUrl ? (
                              <img
                                src={cat.imageUrl}
                                alt={cat.imageAlt || cat.name}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="h-full w-full transition-transform duration-300 group-hover:scale-105">
                                <SiteIllustration
                                  motif={tokens.motif}
                                  primary={primary}
                                  accent={accent}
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
                              className="mt-auto min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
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
                      className="mt-4 min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer"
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
                    className="inline-flex min-h-11 items-center underline cursor-pointer"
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
                              className="mt-auto min-h-11 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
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
                      className="mt-4 min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold cursor-pointer"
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
                      className="mt-4 min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer"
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
                    className="inline-flex min-h-11 items-center underline cursor-pointer"
                    style={{ color: primary }}
                  >
                    Boutique
                  </button>
                  <span aria-hidden="true">/</span>
                  <button
                    type="button"
                    onClick={() => openCategory(parent.id)}
                    className="inline-flex min-h-11 items-center underline cursor-pointer"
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
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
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
                      className="mt-4 min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold cursor-pointer"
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
                      className="mt-4 min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer"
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
                    className="inline-flex min-h-11 items-center underline cursor-pointer"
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
                        className="inline-flex min-h-11 items-center underline cursor-pointer"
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
                        className="inline-flex min-h-11 items-center underline cursor-pointer"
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
                      {activeImg?.url ? (
                        <img
                          src={activeImg.url}
                          alt={activeImg.alt || product.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <SiteIllustration motif={tokens.motif} primary={primary} accent={accent} />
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
                            aria-label={`Afficher l’image ${idx + 1}`}
                            aria-pressed={idx === route.selectedImageIdx}
                          >
                            <img
                              src={img.url}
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
                    className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Continuer les achats
                  </button>
                </div>

                {lastOrderConfirmation && lastOrderConfirmation.siteId === site.id && (
                  <MotionBlock className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
                    <p className="font-bold">
                      Commande enregistrée — statut :{' '}
                      {ORDER_STATUS_LABELS[lastOrderConfirmation.status] ??
                        lastOrderConfirmation.status}
                    </p>
                    <p className="mt-1">
                      Référence <span className="font-mono">{lastOrderConfirmation.reference}</span>{' '}
                      · Total :{' '}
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
                      className="mt-4 min-h-11 rounded-lg px-5 py-2 text-sm font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: primary }}
                    >
                      Parcourir la boutique
                    </button>
                  </MotionBlock>
                ) : (
                  <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
                    <MotionBlock className="lg:col-span-7 space-y-3">
                      {/* Narrow screens (375 px): one card per line instead of the 5-column table. */}
                      <div className="rounded-xl border border-slate-900/10 bg-white @2xl:hidden">
                        <ul className="divide-y divide-slate-200">
                          {lines.map((line) => (
                            <li key={line.product.id} className="space-y-2 px-4 py-3 text-sm">
                              <div className="flex items-start justify-between gap-3">
                                <span className="font-semibold">{line.product.name}</span>
                                <span className="shrink-0 font-semibold tabular-nums">
                                  {formatEur(line.lineTotal)}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 tabular-nums">
                                Prix unitaire : {formatEur(line.unitPrice)}
                              </p>
                              <div className="flex items-center justify-between gap-3">
                                <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
                                  <button
                                    type="button"
                                    aria-label={`Diminuer la quantité de ${line.product.name}`}
                                    onClick={() => onUpdateCartQty(line.product.id, -1)}
                                    className="h-11 w-11 font-bold hover:bg-slate-50 cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <span
                                    className="min-w-[32px] text-center text-sm font-semibold tabular-nums"
                                    aria-label={`Quantité : ${line.quantity}`}
                                  >
                                    {line.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Augmenter la quantité de ${line.product.name}`}
                                    onClick={() => onUpdateCartQty(line.product.id, 1)}
                                    className="h-11 w-11 font-bold hover:bg-slate-50 cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onRemoveFromCart(line.product.id)}
                                  aria-label={`Retirer ${line.product.name} du panier`}
                                  className="min-h-11 px-2 text-sm font-medium text-red-700 hover:underline cursor-pointer"
                                >
                                  Retirer
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 font-bold">
                          <span>Total TTC</span>
                          <span className="text-base tabular-nums">{formatEur(grandTotal)}</span>
                        </div>
                      </div>
                      <div className="hidden overflow-x-auto rounded-xl border border-slate-900/10 bg-white @2xl:block">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                            <tr>
                              <th className="px-4 py-3 font-semibold">Produit</th>
                              <th className="px-4 py-3 text-right font-semibold">Prix</th>
                              <th className="px-4 py-3 font-semibold">Quantité</th>
                              <th className="px-4 py-3 text-right font-semibold">Sous-total</th>
                              <th className="px-4 py-3">
                                <span className="sr-only">Retirer</span>
                              </th>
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
                                      aria-label={`Diminuer la quantité de ${line.product.name}`}
                                      onClick={() => onUpdateCartQty(line.product.id, -1)}
                                      className="h-11 w-11 font-bold hover:bg-slate-50 cursor-pointer"
                                    >
                                      −
                                    </button>
                                    <span className="min-w-[28px] text-center text-xs font-semibold tabular-nums">
                                      {line.quantity}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`Augmenter la quantité de ${line.product.name}`}
                                      onClick={() => onUpdateCartQty(line.product.id, 1)}
                                      className="h-11 w-11 font-bold hover:bg-slate-50 cursor-pointer"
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
                                    aria-label={`Retirer ${line.product.name} du panier`}
                                    className="min-h-11 px-2 text-xs font-medium text-red-700 hover:underline cursor-pointer"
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
                            className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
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
                              className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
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
                              className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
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
                            className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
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
                              className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm tabular-nums"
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
                              className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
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
                          disabled={placingOrder}
                          aria-busy={placingOrder}
                          className="min-h-[44px] w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:cursor-wait disabled:opacity-70"
                          style={{ backgroundColor: primary }}
                        >
                          {placingOrder ? 'Envoi de la commande…' : 'Valider la commande'} (
                          {formatEur(grandTotal)})
                        </button>
                      </form>
                    </MotionBlock>
                  </div>
                )}
              </section>
            );
          })()}
      </Content>

      {/* The vitrine page renders its own footer section; the shop routes show it here. */}
      {!isVitrineRoute && footer && (
        <FooterSection
          content={footer.content}
          variant={sectionVariant(footer)}
          palette={{ primary, secondary, accent }}
          tokens={tokens}
          seed={footer.id}
          businessName={plan.businessName}
          domain={domain}
          links={navItems.map((item) => ({ label: item.label, target: item.key }))}
          onNavigate={navigateTo}
          contact={findSection(plan, 'contact')?.content}
        />
      )}
    </div>
  );
}
