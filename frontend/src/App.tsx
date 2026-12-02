import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useScroll, useSpring } from 'motion/react';
import { AlertTriangle, ArrowUpRight, Check, ExternalLink, Layers, LogOut, X } from 'lucide-react';
import type {
  CartItem,
  DomainSimMode,
  GeneratedRoute,
  PackType,
  SiteProject,
  StoreOrder,
} from './types/builder';
import {
  ApiError,
  apiErrorMessage,
  type ApiSitePatch,
  type AuthClient,
  createSite as apiCreateSite,
  deleteLogo as apiDeleteLogo,
  fetchCurrentClient,
  generateSite as apiGenerateSite,
  type GenerationSimulation,
  login as apiLogin,
  logout as apiLogout,
  PASSWORD_MIN_LENGTH,
  register as apiRegister,
  sendContactMessage as apiSendContactMessage,
  toApiPack,
  updateSite as apiUpdateSite,
  uploadLogo as apiUploadLogo,
} from './lib/api';
import { businessInfoPatch } from './lib/businessInfo';
import {
  createEmptySite,
  exportUserDataGdpr,
  generateId,
  loadAllSites,
  loadCarts,
  measureStorageUsage,
  saveAllSites,
  saveCarts,
} from './lib/storage';
import { createDefaultRoute } from './lib/storefront';
import {
  Step1Account,
  Step2Pack,
  Step3Domain,
  Step4Brand,
  Step5Generate,
  Step8Publish,
} from './components/WizardSteps';
import { Step6PreviewEditor } from './components/Step6PreviewEditor';
import { Step7Catalogue } from './components/Step7Catalogue';
import { LegalPage, SitesDashboard } from './components/SitesAndLegal';
import { GeneratedSiteView } from './components/GeneratedSiteView';
import { LandingHomePage } from './components/LandingHomePage';

type AppView = 'home' | 'wizard' | 'sites' | 'mentions' | 'cgu' | 'confidentialite';

/** The French message of an API error, or `fallback` for anything else. */
interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error';
}

interface ConfirmModalState {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
}

const WIZARD_STEPS = [
  { step: 1, label: 'Compte' },
  { step: 2, label: 'Pack' },
  { step: 3, label: 'Domaine' },
  { step: 4, label: 'Logo & Activité' },
  { step: 5, label: 'Génération IA' },
  { step: 6, label: 'Aperçu direct' },
  { step: 7, label: 'Catalogue' },
  { step: 8, label: 'Publication' },
] as const;

export default function App() {
  const { scrollYProgress } = useScroll();
  const scrollScaleX = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 32,
    restDelta: 0.001,
  });

  // The session is a server-side cookie (step 04): the client comes from GET /api/auth/me.
  // Sites stay in localStorage, keyed by the API client id, until step 12.
  const [currentUser, setCurrentUser] = useState<AuthClient | null>(null);
  const [authStatus, setAuthStatus] = useState<'loading' | 'ready'>('loading');
  const [sites, setSites] = useState<SiteProject[]>(() => loadAllSites());
  const [carts, setCarts] = useState<Record<string, CartItem[]>>(() => loadCarts());

  const [view, setView] = useState<AppView>('home');
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [activeSiteId, setActiveSiteId] = useState<string | null>(null);

  const [domainSimMode, setDomainSimMode] = useState<DomainSimMode>('live');
  const [previewRoute, setPreviewRoute] = useState<GeneratedRoute>(() => createDefaultRoute());
  const [publishedSiteId, setPublishedSiteId] = useState<string | null>(null);
  const [publishedRoute, setPublishedRoute] = useState<GeneratedRoute>(() => createDefaultRoute());
  const [lastOrderConfirmation, setLastOrderConfirmation] = useState<StoreOrder | null>(null);

  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [quotaInfo, setQuotaInfo] = useState(() => ({
    ...measureStorageUsage(),
    quotaExceeded: false,
  }));

  const userSites = useMemo(
    () =>
      currentUser
        ? sites
            .filter((s) => s.userId === currentUser.id)
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        : [],
    [currentUser, sites],
  );

  const activeSite = useMemo(() => {
    if (!currentUser) return null;
    if (activeSiteId) {
      const found = userSites.find((s) => s.id === activeSiteId);
      if (found) return found;
    }
    return userSites[0] || null;
  }, [currentUser, activeSiteId, userSites]);

  const publishedSite = useMemo(
    () => (publishedSiteId ? sites.find((s) => s.id === publishedSiteId) || null : null),
    [publishedSiteId, sites],
  );

  const refreshQuota = useCallback((quotaExceeded = false) => {
    const usage = measureStorageUsage();
    setQuotaInfo({ ...usage, quotaExceeded });
  }, []);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Restore the session from the API cookie on load.
  useEffect(() => {
    let cancelled = false;
    fetchCurrentClient()
      .then((client) => {
        if (cancelled) return;
        setCurrentUser(client);
        if (client) setWizardStep((step) => (step === 1 ? 2 : step));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setCurrentUser(null);
        showToast(error instanceof ApiError ? error.message : 'Session indisponible.', 'error');
      })
      .finally(() => {
        if (!cancelled) setAuthStatus('ready');
      });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Ensure logged-in user always has at least one active site project
  useEffect(() => {
    if (!currentUser) return;
    if (userSites.length === 0) {
      const fresh = createEmptySite(currentUser.id);
      const next = [...sites, fresh];
      const res = saveAllSites(next);
      setSites(next);
      setActiveSiteId(fresh.id);
      refreshQuota(res.quotaExceeded);
    } else if (!activeSiteId || !userSites.some((s) => s.id === activeSiteId)) {
      setActiveSiteId(userSites[0].id);
    }
  }, [currentUser, userSites, activeSiteId, sites, refreshQuota]);

  // Close confirm modal or published overlay on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmModal) {
          setConfirmModal(null);
        } else if (publishedSiteId) {
          setPublishedSiteId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmModal, publishedSiteId]);

  const persistSites = useCallback(
    (nextSites: SiteProject[]) => {
      const res = saveAllSites(nextSites);
      if (res.quotaExceeded) {
        refreshQuota(true);
        showToast(
          'Quota de stockage local presque saturé. Réduisez la taille de vos images ou supprimez un site.',
          'error',
        );
        return false;
      }
      setSites(nextSites);
      refreshQuota(false);
      return true;
    },
    [refreshQuota, showToast],
  );

  const persistCarts = useCallback(
    (nextCarts: Record<string, CartItem[]>) => {
      const res = saveCarts(nextCarts);
      if (res.quotaExceeded) {
        refreshQuota(true);
        showToast('Impossible de mettre à jour le panier : stockage local plein.', 'error');
        return false;
      }
      setCarts(nextCarts);
      refreshQuota(false);
      return true;
    },
    [refreshQuota, showToast],
  );

  const handleUpdateSite = useCallback(
    (updated: SiteProject) => {
      const stamped: SiteProject = { ...updated, updatedAt: new Date().toISOString() };
      // A step may hold a copy from before an API save stored `remoteId`: never drop it.
      const nextSites = sites.map((s) =>
        s.id === stamped.id ? { ...stamped, remoteId: stamped.remoteId ?? s.remoteId } : s,
      );
      persistSites(nextSites);
    },
    [sites, persistSites],
  );

  const handleAuthSubmit = useCallback(
    async (
      mode: 'signup' | 'login',
      data: { name: string; email: string; password: string },
    ): Promise<string | null> => {
      const email = data.email.trim().toLowerCase();
      const name = data.name.trim();
      const password = data.password;

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return 'Veuillez saisir une adresse e-mail valide.';
      }
      if (mode === 'signup') {
        if (name.length < 2) {
          return 'Veuillez indiquer votre nom complet.';
        }
        if (password.length < PASSWORD_MIN_LENGTH) {
          return `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`;
        }
      } else if (!password) {
        return 'Veuillez saisir votre mot de passe.';
      }

      let client: AuthClient;
      try {
        client =
          mode === 'signup'
            ? await apiRegister({ name, email, password })
            : await apiLogin({ email, password });
      } catch (error) {
        return error instanceof ApiError
          ? error.message
          : 'Une erreur est survenue. Veuillez réessayer.';
      }

      setCurrentUser(client);
      // The effect above selects the client's first site, or creates one.
      setActiveSiteId(null);
      setPreviewRoute(createDefaultRoute());
      setLastOrderConfirmation(null);
      setWizardStep(2);
      setView('wizard');
      showToast(
        mode === 'signup'
          ? `Compte créé. Bienvenue ${client.name} !`
          : `Content de vous revoir, ${client.name}.`,
        'success',
      );
      return null;
    },
    [showToast],
  );

  const handleLogout = useCallback(async () => {
    try {
      await apiLogout();
    } catch (error) {
      showToast(
        error instanceof ApiError ? error.message : 'La déconnexion a échoué. Veuillez réessayer.',
        'error',
      );
      return;
    }
    setCurrentUser(null);
    setActiveSiteId(null);
    setPublishedSiteId(null);
    setView('wizard');
    setWizardStep(1);
    showToast('Vous avez été déconnecté.', 'success');
  }, [showToast]);

  const handleExportGdpr = useCallback(() => {
    if (!currentUser) return;
    exportUserDataGdpr(currentUser, userSites, carts);
    showToast('Export JSON RGPD téléchargé.', 'success');
  }, [currentUser, userSites, carts, showToast]);

  const handleCreateSite = useCallback(() => {
    if (!currentUser) {
      setView('wizard');
      setWizardStep(1);
      return;
    }
    const fresh = createEmptySite(currentUser.id);
    if (persistSites([...sites, fresh])) {
      setActiveSiteId(fresh.id);
      setPreviewRoute(createDefaultRoute());
      setLastOrderConfirmation(null);
      setView('wizard');
      setWizardStep(2);
      showToast('Nouveau projet de site créé.', 'success');
    }
  }, [currentUser, sites, persistSites, showToast]);

  const handleDeleteSite = useCallback(
    (target: SiteProject) => {
      const label = target.plan?.businessName || target.name || 'ce site';
      setConfirmModal({
        title: `Supprimer définitivement « ${label} » ?`,
        body: 'Cette action supprime immédiatement les pages, textes, images téléversées, produits, commandes et le panier local associés à ce site. Note : un délai de récupération de 30 jours est prévu en production (à confirmer), mais la suppression est immédiate dans ce prototype.',
        confirmLabel: 'Supprimer le site',
        onConfirm: () => {
          const nextSites = sites.filter((s) => s.id !== target.id);
          const nextCarts = { ...carts };
          delete nextCarts[target.id];
          persistSites(nextSites);
          persistCarts(nextCarts);
          if (publishedSiteId === target.id) {
            setPublishedSiteId(null);
          }
          if (activeSiteId === target.id) {
            const remaining = nextSites.filter((s) => s.userId === currentUser?.id);
            setActiveSiteId(remaining[0]?.id || null);
          }
          setConfirmModal(null);
          showToast('Site et données associées supprimés.', 'success');
        },
      });
    },
    [
      sites,
      carts,
      persistSites,
      persistCarts,
      publishedSiteId,
      activeSiteId,
      currentUser,
      showToast,
    ],
  );

  const handleSelectPack = useCallback(
    (pack: PackType) => {
      if (!activeSite) return;
      handleUpdateSite({ ...activeSite, pack });
      showToast(
        pack === 'ecommerce'
          ? 'Pack 2 (Site e-commerce) sélectionné.'
          : 'Pack 1 (Site vitrine) sélectionné.',
        'success',
      );
    },
    [activeSite, handleUpdateSite, showToast],
  );

  const handleGoToStep = useCallback(
    (step: number) => {
      if (!currentUser && step > 1) {
        showToast('Connectez-vous ou créez un compte à l’étape 1 pour continuer.', 'error');
        setWizardStep(1);
        setView('wizard');
        return;
      }
      setWizardStep(step);
      setView('wizard');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [currentUser, showToast],
  );

  /** Applies `change` to the latest stored copy of a site (not a possibly stale prop) and saves it. */
  const updateLatestSite = useCallback(
    (siteId: string, change: (site: SiteProject) => SiteProject) => {
      const now = new Date().toISOString();
      const latest = loadAllSites();
      return persistSites(
        latest.map((s) => (s.id === siteId ? { ...change(s), updatedAt: now } : s)),
      );
    },
    [persistSites],
  );

  /**
   * Runs `action` on the site's API copy (step 05): creates it there first if it has none yet, or
   * again if the API no longer has it (404, e.g. a reset database). The API id is kept in the local
   * site as `remoteId`.
   */
  const withRemoteSite = useCallback(
    async <T,>(site: SiteProject, action: (remoteId: string) => Promise<T>): Promise<T> => {
      const known = loadAllSites().find((s) => s.id === site.id)?.remoteId ?? site.remoteId;
      if (known) {
        try {
          return await action(known);
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 404)) throw error;
        }
      }
      const created = await apiCreateSite({
        name: site.name.trim() || undefined,
        pack: toApiPack(site.pack),
        style: site.style,
      });
      updateLatestSite(site.id, (s) => ({ ...s, remoteId: created.id }));
      return action(created.id);
    },
    [updateLatestSite],
  );

  /** Applies `patch` to the site on the API. Returns the French error to show, or null. */
  const saveSiteToApi = useCallback(
    async (site: SiteProject, patch: ApiSitePatch): Promise<string | null> => {
      try {
        await withRemoteSite(site, (remoteId) => apiUpdateSite(remoteId, patch));
        return null;
      } catch (error) {
        return apiErrorMessage(error, 'L’enregistrement a échoué. Veuillez réessayer.');
      }
    },
    [withRemoteSite],
  );

  /**
   * Step 5: generation runs on the API (step 07), which validates, retries once and saves the
   * plan. Rejects with an `ApiError` carrying the French message to show.
   */
  const handleGenerateSite = useCallback(
    (site: SiteProject, simulate?: GenerationSimulation) =>
      withRemoteSite(site, (remoteId) => apiGenerateSite(remoteId, simulate)),
    [withRemoteSite],
  );

  /** Step 4: the logo goes to the API, which stores it and returns its URL. */
  const handleUploadLogo = useCallback(
    async (site: SiteProject, file: File): Promise<string | null> => {
      const alt =
        site.logo.alt.trim() ||
        `Logo de ${site.name && site.name !== 'Nouveau site' ? site.name : 'l’entreprise'}`;
      try {
        const saved = await withRemoteSite(site, (remoteId) => apiUploadLogo(remoteId, file, alt));
        updateLatestSite(site.id, (s) => ({
          ...s,
          logo: {
            url: saved.logoUrl ?? '',
            dataUrl: '',
            alt: saved.logoAlt ?? alt,
            fileName: file.name,
            sizeBytes: file.size,
          },
        }));
        return null;
      } catch (error) {
        return apiErrorMessage(error, 'Le téléversement a échoué. Veuillez réessayer.');
      }
    },
    [withRemoteSite, updateLatestSite],
  );

  /** Step 4: removes the logo on the API (when the site is there) and locally. */
  const handleRemoveLogo = useCallback(
    async (site: SiteProject): Promise<string | null> => {
      const remoteId = loadAllSites().find((s) => s.id === site.id)?.remoteId ?? site.remoteId;
      if (remoteId) {
        try {
          await apiDeleteLogo(remoteId);
        } catch (error) {
          // Already gone from the API: only the local copy is left to clear.
          if (!(error instanceof ApiError && error.status === 404)) {
            return apiErrorMessage(error, 'La suppression du logo a échoué. Veuillez réessayer.');
          }
        }
      }
      updateLatestSite(site.id, (s) => ({
        ...s,
        logo: { url: '', dataUrl: '', alt: '', fileName: '', sizeBytes: 0 },
      }));
      return null;
    },
    [updateLatestSite],
  );

  /** Step 2 → 3: the site exists on the API with its pack from here on. */
  const handlePackContinue = useCallback(async () => {
    if (!activeSite) return;
    const error = await saveSiteToApi(activeSite, {
      pack: toApiPack(activeSite.pack),
      style: activeSite.style,
    });
    if (error) {
      showToast(error, 'error');
      return;
    }
    handleGoToStep(3);
  }, [activeSite, saveSiteToApi, showToast, handleGoToStep]);

  /** Step 4 → 5: the whole business info form, validated by the API. */
  const handleSaveBusinessInfo = useCallback(
    (site: SiteProject) => saveSiteToApi(site, businessInfoPatch(site)),
    [saveSiteToApi],
  );

  /**
   * Step 3 → 4, and after Step 8's re-check: the chosen domain and the AFNIC acknowledgement. The
   * API copies the domain's status from its own newest check (step 09), never from the browser.
   */
  const handleSaveDomain = useCallback(
    (site: SiteProject) =>
      saveSiteToApi(site, {
        domain: site.domain.fullDomain || null,
        afnicAcknowledged: site.domain.afnicAcknowledged,
      }),
    [saveSiteToApi],
  );

  // Cart & Order handlers (bound to a specific siteId so both preview & published overlay work)
  const makeStoreHandlers = useCallback(
    (targetSite: SiteProject | null) => {
      const siteId = targetSite?.id || '';
      const siteCart = siteId ? carts[siteId] || [] : [];

      const onAddToCart = (productId: string, qty: number) => {
        if (!targetSite) return;
        const prod = targetSite.products.find((p) => p.id === productId && p.status === 'actif');
        if (!prod || prod.stock <= 0) {
          showToast('Ce produit est en rupture de stock.', 'error');
          return;
        }
        const safeQty = Math.max(1, Math.floor(qty) || 1);
        const existing = siteCart.find((i) => i.productId === productId);
        const desiredQty = (existing ? existing.quantity : 0) + safeQty;
        const clampedQty = Math.min(prod.stock, desiredQty);
        const nextSiteCart = existing
          ? siteCart.map((i) => (i.productId === productId ? { ...i, quantity: clampedQty } : i))
          : [...siteCart, { productId, quantity: clampedQty }];

        if (persistCarts({ ...carts, [siteId]: nextSiteCart })) {
          showToast(`« ${prod.name} » ajouté au panier.`, 'success');
        }
      };

      const onUpdateCartQty = (productId: string, delta: number) => {
        if (!targetSite) return;
        const prod = targetSite.products.find((p) => p.id === productId);
        const maxStock = prod ? prod.stock : 99;
        const nextSiteCart = siteCart
          .map((i) =>
            i.productId === productId
              ? { ...i, quantity: Math.min(maxStock, i.quantity + delta) }
              : i,
          )
          .filter((i) => i.quantity > 0);
        persistCarts({ ...carts, [siteId]: nextSiteCart });
      };

      const onRemoveFromCart = (productId: string) => {
        if (!targetSite) return;
        const nextSiteCart = siteCart.filter((i) => i.productId !== productId);
        persistCarts({ ...carts, [siteId]: nextSiteCart });
        showToast('Article retiré du panier.', 'success');
      };

      const onPlaceOrder = (customer: StoreOrder['customer']): StoreOrder | null => {
        if (!targetSite) return null;
        if (
          !customer.name ||
          !customer.email ||
          !customer.phone ||
          !customer.address ||
          !customer.postalCode ||
          !customer.city
        ) {
          showToast('Veuillez remplir tous les champs obligatoires de livraison.', 'error');
          return null;
        }

        const items = siteCart
          .map((ci) => {
            const prod = targetSite.products.find((p) => p.id === ci.productId);
            if (!prod) return null;
            const qty = Math.min(ci.quantity, Math.max(1, prod.stock));
            return {
              productId: prod.id,
              name: prod.name,
              unitPrice: prod.price,
              quantity: qty,
              lineTotal: Math.round(prod.price * qty * 100) / 100,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        if (items.length === 0) {
          showToast('Votre panier est vide.', 'error');
          return null;
        }

        const total = Math.round(items.reduce((acc, it) => acc + it.lineTotal, 0) * 100) / 100;
        const order: StoreOrder = {
          id: `CMD-${Date.now().toString(36).toUpperCase().slice(-6)}`,
          siteId: targetSite.id,
          status: 'nouvelle',
          createdAt: new Date().toISOString(),
          customer,
          items,
          total,
        };

        const updatedProducts = targetSite.products.map((p) => {
          const ordered = items.find((i) => i.productId === p.id);
          return ordered ? { ...p, stock: Math.max(0, p.stock - ordered.quantity) } : p;
        });

        handleUpdateSite({
          ...targetSite,
          products: updatedProducts,
          orders: [order, ...targetSite.orders],
        });

        persistCarts({ ...carts, [siteId]: [] });
        setLastOrderConfirmation(order);
        showToast(`Commande ${order.id} enregistrée (statut : nouvelle).`, 'success');
        return order;
      };

      return { siteCart, onAddToCart, onUpdateCartQty, onRemoveFromCart, onPlaceOrder };
    },
    [carts, persistCarts, handleUpdateSite, showToast],
  );

  const previewStore = makeStoreHandlers(activeSite);
  const publishedStore = makeStoreHandlers(publishedSite);

  const totalUserGenerations = useMemo(
    () => userSites.reduce((sum, s) => sum + (s.generationCount || 0), 0),
    [userSites],
  );

  const isLandingDark = view === 'home';
  const isAuthGated = (view === 'wizard' || view === 'sites') && !currentUser;

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`flex min-h-screen flex-col transition-colors duration-300 ${
          isLandingDark ? 'obsidian-stage text-slate-50' : 'text-[#0f172a]'
        }`}
      >
        {/* Scroll-Linked Sky-to-Amber Top Progress Line */}
        <motion.div
          aria-hidden="true"
          style={{ scaleX: scrollScaleX }}
          className="fixed inset-x-0 top-0 z-50 h-[2.5px] origin-left bg-gradient-to-r from-[#38bdf8] via-[#0ea5e9] to-[#f59e0b]"
        />

        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#0284c7] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Aller au contenu principal
        </a>

        {/* Clean 3-Zone Floating Liquid Glass Top Bar */}
        <header
          className={`sticky top-0 z-40 border-b backdrop-blur-xl transition-colors duration-300 ${
            isLandingDark ? 'border-white/10 bg-[#080a0f]/78' : 'border-slate-900/8 bg-[#f7f8fa]/88'
          }`}
        >
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => {
                setView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`shrink-0 whitespace-nowrap text-left text-lg font-bold tracking-tight transition-opacity hover:opacity-75 cursor-pointer ${
                isLandingDark ? 'text-slate-50' : 'text-[#0f172a]'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Atelier Web
            </button>

            {/* Zone 2: Clean Typographic Nav Links */}
            <nav aria-label="Navigation principale" className="hidden items-center gap-7 md:flex">
              {(
                [
                  { id: 'home', label: 'Accueil' },
                  { id: 'wizard', label: 'Créateur' },
                  {
                    id: 'sites',
                    label: currentUser ? `Mes sites (${userSites.length})` : 'Mes sites',
                  },
                ] as const
              ).map((item) => {
                const isActive = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setView(item.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
                      isLandingDark
                        ? isActive
                          ? 'text-slate-50 font-semibold'
                          : 'text-slate-400 hover:text-slate-100'
                        : isActive
                          ? 'text-[#0f172a] font-semibold'
                          : 'text-slate-600 hover:text-[#0f172a]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {isActive && (
                      <motion.span
                        layoutId="top-nav-underline"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className={`absolute inset-x-0 -bottom-[15px] h-0.5 ${
                          isLandingDark
                            ? 'bg-gradient-to-r from-sky-400 to-amber-400'
                            : 'bg-[#0284c7]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}

              <a
                href="/vanilla/index.html"
                className={`inline-flex items-center gap-1 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isLandingDark
                    ? 'text-sky-400 hover:text-sky-300'
                    : 'text-[#0284c7] hover:text-[#0369a1]'
                }`}
                title="Basculer vers la version sans framework (HTML, CSS et JS natifs)"
              >
                <span>HTML/JS</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex shrink-0 items-center">
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer ${
                    isLandingDark
                      ? 'border-white/15 bg-white/[0.06] text-slate-100 hover:border-white/30 hover:bg-white/[0.12]'
                      : 'border-slate-300 bg-white text-[#0f172a] hover:border-[#0f172a] hover:bg-slate-50'
                  }`}
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Déconnexion</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleGoToStep(1)}
                  className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer ${
                    isLandingDark
                      ? 'bg-slate-50 text-slate-950 hover:bg-white'
                      : 'bg-[#0284c7] text-white hover:bg-[#0369a1]'
                  }`}
                >
                  Créer mon site
                </button>
              )}
            </div>
          </div>

          {/* Mobile Secondary Navigation Strip */}
          <div
            className={`flex items-center gap-4 overflow-x-auto border-t px-4 py-2 md:hidden ${
              isLandingDark ? 'border-white/10 bg-[#080a0f]/95' : 'border-slate-200/70 bg-white/95'
            }`}
          >
            <button
              type="button"
              onClick={() => setView('home')}
              className={`shrink-0 whitespace-nowrap text-xs font-semibold cursor-pointer ${
                view === 'home'
                  ? isLandingDark
                    ? 'text-sky-400 underline underline-offset-4'
                    : 'text-[#0284c7] underline underline-offset-4'
                  : isLandingDark
                    ? 'text-slate-400'
                    : 'text-slate-600'
              }`}
            >
              Accueil
            </button>
            <button
              type="button"
              onClick={() => setView('wizard')}
              className={`shrink-0 whitespace-nowrap text-xs font-semibold cursor-pointer ${
                view === 'wizard'
                  ? 'text-[#0284c7] underline underline-offset-4'
                  : isLandingDark
                    ? 'text-slate-400'
                    : 'text-slate-600'
              }`}
            >
              Créateur
            </button>
            <button
              type="button"
              onClick={() => setView('sites')}
              className={`shrink-0 whitespace-nowrap text-xs font-semibold cursor-pointer ${
                view === 'sites'
                  ? 'text-[#0284c7] underline underline-offset-4'
                  : isLandingDark
                    ? 'text-slate-400'
                    : 'text-slate-600'
              }`}
            >
              Mes sites{currentUser ? ` (${userSites.length})` : ''}
            </button>
            <a
              href="/vanilla/index.html"
              className={`ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold ${
                isLandingDark ? 'text-sky-400' : 'text-[#0284c7]'
              }`}
            >
              <span>HTML/JS</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </header>

        {/* Quota Warning Banner */}
        <AnimatePresence>
          {(quotaInfo.nearLimit || quotaInfo.quotaExceeded) && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              role="alert"
              className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
            >
              <div className="mx-auto flex max-w-7xl items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  <strong>
                    Stockage local proche de la limite ({quotaInfo.label} · {quotaInfo.pct} %).
                  </strong>{' '}
                  Les images sont stockées en data URL dans votre navigateur. Allégez vos fichiers
                  ou supprimez les sites inutilisés.
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 8-Step Horizontal Wizard Stepper */}
        {view === 'wizard' && (
          <nav
            aria-label="Étapes de création du site"
            className="border-b border-slate-900/8 bg-white/75 backdrop-blur-sm"
          >
            <div className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 py-2.5 sm:px-6">
              {WIZARD_STEPS.map(({ step, label }) => {
                const isCurrent = (currentUser ? wizardStep : 1) === step;
                const isLocked = !currentUser && step > 1;
                const isDone =
                  Boolean(currentUser) &&
                  (step === 1 ||
                    (step === 2 && Boolean(activeSite)) ||
                    (step === 3 && Boolean(activeSite?.domain.fullDomain)) ||
                    (step === 4 &&
                      Boolean(activeSite && activeSite.description.trim().length >= 20)) ||
                    (step === 5 && Boolean(activeSite?.plan)) ||
                    (step === 6 && Boolean(activeSite?.plan)) ||
                    (step === 7 &&
                      Boolean(
                        activeSite?.pack === 'ecommerce' && activeSite.products.length > 0,
                      )) ||
                    (step === 8 && activeSite?.status === 'publie'));

                return (
                  <button
                    key={step}
                    type="button"
                    disabled={isLocked}
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => handleGoToStep(step)}
                    className={`relative flex min-h-[38px] shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                      isCurrent
                        ? 'text-blue-800'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950'
                    }`}
                  >
                    {isCurrent && (
                      <motion.span
                        layoutId="wizard-active-step"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 -z-10 rounded-lg border border-blue-200 bg-blue-50/90 shadow-2xs"
                      />
                    )}
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-md font-mono text-[11px] ${
                        isCurrent
                          ? 'bg-blue-700 text-white'
                          : isDone
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {isDone && !isCurrent ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        step
                      )}
                    </span>
                    <span className="whitespace-nowrap">
                      {label}
                      {step === 7 && activeSite?.pack === 'vitrine' ? ' (Pack 2)' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            {/* Animated Spring Wizard Progress Track */}
            <div className="h-[2px] w-full bg-slate-900/5" aria-hidden="true">
              <motion.div
                className="h-full origin-left bg-gradient-to-r from-blue-600 via-blue-700 to-teal-600"
                initial={false}
                animate={{ scaleX: wizardStep / WIZARD_STEPS.length }}
                transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              />
            </div>
          </nav>
        )}

        {/* Active Project Context Strip */}
        {view === 'wizard' && currentUser && activeSite && wizardStep >= 2 && (
          <div className="border-b border-slate-900/6 bg-slate-50/80">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-slate-600 sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>
                  <strong className="text-slate-900">{currentUser.name}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Projet :{' '}
                  <strong className="text-slate-900">
                    {activeSite.plan?.businessName || activeSite.name}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeSite.pack === 'ecommerce' ? 'Pack 2 (E-commerce)' : 'Pack 1 (Vitrine)'}
                </span>
                {activeSite.domain.fullDomain && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-700">{activeSite.domain.fullDomain}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span
                  className={activeSite.status === 'publie' ? 'font-semibold text-emerald-700' : ''}
                >
                  {activeSite.status === 'publie' ? 'Publié' : 'Brouillon'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setView('sites')}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Changer de site ({userSites.length})
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace */}
        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={
                isAuthGated
                  ? `auth-${authStatus}`
                  : view === 'wizard'
                    ? `wizard-${wizardStep}`
                    : view
              }
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              {view === 'home' && (
                <LandingHomePage
                  onStartBuilder={(pack) => {
                    if (pack && currentUser && activeSite) {
                      handleSelectPack(pack);
                    }
                    handleGoToStep(currentUser ? 2 : 1);
                  }}
                  onToast={showToast}
                />
              )}

              {/* Builder views need a session: logged out, they show the sign-up / login form. */}
              {isAuthGated && authStatus === 'loading' && (
                <p role="status" className="py-16 text-center text-sm text-slate-500">
                  Vérification de votre session…
                </p>
              )}

              {isAuthGated && authStatus === 'ready' && (
                <Step1Account
                  user={null}
                  userSitesCount={0}
                  totalGenerations={0}
                  onAuthSubmit={handleAuthSubmit}
                  onLogout={handleLogout}
                  onExportGdpr={handleExportGdpr}
                  onGoToStep={handleGoToStep}
                  onGoToSites={() => setView('sites')}
                />
              )}

              {view === 'sites' && currentUser && (
                <SitesDashboard
                  user={currentUser}
                  sites={userSites}
                  activeSiteId={activeSite?.id || null}
                  onCreateSite={handleCreateSite}
                  onOpenSite={(siteId, step) => {
                    setActiveSiteId(siteId);
                    setPreviewRoute(createDefaultRoute());
                    setLastOrderConfirmation(null);
                    setWizardStep(step);
                    setView('wizard');
                  }}
                  onViewPublished={(siteId) => {
                    setPublishedSiteId(siteId);
                    setPublishedRoute(createDefaultRoute());
                  }}
                  onDeleteSite={handleDeleteSite}
                  onExportGdpr={handleExportGdpr}
                  onGoToLogin={() => handleGoToStep(1)}
                />
              )}

              {(view === 'mentions' || view === 'cgu' || view === 'confidentialite') && (
                <LegalPage type={view} onBack={() => setView('home')} />
              )}

              {view === 'wizard' && wizardStep === 1 && currentUser && (
                <Step1Account
                  user={currentUser}
                  userSitesCount={userSites.length}
                  totalGenerations={totalUserGenerations}
                  onAuthSubmit={handleAuthSubmit}
                  onLogout={handleLogout}
                  onExportGdpr={handleExportGdpr}
                  onGoToStep={handleGoToStep}
                  onGoToSites={() => setView('sites')}
                />
              )}

              {view === 'wizard' && wizardStep === 2 && activeSite && (
                <Step2Pack
                  site={activeSite}
                  onSelectPack={handleSelectPack}
                  onGoToStep={handleGoToStep}
                  onContinue={handlePackContinue}
                />
              )}

              {view === 'wizard' && wizardStep === 3 && activeSite && (
                <Step3Domain
                  site={activeSite}
                  domainSimMode={domainSimMode}
                  onDomainSimModeChange={setDomainSimMode}
                  onUpdateSite={handleUpdateSite}
                  onSaveDomain={handleSaveDomain}
                  onGoToStep={handleGoToStep}
                  onToast={showToast}
                />
              )}

              {view === 'wizard' && wizardStep === 4 && activeSite && (
                <Step4Brand
                  site={activeSite}
                  onUpdateSite={handleUpdateSite}
                  onSave={handleSaveBusinessInfo}
                  onUploadLogo={handleUploadLogo}
                  onRemoveLogo={handleRemoveLogo}
                  onGoToStep={handleGoToStep}
                  onToast={showToast}
                />
              )}

              {view === 'wizard' && wizardStep === 5 && activeSite && (
                <Step5Generate
                  site={activeSite}
                  onGenerate={handleGenerateSite}
                  onUpdateSite={handleUpdateSite}
                  onGoToStep={handleGoToStep}
                  onToast={showToast}
                />
              )}

              {view === 'wizard' && wizardStep === 6 && activeSite && (
                <Step6PreviewEditor
                  site={activeSite}
                  route={previewRoute}
                  onRouteChange={setPreviewRoute}
                  onUpdateSite={handleUpdateSite}
                  onGoToStep={handleGoToStep}
                  cart={previewStore.siteCart}
                  onAddToCart={previewStore.onAddToCart}
                  onUpdateCartQty={previewStore.onUpdateCartQty}
                  onRemoveFromCart={previewStore.onRemoveFromCart}
                  onPlaceOrder={previewStore.onPlaceOrder}
                  onToast={showToast}
                  lastOrderConfirmation={lastOrderConfirmation}
                />
              )}

              {view === 'wizard' && wizardStep === 7 && activeSite && (
                <Step7Catalogue
                  site={activeSite}
                  onUpdateSite={handleUpdateSite}
                  onGoToStep={handleGoToStep}
                  onOpenStorePreview={() => {
                    setPreviewRoute({ ...createDefaultRoute(), page: 'boutique' });
                    handleGoToStep(6);
                  }}
                  onToast={showToast}
                  onConfirmAction={(opts) => setConfirmModal(opts)}
                />
              )}

              {view === 'wizard' && wizardStep === 8 && activeSite && (
                <Step8Publish
                  site={activeSite}
                  domainSimMode={domainSimMode}
                  onUpdateSite={handleUpdateSite}
                  onSaveDomain={handleSaveDomain}
                  onGoToStep={handleGoToStep}
                  onGoToSites={() => setView('sites')}
                  onOpenPublishedViewer={() => {
                    setPublishedSiteId(activeSite.id);
                    setPublishedRoute(createDefaultRoute());
                  }}
                  onToast={showToast}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Bloc 8 : Pied de page */}
        <footer
          className={`mt-16 border-t transition-colors duration-300 ${
            isLandingDark ? 'border-white/10 bg-[#06080d]/90' : 'border-slate-200/90 bg-white'
          }`}
        >
          <div
            className={`mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-7 text-xs sm:px-6 ${
              isLandingDark ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setView('mentions');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`transition-colors underline-offset-4 hover:underline cursor-pointer ${
                  isLandingDark ? 'hover:text-slate-100' : 'hover:text-[#0f172a]'
                }`}
              >
                Mentions légales
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setView('cgu');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`transition-colors underline-offset-4 hover:underline cursor-pointer ${
                  isLandingDark ? 'hover:text-slate-100' : 'hover:text-[#0f172a]'
                }`}
              >
                Conditions d’utilisation
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setView('confidentialite');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`transition-colors underline-offset-4 hover:underline cursor-pointer ${
                  isLandingDark ? 'hover:text-slate-100' : 'hover:text-[#0f172a]'
                }`}
              >
                Politique de confidentialité
              </button>
              <span aria-hidden="true">·</span>
              <span>© Nom de votre société</span>
            </div>

            <a
              href="/vanilla/index.html"
              className={`inline-flex items-center gap-1 font-medium transition-colors hover:underline underline-offset-4 ${
                isLandingDark
                  ? 'text-sky-400 hover:text-sky-300'
                  : 'text-[#0284c7] hover:text-[#0369a1]'
              }`}
            >
              <span>Version HTML / CSS / JS</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </footer>

        {/* Full-Screen Published Site Viewer */}
        <AnimatePresence>
          {publishedSite && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="fixed inset-0 z-50 flex flex-col bg-white"
              role="dialog"
              aria-modal="true"
              aria-label="Aperçu du site publié"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-4 py-3 text-xs text-slate-200 sm:px-6">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-semibold text-emerald-400">Hébergement simulé</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-white">
                    https://{publishedSite.domain.fullDomain || 'mon-entreprise.fr'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPublishedSiteId(null)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retour à l’atelier</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <GeneratedSiteView
                  site={publishedSite}
                  route={publishedRoute}
                  onRouteChange={setPublishedRoute}
                  cart={publishedStore.siteCart}
                  onAddToCart={publishedStore.onAddToCart}
                  onUpdateCartQty={publishedStore.onUpdateCartQty}
                  onRemoveFromCart={publishedStore.onRemoveFromCart}
                  onPlaceOrder={publishedStore.onPlaceOrder}
                  onToast={showToast}
                  lastOrderConfirmation={lastOrderConfirmation}
                  onSendContact={
                    publishedSite.remoteId
                      ? async (message) => {
                          await apiSendContactMessage(publishedSite.remoteId!, message);
                        }
                      : undefined
                  }
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Accessible Confirmation Modal */}
        <AnimatePresence>
          {confirmModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-modal-title"
              onClick={() => setConfirmModal(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="w-full max-w-md space-y-4 rounded-2xl border border-slate-900/10 bg-white p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <h2 id="confirm-modal-title" className="text-lg font-bold text-slate-950">
                  {confirmModal.title}
                </h2>
                <p className="text-sm leading-relaxed text-slate-600">{confirmModal.body}</p>
                <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmModal(null)}
                    className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const fn = confirmModal.onConfirm;
                      setConfirmModal(null);
                      fn();
                    }}
                    className="min-h-[40px] rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 cursor-pointer"
                  >
                    {confirmModal.confirmLabel}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Animated Toast Stack */}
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
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}
