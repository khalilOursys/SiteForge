import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useScroll, useSpring } from 'motion/react';
import { ArrowUpRight, Check, ExternalLink, Layers, LogOut, X } from 'lucide-react';
import type { DomainSimMode, PackType, SiteProject, SiteStatus } from './types/builder';
import {
  ApiError,
  apiErrorMessage,
  type ApiDashboardSite,
  type ApiSitePatch,
  type AuthClient,
  createSite as apiCreateSite,
  deleteLogo as apiDeleteLogo,
  deleteAccount as apiDeleteAccount,
  deletedAccountPurgeAt,
  deleteSite as apiDeleteSite,
  fetchAccountExport,
  fetchCurrentClient,
  fetchSiteBilling,
  generateSite as apiGenerateSite,
  type GenerationSimulation,
  login as apiLogin,
  logout as apiLogout,
  PASSWORD_MIN_LENGTH,
  publishSite as apiPublishSite,
  register as apiRegister,
  restoreAccount as apiRestoreAccount,
  restoreSite as apiRestoreSite,
  toApiPack,
  unpublishSite as apiUnpublishSite,
  updateSite as apiUpdateSite,
  uploadLogo as apiUploadLogo,
} from './lib/api';
import {
  BILLING_RETURN_PARAM,
  SHOP_STRIPE_RETURN_PARAM,
  RECOVERY_DAYS,
  type SiteBillingSummary,
  TERMS_MESSAGES,
  TERMS_VERSION,
} from '@siteforge/shared';
import { businessInfoPatch } from './lib/businessInfo';
import { loadClientSites, loadSiteDetails, siteFromApi } from './lib/sites';
import { downloadJson, generateId, loadCarts, saveCarts } from './lib/storage';
import {
  type AuthMode,
  type AuthSubmitError,
  Step1Account,
  Step2Pack,
  Step3Domain,
  Step4Brand,
  Step5Generate,
  Step8Publish,
} from './components/WizardSteps';
import { Step6PreviewEditor } from './components/Step6PreviewEditor';
import { Step7Catalogue } from './components/Step7Catalogue';
import { LegalPage, legalPageFromHash } from './components/SitesAndLegal';
import { showBillingPanel, SiteBillingBanner } from './components/SiteBilling';
import { SitesDashboard } from './components/SitesDashboard';
import { SITES_DASHBOARD_HREF } from './lib/manageLinks';
import { LandingHomePage } from './components/LandingHomePage';

type AppView = 'home' | 'wizard' | 'sites' | 'mentions' | 'cgu' | 'confidentialite';

/** The French message of an API error, or `fallback` for anything else. */
interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error';
}

export interface ConfirmModalState {
  title: string;
  body: string;
  /** A line in bold after the body (step 47: the extra design's price). */
  highlight?: string;
  /** A small line after it (step 47: only a successful design is charged). */
  note?: string;
  confirmLabel: string;
  /** `primary`: a blue button, for a confirmation that destroys nothing (step 37). Default red. */
  tone?: 'danger' | 'primary';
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
  // Since step 12 the client's sites come from the API (with their plan and catalogue; the orders
  // are in each shop's « Gérer » space since step 49)
  // and live only in memory here; only shop visitors' carts stay in localStorage
  // (decision `cart-storage`).
  const [currentUser, setCurrentUser] = useState<AuthClient | null>(null);
  const [authStatus, setAuthStatus] = useState<'loading' | 'ready'>('loading');
  const [sites, setSites] = useState<SiteProject[]>([]);
  const [sitesStatus, setSitesStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  /** Bumped by « Réessayer » on the dashboard to load the sites again. */
  const [sitesLoadKey, setSitesLoadKey] = useState(0);
  const creatingFirstSite = useRef(false);

  // `/#cgu`, `/#confidentialite` and `/#mentions` open a legal page directly: the sign-up
  // checkbox links there in a new tab, so the form keeps what was typed (step 18, T026).
  const [view, setView] = useState<AppView>(
    () =>
      legalPageFromHash(window.location.hash) ??
      // « Retour à mes sites » from a shop's « Gérer » space (step 49).
      (window.location.hash === SITES_DASHBOARD_HREF.slice(1) ? 'sites' : 'home'),
  );
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [activeSiteId, setActiveSiteId] = useState<string | null>(null);
  /**
   * Back from a Stripe page (step 45): `/?site=<id>&paiement=succes|annule` opens that site's
   * Step 8, which waits for the payment's confirmation. A blocked site's « Réactiver le site » link
   * is `/?site=<id>`, with the login first. Read once, then removed from the URL.
   */
  const [billingReturn, setBillingReturn] = useState<{
    siteId: string;
    result: string | null;
    /** Back from a shop's Stripe onboarding (step 28): Step 7's « Paiement et TVA » instead. */
    stripe: string | null;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const siteId = params.get('site');
    return siteId
      ? {
          siteId,
          result: params.get(BILLING_RETURN_PARAM),
          stripe: params.get(SHOP_STRIPE_RETURN_PARAM),
        }
      : null;
  });
  const billingReturnOpened = useRef(false);

  const [domainSimMode, setDomainSimMode] = useState<DomainSimMode>('live');
  /** The page of the site the Step 6 preview shows (`/`, a Pack 2 shop's `/boutique`…). */
  const [previewPath, setPreviewPath] = useState('/');

  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // `sites` only ever holds the logged-in client's sites (emptied on logout).
  const userSites = useMemo(
    () =>
      currentUser
        ? [...sites].sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
          )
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
        if (client) setSitesStatus('loading');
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

  // Load the client's sites from the API after login or session restore (step 12).
  const currentUserId = currentUser?.id ?? null;
  useEffect(() => {
    // `sitesStatus` is set to 'loading' where the client is set (session restore, login).
    if (!currentUserId) return;
    let cancelled = false;
    loadClientSites()
      .then((loaded) => {
        if (cancelled) return;
        setSites(loaded);
        setSitesStatus('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSitesStatus('error');
        showToast(apiErrorMessage(error, 'Impossible de charger vos sites.'), 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [currentUserId, sitesLoadKey, showToast]);

  const handleReloadSites = useCallback(() => {
    setSitesStatus('loading');
    setSitesLoadKey((key) => key + 1);
  }, []);

  // A logged-in client always has a site to work on: the first one is created on the API.
  useEffect(() => {
    if (!currentUser || sitesStatus !== 'ready') return;
    if (userSites.length === 0) {
      if (creatingFirstSite.current) return;
      creatingFirstSite.current = true;
      apiCreateSite({ pack: 'showcase' })
        .then((created) => {
          setSites((prev) => (prev.length === 0 ? [siteFromApi(created)] : prev));
          setActiveSiteId(created.id);
        })
        .catch((error: unknown) => {
          showToast(apiErrorMessage(error, 'Impossible de créer votre premier site.'), 'error');
        })
        .finally(() => {
          creatingFirstSite.current = false;
        });
    } else if (!activeSiteId || !userSites.some((s) => s.id === activeSiteId)) {
      setActiveSiteId(userSites[0].id);
    }
  }, [currentUser, sitesStatus, userSites, activeSiteId, showToast]);

  // Back from Stripe: open the site's Step 8 once its sites are loaded, and clean the URL.
  useEffect(() => {
    if (!billingReturn || billingReturnOpened.current) return;
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    // Logged out (a blocked site's owner link): the login form, then Step 8.
    if (!currentUser && authStatus === 'ready') setView('wizard');
    if (!currentUser || sitesStatus !== 'ready') return;
    billingReturnOpened.current = true;
    if (!userSites.some((s) => s.id === billingReturn.siteId)) {
      setBillingReturn(null);
      return;
    }
    setActiveSiteId(billingReturn.siteId);
    setWizardStep(billingReturn.stripe ? 7 : 8);
    setView('wizard');
  }, [billingReturn, authStatus, currentUser, sitesStatus, userSites]);

  // The return message belongs to that visit of Step 8 only: once shown, leaving it clears it.
  const billingReturnShown = useRef(false);
  useEffect(() => {
    if (!billingReturn) return;
    const onIt =
      view === 'wizard' &&
      wizardStep === (billingReturn.stripe ? 7 : 8) &&
      activeSiteId === billingReturn.siteId;
    if (onIt) billingReturnShown.current = true;
    else if (billingReturnShown.current) setBillingReturn(null);
  }, [billingReturn, view, wizardStep, activeSiteId]);

  // The subscription of the site open in Steps 6–8, for the banner (step 45, T093): read when
  // Step 6 or 7 opens; Step 8's panel reads it itself and passes it on (so a payment clears it).
  const [openSiteBilling, setOpenSiteBilling] = useState<{
    siteId: string;
    billing: SiteBillingSummary;
  } | null>(null);
  const handleBillingLoaded = useCallback((siteId: string, billing: SiteBillingSummary) => {
    setOpenSiteBilling({ siteId, billing });
  }, []);
  const billingSiteId =
    currentUser && view === 'wizard' && (wizardStep === 6 || wizardStep === 7)
      ? (activeSite?.id ?? null)
      : null;
  useEffect(() => {
    if (!billingSiteId) return;
    let cancelled = false;
    fetchSiteBilling(billingSiteId)
      .then((billing) => {
        if (!cancelled) setOpenSiteBilling({ siteId: billingSiteId, billing });
      })
      // Only a reminder: the step works without it, and Step 8 shows its own error.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [billingSiteId]);

  // Close the confirm modal on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && confirmModal) setConfirmModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmModal]);

  /** Applies `change` to the latest in-memory copy of a site (safe after an `await`). */
  const patchSite = useCallback((siteId: string, change: (site: SiteProject) => SiteProject) => {
    setSites((prev) => prev.map((s) => (s.id === siteId ? change(s) : s)));
  }, []);

  // Stable while the active site stays the same (Step 7 uses it in an effect).
  const activeSiteKey = activeSite?.id ?? null;
  const patchActiveSite = useCallback(
    (change: (site: SiteProject) => SiteProject) => {
      if (activeSiteKey) patchSite(activeSiteKey, change);
    },
    [activeSiteKey, patchSite],
  );

  /**
   * Local edits from the wizard steps (form fields, the Step 6 plan). They are saved to the API
   * by each step's own call (Continue, autosave, upload…), not here.
   */
  const handleUpdateSite = useCallback(
    (updated: SiteProject) => {
      patchSite(updated.id, () => ({ ...updated, updatedAt: new Date().toISOString() }));
    },
    [patchSite],
  );

  const handleAuthSubmit = useCallback(
    async (
      mode: AuthMode,
      data: { name: string; email: string; password: string; acceptTerms: boolean },
    ): Promise<AuthSubmitError | null> => {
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
        if (!data.acceptTerms) {
          return TERMS_MESSAGES.required;
        }
      } else if (!password) {
        return 'Veuillez saisir votre mot de passe.';
      }

      let client: AuthClient;
      try {
        client =
          mode === 'signup'
            ? await apiRegister({
                name,
                email,
                password,
                acceptTerms: true,
                termsVersion: TERMS_VERSION,
              })
            : mode === 'restore'
              ? await apiRestoreAccount({ email, password })
              : await apiLogin({ email, password });
      } catch (error) {
        // A deleted account (step 22): the form offers « Restaurer mon compte ».
        const purgeAt = deletedAccountPurgeAt(error);
        if (purgeAt && error instanceof ApiError) return { message: error.message, purgeAt };
        return error instanceof ApiError
          ? error.message
          : 'Une erreur est survenue. Veuillez réessayer.';
      }

      setSites([]);
      setSitesStatus('loading');
      setCurrentUser(client);
      // The effects above load the client's sites and select the first one (or create it).
      setActiveSiteId(null);
      setPreviewPath('/');
      setWizardStep(2);
      setView('wizard');
      showToast(
        mode === 'signup'
          ? `Compte créé. Bienvenue ${client.name} !`
          : mode === 'restore'
            ? `Compte restauré. Vos sites sont de retour en brouillon : republiez-les pour les remettre en ligne.`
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
    setSites([]);
    setSitesStatus('idle');
    setActiveSiteId(null);
    setView('wizard');
    setWizardStep(1);
    showToast('Vous avez été déconnecté.', 'success');
  }, [showToast]);

  /** « Télécharger mes données »: the API's GDPR export (step 12), saved as a JSON file. */
  const handleExportGdpr = useCallback(async () => {
    if (!currentUser) return;
    try {
      const data = await fetchAccountExport();
      downloadJson(data, `siteforge-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`);
      showToast('Export JSON RGPD téléchargé.', 'success');
    } catch (error) {
      showToast(apiErrorMessage(error, 'L’export de vos données a échoué.'), 'error');
    }
  }, [currentUser, showToast]);

  const handleCreateSite = useCallback(async () => {
    if (!currentUser) {
      setView('wizard');
      setWizardStep(1);
      return;
    }
    try {
      const created = await apiCreateSite({ pack: 'showcase' });
      setSites((prev) => [siteFromApi(created), ...prev]);
      setActiveSiteId(created.id);
      setPreviewPath('/');
      setView('wizard');
      setWizardStep(2);
      showToast('Nouveau projet de site créé.', 'success');
    } catch (error) {
      showToast(apiErrorMessage(error, 'La création du site a échoué.'), 'error');
    }
  }, [currentUser, showToast]);

  /**
   * Deletes a site on the API (step 22: offline at once, restorable for `RECOVERY_DAYS`); the
   * dashboard asks for confirmation first. True when it left the list.
   */
  const handleDeleteSite = useCallback(
    async (target: SiteProject): Promise<boolean> => {
      try {
        await apiDeleteSite(target.id);
      } catch (error) {
        // Already gone from the API: it only has to leave the list.
        if (!(error instanceof ApiError && error.status === 404)) {
          showToast(apiErrorMessage(error, 'La suppression du site a échoué.'), 'error');
          return false;
        }
      }
      setSites((prev) => prev.filter((s) => s.id !== target.id));
      // Its visitors' cart in this browser goes too (decision `cart-storage`).
      const carts = loadCarts();
      if (carts[target.id]) {
        delete carts[target.id];
        saveCarts(carts);
      }
      if (activeSiteId === target.id) setActiveSiteId(null);
      showToast(
        `Site supprimé et mis hors ligne. Vous pouvez le restaurer pendant ${RECOVERY_DAYS} jours depuis « Mes sites ».`,
        'success',
      );
      return true;
    },
    [activeSiteId, showToast],
  );

  /** « Restaurer » a deleted site (step 22): back in the list as a draft. The French error, or null. */
  const handleRestoreSite = useCallback(
    async (siteId: string): Promise<string | null> => {
      try {
        const restored = await apiRestoreSite(siteId);
        const details = await loadSiteDetails(restored.id);
        setSites((prev) => [
          siteFromApi(restored, details),
          ...prev.filter((s) => s.id !== restored.id),
        ]);
        showToast('Site restauré en brouillon. Republiez-le pour le remettre en ligne.', 'success');
        return null;
      } catch (error) {
        return apiErrorMessage(error, 'La restauration du site a échoué.');
      }
    },
    [showToast],
  );

  /**
   * « Supprimer mon compte » (step 22, decision `account-deletion-effect`): every site offline,
   * logged out, restorable by logging in again within `RECOVERY_DAYS`. The French error, or null.
   */
  const handleDeleteAccount = useCallback(
    async (password: string): Promise<string | null> => {
      try {
        await apiDeleteAccount(password);
      } catch (error) {
        return apiErrorMessage(error, 'La suppression du compte a échoué.');
      }
      setCurrentUser(null);
      setSites([]);
      setSitesStatus('idle');
      setActiveSiteId(null);
      setView('home');
      setWizardStep(1);
      showToast(
        `Compte supprimé et sites mis hors ligne. Vous pouvez tout restaurer pendant ${RECOVERY_DAYS} jours en vous reconnectant.`,
        'success',
      );
      return null;
    },
    [showToast],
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

  /**
   * Applies `patch` to the site on the API. Returns the French error to show, or null. The local
   * form state stays as typed; only the API's timestamps and counters are taken back.
   */
  const saveSiteToApi = useCallback(
    async (site: SiteProject, patch: ApiSitePatch): Promise<string | null> => {
      try {
        const saved = await apiUpdateSite(site.id, patch);
        patchSite(site.id, (s) => ({
          ...s,
          status: saved.status,
          publishedAt: saved.publishedAt,
          generationCount: saved.generationCount,
          updatedAt: saved.updatedAt,
        }));
        return null;
      } catch (error) {
        return apiErrorMessage(error, 'L’enregistrement a échoué. Veuillez réessayer.');
      }
    },
    [patchSite],
  );

  /**
   * Step 5: generation runs on the API (step 07), which validates, retries once and saves the
   * plan. Rejects with an `ApiError` carrying the French message to show.
   */
  const handleGenerateSite = useCallback(
    (site: SiteProject, simulate?: GenerationSimulation) => apiGenerateSite(site.id, simulate),
    [],
  );

  /** Step 4: the logo goes to the API, which stores it and returns its URL. */
  const handleUploadLogo = useCallback(
    async (site: SiteProject, file: File): Promise<string | null> => {
      const alt =
        site.logo.alt.trim() ||
        `Logo de ${site.name && site.name !== 'Nouveau site' ? site.name : 'l’entreprise'}`;
      try {
        const saved = await apiUploadLogo(site.id, file, alt);
        patchSite(site.id, (s) => ({
          ...s,
          logo: {
            url: saved.logoUrl ?? '',
            alt: saved.logoAlt ?? alt,
            fileName: file.name,
            sizeBytes: file.size,
          },
          updatedAt: saved.updatedAt,
        }));
        return null;
      } catch (error) {
        return apiErrorMessage(error, 'Le téléversement a échoué. Veuillez réessayer.');
      }
    },
    [patchSite],
  );

  /** Step 4: removes the logo on the API and locally. */
  const handleRemoveLogo = useCallback(
    async (site: SiteProject): Promise<string | null> => {
      try {
        await apiDeleteLogo(site.id);
      } catch (error) {
        // Already gone from the API: only the local copy is left to clear.
        if (!(error instanceof ApiError && error.status === 404)) {
          return apiErrorMessage(error, 'La suppression du logo a échoué. Veuillez réessayer.');
        }
      }
      patchSite(site.id, (s) => ({
        ...s,
        logo: { url: '', alt: '', fileName: '', sizeBytes: 0 },
      }));
      return null;
    },
    [patchSite],
  );

  /**
   * Step 8: publish (or republish) and unpublish on the API (step 13). Returns the French error to
   * show, or null.
   */
  const handleSetStatus = useCallback(
    async (site: SiteProject, status: SiteStatus): Promise<string | null> => {
      try {
        const saved =
          status === 'published' ? await apiPublishSite(site.id) : await apiUnpublishSite(site.id);
        patchSite(site.id, (s) => ({
          ...s,
          status: saved.status,
          publishedAt: saved.publishedAt,
          lastPublishedAt: saved.lastPublishedAt,
          subdomain: saved.subdomain,
          publicUrl: saved.publicUrl,
          updatedAt: saved.updatedAt,
        }));
        return null;
      } catch (error) {
        return apiErrorMessage(error, 'La publication a échoué. Veuillez réessayer.');
      }
    },
    [patchSite],
  );

  /** The dashboard's fresh publication state of each site (step 22). */
  const handleDashboardLoaded = useCallback((fresh: ApiDashboardSite[]) => {
    const byId = new Map(fresh.map((site) => [site.id, site]));
    setSites((prev) =>
      prev.map((s) => {
        const api = byId.get(s.id);
        return api
          ? {
              ...s,
              status: api.status,
              publishedAt: api.publishedAt,
              lastPublishedAt: api.lastPublishedAt,
              subdomain: api.subdomain,
              publicUrl: api.publicUrl,
              updatedAt: api.updatedAt,
            }
          : s;
      }),
    );
  }, []);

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
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#0369a1] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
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
              className={`min-h-11 shrink-0 whitespace-nowrap text-left text-lg font-bold tracking-tight transition-opacity hover:opacity-75 cursor-pointer ${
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
                            : 'bg-[#0369a1]'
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
                    : 'text-[#0369a1] hover:text-[#075985]'
                }`}
                title="Démo hors ligne en HTML, CSS et JS natifs : vos comptes et sites n’y sont pas"
              >
                <span>Démo HTML/JS</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex shrink-0 items-center">
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer ${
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
                  className={`min-h-11 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer ${
                    isLandingDark
                      ? 'bg-slate-50 text-slate-950 hover:bg-white'
                      : 'bg-[#0369a1] text-white hover:bg-[#075985]'
                  }`}
                >
                  Créer mon site
                </button>
              )}
            </div>
          </div>

          {/* Mobile Secondary Navigation Strip */}
          <div
            className={`flex items-center gap-4 overflow-x-auto border-t px-4 md:hidden ${
              isLandingDark ? 'border-white/10 bg-[#080a0f]/95' : 'border-slate-200/70 bg-white/95'
            }`}
          >
            <button
              type="button"
              onClick={() => setView('home')}
              className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-semibold cursor-pointer ${
                view === 'home'
                  ? isLandingDark
                    ? 'text-sky-400 underline underline-offset-4'
                    : 'text-[#0369a1] underline underline-offset-4'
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
              className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-semibold cursor-pointer ${
                view === 'wizard'
                  ? 'text-[#0369a1] underline underline-offset-4'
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
              className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-semibold cursor-pointer ${
                view === 'sites'
                  ? 'text-[#0369a1] underline underline-offset-4'
                  : isLandingDark
                    ? 'text-slate-400'
                    : 'text-slate-600'
              }`}
            >
              Mes sites{currentUser ? ` (${userSites.length})` : ''}
            </button>
            <a
              href="/vanilla/index.html"
              className={`ml-auto inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold ${
                isLandingDark ? 'text-sky-400' : 'text-[#0369a1]'
              }`}
              title="Démo hors ligne en HTML, CSS et JS natifs : vos comptes et sites n’y sont pas"
            >
              <span>Démo HTML/JS</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </header>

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
                    (step === 8 && activeSite?.status === 'published'));

                return (
                  <button
                    key={step}
                    type="button"
                    disabled={isLocked}
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => handleGoToStep(step)}
                    className={`relative flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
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
                      className={`flex h-5 w-5 items-center justify-center rounded-md font-mono text-xs ${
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
          <section
            aria-label="Site en cours"
            className="border-b border-slate-900/6 bg-slate-50/80"
          >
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
                  className={
                    activeSite.status === 'published' ? 'font-semibold text-emerald-700' : ''
                  }
                >
                  {activeSite.status === 'published' ? 'Publié' : 'Brouillon'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setView('sites')}
                className="inline-flex min-h-11 items-center font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Changer de site ({userSites.length})
              </button>
            </div>
          </section>
        )}

        {/* Main Workspace */}
        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
          {currentUser &&
            view === 'wizard' &&
            wizardStep >= 6 &&
            activeSite &&
            openSiteBilling?.siteId === activeSite.id && (
              <SiteBillingBanner
                sites={[openSiteBilling]}
                onPay={() => (wizardStep === 8 ? showBillingPanel() : handleGoToStep(8))}
              />
            )}
          {/* No AnimatePresence here (T073): with mode="wait", a view change during the previous
              view's exit animation could leave that view on screen while the step bar showed the
              new one. The key remounts the view, which plays its entry animation only. */}
          <motion.div
            key={
              isAuthGated ? `auth-${authStatus}` : view === 'wizard' ? `wizard-${wizardStep}` : view
            }
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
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
                initialMode={billingReturn ? 'login' : 'signup'}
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
                sitesStatus={sitesStatus}
                onReloadSites={handleReloadSites}
                onDashboardLoaded={handleDashboardLoaded}
                onSetStatus={handleSetStatus}
                onConfirm={setConfirmModal}
                onToast={showToast}
                activeSiteId={activeSite?.id || null}
                onCreateSite={handleCreateSite}
                onOpenSite={(siteId, step) => {
                  setActiveSiteId(siteId);
                  setPreviewPath('/');
                  setWizardStep(step);
                  setView('wizard');
                }}
                onDeleteSite={handleDeleteSite}
                onRestoreSite={handleRestoreSite}
                onDeleteAccount={handleDeleteAccount}
                onExportGdpr={handleExportGdpr}
                onGoToLogin={() => handleGoToStep(1)}
              />
            )}

            {(view === 'mentions' || view === 'cgu' || view === 'confidentialite') && (
              <LegalPage
                type={view}
                onBack={() => {
                  if (window.location.hash) {
                    window.history.replaceState(null, '', window.location.pathname);
                  }
                  setView('home');
                }}
              />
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
                previewPath={previewPath}
                onPreviewPathChange={setPreviewPath}
                onUpdateSite={handleUpdateSite}
                onPatchSite={patchActiveSite}
                onGoToStep={handleGoToStep}
                onToast={showToast}
                onConfirm={setConfirmModal}
              />
            )}

            {view === 'wizard' && wizardStep === 7 && activeSite && (
              <Step7Catalogue
                site={activeSite}
                onPatchSite={patchActiveSite}
                onSavePack={(site) => saveSiteToApi(site, { pack: toApiPack(site.pack) })}
                onGoToStep={handleGoToStep}
                onOpenStorePreview={() => {
                  setPreviewPath('/boutique');
                  handleGoToStep(6);
                }}
                onToast={showToast}
                onConfirmAction={(opts) => setConfirmModal(opts)}
                stripeReturn={billingReturn?.siteId === activeSite.id ? billingReturn.stripe : null}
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
                onSetStatus={handleSetStatus}
                onToast={showToast}
                billingReturn={
                  billingReturn?.siteId === activeSite.id ? billingReturn.result : null
                }
                onBillingLoaded={handleBillingLoaded}
                suspended={
                  openSiteBilling?.siteId === activeSite.id &&
                  openSiteBilling.billing.state === 'blocked'
                }
              />
            )}
          </motion.div>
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
                className={`inline-flex min-h-11 items-center transition-colors underline-offset-4 hover:underline cursor-pointer ${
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
                className={`inline-flex min-h-11 items-center transition-colors underline-offset-4 hover:underline cursor-pointer ${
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
                className={`inline-flex min-h-11 items-center transition-colors underline-offset-4 hover:underline cursor-pointer ${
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
              className={`inline-flex min-h-11 items-center gap-1 font-medium transition-colors hover:underline underline-offset-4 ${
                isLandingDark
                  ? 'text-sky-400 hover:text-sky-300'
                  : 'text-[#0369a1] hover:text-[#075985]'
              }`}
            >
              <span>Démo hors ligne HTML / CSS / JS</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </footer>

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
                {confirmModal.highlight && (
                  <p className="text-base font-bold text-slate-950 tabular-nums">
                    {confirmModal.highlight}
                  </p>
                )}
                {confirmModal.note && (
                  <p className="text-xs leading-relaxed text-slate-600">{confirmModal.note}</p>
                )}
                <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setConfirmModal(null)}
                    className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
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
                    className={`min-h-11 rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer ${
                      confirmModal.tone === 'primary'
                        ? 'bg-blue-700 hover:bg-blue-800'
                        : 'bg-red-700 hover:bg-red-800'
                    }`}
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
                  className="-my-2 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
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
