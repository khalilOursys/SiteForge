import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Loader2, X } from 'lucide-react';
import type {
  CartItem,
  GeneratedRoute,
  OrderConfirmation,
  ShopOrder,
  SiteProject,
} from '../types/builder';
import { ApiError, apiErrorMessage, placeOrder, sendContactMessage } from '../lib/api';
import { loadPublicSite } from '../lib/sites';
import { generateId, loadCarts, saveCarts } from '../lib/storage';
import {
  cartWithAdded,
  cartWithout,
  cartWithQuantityChange,
  createDefaultRoute,
  getActiveProducts,
  isDeliveryComplete,
} from '../lib/storefront';
import { GeneratedSiteView } from '../components/GeneratedSiteView';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; site: SiteProject }
  | { kind: 'not-found' }
  | { kind: 'error'; message: string };

interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error';
}

/** Routes that show the one vitrine page; it scrolls to its sections itself. */
const VITRINE_PAGES: GeneratedRoute['page'][] = ['accueil', 'apropos', 'services', 'contact'];

/** The page's title and description, from the published plan. */
function applyDocumentMeta(site: SiteProject): void {
  const plan = site.plan;
  if (!plan) return;
  document.title = plan.tagline ? `${plan.businessName} — ${plan.tagline}` : plan.businessName;
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute('content', plan.tagline || plan.businessName);
}

/** Loads the site of this host: ready, not found (404: never or no longer published), or error. */
async function fetchLoadState(): Promise<LoadState> {
  try {
    const site = await loadPublicSite();
    applyDocumentMeta(site);
    return { kind: 'ready', site };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      document.title = 'Site introuvable';
      return { kind: 'not-found' };
    }
    return { kind: 'error', message: apiErrorMessage(error, 'Le site n’a pas pu être chargé.') };
  }
}

function StatusScreen({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f8fa] p-6 text-center">
      <div className="max-w-md space-y-3">
        <h1 className="text-2xl font-bold text-slate-950">{title}</h1>
        <p className="text-sm text-slate-600">{message}</p>
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="min-h-11 rounded-lg bg-slate-950 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            {action.label}
          </button>
        )}
      </div>
    </main>
  );
}

/**
 * A published site as its visitors see it (step 13, decision `public-render`), served on
 * `<sub>.<base>` by the backend (Vite in dev) once it has checked the site is published. It loads
 * the snapshot from `GET /api/public/site` and renders it with the builder's `GeneratedSiteView`:
 * the vitrine sections, and for a Pack 2 shop its live catalogue, the cart (in this browser,
 * decision `cart-storage`) and the orders. Contact messages and orders go to the public routes
 * by site id.
 */
export function PublicSiteApp() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [route, setRoute] = useState<GeneratedRoute>(() => createDefaultRoute());
  const [carts, setCarts] = useState<Record<string, CartItem[]>>(() => loadCarts());
  const [lastOrderConfirmation, setLastOrderConfirmation] = useState<OrderConfirmation | null>(
    null,
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    void fetchLoadState().then(setState);
  }, []);

  /**
   * Reloads the site after an order (new stock levels). A failure keeps the page on screen; a
   * 404 shows « Site introuvable » (unpublished meanwhile).
   */
  const refresh = () => {
    void fetchLoadState().then((next) => {
      if (next.kind !== 'error') setState(next);
    });
  };

  const handleRouteChange = useCallback((next: GeneratedRoute) => {
    setRoute(next);
    if (!VITRINE_PAGES.includes(next.page)) window.scrollTo({ top: 0 });
  }, []);

  if (state.kind === 'loading') {
    return (
      <main className="grid min-h-screen place-items-center bg-white" aria-busy="true">
        <p role="status" className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Chargement du site…
        </p>
      </main>
    );
  }
  if (state.kind === 'not-found') {
    return (
      <StatusScreen
        title="Site introuvable"
        message="Aucun site n’est publié à cette adresse. Vérifiez l’adresse saisie."
      />
    );
  }
  if (state.kind === 'error') {
    return (
      <StatusScreen
        title="Site momentanément indisponible"
        message={state.message}
        action={{
          label: 'Réessayer',
          onClick: () => {
            setState({ kind: 'loading' });
            void fetchLoadState().then(setState);
          },
        }}
      />
    );
  }

  const site = state.site;
  const cart = carts[site.id] ?? [];

  /** The visitor's cart for this site, kept in this browser. False when it refuses to store it. */
  const saveCart = (next: CartItem[]) => {
    const nextCarts = { ...carts, [site.id]: next };
    if (!saveCarts(nextCarts).ok) {
      showToast('Impossible de mettre à jour le panier dans ce navigateur.', 'error');
      return false;
    }
    setCarts(nextCarts);
    return true;
  };

  const onAddToCart = (productId: string, qty: number) => {
    const product = getActiveProducts(site).find((p) => p.id === productId);
    if (!product || product.stock <= 0) {
      showToast('Ce produit est en rupture de stock.', 'error');
      return;
    }
    if (saveCart(cartWithAdded(cart, product, qty))) {
      showToast(`« ${product.name} » ajouté au panier.`, 'success');
    }
  };

  const onUpdateCartQty = (productId: string, delta: number) => {
    const product = site.products.find((p) => p.id === productId);
    saveCart(cartWithQuantityChange(cart, productId, delta, product ? product.stock : 99));
  };

  const onRemoveFromCart = (productId: string) => {
    if (saveCart(cartWithout(cart, productId))) showToast('Article retiré du panier.', 'success');
  };

  /** The API recomputes the prices and checks the stock; the cart empties only on success. */
  const onPlaceOrder = async (customer: ShopOrder['customer']): Promise<ShopOrder | null> => {
    if (!isDeliveryComplete(customer)) {
      showToast('Veuillez remplir tous les champs obligatoires de livraison.', 'error');
      return null;
    }
    if (cart.length === 0) {
      showToast('Votre panier est vide.', 'error');
      return null;
    }
    let order: ShopOrder;
    try {
      order = await placeOrder(site.id, { customer, items: cart });
    } catch (error) {
      showToast(apiErrorMessage(error, 'La commande n’a pas pu être enregistrée.'), 'error');
      return null;
    }
    saveCart([]);
    setLastOrderConfirmation({ ...order, siteId: site.id });
    showToast(`Commande ${order.reference} enregistrée (statut : nouvelle).`, 'success');
    refresh();
    return order;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-white">
        <GeneratedSiteView
          site={site}
          route={route}
          onRouteChange={handleRouteChange}
          cart={cart}
          onAddToCart={onAddToCart}
          onUpdateCartQty={onUpdateCartQty}
          onRemoveFromCart={onRemoveFromCart}
          onPlaceOrder={onPlaceOrder}
          onToast={showToast}
          lastOrderConfirmation={lastOrderConfirmation}
          onSendContact={async (message) => {
            await sendContactMessage(site.id, message);
          }}
          standalone
        />
      </div>

      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.2 }}
              className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
                t.tone === 'error'
                  ? 'border-red-200 bg-red-50 text-red-950'
                  : 'border-slate-900/10 bg-slate-950 text-white'
              }`}
            >
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                aria-label="Fermer la notification"
                className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
