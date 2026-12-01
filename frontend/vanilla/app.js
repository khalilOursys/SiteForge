/* ============================================================================
   Atelier Web — Front-End Prototype (Plain Vanilla JavaScript, Zero Build)
   All UI text and generated site content are in French (v1).
   Code, comments, and identifiers are in English.
   ============================================================================ */

(function () {
  'use strict';

  /* --------------------------------------------------------------------------
     1. Constants & Storage Configuration
     -------------------------------------------------------------------------- */

  const STORAGE_KEYS = {
    users: 'atelier_web_v1_users',
    session: 'atelier_web_v1_session',
    sites: 'atelier_web_v1_sites',
    domainCache: 'atelier_web_v1_domain_cache',
    domainRateLimit: 'atelier_web_v1_domain_rate_limit',
    carts: 'atelier_web_v1_carts',
  };

  const DOMAIN_CACHE_TTL_MS = 10 * 60 * 1000; // ~10 minutes
  const DOMAIN_RATE_WINDOW_MS = 60 * 1000; // 1 minute
  const DOMAIN_RATE_MAX = 10; // ~10 checks per minute per client
  const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB placeholder limit
  const STORAGE_LIMIT_ESTIMATE = 5 * 1024 * 1024; // ~5 MB browser quota estimate
  const STORAGE_WARN_RATIO = 0.75; // Warn at 75% usage

  const DOMAIN_TLDS = ['.fr', '.com', '.eu', '.net', '.org', '.shop'];

  const WIZARD_STEPS = [
    { num: 1, label: 'Compte' },
    { num: 2, label: 'Pack' },
    { num: 3, label: 'Domaine' },
    { num: 4, label: 'Logo & activité' },
    { num: 5, label: 'Génération IA' },
    { num: 6, label: 'Aperçu & édition' },
    { num: 7, label: 'Catalogue' },
    { num: 8, label: 'Publication' },
  ];

  const STYLE_PALETTES = {
    moderne: { primary: '#1d4ed8', secondary: '#0f172a', accent: '#0f766e' },
    editorial: { primary: '#1e293b', secondary: '#09090b', accent: '#9f1239' },
    chaleureux: { primary: '#9a3412', secondary: '#292524', accent: '#15803d' },
    minimaliste: { primary: '#0f172a', secondary: '#334155', accent: '#2563eb' },
  };

  /* --------------------------------------------------------------------------
     2. Runtime Application State
     -------------------------------------------------------------------------- */

  const appState = {
    view: 'home', // 'home' | 'wizard' | 'sites' | 'mentions' | 'cgu' | 'confidentialite'
    wizardStep: 1,
    activeSiteId: null,
    homeFaqOpenIndex: 0,
    homeContactSubmitted: false,
    authMode: 'signup', // 'signup' | 'login'
    domainSimMode: 'live', // 'live' | 'sim-404' | 'sim-200' | 'sim-error'
    domainChecking: false,
    domainLastError: '',
    aiSimMode: 'normal', // 'normal' | 'invalid-once' | 'invalid-always'
    aiStatus: {
      loading: false,
      message: '',
      error: '',
      attempt: 0,
    },
    editorTab: 'couleurs', // 'couleurs' | 'textes' | 'images'
    previewDevice: 'desktop', // 'desktop' | 'mobile'
    previewRoute: createDefaultRoute(),
    storeFilters: {
      search: '',
      sort: 'newest', // 'newest' | 'price-asc' | 'price-desc'
      inStockOnly: false,
    },
    catalogueTab: 'categories', // 'categories' | 'produits' | 'commandes'
    editingCategoryId: null,
    editingProductId: null,
    draftCategoryImage: null, // { dataUrl, alt }
    draftProductImages: [], // [{ dataUrl, alt }]
    publishedViewerOpen: false,
    publishedRoute: createDefaultRoute(),
    publishChecking: false,
    lastOrderConfirmation: null,
  };

  function createDefaultRoute() {
    return {
      page: 'accueil', // 'accueil' | 'apropos' | 'services' | 'contact' | 'boutique' | 'categorie' | 'sous-categorie' | 'produit' | 'panier'
      categoryId: null,
      subcategoryId: null,
      productId: null,
      selectedImageIdx: 0,
    };
  }

  /* --------------------------------------------------------------------------
     3. Utility & Security Helpers
     -------------------------------------------------------------------------- */

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix}_${Date.now().toString(36)}_${rand}`;
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeHexColor(hex, fallback) {
    if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
      return hex.trim().toLowerCase();
    }
    return fallback;
  }

  function formatEur(amount) {
    const num = Number(amount);
    if (!Number.isFinite(num)) return '0,00 €';
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  }

  function formatDateTimeFr(isoOrMs) {
    if (!isoOrMs) return '—';
    const d = new Date(isoOrMs);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(d);
  }

  function sanitizeDomainLabel(raw) {
    return String(raw || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/^-+|-+$/g, '')
      .slice(0, 63);
  }

  function isValidDomainLabel(label) {
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
  }

  /**
   * Hash password with SubtleCrypto SHA-256.
   * Falls back to a pure-JS SHA-256 implementation only when opened in a
   * non-secure browser context where crypto.subtle is unavailable, so
   * passwords are never stored in plain text.
   */
  async function hashPasswordSha256(plainText) {
    const input = String(plainText);
    if (window.crypto && window.crypto.subtle) {
      const encoded = new TextEncoder().encode(input);
      const buffer = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    return fallbackSha256(input);
  }

  // Standard FIPS 180-4 SHA-256 fallback (used only if SubtleCrypto is unavailable)
  function fallbackSha256(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const maxWord = Math.pow(2, 32);
    const words = [];
    const utf8 = unescape(encodeURIComponent(ascii));
    const asciiBitLength = utf8.length * 8;
    const hash = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    const k = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    const padded = utf8 + '\x80';
    let i;
    for (i = 0; i < padded.length; i++) {
      const j = padded.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    const len = padded.length;
    const totalWords = ((len + 8) >> 6) * 16 + 16;
    while (words.length < totalWords) words.push(0);
    words[totalWords - 2] = Math.floor(asciiBitLength / maxWord);
    words[totalWords - 1] = asciiBitLength | 0;

    for (let j = 0; j < words.length; j += 16) {
      const w = words.slice(j, j + 16);
      let [a, b, c, d, e, f, g, h] = hash;
      for (i = 0; i < 64; i++) {
        if (i >= 16) {
          const w15 = w[i - 15];
          const w2 = w[i - 2];
          const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
          const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + k[i] + w[i]) | 0;
        const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) | 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) | 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) | 0;
      }
      hash[0] = (hash[0] + a) | 0;
      hash[1] = (hash[1] + b) | 0;
      hash[2] = (hash[2] + c) | 0;
      hash[3] = (hash[3] + d) | 0;
      hash[4] = (hash[4] + e) | 0;
      hash[5] = (hash[5] + f) | 0;
      hash[6] = (hash[6] + g) | 0;
      hash[7] = (hash[7] + h) | 0;
    }
    return hash.map((v) => ((v >>> 0).toString(16)).padStart(8, '0')).join('');
  }

  /* --------------------------------------------------------------------------
     4. LocalStorage Persistence & Quota Monitoring
     -------------------------------------------------------------------------- */

  function readStorage(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_err) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      updateQuotaIndicator();
      return true;
    } catch (err) {
      updateQuotaIndicator(true);
      showToast(
        'Espace de stockage local saturé. Supprimez ou allégez des images pour enregistrer vos modifications.',
        'error'
      );
      return false;
    }
  }

  function measureLocalStorageBytes() {
    let total = 0;
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        const v = window.localStorage.getItem(k);
        total += (k.length + (v ? v.length : 0)) * 2; // UTF-16 code units
      }
    } catch (_err) {
      return 0;
    }
    return total;
  }

  function updateQuotaIndicator(forceQuotaError) {
    const bytes = measureLocalStorageBytes();
    const ratio = bytes / STORAGE_LIMIT_ESTIMATE;
    const kb = Math.round(bytes / 1024);
    const mbText = bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(2)} Mo` : `${kb} Ko`;
    const pct = Math.min(100, Math.round(ratio * 100));

    const footerMeter = document.getElementById('storage-usage-text');
    if (footerMeter) {
      footerMeter.textContent = `· Stockage local : ${mbText} (~${pct} %)`;
    }

    const warningBar = document.getElementById('quota-warning');
    if (warningBar) {
      if (forceQuotaError || ratio >= STORAGE_WARN_RATIO) {
        warningBar.hidden = false;
        warningBar.textContent = forceQuotaError
          ? 'Quota de stockage du navigateur atteint : l’enregistrement a échoué. Réduisez la taille de vos images ou supprimez un site inutilisé.'
          : `Attention : le stockage local approche de sa limite (${mbText} utilisés, ~${pct} %). Pensez à limiter la taille des images téléversées.`;
      } else {
        warningBar.hidden = true;
      }
    }
  }

  /* --------------------------------------------------------------------------
     5. Data Access Layer (Users, Sites, Carts, Orders)
     -------------------------------------------------------------------------- */

  function getUsers() {
    return readStorage(STORAGE_KEYS.users, []);
  }

  function saveUsers(users) {
    return writeStorage(STORAGE_KEYS.users, users);
  }

  function getSession() {
    return readStorage(STORAGE_KEYS.session, null);
  }

  function saveSession(session) {
    return writeStorage(STORAGE_KEYS.session, session);
  }

  function getCurrentUser() {
    const session = getSession();
    if (!session || !session.userId) return null;
    return getUsers().find((u) => u.id === session.userId) || null;
  }

  function getAllSites() {
    return readStorage(STORAGE_KEYS.sites, []);
  }

  function saveAllSites(sites) {
    return writeStorage(STORAGE_KEYS.sites, sites);
  }

  function getUserSites(userId) {
    if (!userId) return [];
    return getAllSites()
      .filter((s) => s.userId === userId)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  function getActiveSite() {
    const user = getCurrentUser();
    if (!user) return null;
    const sites = getUserSites(user.id);
    if (!sites.length) return null;
    const found = sites.find((s) => s.id === appState.activeSiteId);
    if (found) return found;
    appState.activeSiteId = sites[0].id;
    return sites[0];
  }

  function createEmptySite(userId) {
    const now = new Date().toISOString();
    return {
      id: generateId('site'),
      userId,
      name: 'Nouveau site',
      pack: 'vitrine', // 'vitrine' | 'ecommerce'
      status: 'brouillon', // 'brouillon' | 'publie'
      domain: {
        name: '',
        tld: '.fr',
        fullDomain: '',
        status: null, // 'pris' | 'libre' | 'inconnu' | null
        checkedAt: null,
        message: '',
        afnicAcknowledged: false,
      },
      logo: {
        dataUrl: '',
        alt: '',
        fileName: '',
        sizeBytes: 0,
      },
      description: '',
      style: 'moderne',
      generationCount: 0,
      plan: null,
      categories: [],
      products: [],
      orders: [],
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };
  }

  function upsertSite(updatedSite) {
    const sites = getAllSites();
    updatedSite.updatedAt = new Date().toISOString();
    const idx = sites.findIndex((s) => s.id === updatedSite.id);
    if (idx >= 0) {
      sites[idx] = updatedSite;
    } else {
      sites.push(updatedSite);
    }
    return saveAllSites(sites);
  }

  function deleteSiteById(siteId) {
    const sites = getAllSites().filter((s) => s.id !== siteId);
    saveAllSites(sites);
    // Remove associated cart data
    const carts = readStorage(STORAGE_KEYS.carts, {});
    if (carts[siteId]) {
      delete carts[siteId];
      writeStorage(STORAGE_KEYS.carts, carts);
    }
    if (appState.activeSiteId === siteId) {
      appState.activeSiteId = null;
    }
  }

  function getCart(siteId) {
    const carts = readStorage(STORAGE_KEYS.carts, {});
    return Array.isArray(carts[siteId]) ? carts[siteId] : [];
  }

  function saveCart(siteId, items) {
    const carts = readStorage(STORAGE_KEYS.carts, {});
    carts[siteId] = items;
    return writeStorage(STORAGE_KEYS.carts, carts);
  }

  function getCartCount(siteId) {
    return getCart(siteId).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  }

  function addToCart(site, productId, qtyToAdd) {
    const product = (site.products || []).find((p) => p.id === productId && p.status === 'actif');
    if (!product) return { ok: false, error: 'Produit introuvable.' };
    if (product.stock <= 0) return { ok: false, error: 'Ce produit est en rupture de stock.' };

    const cart = getCart(site.id);
    const existing = cart.find((c) => c.productId === productId);
    const addCount = Math.max(1, parseInt(qtyToAdd, 10) || 1);
    const nextQty = (existing ? existing.quantity : 0) + addCount;

    if (nextQty > product.stock) {
      return {
        ok: false,
        error: `Stock insuffisant : ${product.stock} exemplaire(s) disponible(s).`,
      };
    }

    if (existing) {
      existing.quantity = nextQty;
    } else {
      cart.push({ productId, quantity: addCount });
    }
    saveCart(site.id, cart);
    return { ok: true, count: getCartCount(site.id) };
  }

  function updateCartQuantity(site, productId, delta) {
    const product = (site.products || []).find((p) => p.id === productId);
    let cart = getCart(site.id);
    const item = cart.find((c) => c.productId === productId);
    if (!item) return;

    const nextQty = item.quantity + delta;
    if (nextQty <= 0) {
      cart = cart.filter((c) => c.productId !== productId);
    } else if (product && nextQty > product.stock) {
      showToast(`Quantité maximale atteinte (${product.stock} en stock).`, 'error');
      return;
    } else {
      item.quantity = nextQty;
    }
    saveCart(site.id, cart);
  }

  function removeFromCart(siteId, productId) {
    const cart = getCart(siteId).filter((c) => c.productId !== productId);
    saveCart(siteId, cart);
  }

  /* --------------------------------------------------------------------------
     6. RDAP Domain Availability Service (Cache + Rate Limit + Safe Mapping)
     -------------------------------------------------------------------------- */

  function getRecentRateTimestamps() {
    const now = Date.now();
    const list = readStorage(STORAGE_KEYS.domainRateLimit, []);
    const recent = list.filter((ts) => now - ts < DOMAIN_RATE_WINDOW_MS);
    if (recent.length !== list.length) {
      writeStorage(STORAGE_KEYS.domainRateLimit, recent);
    }
    return recent;
  }

  function getRemainingDomainChecks() {
    return Math.max(0, DOMAIN_RATE_MAX - getRecentRateTimestamps().length);
  }

  function recordDomainCheckRate() {
    const recent = getRecentRateTimestamps();
    recent.push(Date.now());
    writeStorage(STORAGE_KEYS.domainRateLimit, recent);
  }

  function getCachedDomainResult(fullDomain) {
    const cache = readStorage(STORAGE_KEYS.domainCache, {});
    const entry = cache[fullDomain];
    if (!entry) return null;
    if (Date.now() - entry.checkedAt > DOMAIN_CACHE_TTL_MS) {
      delete cache[fullDomain];
      writeStorage(STORAGE_KEYS.domainCache, cache);
      return null;
    }
    return entry;
  }

  function saveCachedDomainResult(fullDomain, entry) {
    const cache = readStorage(STORAGE_KEYS.domainCache, {});
    cache[fullDomain] = entry;
    writeStorage(STORAGE_KEYS.domainCache, cache);
  }

  async function checkDomainAvailability(fullDomain, options) {
    const opts = options || {};
    const bypassCache = Boolean(opts.bypassCache);
    const simMode = opts.simMode || 'live';

    // Serve valid cache for definitive or 404 results (never lock retry on 'inconnu')
    if (!bypassCache && simMode === 'live') {
      const cached = getCachedDomainResult(fullDomain);
      if (cached && cached.status !== 'inconnu') {
        return { ...cached, fromCache: true };
      }
    }

    // Enforce client rate limit (~10 checks / min)
    if (getRemainingDomainChecks() <= 0) {
      return {
        rateLimited: true,
        status: 'inconnu',
        checkedAt: Date.now(),
        message:
          'Limite de 10 vérifications par minute atteinte. Patientez quelques secondes avant de réessayer.',
      };
    }

    recordDomainCheckRate();

    // Optional prototype simulation mode for easy manual testing of every RDAP branch
    if (simMode !== 'live') {
      await new Promise((r) => setTimeout(r, 320));
      if (simMode === 'sim-200') {
        const res = {
          status: 'pris',
          httpStatus: 200,
          checkedAt: Date.now(),
          message: 'Ce nom de domaine est déjà enregistré (simulation HTTP 200).',
          fromCache: false,
        };
        saveCachedDomainResult(fullDomain, res);
        return res;
      }
      if (simMode === 'sim-404') {
        const res = {
          status: 'libre',
          httpStatus: 404,
          checkedAt: Date.now(),
          message:
            'Aucune entrée RDAP trouvée (simulation HTTP 404). Un code 404 ne garantit pas toujours que le domaine est libre ; disponibilité à confirmer.',
          fromCache: false,
        };
        saveCachedDomainResult(fullDomain, res);
        return res;
      }
      return {
        status: 'inconnu',
        httpStatus: 503,
        checkedAt: Date.now(),
        message:
          'Réponse incertaine ou erreur réseau (simulation HTTP 503). Ce domaine ne peut pas être considéré comme libre. Cliquez sur « Réessayer ».',
        fromCache: false,
      };
    }

    // Real RDAP query via rdap.org (no API key)
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(fullDomain)}`, {
        method: 'GET',
        headers: { Accept: 'application/rdap+json, application/json' },
        signal: controller.signal,
      });

      window.clearTimeout(timeoutId);

      if (response.status === 200) {
        const result = {
          status: 'pris',
          httpStatus: 200,
          checkedAt: Date.now(),
          message: 'Ce nom de domaine est déjà pris selon le registre RDAP (HTTP 200).',
          fromCache: false,
        };
        saveCachedDomainResult(fullDomain, result);
        return result;
      }

      if (response.status === 404) {
        const result = {
          status: 'libre',
          httpStatus: 404,
          checkedAt: Date.now(),
          message:
            'Aucune fiche trouvée sur RDAP (HTTP 404). Un code 404 ne signifie pas toujours que le nom est libre ; la disponibilité reste à confirmer avant achat.',
          fromCache: false,
        };
        saveCachedDomainResult(fullDomain, result);
        return result;
      }

      // 429, 5xx, or any unclear HTTP status -> ALWAYS 'inconnu', NEVER 'libre'
      return {
        status: 'inconnu',
        httpStatus: response.status,
        checkedAt: Date.now(),
        message: `Réponse incertaine du service RDAP (HTTP ${response.status}). Le statut est « inconnu » et ne doit pas être considéré comme libre.`,
        fromCache: false,
      };
    } catch (err) {
      window.clearTimeout(timeoutId);
      const isAbort = err && err.name === 'AbortError';
      return {
        status: 'inconnu',
        httpStatus: 0,
        checkedAt: Date.now(),
        message: isAbort
          ? 'Délai dépassé lors de la consultation RDAP. Statut « inconnu » — cliquez sur « Réessayer ».'
          : 'Erreur réseau ou restriction d’accès lors de la consultation RDAP. Statut « inconnu » — cliquez sur « Réessayer ».',
        fromCache: false,
      };
    }
  }

  /* --------------------------------------------------------------------------
     7. Mock AI Site Plan Generator & Strict JSON Schema Validation
     -------------------------------------------------------------------------- */

  /**
   * Generates a structured French site plan from logo, description, pack, and style.
   * MOCK IMPLEMENTATION:
   * Designed so this entire function body can later be replaced by a single
   * server-side call:
   *   const res = await fetch('/api/generate-site', { method: 'POST', body: JSON.stringify(...) });
   *   return await res.json();
   * The browser must NEVER hold a Gemini or LLM API key.
   */
  async function generateSitePlan({ logo, description, pack, style, _attemptNumber, _simMode }) {
    // Simulate realistic server latency
    await new Promise((resolve) => setTimeout(resolve, 680));

    // Allow manual testing of invalid AI output + automatic single retry
    if (_simMode === 'invalid-once' && _attemptNumber === 1) {
      return { broken: true, palette: 'not-an-object', pages: null };
    }
    if (_simMode === 'invalid-always') {
      return { error: 'malformed_json', pages: {} };
    }

    const cleanDesc = String(description || '').trim();
    const lower = cleanDesc.toLowerCase();
    const basePalette = { ...(STYLE_PALETTES[style] || STYLE_PALETTES.moderne) };

    // Detect French SMB sector from description keywords to generate tailored French copy
    let sector = 'general';
    if (/(boulanger|patiss|pain|viennois|gateau|café|cafe|restaurant|traiteur|bistrot)/.test(lower)) {
      sector = 'food';
    } else if (/(vetement|vêtement|mode|robe|t-shirt|boutique|accessoire|sac|bijou|montre|chaussure)/.test(lower)) {
      sector = 'fashion';
    } else if (/(artisan|plomb|menuis|electric|électric|renovation|rénovation|chauffag|peintr|batiment|bâtiment)/.test(lower)) {
      sector = 'craft';
    } else if (/(beaute|beauté|coiff|esthét|esthet|salon|bien-etre|bien-être|massage|soin|cosmet)/.test(lower)) {
      sector = 'beauty';
    } else if (/(conseil|cabinet|agence|architect|comptab|avocat|formation|studio|digital)/.test(lower)) {
      sector = 'advisory';
    }

    const inferredName = inferBusinessName(cleanDesc, sector);
    const shortSnippet =
      cleanDesc.length > 180 ? `${cleanDesc.slice(0, 177).trim()}…` : cleanDesc;

    const sectorTemplates = {
      food: {
        tagline: 'Savoir-faire artisanal et produits frais du jour',
        heroTitle: `${inferredName} : le goût du fait maison au quotidien`,
        heroSubtitle:
          shortSnippet ||
          'Chaque matin, nous préparons avec soin des créations gourmandes élaborées à partir de matières premières locales.',
        ctaLabel: pack === 'ecommerce' ? 'Découvrir la boutique' : 'Voir nos spécialités',
        highlights: [
          {
            title: 'Ingrédients sélectionnés',
            text: 'Farines françaises, producteurs partenaires et recettes travaillées sans compromis sur la qualité.',
          },
          {
            title: 'Préparation quotidienne',
            text: 'Des fournées et préparations réalisées sur place tout au long de la journée.',
          },
          {
            title: 'Accueil de proximité',
            text: 'Commandes personnalisées pour vos événements privés ou professionnels.',
          },
        ],
        aboutStory: `${inferredName} est née de l’envie de partager une cuisine sincère et accessible. ${cleanDesc}`,
        values: [
          { title: 'Fraîcheur', text: 'Des produits travaillés le jour même en circuit court.' },
          { title: 'Transparence', text: 'Origine claire de nos ingrédients et conseil sur mesure.' },
          { title: 'Convivialité', text: 'Un accueil chaleureux en boutique comme en ligne.' },
        ],
        servicesIntro: 'Découvrez nos gammes et prestations préparées dans notre atelier.',
        services: [
          {
            title: 'Gamme quotidienne en boutique',
            description: 'Sélection renouvelée chaque matin selon les saisons et les arrivages.',
            priceHint: 'À partir de 3,50 €',
          },
          {
            title: 'Commandes sur mesure & événements',
            description: 'Plateaux, pièces festives et assortiments préparés sur réservation.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Offre entreprises locales',
            description: 'Petits-déjeuners d’équipe et pauses gourmandes livrés dans le secteur.',
            priceHint: 'À partir de 45,00 €',
          },
        ],
      },
      fashion: {
        tagline: 'Pièces soignées, coupes durables et style intemporel',
        heroTitle: `${inferredName} : l’essentiel de votre garde-robe`,
        heroSubtitle:
          shortSnippet ||
          'Des collections choisies avec exigence pour conjuguer allure, confort et matières durables.',
        ctaLabel: pack === 'ecommerce' ? 'Explorer le catalogue' : 'Découvrir la collection',
        highlights: [
          {
            title: 'Matières choisies',
            text: 'Des textiles agréables à porter et sélectionnés pour durer saison après saison.',
          },
          {
            title: 'Séries maîtrisées',
            text: 'Des pièces pensées avec justesse, loin des collections jetables.',
          },
          {
            title: 'Conseil personnalisé',
            text: 'Accompagnement en boutique et recommandations adaptées à vos envies.',
          },
        ],
        aboutStory: `${inferredName} accompagne ses clients dans le choix de pièces justes et durables. ${cleanDesc}`,
        values: [
          { title: 'Coupe & tenue', text: 'Une attention particulière portée aux finitions et aux matières.' },
          { title: 'Proximité', text: 'Une maison indépendante française à l’écoute de sa clientèle.' },
          { title: 'Durabilité', text: 'Des essentiels conçus pour traverser les saisons.' },
        ],
        servicesIntro: 'Nos collections et services pensés pour sublimer votre quotidien.',
        services: [
          {
            title: 'Prêt-à-porter & essentiels',
            description: 'Vestiaire complet renouvelé au fil des saisons en quantités raisonnées.',
            priceHint: 'À partir de 29,00 €',
          },
          {
            title: 'Accessoires & maroquinerie',
            description: 'Sacs, montres et finitions pour compléter chaque tenue avec élégance.',
            priceHint: 'À partir de 35,00 €',
          },
          {
            title: 'Conseil style & retouches',
            description: 'Rendez-vous personnalisé et ajustements pour un tombé impeccable.',
            priceHint: 'Sur rendez-vous',
          },
        ],
      },
      craft: {
        tagline: 'Intervention fiable, finitions soignées et devis transparent',
        heroTitle: `${inferredName} : votre artisan de confiance`,
        heroSubtitle:
          shortSnippet ||
          'Nous accompagnons particuliers et professionnels pour des travaux durables, réalisés dans les règles de l’art.',
        ctaLabel: pack === 'ecommerce' ? 'Voir nos fournitures' : 'Demander un devis',
        highlights: [
          {
            title: 'Devis clair et détaillé',
            text: 'Un chiffrage lisible avant chaque intervention, sans mauvaise surprise.',
          },
          {
            title: 'Respect des délais',
            text: 'Organisation rigoureuse du chantier et suivi à chaque étape.',
          },
          {
            title: 'Garantie et suivi',
            text: 'Travail conforme aux normes en vigueur et accompagnement après réception.',
          },
        ],
        aboutStory: `Implantée localement, l’entreprise ${inferredName} met son expertise métier au service de vos projets. ${cleanDesc}`,
        values: [
          { title: 'Rigueur', text: 'Des finitions propres et des matériaux fiables.' },
          { title: 'Écoute', text: 'Des solutions adaptées à votre budget et à vos contraintes.' },
          { title: 'Réactivité', text: 'Un interlocuteur unique du premier contact à la livraison.' },
        ],
        servicesIntro: 'Nos prestations techniques pour vos projets neufs ou de rénovation.',
        services: [
          {
            title: 'Étude et diagnostic sur place',
            description: 'Visite technique, prise de cotes et recommandations adaptées.',
            priceHint: 'Devis gratuit',
          },
          {
            title: 'Réalisation & installation',
            description: 'Mise en œuvre complète par des professionnels qualifiés.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Entretien et dépannage',
            description: 'Interventions rapides et maintenance préventive tout au long de l’année.',
            priceHint: 'À partir de 75,00 €',
          },
        ],
      },
      beauty: {
        tagline: 'Soins attentifs et parenthèse de bien-être',
        heroTitle: `${inferredName} : prenez un temps pour vous`,
        heroSubtitle:
          shortSnippet ||
          'Un espace apaisant dédié à votre bien-être, avec des soins sur mesure et des produits respectueux.',
        ctaLabel: pack === 'ecommerce' ? 'Découvrir nos soins' : 'Voir la carte des soins',
        highlights: [
          {
            title: 'Accueil apaisant',
            text: 'Un cadre calme et soigné pour profiter pleinement de chaque rendez-vous.',
          },
          {
            title: 'Produits respectueux',
            text: 'Formules sélectionnées pour leur douceur et leur efficacité.',
          },
          {
            title: 'Diagnostic dédié',
            text: 'Chaque séance débute par un échange pour adapter le protocole.',
          },
        ],
        aboutStory: `${inferredName} vous accueille dans une atmosphère bienveillante et professionnelle. ${cleanDesc}`,
        values: [
          { title: 'Douceur', text: 'Des gestes précis et attentifs à chaque étape.' },
          { title: 'Qualité', text: 'Des marques partenaires choisies avec soin.' },
          { title: 'Sérénité', text: 'Des créneaux pensés sans précipitation.' },
        ],
        servicesIntro: 'Une carte claire de prestations personnalisées.',
        services: [
          {
            title: 'Soin signature personnalisé',
            description: 'Protocole complet adapté à vos besoins du moment.',
            priceHint: 'À partir de 55,00 €',
          },
          {
            title: 'Forfait entretien mensuel',
            description: 'Suivi régulier pour prolonger les bienfaits toute l’année.',
            priceHint: 'À partir de 42,00 €',
          },
          {
            title: 'Cartes cadeaux & coffrets',
            description: 'Offrez un moment de détente ou une sélection de soins à emporter.',
            priceHint: 'À partir de 30,00 €',
          },
        ],
      },
      advisory: {
        tagline: 'Accompagnement pragmatique et résultats mesurables',
        heroTitle: `${inferredName} : structurez vos projets avec clarté`,
        heroSubtitle:
          shortSnippet ||
          'Nous accompagnons les dirigeants et équipes françaises avec une méthode concrète, transparente et orientée résultats.',
        ctaLabel: pack === 'ecommerce' ? 'Découvrir nos offres' : 'Prendre contact',
        highlights: [
          {
            title: 'Méthode éprouvée',
            text: 'Des livrables clairs, un calendrier partagé et des décisions documentées.',
          },
          {
            title: 'Proximité dirigeant',
            text: 'Un interlocuteur dédié qui comprend les enjeux réels des PME.',
          },
          {
            title: 'Vision durable',
            text: 'Des recommandations directement activables par vos équipes.',
          },
        ],
        aboutStory: `${inferredName} conseille les entreprises françaises dans leurs étapes clés de développement. ${cleanDesc}`,
        values: [
          { title: 'Clarté', text: 'Un discours direct, sans jargon inutile.' },
          { title: 'Exigence', text: 'Un niveau de préparation constant sur chaque dossier.' },
          { title: 'Indépendance', text: 'Des recommandations guidées uniquement par votre intérêt.' },
        ],
        servicesIntro: 'Nos domaines d’intervention pour faire avancer vos priorités.',
        services: [
          {
            title: 'Audit et feuille de route',
            description: 'État des lieux complet et plan d’action priorisé sous 15 jours.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Accompagnement opérationnel',
            description: 'Pilotage des chantiers clés aux côtés de votre équipe.',
            priceHint: 'Forfait mensuel',
          },
          {
            title: 'Ateliers et formation',
            description: 'Sessions pratiques pour rendre vos collaborateurs autonomes.',
            priceHint: 'À partir de 650,00 €',
          },
        ],
      },
      general: {
        tagline: 'Qualité, proximité et engagement au service de nos clients',
        heroTitle: `${inferredName} — au service de vos projets`,
        heroSubtitle:
          shortSnippet ||
          'Une entreprise française indépendante engagée à offrir un accompagnement fiable, clair et sur mesure.',
        ctaLabel: pack === 'ecommerce' ? 'Découvrir la boutique' : 'Découvrir nos services',
        highlights: [
          {
            title: 'Écoute et conseil',
            text: 'Chaque demande bénéficie d’une réponse personnalisée et rapide.',
          },
          {
            title: 'Qualité constante',
            text: 'Un savoir-faire maîtrisé et des engagements tenus dans la durée.',
          },
          {
            title: 'Ancrage local',
            text: 'Une entreprise française accessible et proche de ses clients.',
          },
        ],
        aboutStory: `${inferredName} accompagne ses clients avec sérieux et passion. ${cleanDesc}`,
        values: [
          { title: 'Confiance', text: 'Des engagements clairs dès le premier échange.' },
          { title: 'Qualité', text: 'Le souci du détail dans chacune de nos prestations.' },
          { title: 'Disponibilité', text: 'Une équipe joignable pour vous conseiller.' },
        ],
        servicesIntro: 'Présentation claire de nos principales prestations.',
        services: [
          {
            title: 'Prestation principale',
            description: 'Une offre complète conçue pour répondre efficacement à votre besoin.',
            priceHint: 'Sur devis',
          },
          {
            title: 'Accompagnement personnalisé',
            description: 'Suivi dédié et conseils adaptés à votre situation.',
            priceHint: 'À partir de 60,00 €',
          },
          {
            title: 'Offre professionnelle',
            description: 'Solutions souples destinées aux entreprises et associations locales.',
            priceHint: 'Sur mesure',
          },
        ],
      },
    };

    const tpl = sectorTemplates[sector];
    const hasLogo = Boolean(logo && logo.dataUrl);

    return {
      businessName: inferredName,
      tagline: tpl.tagline,
      palette: basePalette,
      meta: {
        generatedAt: new Date().toISOString(),
        pack,
        style,
        usedLogo: hasLogo,
        source: 'mock-generator-v1',
      },
      pages: {
        accueil: {
          title: tpl.heroTitle,
          subtitle: tpl.heroSubtitle,
          ctaLabel: tpl.ctaLabel,
          image: '',
          imageAlt: `Illustration principale de ${inferredName}`,
          highlights: tpl.highlights,
        },
        apropos: {
          title: `À propos de ${inferredName}`,
          story: tpl.aboutStory,
          image: '',
          imageAlt: `Présentation de l’équipe et de l’atelier ${inferredName}`,
          values: tpl.values,
        },
        services: {
          title: 'Nos services',
          intro: tpl.servicesIntro,
          items: tpl.services,
        },
        contact: {
          title: 'Nous contacter',
          intro:
            'Une question, un besoin précis ou une demande de devis ? Écrivez-nous ou appelez-nous directement.',
          address: '14 rue des Artisans, 69002 Lyon, France',
          phone: '04 72 00 12 34',
          email: `contact@${sanitizeDomainLabel(inferredName) || 'entreprise'}.fr`,
          hours: 'Du lundi au vendredi, 9h00 – 18h30 · Samedi 9h30 – 13h00',
        },
      },
    };
  }

  function inferBusinessName(description, sector) {
    const trimmed = String(description || '').trim();
    const quoted = trimmed.match(/[«"']([^»"']{2,36})[»"']/);
    if (quoted && quoted[1]) return quoted[1].trim();

    const activeSite = getActiveSite();
    if (activeSite && activeSite.name && activeSite.name !== 'Nouveau site') {
      return activeSite.name;
    }
    if (activeSite && activeSite.domain && activeSite.domain.name) {
      return activeSite.domain.name
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    }

    const defaults = {
      food: 'Maison Lemaire',
      fashion: 'Atelier Valois',
      craft: 'Artisans Moreau',
      beauty: 'Institut Claire',
      advisory: 'Cabinet Delmas',
      general: 'Maison Dupont',
    };
    return defaults[sector] || 'Mon Entreprise';
  }

  /**
   * Strict JSON schema validator for the AI-generated site plan.
   */
  function validateSitePlan(plan) {
    if (!plan || typeof plan !== 'object') return false;
    if (typeof plan.businessName !== 'string' || !plan.businessName.trim()) return false;
    if (typeof plan.tagline !== 'string') return false;

    const hexRegex = /^#[0-9a-fA-F]{6}$/;
    if (!plan.palette || typeof plan.palette !== 'object') return false;
    if (
      !hexRegex.test(plan.palette.primary || '') ||
      !hexRegex.test(plan.palette.secondary || '') ||
      !hexRegex.test(plan.palette.accent || '')
    ) {
      return false;
    }

    const pages = plan.pages;
    if (!pages || typeof pages !== 'object') return false;

    const { accueil, apropos, services, contact } = pages;
    if (
      !accueil ||
      typeof accueil.title !== 'string' ||
      !accueil.title.trim() ||
      typeof accueil.subtitle !== 'string' ||
      typeof accueil.ctaLabel !== 'string' ||
      !Array.isArray(accueil.highlights) ||
      accueil.highlights.length === 0
    ) {
      return false;
    }

    if (
      !apropos ||
      typeof apropos.title !== 'string' ||
      !apropos.title.trim() ||
      typeof apropos.story !== 'string' ||
      !Array.isArray(apropos.values)
    ) {
      return false;
    }

    if (
      !services ||
      typeof services.title !== 'string' ||
      !services.title.trim() ||
      !Array.isArray(services.items) ||
      services.items.length === 0
    ) {
      return false;
    }

    if (
      !contact ||
      typeof contact.title !== 'string' ||
      typeof contact.email !== 'string' ||
      typeof contact.phone !== 'string'
    ) {
      return false;
    }

    return true;
  }

  async function runAiGenerationForSite(site) {
    if (appState.aiStatus.loading) return;

    appState.aiStatus = {
      loading: true,
      message: 'Analyse de votre activité et création du plan de site…',
      error: '',
      attempt: 1,
    };
    render();

    const payload = {
      logo: site.logo,
      description: site.description,
      pack: site.pack,
      style: site.style,
      _simMode: appState.aiSimMode,
    };

    try {
      let result = await generateSitePlan({ ...payload, _attemptNumber: 1 });

      if (!validateSitePlan(result)) {
        // Automatic single retry as specified
        appState.aiStatus = {
          loading: true,
          message:
            'La réponse IA était invalide (schéma non conforme). Nouvelle tentative automatique en cours (1/1)…',
          error: '',
          attempt: 2,
        };
        render();

        result = await generateSitePlan({ ...payload, _attemptNumber: 2 });

        if (!validateSitePlan(result)) {
          appState.aiStatus = {
            loading: false,
            message: '',
            error:
              'Impossible de générer un plan de site valide après une nouvelle tentative automatique. Vérifiez votre description et réessayez.',
            attempt: 2,
          };
          render();
          return;
        }
      }

      // Valid plan received: update site and persist
      if (site.domain && site.domain.fullDomain) {
        result.pages.contact.email = `contact@${site.domain.fullDomain}`;
      }
      site.plan = result;
      if (!site.name || site.name === 'Nouveau site') {
        site.name = result.businessName;
      }
      site.generationCount = (site.generationCount || 0) + 1;
      upsertSite(site);

      appState.aiStatus = {
        loading: false,
        message:
          appState.aiStatus.attempt === 2
            ? 'Plan généré avec succès après la nouvelle tentative automatique.'
            : 'Plan de site généré et validé avec succès.',
        error: '',
        attempt: appState.aiStatus.attempt,
      };
      showToast('Plan de site généré avec succès.', 'success');
      render();
    } catch (_err) {
      appState.aiStatus = {
        loading: false,
        message: '',
        error:
          'Une erreur inattendue est survenue pendant la génération du site. Veuillez réessayer.',
        attempt: 1,
      };
      render();
    }
  }

  /* --------------------------------------------------------------------------
     8. Editorial Inline SVG Visual Fallback (Zero External Image Dependencies)
     -------------------------------------------------------------------------- */

  function buildEditorialSvg(title, primary, accent, variant) {
    const p = sanitizeHexColor(primary, '#1d4ed8');
    const a = sanitizeHexColor(accent, '#0f766e');
    const safeTitle = escapeHtml(title || 'Aperçu').slice(0, 38);

    if (variant === 'product') {
      return `
        <svg viewBox="0 0 400 300" role="img" aria-label="${safeTitle}" style="width:100%;height:100%;display:block;">
          <rect width="400" height="300" fill="#f1f5f9"/>
          <rect x="36" y="34" width="328" height="232" rx="10" fill="#ffffff" stroke="#e2e8f0"/>
          <circle cx="200" cy="132" r="46" fill="${p}" opacity="0.14"/>
          <rect x="168" y="102" width="64" height="64" rx="8" fill="${a}" opacity="0.88"/>
          <rect x="120" y="196" width="160" height="10" rx="5" fill="#cbd5e1"/>
          <rect x="150" y="216" width="100" height="8" rx="4" fill="#e2e8f0"/>
        </svg>`;
    }

    if (variant === 'about') {
      return `
        <svg viewBox="0 0 640 400" role="img" aria-label="${safeTitle}" style="width:100%;height:100%;display:block;">
          <rect width="640" height="400" fill="#f8fafc"/>
          <rect x="44" y="44" width="260" height="312" rx="12" fill="${p}" opacity="0.12"/>
          <rect x="332" y="44" width="264" height="144" rx="12" fill="${a}" opacity="0.18"/>
          <rect x="332" y="212" width="264" height="144" rx="12" fill="#e2e8f0" opacity="0.7"/>
          <circle cx="174" cy="176" r="54" fill="${p}" opacity="0.85"/>
          <rect x="114" y="252" width="120" height="14" rx="7" fill="${p}" opacity="0.35"/>
        </svg>`;
    }

    return `
      <svg viewBox="0 0 640 400" role="img" aria-label="${safeTitle}" style="width:100%;height:100%;display:block;">
        <rect width="640" height="400" fill="#f8fafc"/>
        <path d="M0 320 L220 190 L410 280 L640 120 L640 400 L0 400 Z" fill="${p}" opacity="0.10"/>
        <rect x="56" y="64" width="320" height="220" rx="14" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
        <rect x="84" y="96" width="140" height="16" rx="6" fill="${p}"/>
        <rect x="84" y="128" width="248" height="10" rx="5" fill="#cbd5e1"/>
        <rect x="84" y="148" width="210" height="10" rx="5" fill="#e2e8f0"/>
        <rect x="84" y="190" width="112" height="36" rx="6" fill="${a}"/>
        <circle cx="494" cy="176" r="78" fill="${p}" opacity="0.14"/>
        <circle cx="494" cy="176" r="42" fill="${a}" opacity="0.85"/>
      </svg>`;
  }

  /* --------------------------------------------------------------------------
     9. Image File Reader (PNG, JPG, SVG, max 2 MB -> Data URL)
     -------------------------------------------------------------------------- */

  function readUploadedImageFile(file, allowedTypes) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('Aucun fichier sélectionné.'));
        return;
      }
      const validMimes = allowedTypes || ['image/png', 'image/jpeg', 'image/svg+xml'];
      if (!validMimes.includes(file.type)) {
        reject(new Error('Format non pris en charge. Formats acceptés : PNG, JPG ou SVG.'));
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        reject(new Error('Le fichier dépasse la taille maximale autorisée de 2 Mo.'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        resolve({
          dataUrl: String(reader.result || ''),
          fileName: file.name,
          sizeBytes: file.size,
        });
      };
      reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
      reader.readAsDataURL(file);
    });
  }

  /* --------------------------------------------------------------------------
     10. Pack 2 Storefront Visibility & Filtering Logic
     -------------------------------------------------------------------------- */

  function getActiveProducts(site) {
    return (site.products || []).filter((p) => p.status === 'actif');
  }

  function getLevel1Categories(site) {
    return (site.categories || [])
      .filter((c) => !c.parentId)
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  }

  function getSubcategoriesOf(site, parentId) {
    return (site.categories || [])
      .filter((c) => c.parentId === parentId)
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
  }

  /**
   * Hidden or empty subcategories never appear on the storefront.
   */
  function getVisibleSubcategories(site, parentId) {
    const activeProducts = getActiveProducts(site);
    return getSubcategoriesOf(site, parentId).filter((sub) => {
      if (!sub.visible) return false;
      return activeProducts.some((p) => p.categoryId === sub.id);
    });
  }

  /**
   * Hidden or empty level-1 categories never appear on the storefront.
   * A visible level-1 category appears if it has >= 1 direct active product
   * OR >= 1 visible non-empty subcategory.
   */
  function getVisibleLevel1Categories(site) {
    const activeProducts = getActiveProducts(site);
    return getLevel1Categories(site).filter((cat) => {
      if (!cat.visible) return false;
      const hasDirect = activeProducts.some((p) => p.categoryId === cat.id);
      if (hasDirect) return true;
      return getVisibleSubcategories(site, cat.id).length > 0;
    });
  }

  function getProductsForCategoryView(site, categoryId) {
    const activeProducts = getActiveProducts(site);
    const visibleSubIds = new Set(getVisibleSubcategories(site, categoryId).map((s) => s.id));
    return activeProducts.filter(
      (p) => p.categoryId === categoryId || visibleSubIds.has(p.categoryId)
    );
  }

  function getProductsForSubcategoryView(site, subcategoryId) {
    return getActiveProducts(site).filter((p) => p.categoryId === subcategoryId);
  }

  function applyStoreFiltersAndSort(products) {
    const q = (appState.storeFilters.search || '').trim().toLowerCase();
    const inStockOnly = Boolean(appState.storeFilters.inStockOnly);
    const sort = appState.storeFilters.sort || 'newest';

    let list = products.filter((p) => {
      if (inStockOnly && (Number(p.stock) || 0) <= 0) return false;
      if (q) {
        const hay = `${p.name} ${p.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = list.slice();
    if (sort === 'price-asc') {
      list.sort((a, b) => Number(a.price) - Number(b.price));
    } else if (sort === 'price-desc') {
      list.sort((a, b) => Number(b.price) - Number(a.price));
    } else {
      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }
    return list;
  }

  function seedSampleCatalogue(site) {
    const now = Date.now();
    const catVetementsId = generateId('cat');
    const subTshirtsId = generateId('cat');
    const subRobesId = generateId('cat');
    const catAccessoiresId = generateId('cat');

    const newCategories = [
      {
        id: catVetementsId,
        name: 'Vêtements',
        description: 'Essentiels en coton biologique et coupes soignées.',
        image: '',
        imageAlt: 'Collection de vêtements',
        order: 1,
        visible: true,
        parentId: null,
      },
      {
        id: subTshirtsId,
        name: 'T-shirts',
        description: 'T-shirts épais fabriqués en séries maîtrisées.',
        image: '',
        imageAlt: 'Sous-catégorie T-shirts',
        order: 1,
        visible: true,
        parentId: catVetementsId,
      },
      {
        id: subRobesId,
        name: 'Robes',
        description: 'Robes fluides pensées pour la mi-saison.',
        image: '',
        imageAlt: 'Sous-catégorie Robes',
        order: 2,
        visible: true,
        parentId: catVetementsId,
      },
      {
        id: catAccessoiresId,
        name: 'Accessoires',
        description: 'Pièces de maroquinerie et horlogerie intemporelles.',
        image: '',
        imageAlt: 'Collection d’accessoires',
        order: 2,
        visible: true,
        parentId: null,
      },
    ];

    const newProducts = [
      {
        id: generateId('prod'),
        name: 'T-shirt coton lourd Écru',
        categoryId: subTshirtsId,
        price: 39.0,
        compareAtPrice: 49.0,
        images: [],
        description: 'Jersey 240 g/m² en coton biologique peigné, col rond renforcé.',
        stock: 18,
        status: 'actif',
        createdAt: new Date(now - 30000).toISOString(),
      },
      {
        id: generateId('prod'),
        name: 'Robe midi lin naturel',
        categoryId: subRobesId,
        price: 115.0,
        compareAtPrice: null,
        images: [],
        description: 'Lin lavé respirant, coupe droite ceinturée à la taille.',
        stock: 7,
        status: 'actif',
        createdAt: new Date(now - 20000).toISOString(),
      },
      {
        id: generateId('prod'),
        name: 'Sac cabas toile & cuir',
        categoryId: catAccessoiresId,
        price: 89.5,
        compareAtPrice: 109.0,
        images: [],
        description: 'Toile épaisse déperlante, anses en cuir pleine fleur et poche intérieure.',
        stock: 11,
        status: 'actif',
        createdAt: new Date(now - 10000).toISOString(),
      },
      {
        id: generateId('prod'),
        name: 'Montre classique cadran ivoire',
        categoryId: catAccessoiresId,
        price: 165.0,
        compareAtPrice: null,
        images: [],
        description: 'Boîtier acier brossé 38 mm, bracelet cuir surpiqué, étanche 5 ATM.',
        stock: 4,
        status: 'actif',
        createdAt: new Date(now).toISOString(),
      },
    ];

    site.categories = [...(site.categories || []), ...newCategories];
    site.products = [...(site.products || []), ...newProducts];
    upsertSite(site);
  }

  /* --------------------------------------------------------------------------
     11. Toast & Accessible Modal System
     -------------------------------------------------------------------------- */

  function showToast(message, tone) {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const toast = document.createElement('div');
    toast.className = `toast ${tone === 'error' ? 'is-error' : tone === 'success' ? 'is-success' : ''}`;
    toast.textContent = message;
    region.appendChild(toast);
    window.setTimeout(() => {
      toast.remove();
    }, 4200);
  }

  function openConfirmModal({ title, bodyHtml, confirmLabel, confirmTone, onConfirm }) {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.hidden = false;
    root.innerHTML = `
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 id="modal-title" style="font-size:1.25rem;">${escapeHtml(title)}</h2>
        <div class="stack-sm" style="font-size:0.9375rem;color:var(--ink-secondary);">${bodyHtml}</div>
        <div class="row-wrap" style="justify-content:flex-end;margin-top:0.5rem;">
          <button type="button" class="btn" id="modal-cancel-btn">Annuler</button>
          <button type="button" class="btn ${confirmTone === 'danger' ? 'btn-danger-solid' : 'btn-primary'}" id="modal-confirm-btn">
            ${escapeHtml(confirmLabel || 'Confirmer')}
          </button>
        </div>
      </div>
    `;

    const close = () => {
      root.hidden = true;
      root.innerHTML = '';
      document.removeEventListener('keydown', onKey);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };

    document.addEventListener('keydown', onKey);
    root.onclick = (e) => {
      if (e.target === root) close();
    };

    const cancelBtn = document.getElementById('modal-cancel-btn');
    const confirmBtn = document.getElementById('modal-confirm-btn');
    if (cancelBtn) cancelBtn.onclick = close;
    if (confirmBtn) {
      confirmBtn.focus();
      confirmBtn.onclick = () => {
        close();
        if (typeof onConfirm === 'function') onConfirm();
      };
    }
  }

  /* --------------------------------------------------------------------------
     12. GDPR Data Export
     -------------------------------------------------------------------------- */

  function downloadUserDataGdpr(user) {
    if (!user) return;
    const sites = getUserSites(user.id);
    const allCarts = readStorage(STORAGE_KEYS.carts, {});
    const userCarts = {};
    sites.forEach((s) => {
      if (allCarts[s.id]) userCarts[s.id] = allCarts[s.id];
    });

    // Exclude passwordHash from personal data export
    const exportPayload = {
      exportFormat: 'Atelier Web — Export RGPD (v1)',
      exportedAt: new Date().toISOString(),
      noteSecurite: 'Les hachages de mots de passe et secrets sont exclus de cet export.',
      compte: {
        id: user.id,
        nom: user.name,
        email: user.email,
        creeLe: user.createdAt,
      },
      sites,
      paniersLocaux: userCarts,
    };

    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateSlug = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `atelier-web-mes-donnees-${dateSlug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Vos données personnelles ont été téléchargées au format JSON.', 'success');
  }

  /* --------------------------------------------------------------------------
     13. Generated Site Renderer (Used in Live Preview & Fullscreen Viewer)
     -------------------------------------------------------------------------- */

  function renderGeneratedSiteHtml(site, route, isPublishedMode) {
    const plan = site.plan;
    if (!plan) {
      return `
        <div class="empty-state" style="margin:2rem;">
          <h3>Aucun plan de site généré</h3>
          <p class="page-lead">Passez par l’étape 5 « Génération IA » pour créer le contenu et la palette de votre site.</p>
        </div>
      `;
    }

    const palette = plan.palette || STYLE_PALETTES.moderne;
    const pCol = sanitizeHexColor(palette.primary, '#1d4ed8');
    const sCol = sanitizeHexColor(palette.secondary, '#0f172a');
    const aCol = sanitizeHexColor(palette.accent, '#0f766e');
    const isEcommerce = site.pack === 'ecommerce';
    const cartCount = isEcommerce ? getCartCount(site.id) : 0;
    const scopeAttr = isPublishedMode ? 'published' : 'preview';

    const navItems = [
      { key: 'accueil', label: 'Accueil' },
      ...(isEcommerce ? [{ key: 'boutique', label: 'Boutique' }] : []),
      { key: 'apropos', label: 'À propos' },
      { key: 'services', label: 'Services' },
      { key: 'contact', label: 'Contact' },
    ];

    const isShopRoute = ['boutique', 'categorie', 'sous-categorie', 'produit'].includes(route.page);
    const menuParentCats = isEcommerce ? getVisibleLevel1Categories(site) : [];
    const totalActiveCount = isEcommerce ? getActiveProducts(site).length : 0;

    const boutiqueMenuHtml = isEcommerce
      ? `
        <div class="gen-menu-dropdown" data-shop-dropdown>
          <div class="gen-menu-trigger-row">
            <button
              type="button"
              class="gen-nav-btn ${isShopRoute ? 'is-active' : ''}"
              data-site-nav="${scopeAttr}"
              data-page="boutique"
            >
              Boutique
            </button>
            <button
              type="button"
              class="gen-menu-caret"
              data-toggle-shop-menu
              aria-expanded="false"
              aria-haspopup="menu"
              aria-label="Afficher les catégories de la boutique"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>
          </div>

          <div class="gen-submenu" role="menu" aria-label="Catégories de la boutique">
            <div class="gen-submenu-panel">
              <button
                type="button"
                role="menuitem"
                class="gen-submenu-all"
                data-site-nav="${scopeAttr}"
                data-page="boutique"
              >
                <span>Toute la boutique</span>
                <span class="gen-menu-count tabular">${totalActiveCount}</span>
              </button>
              <div class="gen-submenu-divider"></div>
              ${
                menuParentCats.length === 0
                  ? `<p class="gen-submenu-empty">Aucune catégorie publiée. Ajoutez des catégories visibles avec des produits actifs à l’étape 7.</p>`
                  : menuParentCats
                      .map((cat) => {
                        const childSubs = getVisibleSubcategories(site, cat.id);
                        const hasChildren = childSubs.length > 0;
                        const catActive = route.categoryId === cat.id;
                        const catCount = getProductsForCategoryView(site, cat.id).length;
                        return `
                          <div class="gen-submenu-item ${hasChildren ? 'has-children' : ''}" data-shop-parent>
                            <div class="gen-submenu-row ${catActive ? 'is-active' : ''}">
                              <button
                                type="button"
                                role="menuitem"
                                class="gen-submenu-link"
                                data-open-category="${scopeAttr}"
                                data-category-id="${escapeHtml(cat.id)}"
                              >
                                <span class="gen-menu-label">${escapeHtml(cat.name)}</span>
                                <span class="gen-menu-count tabular">${catCount}</span>
                              </button>
                              ${
                                hasChildren
                                  ? `<button
                                      type="button"
                                      class="gen-submenu-expand"
                                      data-toggle-sub-menu
                                      aria-expanded="false"
                                      aria-label="Sous-catégories de ${escapeHtml(cat.name)}"
                                    >
                                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
                                    </button>`
                                  : ''
                              }
                            </div>
                            ${
                              hasChildren
                                ? `<div class="gen-subsubmenu" role="menu" aria-label="Sous-catégories de ${escapeHtml(cat.name)}">
                                    <div class="gen-subsubmenu-panel">
                                      <div class="gen-subsubmenu-title">${escapeHtml(cat.name)}</div>
                                      ${childSubs
                                        .map((sub) => {
                                          const subActive = route.subcategoryId === sub.id;
                                          const subCount = getProductsForSubcategoryView(site, sub.id).length;
                                          return `
                                            <button
                                              type="button"
                                              role="menuitem"
                                              class="gen-subsubmenu-link ${subActive ? 'is-active' : ''}"
                                              data-open-subcategory="${scopeAttr}"
                                              data-category-id="${escapeHtml(cat.id)}"
                                              data-subcategory-id="${escapeHtml(sub.id)}"
                                            >
                                              <span class="gen-menu-label">${escapeHtml(sub.name)}</span>
                                              <span class="gen-menu-count tabular">${subCount}</span>
                                            </button>`;
                                        })
                                        .join('')}
                                    </div>
                                  </div>`
                                : ''
                            }
                          </div>`;
                      })
                      .join('')
              }
            </div>
          </div>
        </div>`
      : '';

    const headerHtml = `
      <header class="gen-header">
        <button type="button" class="gen-brand" data-site-nav="${scopeAttr}" data-page="accueil">
          ${
            site.logo && site.logo.dataUrl
              ? `<img src="${escapeHtml(site.logo.dataUrl)}" alt="${escapeHtml(site.logo.alt || plan.businessName)}" />`
              : ''
          }
          <span>${escapeHtml(plan.businessName)}</span>
        </button>

        <nav class="gen-nav" aria-label="Navigation du site généré">
          ${navItems
            .map((item) => {
              if (item.key === 'boutique' && isEcommerce) {
                return boutiqueMenuHtml;
              }
              const active = route.page === item.key;
              return `
                <button
                  type="button"
                  class="gen-nav-btn ${active ? 'is-active' : ''}"
                  data-site-nav="${scopeAttr}"
                  data-page="${item.key}"
                >
                  ${escapeHtml(item.label)}
                </button>`;
            })
            .join('')}
        </nav>

        ${
          isEcommerce
            ? `<button type="button" class="gen-cart-btn tabular" data-site-nav="${scopeAttr}" data-page="panier">
                Panier (${cartCount})
              </button>`
            : ''
        }
      </header>
    `;

    let bodyHtml = '';
    if (route.page === 'accueil') {
      bodyHtml = renderGenHome(site, plan, pCol, aCol, scopeAttr, isEcommerce);
    } else if (route.page === 'apropos') {
      bodyHtml = renderGenAbout(plan, pCol, aCol);
    } else if (route.page === 'services') {
      bodyHtml = renderGenServices(plan, scopeAttr);
    } else if (route.page === 'contact') {
      bodyHtml = renderGenContact(plan);
    } else if (route.page === 'boutique' && isEcommerce) {
      bodyHtml = renderGenShopHome(site, pCol, aCol, scopeAttr);
    } else if (route.page === 'categorie' && isEcommerce) {
      bodyHtml = renderGenCategoryPage(site, route.categoryId, pCol, aCol, scopeAttr);
    } else if (route.page === 'sous-categorie' && isEcommerce) {
      bodyHtml = renderGenSubcategoryPage(site, route.subcategoryId, pCol, aCol, scopeAttr);
    } else if (route.page === 'produit' && isEcommerce) {
      bodyHtml = renderGenProductPage(site, route.productId, route.selectedImageIdx || 0, pCol, aCol, scopeAttr);
    } else if (route.page === 'panier' && isEcommerce) {
      bodyHtml = renderGenCartPage(site, scopeAttr);
    } else {
      bodyHtml = renderGenHome(site, plan, pCol, aCol, scopeAttr, isEcommerce);
    }

    const domainLabel =
      site.domain && site.domain.fullDomain ? site.domain.fullDomain : 'mon-entreprise.fr';

    const footerHtml = `
      <footer class="gen-footer">
        <div class="gen-footer-inner">
          <div>
            <strong>${escapeHtml(plan.businessName)}</strong>
            <span aria-hidden="true"> · </span>
            <span>${escapeHtml(plan.tagline)}</span>
          </div>
          <div class="mono-inline">${escapeHtml(domainLabel)}</div>
        </div>
      </footer>
    `;

    return `
      <div class="gen-site" style="--site-primary:${pCol};--site-secondary:${sCol};--site-accent:${aCol};">
        ${headerHtml}
        <div class="gen-main">${bodyHtml}</div>
        ${footerHtml}
      </div>
    `;
  }

  function renderGenHome(site, plan, pCol, aCol, scopeAttr, isEcommerce) {
    const hero = plan.pages.accueil;
    const visibleCats = isEcommerce ? getVisibleLevel1Categories(site) : [];
    const activeProds = isEcommerce ? getActiveProducts(site).slice(0, 3) : [];

    return `
      <section class="gen-hero">
        <div class="gen-hero-grid">
          <div>
            <p class="page-kicker" style="margin-bottom:0.5rem;">${escapeHtml(plan.tagline)}</p>
            <h1 class="gen-hero-title">${escapeHtml(hero.title)}</h1>
            <p class="gen-hero-sub">${escapeHtml(hero.subtitle)}</p>
            <div class="row-wrap">
              <button
                type="button"
                class="gen-cta"
                data-site-nav="${scopeAttr}"
                data-page="${isEcommerce ? 'boutique' : 'services'}"
              >
                ${escapeHtml(hero.ctaLabel || 'Découvrir')}
              </button>
              <button
                type="button"
                class="gen-cta gen-cta-secondary"
                data-site-nav="${scopeAttr}"
                data-page="contact"
              >
                Nous contacter
              </button>
            </div>
          </div>

          <div class="gen-media-frame">
            ${
              hero.image
                ? `<img src="${escapeHtml(hero.image)}" alt="${escapeHtml(hero.imageAlt || hero.title)}" />`
                : buildEditorialSvg(hero.imageAlt || plan.businessName, pCol, aCol, 'hero')
            }
          </div>
        </div>
      </section>

      <section class="gen-container">
        <h2 class="gen-section-title">Nos engagements</h2>
        <div class="gen-highlights">
          ${(hero.highlights || [])
            .map(
              (item) => `
              <article class="gen-card">
                <div class="gen-accent-line" aria-hidden="true"></div>
                <h3 style="font-size:1.05rem;">${escapeHtml(item.title)}</h3>
                <p style="font-size:0.9rem;color:var(--site-muted);">${escapeHtml(item.text)}</p>
              </article>`
            )
            .join('')}
        </div>
      </section>

      ${
        isEcommerce && visibleCats.length > 0
          ? `
        <section class="gen-container" style="padding-top:0;">
          <div class="row-between" style="margin-bottom:1rem;">
            <h2 class="gen-section-title" style="margin:0;">Sélection boutique</h2>
            <button type="button" class="link-btn" data-site-nav="${scopeAttr}" data-page="boutique">
              Voir toute la boutique
            </button>
          </div>
          <div class="store-grid">
            ${activeProds.map((p) => renderProductCardHtml(site, p, pCol, aCol, scopeAttr)).join('')}
          </div>
        </section>`
          : ''
      }
    `;
  }

  function renderGenAbout(plan, pCol, aCol) {
    const about = plan.pages.apropos;
    return `
      <section class="gen-container">
        <div class="grid-2" style="align-items:center;margin-bottom:2rem;">
          <div class="stack-md">
            <h1 class="gen-hero-title" style="font-size:2rem;margin:0;">${escapeHtml(about.title)}</h1>
            <p style="color:var(--site-muted);white-space:pre-line;">${escapeHtml(about.story)}</p>
          </div>
          <div class="gen-media-frame">
            ${
              about.image
                ? `<img src="${escapeHtml(about.image)}" alt="${escapeHtml(about.imageAlt || about.title)}" />`
                : buildEditorialSvg(about.imageAlt || about.title, pCol, aCol, 'about')
            }
          </div>
        </div>

        <h2 class="gen-section-title">Nos valeurs</h2>
        <div class="gen-highlights">
          ${(about.values || [])
            .map(
              (v) => `
              <article class="gen-card">
                <div class="gen-accent-line" aria-hidden="true"></div>
                <h3 style="font-size:1.05rem;">${escapeHtml(v.title)}</h3>
                <p style="font-size:0.9rem;color:var(--site-muted);">${escapeHtml(v.text)}</p>
              </article>`
            )
            .join('')}
        </div>
      </section>
    `;
  }

  function renderGenServices(plan, scopeAttr) {
    const services = plan.pages.services;
    return `
      <section class="gen-container">
        <div class="stack-sm" style="margin-bottom:1.75rem;">
          <h1 class="gen-hero-title" style="font-size:2rem;margin:0;">${escapeHtml(services.title)}</h1>
          <p class="page-lead">${escapeHtml(services.intro)}</p>
        </div>

        <div class="grid-3">
          ${(services.items || [])
            .map(
              (item) => `
              <article class="gen-card">
                <div class="gen-accent-line" aria-hidden="true"></div>
                <h2 style="font-size:1.1rem;">${escapeHtml(item.title)}</h2>
                <p style="font-size:0.9rem;color:var(--site-muted);flex:1;">${escapeHtml(item.description)}</p>
                <div class="meta-line" style="padding-top:0.5rem;border-top:1px solid var(--site-border);">
                  <strong class="tabular" style="color:var(--site-secondary);">${escapeHtml(item.priceHint || 'Sur devis')}</strong>
                </div>
              </article>`
            )
            .join('')}
        </div>

        <div style="margin-top:2rem;">
          <button type="button" class="gen-cta" data-site-nav="${scopeAttr}" data-page="contact">
            Demander un renseignement
          </button>
        </div>
      </section>
    `;
  }

  function renderGenContact(plan) {
    const contact = plan.pages.contact;
    return `
      <section class="gen-container">
        <div class="grid-2" style="align-items:start;">
          <div class="stack-md">
            <h1 class="gen-hero-title" style="font-size:2rem;margin:0;">${escapeHtml(contact.title)}</h1>
            <p style="color:var(--site-muted);">${escapeHtml(contact.intro)}</p>
            <div class="gen-card">
              <div class="stack-sm" style="font-size:0.925rem;">
                <div><strong>Adresse :</strong> ${escapeHtml(contact.address)}</div>
                <div><strong>Téléphone :</strong> <span class="tabular">${escapeHtml(contact.phone)}</span></div>
                <div><strong>E-mail :</strong> ${escapeHtml(contact.email)}</div>
                <div><strong>Horaires :</strong> ${escapeHtml(contact.hours)}</div>
              </div>
            </div>
          </div>

          <form class="gen-card stack-sm" data-gen-contact-form>
            <h2 style="font-size:1.15rem;">Envoyer un message</h2>
            <div class="field">
              <label for="gen-c-name">Votre nom</label>
              <input id="gen-c-name" name="name" class="input" type="text" required placeholder="Camille Martin" />
            </div>
            <div class="field">
              <label for="gen-c-email">Votre e-mail</label>
              <input id="gen-c-email" name="email" class="input" type="email" required placeholder="camille@exemple.fr" />
            </div>
            <div class="field">
              <label for="gen-c-msg">Message</label>
              <textarea id="gen-c-msg" name="message" class="textarea" required placeholder="Décrivez votre demande…"></textarea>
            </div>
            <button type="submit" class="gen-cta">Envoyer la demande</button>
          </form>
        </div>
      </section>
    `;
  }

  function renderProductCardHtml(site, product, pCol, aCol, scopeAttr) {
    const firstImg = product.images && product.images[0];
    const cat = (site.categories || []).find((c) => c.id === product.categoryId);
    const hasOldPrice =
      product.compareAtPrice !== null &&
      product.compareAtPrice !== undefined &&
      Number(product.compareAtPrice) > Number(product.price);

    return `
      <article class="store-prod-card">
        <button
          type="button"
          class="store-card-media"
          style="border:none;padding:0;cursor:pointer;width:100%;"
          data-open-product="${scopeAttr}"
          data-product-id="${escapeHtml(product.id)}"
          aria-label="Voir le produit ${escapeHtml(product.name)}"
        >
          ${
            firstImg && firstImg.dataUrl
              ? `<img src="${escapeHtml(firstImg.dataUrl)}" alt="${escapeHtml(firstImg.alt || product.name)}" />`
              : buildEditorialSvg(product.name, pCol, aCol, 'product')
          }
        </button>
        <div class="store-card-body">
          <div class="meta-line">
            <span>${escapeHtml(cat ? cat.name : 'Catalogue')}</span>
            <span aria-hidden="true">·</span>
            <span class="${product.stock > 0 ? 'status-success' : 'status-danger'}">
              ${product.stock > 0 ? `En stock (${product.stock})` : 'Rupture'}
            </span>
          </div>
          <h3 style="font-size:1rem;">
            <button
              type="button"
              style="background:none;border:none;padding:0;text-align:left;cursor:pointer;font:inherit;color:var(--site-secondary);"
              data-open-product="${scopeAttr}"
              data-product-id="${escapeHtml(product.id)}"
            >
              ${escapeHtml(product.name)}
            </button>
          </h3>
          <div class="store-price-row">
            <span class="store-price">${formatEur(product.price)}</span>
            ${hasOldPrice ? `<span class="store-price-old">${formatEur(product.compareAtPrice)}</span>` : ''}
          </div>
          <div style="margin-top:0.5rem;">
            <button
              type="button"
              class="btn btn-sm"
              style="width:100%;"
              data-open-product="${scopeAttr}"
              data-product-id="${escapeHtml(product.id)}"
            >
              Voir le produit
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderStoreFilterBarHtml(scopeAttr) {
    return `
      <div class="store-filter-bar" role="region" aria-label="Tri et filtres produits">
        <div class="field" style="flex:1;min-width:180px;">
          <label for="sf-search-${scopeAttr}">Rechercher</label>
          <input
            id="sf-search-${scopeAttr}"
            class="input"
            type="search"
            value="${escapeHtml(appState.storeFilters.search)}"
            placeholder="Nom ou description…"
            data-store-filter="search"
            data-scope="${scopeAttr}"
          />
        </div>
        <div class="field" style="min-width:180px;">
          <label for="sf-sort-${scopeAttr}">Trier par</label>
          <select id="sf-sort-${scopeAttr}" class="select" data-store-filter="sort" data-scope="${scopeAttr}">
            <option value="newest" ${appState.storeFilters.sort === 'newest' ? 'selected' : ''}>Nouveautés</option>
            <option value="price-asc" ${appState.storeFilters.sort === 'price-asc' ? 'selected' : ''}>Prix croissant</option>
            <option value="price-desc" ${appState.storeFilters.sort === 'price-desc' ? 'selected' : ''}>Prix décroissant</option>
          </select>
        </div>
        <label class="checkbox-row" style="padding-bottom:0.55rem;">
          <input
            type="checkbox"
            ${appState.storeFilters.inStockOnly ? 'checked' : ''}
            data-store-filter="inStockOnly"
            data-scope="${scopeAttr}"
          />
          <span>En stock uniquement</span>
        </label>
      </div>
    `;
  }

  function renderGenShopHome(site, pCol, aCol, scopeAttr) {
    const visibleCats = getVisibleLevel1Categories(site);

    if (visibleCats.length === 0) {
      return `
        <section class="gen-container">
          <h1 class="gen-hero-title" style="font-size:2rem;">Boutique</h1>
          <div class="empty-state" style="margin-top:1.25rem;">
            <h2>Aucune catégorie publiée pour le moment</h2>
            <p class="page-lead">
              Ajoutez des catégories visibles contenant au moins un produit actif dans l’étape 7 « Catalogue ».
              Les catégories vides ou masquées n’apparaissent pas sur la boutique.
            </p>
          </div>
        </section>
      `;
    }

    return `
      <section class="gen-container">
        <div class="stack-sm" style="margin-bottom:1.5rem;">
          <h1 class="gen-hero-title" style="font-size:2rem;margin:0;">Boutique</h1>
          <p class="page-lead">Parcourez nos catégories disponibles.</p>
        </div>

        <div class="store-grid">
          ${visibleCats
            .map((cat) => {
              const count = getProductsForCategoryView(site, cat.id).length;
              const subCount = getVisibleSubcategories(site, cat.id).length;
              return `
                <article class="store-cat-card">
                  <button
                    type="button"
                    class="store-card-media"
                    style="border:none;padding:0;cursor:pointer;width:100%;"
                    data-open-category="${scopeAttr}"
                    data-category-id="${escapeHtml(cat.id)}"
                    aria-label="Ouvrir la catégorie ${escapeHtml(cat.name)}"
                  >
                    ${
                      cat.image
                        ? `<img src="${escapeHtml(cat.image)}" alt="${escapeHtml(cat.imageAlt || cat.name)}" />`
                        : buildEditorialSvg(cat.name, pCol, aCol, 'product')
                    }
                  </button>
                  <div class="store-card-body">
                    <div class="meta-line tabular">
                      <span>${count} produit${count > 1 ? 's' : ''}</span>
                      ${subCount > 0 ? `<span aria-hidden="true">·</span><span>${subCount} sous-catégorie${subCount > 1 ? 's' : ''}</span>` : ''}
                    </div>
                    <h2 style="font-size:1.15rem;">${escapeHtml(cat.name)}</h2>
                    ${cat.description ? `<p style="font-size:0.875rem;color:var(--site-muted);">${escapeHtml(cat.description)}</p>` : ''}
                    <div style="margin-top:auto;padding-top:0.5rem;">
                      <button
                        type="button"
                        class="btn btn-sm"
                        style="width:100%;"
                        data-open-category="${scopeAttr}"
                        data-category-id="${escapeHtml(cat.id)}"
                      >
                        Explorer la catégorie
                      </button>
                    </div>
                  </div>
                </article>`;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  function renderGenCategoryPage(site, categoryId, pCol, aCol, scopeAttr) {
    const visibleCats = getVisibleLevel1Categories(site);
    const cat = visibleCats.find((c) => c.id === categoryId);

    if (!cat) {
      return `
        <section class="gen-container">
          <div class="empty-state">
            <h2>Catégorie indisponible</h2>
            <p class="page-lead">Cette catégorie est masquée, vide ou n’existe plus.</p>
            <button type="button" class="gen-cta" data-site-nav="${scopeAttr}" data-page="boutique">
              Retour à la boutique
            </button>
          </div>
        </section>
      `;
    }

    const visibleSubs = getVisibleSubcategories(site, cat.id);
    const rawProducts = getProductsForCategoryView(site, cat.id);
    const filtered = applyStoreFiltersAndSort(rawProducts);

    return `
      <section class="gen-container">
        <nav class="store-breadcrumb" aria-label="Fil d'Ariane">
          <button type="button" data-site-nav="${scopeAttr}" data-page="boutique">Boutique</button>
          <span aria-hidden="true">/</span>
          <span>${escapeHtml(cat.name)}</span>
        </nav>

        <div class="stack-sm" style="margin-bottom:1.5rem;">
          <h1 class="gen-hero-title" style="font-size:2rem;margin:0;">${escapeHtml(cat.name)}</h1>
          ${cat.description ? `<p class="page-lead">${escapeHtml(cat.description)}</p>` : ''}
        </div>

        ${
          visibleSubs.length > 0
            ? `
          <div class="stack-sm" style="margin-bottom:2rem;">
            <h2 style="font-size:1.15rem;">Sous-catégories</h2>
            <div class="store-grid">
              ${visibleSubs
                .map((sub) => {
                  const subCount = getProductsForSubcategoryView(site, sub.id).length;
                  return `
                    <article class="store-cat-card">
                      <div class="store-card-body">
                        <div class="meta-line tabular"><span>${subCount} produit${subCount > 1 ? 's' : ''}</span></div>
                        <h3 style="font-size:1.05rem;">${escapeHtml(sub.name)}</h3>
                        ${sub.description ? `<p style="font-size:0.875rem;color:var(--site-muted);">${escapeHtml(sub.description)}</p>` : ''}
                        <div style="margin-top:auto;padding-top:0.5rem;">
                          <button
                            type="button"
                            class="btn btn-sm"
                            data-open-subcategory="${scopeAttr}"
                            data-category-id="${escapeHtml(cat.id)}"
                            data-subcategory-id="${escapeHtml(sub.id)}"
                          >
                            Voir la sous-catégorie
                          </button>
                        </div>
                      </div>
                    </article>`;
                })
                .join('')}
            </div>
          </div>`
            : ''
        }

        <h2 style="font-size:1.15rem;margin-bottom:0.75rem;">Produits (${filtered.length})</h2>
        ${renderStoreFilterBarHtml(scopeAttr)}

        ${
          filtered.length === 0
            ? `
          <div class="empty-state">
            <h3>Aucun produit ne correspond à vos filtres</h3>
            <p class="page-lead">Essayez un autre mot-clé ou réinitialisez les filtres en cours.</p>
            <button type="button" class="btn" data-reset-store-filters="${scopeAttr}">
              Réinitialiser les filtres
            </button>
          </div>`
            : `<div class="store-grid">${filtered
                .map((p) => renderProductCardHtml(site, p, pCol, aCol, scopeAttr))
                .join('')}</div>`
        }
      </section>
    `;
  }

  function renderGenSubcategoryPage(site, subcategoryId, pCol, aCol, scopeAttr) {
    const sub = (site.categories || []).find((c) => c.id === subcategoryId && c.parentId);
    const parent = sub ? (site.categories || []).find((c) => c.id === sub.parentId) : null;
    const isVisible =
      sub &&
      parent &&
      parent.visible &&
      sub.visible &&
      getProductsForSubcategoryView(site, sub.id).length > 0;

    if (!isVisible) {
      return `
        <section class="gen-container">
          <div class="empty-state">
            <h2>Sous-catégorie indisponible</h2>
            <p class="page-lead">Cette sous-catégorie est masquée ou ne contient aucun produit actif.</p>
            <button type="button" class="gen-cta" data-site-nav="${scopeAttr}" data-page="boutique">
              Retour à la boutique
            </button>
          </div>
        </section>
      `;
    }

    const filtered = applyStoreFiltersAndSort(getProductsForSubcategoryView(site, sub.id));

    return `
      <section class="gen-container">
        <nav class="store-breadcrumb" aria-label="Fil d'Ariane">
          <button type="button" data-site-nav="${scopeAttr}" data-page="boutique">Boutique</button>
          <span aria-hidden="true">/</span>
          <button type="button" data-open-category="${scopeAttr}" data-category-id="${escapeHtml(parent.id)}">
            ${escapeHtml(parent.name)}
          </button>
          <span aria-hidden="true">/</span>
          <span>${escapeHtml(sub.name)}</span>
        </nav>

        <div class="row-between" style="margin-bottom:1.25rem;">
          <div class="stack-sm">
            <h1 class="gen-hero-title" style="font-size:2rem;margin:0;">${escapeHtml(sub.name)}</h1>
            ${sub.description ? `<p class="page-lead">${escapeHtml(sub.description)}</p>` : ''}
          </div>
          <button
            type="button"
            class="btn btn-sm"
            data-open-category="${scopeAttr}"
            data-category-id="${escapeHtml(parent.id)}"
          >
            ← Retour à ${escapeHtml(parent.name)}
          </button>
        </div>

        ${renderStoreFilterBarHtml(scopeAttr)}

        ${
          filtered.length === 0
            ? `
          <div class="empty-state">
            <h3>Aucun produit trouvé</h3>
            <p class="page-lead">Aucun article ne correspond aux critères sélectionnés dans cette sous-catégorie.</p>
            <button type="button" class="btn" data-reset-store-filters="${scopeAttr}">
              Réinitialiser les filtres
            </button>
          </div>`
            : `<div class="store-grid">${filtered
                .map((p) => renderProductCardHtml(site, p, pCol, aCol, scopeAttr))
                .join('')}</div>`
        }
      </section>
    `;
  }

  function renderGenProductPage(site, productId, selectedImageIdx, pCol, aCol, scopeAttr) {
    const product = getActiveProducts(site).find((p) => p.id === productId);
    if (!product) {
      return `
        <section class="gen-container">
          <div class="empty-state">
            <h2>Produit introuvable</h2>
            <p class="page-lead">Ce produit n’est plus disponible ou est encore en brouillon.</p>
            <button type="button" class="gen-cta" data-site-nav="${scopeAttr}" data-page="boutique">
              Retour à la boutique
            </button>
          </div>
        </section>
      `;
    }

    const cat = (site.categories || []).find((c) => c.id === product.categoryId);
    const parentCat =
      cat && cat.parentId ? (site.categories || []).find((c) => c.id === cat.parentId) : null;
    const images = Array.isArray(product.images) ? product.images : [];
    const activeImg = images[selectedImageIdx] || images[0] || null;
    const hasOldPrice =
      product.compareAtPrice !== null &&
      product.compareAtPrice !== undefined &&
      Number(product.compareAtPrice) > Number(product.price);

    return `
      <section class="gen-container">
        <nav class="store-breadcrumb" aria-label="Fil d'Ariane">
          <button type="button" data-site-nav="${scopeAttr}" data-page="boutique">Boutique</button>
          ${
            parentCat
              ? `<span aria-hidden="true">/</span>
                 <button type="button" data-open-category="${scopeAttr}" data-category-id="${escapeHtml(parentCat.id)}">${escapeHtml(parentCat.name)}</button>`
              : ''
          }
          ${
            cat
              ? `<span aria-hidden="true">/</span>
                 <button type="button" ${
                   parentCat
                     ? `data-open-subcategory="${scopeAttr}" data-category-id="${escapeHtml(parentCat.id)}" data-subcategory-id="${escapeHtml(cat.id)}"`
                     : `data-open-category="${scopeAttr}" data-category-id="${escapeHtml(cat.id)}"`
                 }>${escapeHtml(cat.name)}</button>`
              : ''
          }
          <span aria-hidden="true">/</span>
          <span>${escapeHtml(product.name)}</span>
        </nav>

        <div class="pdp-grid">
          <div>
            <div class="gen-media-frame" style="aspect-ratio:4/3;">
              ${
                activeImg && activeImg.dataUrl
                  ? `<img src="${escapeHtml(activeImg.dataUrl)}" alt="${escapeHtml(activeImg.alt || product.name)}" />`
                  : buildEditorialSvg(product.name, pCol, aCol, 'product')
              }
            </div>
            ${
              images.length > 1
                ? `
              <div class="pdp-thumbs" role="group" aria-label="Galerie d'images du produit">
                ${images
                  .map(
                    (img, idx) => `
                  <button
                    type="button"
                    class="pdp-thumb-btn ${idx === selectedImageIdx ? 'is-active' : ''}"
                    data-select-pdp-img="${scopeAttr}"
                    data-img-idx="${idx}"
                    aria-label="Afficher l'image ${idx + 1}"
                  >
                    <img src="${escapeHtml(img.dataUrl)}" alt="${escapeHtml(img.alt || product.name)}" />
                  </button>`
                  )
                  .join('')}
              </div>`
                : ''
            }
          </div>

          <div class="stack-md">
            <div>
              <div class="meta-line" style="margin-bottom:0.4rem;">
                <span>${escapeHtml(cat ? cat.name : 'Boutique')}</span>
                <span aria-hidden="true">·</span>
                <span class="${product.stock > 0 ? 'status-success' : 'status-danger'}">
                  ${product.stock > 0 ? `En stock (${product.stock} disponible${product.stock > 1 ? 's' : ''})` : 'Rupture de stock'}
                </span>
              </div>
              <h1 class="gen-hero-title" style="font-size:1.85rem;margin:0;">${escapeHtml(product.name)}</h1>
            </div>

            <div class="store-price-row" style="padding:0;">
              <span class="store-price" style="font-size:1.5rem;">${formatEur(product.price)}</span>
              ${hasOldPrice ? `<span class="store-price-old" style="font-size:1rem;">${formatEur(product.compareAtPrice)}</span>` : ''}
            </div>

            <p style="color:var(--site-muted);white-space:pre-line;">
              ${escapeHtml(product.description || 'Aucune description complémentaire.')}
            </p>

            <div class="row-wrap" style="padding-top:0.5rem;">
              <div class="field" style="width:96px;">
                <label for="pdp-qty-${scopeAttr}">Quantité</label>
                <input
                  id="pdp-qty-${scopeAttr}"
                  class="input tabular"
                  type="number"
                  min="1"
                  max="${Math.max(1, Number(product.stock) || 1)}"
                  value="1"
                  ${product.stock <= 0 ? 'disabled' : ''}
                />
              </div>
              <div style="align-self:flex-end;flex:1;">
                <button
                  type="button"
                  class="gen-cta"
                  style="width:100%;"
                  data-add-to-cart="${scopeAttr}"
                  data-product-id="${escapeHtml(product.id)}"
                  ${product.stock <= 0 ? 'disabled' : ''}
                >
                  ${product.stock > 0 ? 'Ajouter au panier' : 'Indisponible'}
                </button>
              </div>
            </div>

            <p class="field-hint">
              Paiement en ligne : Bientôt disponible. Commande enregistrée directement sans paiement en version 1.
            </p>
          </div>
        </div>
      </section>
    `;
  }

  function renderGenCartPage(site, scopeAttr) {
    const rawCart = getCart(site.id);
    const productsById = new Map((site.products || []).map((p) => [p.id, p]));
    const lines = rawCart
      .map((entry) => {
        const prod = productsById.get(entry.productId);
        if (!prod) return null;
        const unitPrice = Number(prod.price) || 0;
        const qty = Number(entry.quantity) || 1;
        return {
          product: prod,
          quantity: qty,
          unitPrice,
          lineTotal: unitPrice * qty,
        };
      })
      .filter(Boolean);

    const grandTotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);

    return `
      <section class="gen-container">
        <div class="row-between" style="margin-bottom:1.5rem;">
          <h1 class="gen-hero-title" style="font-size:2rem;margin:0;">Votre panier</h1>
          <button type="button" class="btn btn-sm" data-site-nav="${scopeAttr}" data-page="boutique">
            Continuer les achats
          </button>
        </div>

        ${
          appState.lastOrderConfirmation && appState.lastOrderConfirmation.siteId === site.id
            ? `
          <div class="notice notice-success stack-sm" style="margin-bottom:1.5rem;">
            <div class="notice-title">Commande enregistrée — statut : ${escapeHtml(appState.lastOrderConfirmation.status)}</div>
            <p>
              Référence <span class="mono">${escapeHtml(appState.lastOrderConfirmation.id)}</span> ·
              Total : <strong class="tabular">${formatEur(appState.lastOrderConfirmation.total)}</strong>.
              Merci ${escapeHtml(appState.lastOrderConfirmation.customer.name)}, votre commande a bien été transmise au commerçant (sans paiement en ligne).
            </p>
          </div>`
            : ''
        }

        ${
          lines.length === 0
            ? `
          <div class="empty-state">
            <h2>Votre panier est vide</h2>
            <p class="page-lead">Ajoutez des articles depuis la boutique pour préparer votre commande.</p>
            <button type="button" class="gen-cta" data-site-nav="${scopeAttr}" data-page="boutique">
              Parcourir la boutique
            </button>
          </div>`
            : `
          <div class="grid-2" style="align-items:start;">
            <div class="stack-md">
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Produit</th>
                      <th class="num">Prix</th>
                      <th>Quantité</th>
                      <th class="num">Sous-total</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    ${lines
                      .map(
                        (line) => `
                      <tr>
                        <td><strong>${escapeHtml(line.product.name)}</strong></td>
                        <td class="num">${formatEur(line.unitPrice)}</td>
                        <td>
                          <div class="qty-control">
                            <button type="button" aria-label="Diminuer la quantité" data-cart-qty="${scopeAttr}" data-product-id="${escapeHtml(line.product.id)}" data-delta="-1">−</button>
                            <span>${line.quantity}</span>
                            <button type="button" aria-label="Augmenter la quantité" data-cart-qty="${scopeAttr}" data-product-id="${escapeHtml(line.product.id)}" data-delta="1">+</button>
                          </div>
                        </td>
                        <td class="num"><strong>${formatEur(line.lineTotal)}</strong></td>
                        <td class="num">
                          <button type="button" class="btn btn-ghost btn-sm" data-cart-remove="${scopeAttr}" data-product-id="${escapeHtml(line.product.id)}">
                            Retirer
                          </button>
                        </td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colspan="3"><strong>Total TTC</strong></td>
                      <td class="num"><strong style="font-size:1.1rem;">${formatEur(grandTotal)}</strong></td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p class="field-hint">Le panier est conservé automatiquement dans votre navigateur (localStorage).</p>
            </div>

            <form class="gen-card stack-sm" data-checkout-form="${scopeAttr}">
              <h2 style="font-size:1.2rem;">Finaliser la commande</h2>
              <div class="notice notice-info">
                <strong>Paiement en ligne : Bientôt disponible.</strong>
                Cette commande est enregistrée sans règlement en ligne (statut « nouvelle »).
              </div>

              <div class="field">
                <label for="ord-name-${scopeAttr}">Nom complet *</label>
                <input id="ord-name-${scopeAttr}" name="name" class="input" type="text" required placeholder="Claire Bernard" />
              </div>
              <div class="grid-2">
                <div class="field">
                  <label for="ord-email-${scopeAttr}">E-mail *</label>
                  <input id="ord-email-${scopeAttr}" name="email" class="input" type="email" required placeholder="claire@exemple.fr" />
                </div>
                <div class="field">
                  <label for="ord-phone-${scopeAttr}">Téléphone *</label>
                  <input id="ord-phone-${scopeAttr}" name="phone" class="input" type="tel" required placeholder="06 12 34 56 78" />
                </div>
              </div>
              <div class="field">
                <label for="ord-address-${scopeAttr}">Adresse *</label>
                <input id="ord-address-${scopeAttr}" name="address" class="input" type="text" required placeholder="22 avenue Victor Hugo" />
              </div>
              <div class="grid-2">
                <div class="field">
                  <label for="ord-postal-${scopeAttr}">Code postal *</label>
                  <input id="ord-postal-${scopeAttr}" name="postalCode" class="input tabular" type="text" required placeholder="75016" />
                </div>
                <div class="field">
                  <label for="ord-city-${scopeAttr}">Ville *</label>
                  <input id="ord-city-${scopeAttr}" name="city" class="input" type="text" required placeholder="Paris" />
                </div>
              </div>
              <div class="field">
                <label for="ord-notes-${scopeAttr}">Précisions (optionnel)</label>
                <textarea id="ord-notes-${scopeAttr}" name="notes" class="textarea" style="min-height:76px;" placeholder="Créneau de retrait, digicode…"></textarea>
              </div>

              <button type="submit" class="gen-cta" style="margin-top:0.25rem;">
                Valider la commande (${formatEur(grandTotal)})
              </button>
            </form>
          </div>`
        }
      </section>
    `;
  }

  /* --------------------------------------------------------------------------
     14. Studio Views Rendering
     -------------------------------------------------------------------------- */

  function renderHeader() {
    const user = getCurrentUser();
    const actionsEl = document.getElementById('header-actions');
    if (actionsEl) {
      if (user) {
        actionsEl.innerHTML = `
          <span class="header-user-name" title="${escapeHtml(user.email)}">${escapeHtml(user.name)}</span>
          <button type="button" class="btn btn-sm" id="header-logout-btn">Déconnexion</button>
        `;
      } else {
        actionsEl.innerHTML = `
          <button type="button" class="btn btn-primary btn-sm" id="header-login-btn">Créer mon site</button>
        `;
      }
    }

    document.querySelectorAll('.header-nav .nav-link').forEach((btn) => {
      const target = btn.getAttribute('data-nav');
      btn.classList.toggle('is-active', appState.view === target);
    });
  }

  function renderWizardNav() {
    const navEl = document.getElementById('wizard-nav');
    if (!navEl) return;
    if (appState.view !== 'wizard') {
      navEl.hidden = true;
      return;
    }

    const user = getCurrentUser();
    const site = getActiveSite();
    navEl.hidden = false;
    navEl.innerHTML = `
      <div class="wizard-nav-inner">
        ${WIZARD_STEPS.map((step) => {
          const isCurrent = appState.wizardStep === step.num;
          const locked = !user && step.num > 1;
          const done = isStepComplete(step.num, user, site);
          const extra =
            step.num === 7 && site && site.pack === 'vitrine' ? ' (Pack 2)' : '';
          return `
            <button
              type="button"
              class="step-btn ${isCurrent ? 'is-current' : ''} ${done && !isCurrent ? 'is-done' : ''}"
              data-goto-step="${step.num}"
              ${locked ? 'disabled' : ''}
              ${isCurrent ? 'aria-current="step"' : ''}
            >
              <span class="step-num">${step.num}.</span>
              <span>${escapeHtml(step.label)}${escapeHtml(extra)}</span>
            </button>`;
        }).join('')}
      </div>
      <div class="wizard-progress-track" aria-hidden="true">
        <div class="wizard-progress-fill" style="transform: scaleX(${Math.max(1, Math.min(8, appState.wizardStep)) / 8})"></div>
      </div>
    `;
  }

  function isStepComplete(stepNum, user, site) {
    if (stepNum === 1) return Boolean(user);
    if (!site) return false;
    if (stepNum === 2) return Boolean(site.pack);
    if (stepNum === 3) return Boolean(site.domain && site.domain.fullDomain && site.domain.status === 'libre');
    if (stepNum === 4) return Boolean(site.description && site.description.trim().length >= 20);
    if (stepNum === 5) return Boolean(site.plan);
    if (stepNum === 6) return Boolean(site.plan);
    if (stepNum === 7) return site.pack === 'vitrine' || (site.products && site.products.length > 0);
    if (stepNum === 8) return site.status === 'publie';
    return false;
  }

  function renderMain() {
    const mainEl = document.getElementById('main-content');
    if (!mainEl) return;

    mainEl.classList.toggle(
      'is-wide',
      appState.view === 'home' || (appState.view === 'wizard' && appState.wizardStep === 6)
    );

    if (appState.view === 'home') {
      mainEl.innerHTML = renderLandingHomeView();
      return;
    }
    if (appState.view === 'mentions') {
      mainEl.innerHTML = renderLegalMentionsView();
      return;
    }
    if (appState.view === 'cgu') {
      mainEl.innerHTML = renderLegalCguView();
      return;
    }
    if (appState.view === 'confidentialite') {
      mainEl.innerHTML = renderLegalPrivacyView();
      return;
    }
    if (appState.view === 'sites') {
      mainEl.innerHTML = renderSitesDashboardView();
      return;
    }

    // Wizard view
    const user = getCurrentUser();
    if (!user && appState.wizardStep > 1) {
      appState.wizardStep = 1;
    }
    const site = user ? ensureActiveSite(user) : null;

    switch (appState.wizardStep) {
      case 1:
        mainEl.innerHTML = renderStep1Account(user);
        break;
      case 2:
        mainEl.innerHTML = renderStep2Pack(site);
        break;
      case 3:
        mainEl.innerHTML = renderStep3Domain(site);
        break;
      case 4:
        mainEl.innerHTML = renderStep4Brand(site);
        break;
      case 5:
        mainEl.innerHTML = renderStep5Generate(site);
        break;
      case 6:
        mainEl.innerHTML = renderStep6Preview(site);
        break;
      case 7:
        mainEl.innerHTML = renderStep7Catalogue(site);
        break;
      case 8:
        mainEl.innerHTML = renderStep8Publish(site);
        break;
      default:
        mainEl.innerHTML = renderStep1Account(user);
    }
  }

  function ensureActiveSite(user) {
    let site = getActiveSite();
    if (!site) {
      site = createEmptySite(user.id);
      upsertSite(site);
      appState.activeSiteId = site.id;
    }
    return site;
  }

  /* ---- Step 1: Account ---- */

  function renderStep1Account(user) {
    if (user) {
      const sites = getUserSites(user.id);
      const totalGens = sites.reduce((acc, s) => acc + (s.generationCount || 0), 0);
      return `
        <div class="page-header">
          <span class="page-kicker">Étape 1 sur 8 · Compte client</span>
          <h1 class="page-title">Bonjour ${escapeHtml(user.name)}</h1>
          <p class="page-lead">
            Votre compte est actif. Votre mot de passe est enregistré uniquement sous forme de hachage SHA-256.
          </p>
        </div>

        <div class="grid-2">
          <section class="panel stack-md">
            <h2 style="font-size:1.2rem;">Informations du compte</h2>
            <div class="stack-sm" style="font-size:0.9375rem;">
              <div><strong>Nom :</strong> ${escapeHtml(user.name)}</div>
              <div><strong>Adresse e-mail :</strong> ${escapeHtml(user.email)}</div>
              <div><strong>Compte créé le :</strong> <span class="tabular">${formatDateTimeFr(user.createdAt)}</span></div>
              <div><strong>Sites créés :</strong> <span class="tabular">${sites.length}</span></div>
              <div><strong>Générations IA effectuées :</strong> <span class="tabular">${totalGens}</span></div>
            </div>

            <div class="row-wrap" style="padding-top:0.5rem;">
              <button type="button" class="btn" id="gdpr-export-btn">
                Télécharger mes données
              </button>
              <button type="button" class="btn btn-ghost" id="account-logout-btn">
                Se déconnecter
              </button>
            </div>
            <p class="field-hint">
              Conformité RGPD : exporte vos informations personnelles, sites, produits et commandes au format JSON (sans mot de passe).
            </p>
          </section>

          <section class="panel stack-md">
            <h2 style="font-size:1.2rem;">Poursuivre la création</h2>
            <p style="color:var(--ink-secondary);font-size:0.9375rem;">
              Vous pouvez continuer l’édition de votre site en cours ou gérer plusieurs sites depuis votre espace.
            </p>
            <div class="row-wrap">
              <button type="button" class="btn btn-primary" data-goto-step="2">
                Continuer vers le choix du pack →
              </button>
              <button type="button" class="btn" data-nav="sites">
                Gérer mes sites (${sites.length})
              </button>
            </div>
          </section>
        </div>
      `;
    }

    const isSignup = appState.authMode === 'signup';
    return `
      <div class="page-header">
        <span class="page-kicker">Étape 1 sur 8 · Compte</span>
        <h1 class="page-title">Créez le site de votre entreprise sans coder</h1>
        <p class="page-lead">
          Commencez par créer un compte ou vous connecter pour enregistrer vos sites et vos réglages localement.
        </p>
      </div>

      <div class="auth-grid">
        <section class="panel stack-md">
          <div class="segmented" role="tablist" aria-label="Mode d'authentification">
            <button type="button" role="tab" aria-selected="${isSignup}" class="seg-btn ${isSignup ? 'is-active' : ''}" data-auth-mode="signup">
              Créer un compte
            </button>
            <button type="button" role="tab" aria-selected="${!isSignup}" class="seg-btn ${!isSignup ? 'is-active' : ''}" data-auth-mode="login">
              Se connecter
            </button>
          </div>

          <form id="auth-form" class="stack-md" novalidate>
            ${
              isSignup
                ? `
              <div class="field">
                <label for="auth-name">Nom complet *</label>
                <input id="auth-name" name="name" class="input" type="text" autocomplete="name" required placeholder="Sophie Laurent" />
              </div>`
                : ''
            }
            <div class="field">
              <label for="auth-email">Adresse e-mail *</label>
              <input id="auth-email" name="email" class="input" type="email" autocomplete="email" required placeholder="sophie@mon-entreprise.fr" />
            </div>
            <div class="field">
              <label for="auth-password">Mot de passe *</label>
              <input
                id="auth-password"
                name="password"
                class="input"
                type="password"
                autocomplete="${isSignup ? 'new-password' : 'current-password'}"
                required
                minlength="6"
                placeholder="${isSignup ? '6 caractères minimum' : 'Votre mot de passe'}"
              />
              <span class="field-hint">Haché localement via SubtleCrypto SHA-256 (jamais stocké en clair).</span>
            </div>

            <div id="auth-error" class="field-error" role="alert" hidden></div>

            <button type="submit" class="btn btn-primary">
              ${isSignup ? 'Créer mon compte et continuer' : 'Se connecter'}
            </button>
          </form>
        </section>

        <aside class="auth-aside">
          <h2 style="font-size:1.15rem;">Votre parcours en 8 étapes</h2>
          <ol class="step-overview-list">
            <li><span class="mono">01</span><span><strong>Compte sécurisé</strong> — inscription rapide et export RGPD en un clic.</span></li>
            <li><span class="mono">02</span><span><strong>Pack Vitrine ou E-commerce</strong> — adapté aux besoins des TPE/PME françaises.</span></li>
            <li><span class="mono">03</span><span><strong>Nom de domaine</strong> — vérification en direct via le protocole RDAP.</span></li>
            <li><span class="mono">04</span><span><strong>Logo et description</strong> — présentez votre activité en français.</span></li>
            <li><span class="mono">05</span><span><strong>Génération IA</strong> — plan de site, textes et palette de couleurs.</span></li>
            <li><span class="mono">06</span><span><strong>Aperçu en direct</strong> — modifiez textes, images et couleurs instantanément.</span></li>
            <li><span class="mono">07</span><span><strong>Catalogue (Pack 2)</strong> — catégories, produits, panier et commandes sans paiement.</span></li>
            <li><span class="mono">08</span><span><strong>Publication</strong> — nouvelle vérification du domaine et mise en ligne simulée.</span></li>
          </ol>
        </aside>
      </div>
    `;
  }

  /* ---- Multi-Site Dashboard ---- */

  function renderSitesDashboardView() {
    const user = getCurrentUser();
    if (!user) {
      return `
        <div class="empty-state">
          <h1>Connexion requise</h1>
          <p class="page-lead">Connectez-vous ou créez un compte pour consulter et gérer vos sites.</p>
          <button type="button" class="btn btn-primary" data-nav="wizard">Aller à la connexion</button>
        </div>
      `;
    }

    const sites = getUserSites(user.id);

    return `
      <div class="page-header-row">
        <div>
          <span class="page-kicker">Espace client · ${escapeHtml(user.name)}</span>
          <h1 class="page-title">Mes sites (${sites.length})</h1>
          <p class="page-lead">Un compte peut gérer plusieurs sites vitrines ou e-commerce indépendamment.</p>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn" id="gdpr-export-btn">Télécharger mes données</button>
          <button type="button" class="btn btn-primary" id="create-new-site-btn">Créer un nouveau site</button>
        </div>
      </div>

      ${
        sites.length === 0
          ? `
        <div class="empty-state">
          <h2>Aucun site pour le moment</h2>
          <p class="page-lead">Créez votre premier site vitrine ou boutique en ligne en quelques minutes.</p>
          <button type="button" class="btn btn-primary" id="create-new-site-empty-btn">Créer mon premier site</button>
        </div>`
          : `
        <div class="site-list">
          ${sites
            .map((s) => {
              const packLabel = s.pack === 'ecommerce' ? 'Pack 2 : Site e-commerce' : 'Pack 1 : Site vitrine';
              const statusLabel = s.status === 'publie' ? 'Publié' : 'Brouillon';
              const domainLabel = s.domain && s.domain.fullDomain ? s.domain.fullDomain : 'Domaine non défini';
              const isCurrent = s.id === appState.activeSiteId;
              return `
                <article class="site-card">
                  <div class="site-card-head">
                    <div class="row-wrap" style="align-items:center;">
                      <div class="site-logo-thumb">
                        ${
                          s.logo && s.logo.dataUrl
                            ? `<img src="${escapeHtml(s.logo.dataUrl)}" alt="${escapeHtml(s.logo.alt || s.name)}" />`
                            : escapeHtml((s.name || 'S').slice(0, 2).toUpperCase())
                        }
                      </div>
                      <div class="stack-sm" style="gap:0.2rem;">
                        <h2 style="font-size:1.15rem;">
                          ${escapeHtml(s.plan ? s.plan.businessName : s.name)}
                        </h2>
                        <div class="meta-line">
                          <span>${escapeHtml(packLabel)}</span>
                          <span aria-hidden="true">·</span>
                          <span class="mono-inline">${escapeHtml(domainLabel)}</span>
                          <span aria-hidden="true">·</span>
                          <span class="status-text ${s.status === 'publie' ? 'status-success' : 'status-neutral'}">${statusLabel}</span>
                          ${isCurrent ? '<span aria-hidden="true">·</span><span>Actif dans le créateur</span>' : ''}
                        </div>
                      </div>
                    </div>

                    <div class="meta-line tabular">
                      <span>Mis à jour le ${formatDateTimeFr(s.updatedAt)}</span>
                    </div>
                  </div>

                  <div class="row-between">
                    <div class="row-wrap">
                      <button type="button" class="btn btn-primary btn-sm" data-open-site="${escapeHtml(s.id)}" data-step="${s.plan ? 6 : 2}">
                        ${s.plan ? 'Modifier dans l’aperçu' : 'Continuer l’assistant'}
                      </button>
                      ${
                        s.pack === 'ecommerce'
                          ? `<button type="button" class="btn btn-sm" data-open-site="${escapeHtml(s.id)}" data-step="7">
                              Catalogue (${(s.products || []).length})
                            </button>`
                          : ''
                      }
                      ${
                        s.status === 'publie' && s.plan
                          ? `<button type="button" class="btn btn-sm" data-view-published="${escapeHtml(s.id)}">
                              Voir le site publié
                            </button>`
                          : ''
                      }
                    </div>
                    <button type="button" class="btn btn-danger btn-sm" data-delete-site="${escapeHtml(s.id)}">
                      Supprimer le site
                    </button>
                  </div>
                </article>`;
            })
            .join('')}
        </div>`
      }
    `;
  }

  /* ---- Step 2: Pack Choice ---- */

  function renderStep2Pack(site) {
    return `
      <div class="page-header">
        <span class="page-kicker">Étape 2 sur 8 · Choix du pack</span>
        <h1 class="page-title">Choisissez le pack adapté à votre activité</h1>
        <p class="page-lead">
          Le pack 2 inclut l’intégralité du pack 1 ainsi que les outils e-commerce complets.
          Le paiement en ligne est indiqué comme « Bientôt disponible » en version 1.
        </p>
      </div>

      <div class="grid-2" style="margin-bottom:2rem;">
        <section class="pack-card ${site.pack === 'vitrine' ? 'is-selected' : ''}">
          <div class="row-between">
            <h2 style="font-size:1.3rem;">Pack 1 : Site vitrine</h2>
            ${site.pack === 'vitrine' ? '<span class="status-text status-success">Sélectionné</span>' : ''}
          </div>
          <p style="color:var(--ink-secondary);font-size:0.9375rem;">
            Pour les artisans, indépendants, cabinets et commerces locaux souhaitant présenter leur activité et recevoir des contacts.
          </p>
          <ul class="pack-features">
            <li>Pages générées : Accueil, À propos, Services, Contact</li>
            <li>Téléversement du logo et palette de couleurs proposée par l’IA</li>
            <li>Textes en français rédigés à partir de votre description</li>
            <li>Aperçu en direct et édition des textes, images et couleurs</li>
            <li>Vérification du nom de domaine (RDAP) et publication</li>
          </ul>
          <div style="margin-top:auto;padding-top:0.5rem;">
            <button type="button" class="btn ${site.pack === 'vitrine' ? 'btn-primary' : ''}" data-select-pack="vitrine" style="width:100%;">
              ${site.pack === 'vitrine' ? 'Pack 1 sélectionné' : 'Choisir le Pack 1'}
            </button>
          </div>
        </section>

        <section class="pack-card ${site.pack === 'ecommerce' ? 'is-selected' : ''}">
          <div class="row-between">
            <h2 style="font-size:1.3rem;">Pack 2 : Site e-commerce</h2>
            ${site.pack === 'ecommerce' ? '<span class="status-text status-success">Sélectionné</span>' : ''}
          </div>
          <p style="color:var(--ink-secondary);font-size:0.9375rem;">
            Pour les commerçants souhaitant présenter un catalogue structuré, un panier persistant et recevoir des commandes en ligne.
          </p>
          <ul class="pack-features">
            <li>Toutes les fonctionnalités du Pack 1 incluses</li>
            <li>Catalogue produits avec catégories et sous-catégories (2 niveaux)</li>
            <li>Tri (prix, nouveauté) et filtres sur les pages boutique</li>
            <li>Panier d’achat conservé dans le navigateur (localStorage)</li>
            <li>Formulaire de commande sans paiement en v1</li>
            <li>Paiement en ligne : <strong>Bientôt disponible</strong></li>
          </ul>
          <div style="margin-top:auto;padding-top:0.5rem;">
            <button type="button" class="btn ${site.pack === 'ecommerce' ? 'btn-primary' : ''}" data-select-pack="ecommerce" style="width:100%;">
              ${site.pack === 'ecommerce' ? 'Pack 2 sélectionné' : 'Choisir le Pack 2'}
            </button>
          </div>
        </section>
      </div>

      <section class="stack-sm">
        <h2 style="font-size:1.15rem;">Comparatif détaillé des fonctionnalités</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Fonctionnalité</th>
                <th>Pack 1 : Site vitrine</th>
                <th>Pack 2 : Site e-commerce</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Pages : Accueil, À propos, Services, Contact</td><td>Oui</td><td>Oui</td></tr>
              <tr><td>Logo et palette de couleurs IA</td><td>Oui</td><td>Oui</td></tr>
              <tr><td>Textes générés par l’IA à partir de la description</td><td>Oui</td><td>Oui</td></tr>
              <tr><td>Prévisualisation en direct et édition</td><td>Oui</td><td>Oui</td></tr>
              <tr><td>Vérification du domaine (RDAP) et publication</td><td>Oui</td><td>Oui</td></tr>
              <tr><td>Catalogue produits (données locales en v1)</td><td>Non</td><td>Oui</td></tr>
              <tr><td>Catégories, sous-catégories et filtres</td><td>Non</td><td>Oui</td></tr>
              <tr><td>Panier d’achat (stocké dans localStorage)</td><td>Non</td><td>Oui</td></tr>
              <tr><td>Formulaire de commande (sans paiement en v1)</td><td>Non</td><td>Oui</td></tr>
              <tr><td>Paiement en ligne</td><td>Non</td><td><strong>Bientôt disponible</strong></td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <div class="wizard-footer">
        <button type="button" class="btn" data-goto-step="1">← Retour au compte</button>
        <button type="button" class="btn btn-primary" data-goto-step="3">Continuer vers le nom de domaine →</button>
      </div>
    `;
  }

  /* ---- Step 3: Domain Check (RDAP) ---- */

  function renderStep3Domain(site) {
    const dom = site.domain || { name: '', tld: '.fr', fullDomain: '', status: null, afnicAcknowledged: false };
    const remaining = getRemainingDomainChecks();
    const isFr = dom.tld === '.fr';

    let resultHtml = '';
    if (dom.fullDomain && dom.status) {
      const stateClass =
        dom.status === 'libre'
          ? 'state-libre'
          : dom.status === 'pris'
          ? 'state-pris'
          : 'state-inconnu';
      const label =
        dom.status === 'libre'
          ? 'Libre (à confirmer)'
          : dom.status === 'pris'
          ? 'Pris'
          : 'Inconnu';

      resultHtml = `
        <div class="domain-result-box ${stateClass}" role="status" aria-live="polite">
          <div class="row-between">
            <div>
              <div class="mono" style="font-size:1.05rem;font-weight:600;">${escapeHtml(dom.fullDomain)}</div>
              <div class="status-text ${
                dom.status === 'libre'
                  ? 'status-success'
                  : dom.status === 'pris'
                  ? 'status-danger'
                  : 'status-warning'
              }">
                Statut : ${label}
              </div>
            </div>
            <div class="meta-line tabular">
              <span>Vérifié le ${formatDateTimeFr(dom.checkedAt)}</span>
              ${dom.fromCache ? '<span aria-hidden="true">·</span><span>En cache (10 min)</span>' : ''}
            </div>
          </div>
          <p style="font-size:0.875rem;">${escapeHtml(dom.message)}</p>
          ${
            dom.status === 'inconnu'
              ? `<div><button type="button" class="btn btn-sm" id="domain-retry-btn">Réessayer</button></div>`
              : ''
          }
        </div>
      `;
    }

    return `
      <div class="page-header">
        <span class="page-kicker">Étape 3 sur 8 · Nom de domaine</span>
        <h1 class="page-title">Vérifiez la disponibilité de votre nom de domaine</h1>
        <p class="page-lead">
          La vérification utilise la passerelle publique RDAP (<span class="mono-inline">https://rdap.org/domain/{domaine}</span>) sans clé d’API.
          Les résultats sont mis en cache environ 10 minutes (limite : 10 vérifications par minute).
        </p>
      </div>

      <section class="panel stack-md">
        <form id="domain-check-form" class="stack-md" novalidate>
          <div class="domain-input-group">
            <div class="field" style="flex:1;">
              <label for="domain-name-input">Nom de domaine souhaité</label>
              <input
                id="domain-name-input"
                name="domainName"
                class="input mono"
                type="text"
                value="${escapeHtml(dom.name)}"
                placeholder="boulangerie-martin"
                autocomplete="off"
                required
              />
              <span class="field-hint">Lettres sans accents, chiffres et tirets uniquement.</span>
            </div>

            <div class="field" style="width:140px;">
              <label for="domain-tld-select">Extension</label>
              <select id="domain-tld-select" name="domainTld" class="select mono">
                ${DOMAIN_TLDS.map(
                  (tld) => `<option value="${tld}" ${dom.tld === tld ? 'selected' : ''}>${tld}</option>`
                ).join('')}
              </select>
            </div>

            <button type="submit" class="btn btn-primary" ${appState.domainChecking ? 'disabled' : ''}>
              ${appState.domainChecking ? '<span class="spinner" aria-hidden="true"></span> Vérification…' : 'Vérifier la disponibilité'}
            </button>
          </div>

          <div class="meta-line tabular">
            <span>Vérifications restantes cette minute : <strong>${remaining} / ${DOMAIN_RATE_MAX}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Cache local : 10 minutes</span>
          </div>

          ${
            appState.domainLastError
              ? `<div class="field-error" role="alert">${escapeHtml(appState.domainLastError)}</div>`
              : ''
          }
        </form>

        ${
          isFr
            ? `
          <div class="notice notice-warning stack-sm" id="afnic-eligibility-block">
            <div class="notice-title">[Règles d'éligibilité AFNIC — à compléter]</div>
            <p>
              L’enregistrement d’un nom de domaine en <strong>.fr</strong> est géré par le registre AFNIC et soumis à des règles d’éligibilité (résidence ou siège au sein de l’Union européenne / EEE, justificatifs éventuels).
              Ce bloc d’information doit être validé avant de retenir un nom en .fr.
            </p>
            <label class="checkbox-row">
              <input type="checkbox" id="afnic-ack-checkbox" ${dom.afnicAcknowledged ? 'checked' : ''} />
              <span>J’ai pris connaissance des règles d’éligibilité AFNIC avant de choisir un nom en .fr.</span>
            </label>
          </div>`
            : ''
        }

        ${resultHtml}

        <details class="details-box">
          <summary>Options de test RDAP (prototype)</summary>
          <div class="details-body">
            <p class="field-hint">
              Par défaut, les requêtes interrogent directement <span class="mono-inline">https://rdap.org/domain/…</span>.
              Vous pouvez simuler un code de réponse pour tester chaque statut (y compris le cas incertain).
            </p>
            <div class="field" style="max-width:360px;">
              <label for="domain-sim-select">Mode de consultation RDAP</label>
              <select id="domain-sim-select" class="select">
                <option value="live" ${appState.domainSimMode === 'live' ? 'selected' : ''}>Réel — API RDAP (rdap.org)</option>
                <option value="sim-404" ${appState.domainSimMode === 'sim-404' ? 'selected' : ''}>Simuler HTTP 404 → libre (à confirmer)</option>
                <option value="sim-200" ${appState.domainSimMode === 'sim-200' ? 'selected' : ''}>Simuler HTTP 200 → pris</option>
                <option value="sim-error" ${appState.domainSimMode === 'sim-error' ? 'selected' : ''}>Simuler erreur réseau / 503 → inconnu</option>
              </select>
            </div>
          </div>
        </details>
      </section>

      <div class="wizard-footer">
        <button type="button" class="btn" data-goto-step="2">← Retour au pack</button>
        <button
          type="button"
          class="btn btn-primary"
          id="domain-continue-btn"
          ${isFr && dom.fullDomain && !dom.afnicAcknowledged ? 'disabled' : ''}
        >
          Continuer vers le logo et l’activité →
        </button>
      </div>
    `;
  }

  /* ---- Step 4: Logo & Business Description ---- */

  function renderStep4Brand(site) {
    const descLen = (site.description || '').length;
    const maxChars = 1500;

    return `
      <div class="page-header">
        <span class="page-kicker">Étape 4 sur 8 · Identité et activité</span>
        <h1 class="page-title">Ajoutez votre logo et décrivez votre entreprise</h1>
        <p class="page-lead">
          Ces éléments permettent à l’IA de proposer un plan de site en français, des textes adaptés et une palette de couleurs cohérente.
        </p>
      </div>

      <div class="grid-2" style="align-items:start;">
        <section class="panel stack-md">
          <h2 style="font-size:1.15rem;">Logo de l’entreprise</h2>
          <div class="row-wrap" style="align-items:center;">
            <div class="logo-preview-box">
              ${
                site.logo && site.logo.dataUrl
                  ? `<img src="${escapeHtml(site.logo.dataUrl)}" alt="${escapeHtml(site.logo.alt || 'Aperçu du logo')}" />`
                  : `<span class="field-hint" style="text-align:center;">Aucun logo téléversé</span>`
              }
            </div>
            <div class="stack-sm" style="flex:1;min-width:200px;">
              <div class="field">
                <label for="logo-file-input">Téléverser un logo (PNG, JPG ou SVG — max 2 Mo)</label>
                <input id="logo-file-input" type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" class="input" style="padding:0.4rem;" />
              </div>
              ${
                site.logo && site.logo.fileName
                  ? `<div class="meta-line tabular">
                      <span>${escapeHtml(site.logo.fileName)}</span>
                      <span aria-hidden="true">·</span>
                      <span>${Math.max(1, Math.round((site.logo.sizeBytes || 0) / 1024))} Ko</span>
                    </div>
                    <div>
                      <button type="button" class="btn btn-danger btn-sm" id="remove-logo-btn">Supprimer le logo</button>
                    </div>`
                  : ''
              }
              <div id="logo-error" class="field-error" role="alert" hidden></div>
            </div>
          </div>

          <div class="field">
            <label for="logo-alt-input">Texte alternatif du logo (accessibilité)</label>
            <input
              id="logo-alt-input"
              class="input"
              type="text"
              value="${escapeHtml((site.logo && site.logo.alt) || '')}"
              placeholder="Logo de la Boulangerie Martin"
            />
          </div>

          <hr class="section-divider" style="margin:0.5rem 0;" />

          <div class="field">
            <label for="site-name-input">Nom commercial de l’entreprise</label>
            <input
              id="site-name-input"
              class="input"
              type="text"
              value="${escapeHtml(site.name === 'Nouveau site' ? '' : site.name)}"
              placeholder="Ex. : Atelier Valois ou Boulangerie Martin"
            />
          </div>

          <div class="field">
            <label for="site-style-select">Style visuel souhaité</label>
            <select id="site-style-select" class="select">
              <option value="moderne" ${site.style === 'moderne' ? 'selected' : ''}>Moderne et structuré</option>
              <option value="editorial" ${site.style === 'editorial' ? 'selected' : ''}>Éditorial et contrasté</option>
              <option value="chaleureux" ${site.style === 'chaleureux' ? 'selected' : ''}>Chaleureux et artisanal</option>
              <option value="minimaliste" ${site.style === 'minimaliste' ? 'selected' : ''}>Minimaliste et épuré</option>
            </select>
          </div>
        </section>

        <section class="panel stack-md">
          <div class="row-between">
            <h2 style="font-size:1.15rem;">Description de votre activité (en français)</h2>
            <span id="desc-char-count" class="mono-inline" style="color:var(--ink-muted);">
              ${descLen} / ${maxChars} caractères
            </span>
          </div>

          <div class="field">
            <label for="business-desc-textarea">Présentez vos produits ou services, votre clientèle et votre zone géographique *</label>
            <textarea
              id="business-desc-textarea"
              class="textarea"
              maxlength="${maxChars}"
              style="min-height:200px;"
              placeholder="Exemple : Nous sommes une boutique indépendante de vêtements et d’accessoires durables basée à Nantes. Nous proposons des pièces en coton biologique et lin naturel pour le quotidien…"
            >${escapeHtml(site.description || '')}</textarea>
            <span class="field-hint">Plus votre description est précise (au moins 40 caractères), plus le texte généré sera pertinent.</span>
          </div>

          <div class="stack-sm">
            <span class="field-hint">Besoin d’inspiration ? Essayez un texte d’exemple :</span>
            <div class="row-wrap">
              <button type="button" class="btn btn-sm" data-fill-example="food">Exemple : Boulangerie artisanale</button>
              <button type="button" class="btn btn-sm" data-fill-example="fashion">Exemple : Boutique vêtements & accessoires</button>
              <button type="button" class="btn btn-sm" data-fill-example="craft">Exemple : Artisan menuisier</button>
            </div>
          </div>
        </section>
      </div>

      <div class="wizard-footer">
        <button type="button" class="btn" data-goto-step="3">← Retour au domaine</button>
        <button type="button" class="btn btn-primary" id="step4-next-btn">Continuer vers la génération IA →</button>
      </div>
    `;
  }

  /* ---- Step 5: AI Generation ---- */

  function renderStep5Generate(site) {
    const plan = site.plan;
    const st = appState.aiStatus;

    return `
      <div class="page-header">
        <span class="page-kicker">Étape 5 sur 8 · Génération IA</span>
        <h1 class="page-title">Générez le plan complet de votre site</h1>
        <p class="page-lead">
          Le module <span class="mono-inline">generateSitePlan()</span> renvoie un plan structuré en JSON (pages, sections, textes et palette de couleurs),
          validé automatiquement contre un schéma. En cas de sortie invalide, une nouvelle tentative automatique est déclenchée avant d’afficher une erreur.
        </p>
      </div>

      <section class="panel stack-md">
        <div class="row-between">
          <div class="stack-sm" style="gap:0.25rem;">
            <h2 style="font-size:1.15rem;">Paramètres envoyés au générateur</h2>
            <div class="meta-line">
              <span>Pack : <strong>${site.pack === 'ecommerce' ? 'Site e-commerce' : 'Site vitrine'}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Style : <strong>${escapeHtml(site.style)}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Logo : <strong>${site.logo && site.logo.dataUrl ? 'Fourni' : 'Non fourni'}</strong></span>
              <span aria-hidden="true">·</span>
              <span class="tabular">Générations réalisées : <strong>${site.generationCount || 0}</strong></span>
            </div>
          </div>

          <button type="button" class="btn btn-primary" id="run-ai-gen-btn" ${st.loading ? 'disabled' : ''}>
            ${st.loading ? '<span class="spinner" aria-hidden="true"></span> Génération en cours…' : plan ? 'Régénérer le plan du site' : 'Générer mon site avec l’IA'}
          </button>
        </div>

        ${
          st.loading
            ? `<div class="notice notice-info row-wrap"><span class="spinner" aria-hidden="true"></span><span>${escapeHtml(st.message)}</span></div>`
            : ''
        }
        ${
          !st.loading && st.message
            ? `<div class="notice notice-success">${escapeHtml(st.message)}</div>`
            : ''
        }
        ${
          !st.loading && st.error
            ? `<div class="notice notice-danger" role="alert">
                <div class="notice-title">Échec de la génération IA</div>
                <p>${escapeHtml(st.error)}</p>
              </div>`
            : ''
        }

        <details class="details-box">
          <summary>Simulation de validation et reprise sur erreur IA (prototype)</summary>
          <div class="details-body">
            <p class="field-hint">
              Aucune clé d’API n’est présente dans le navigateur : ce prototype utilise un module provisoire remplaçable par un point d’accès serveur.
              Sélectionnez un scénario pour vérifier la validation du schéma JSON et la nouvelle tentative unique.
            </p>
            <div class="field" style="max-width:440px;">
              <label for="ai-sim-select">Comportement du générateur</label>
              <select id="ai-sim-select" class="select">
                <option value="normal" ${appState.aiSimMode === 'normal' ? 'selected' : ''}>Normal — JSON valide dès la 1re tentative</option>
                <option value="invalid-once" ${appState.aiSimMode === 'invalid-once' ? 'selected' : ''}>Sortie invalide (1er essai) → nouvelle tentative auto réussie</option>
                <option value="invalid-always" ${appState.aiSimMode === 'invalid-always' ? 'selected' : ''}>Sortie invalide persistante → 1 tentative puis message d’erreur</option>
              </select>
            </div>
          </div>
        </details>

        ${
          plan
            ? `
          <hr class="section-divider" style="margin:0.5rem 0;" />
          <div class="stack-md">
            <h2 style="font-size:1.15rem;">Plan généré : ${escapeHtml(plan.businessName)}</h2>
            <p style="color:var(--ink-secondary);">${escapeHtml(plan.tagline)}</p>

            <div class="swatch-row">
              <div class="swatch-item">
                <span class="swatch-dot" style="background:${sanitizeHexColor(plan.palette.primary, '#1d4ed8')};"></span>
                <span>Principale : <span class="mono-inline">${escapeHtml(plan.palette.primary)}</span></span>
              </div>
              <div class="swatch-item">
                <span class="swatch-dot" style="background:${sanitizeHexColor(plan.palette.secondary, '#0f172a')};"></span>
                <span>Secondaire : <span class="mono-inline">${escapeHtml(plan.palette.secondary)}</span></span>
              </div>
              <div class="swatch-item">
                <span class="swatch-dot" style="background:${sanitizeHexColor(plan.palette.accent, '#0f766e')};"></span>
                <span>Accent : <span class="mono-inline">${escapeHtml(plan.palette.accent)}</span></span>
              </div>
            </div>

            <div class="grid-2">
              <div class="notice">
                <div class="notice-title">Accueil</div>
                <p>${escapeHtml(plan.pages.accueil.title)}</p>
              </div>
              <div class="notice">
                <div class="notice-title">À propos</div>
                <p>${escapeHtml(plan.pages.apropos.title)}</p>
              </div>
              <div class="notice">
                <div class="notice-title">Services</div>
                <p>${escapeHtml(plan.pages.services.title)} (${(plan.pages.services.items || []).length} prestations)</p>
              </div>
              <div class="notice">
                <div class="notice-title">Contact</div>
                <p>${escapeHtml(plan.pages.contact.email)} · ${escapeHtml(plan.pages.contact.phone)}</p>
              </div>
            </div>
          </div>`
            : `
          <div class="empty-state">
            <p class="page-lead">Cliquez sur « Générer mon site avec l’IA » pour créer les pages et la palette de couleurs.</p>
          </div>`
        }
      </section>

      <div class="wizard-footer">
        <button type="button" class="btn" data-goto-step="4">← Retour au logo et à l’activité</button>
        <button type="button" class="btn btn-primary" data-goto-step="6" ${!plan ? 'disabled' : ''}>
          Ouvrir l’aperçu en direct →
        </button>
      </div>
    `;
  }

  /* ---- Step 6: Live Preview & Instant Editor ---- */

  function renderStep6Preview(site) {
    if (!site.plan) {
      return `
        <div class="empty-state">
          <h1>Aucun site généré pour le moment</h1>
          <p class="page-lead">Générez d’abord votre plan de site à l’étape 5 pour accéder à l’aperçu en direct.</p>
          <button type="button" class="btn btn-primary" data-goto-step="5">Aller à l’étape 5 (Génération IA)</button>
        </div>
      `;
    }

    const domainUrl = `https://${site.domain && site.domain.fullDomain ? site.domain.fullDomain : 'mon-entreprise.fr'}`;

    return `
      <div class="page-header-row" style="margin-bottom:1.25rem;">
        <div>
          <span class="page-kicker">Étape 6 sur 8 · Aperçu en direct et édition</span>
          <h1 class="page-title">Personnalisez votre site en temps réel</h1>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm" data-goto-step="5">← Retour</button>
          <button type="button" class="btn btn-primary btn-sm" data-goto-step="${site.pack === 'ecommerce' ? 7 : 8}">
            ${site.pack === 'ecommerce' ? 'Gérer le catalogue (Étape 7) →' : 'Publier le site (Étape 8) →'}
          </button>
        </div>
      </div>

      <div class="studio-split">
        <aside class="editor-sidebar" aria-label="Panneau d'édition du site">
          <div class="segmented" role="tablist" aria-label="Sections de l'éditeur">
            <button type="button" role="tab" aria-selected="${appState.editorTab === 'couleurs'}" class="seg-btn ${appState.editorTab === 'couleurs' ? 'is-active' : ''}" data-editor-tab="couleurs">Couleurs</button>
            <button type="button" role="tab" aria-selected="${appState.editorTab === 'textes'}" class="seg-btn ${appState.editorTab === 'textes' ? 'is-active' : ''}" data-editor-tab="textes">Textes</button>
            <button type="button" role="tab" aria-selected="${appState.editorTab === 'images'}" class="seg-btn ${appState.editorTab === 'images' ? 'is-active' : ''}" data-editor-tab="images">Images</button>
          </div>

          <div id="editor-panel-body" class="stack-md">
            ${renderEditorPanelBody(site)}
          </div>
        </aside>

        <section class="preview-stage" aria-label="Aperçu en direct du site généré">
          <div class="preview-toolbar">
            <div class="preview-url-bar">${escapeHtml(domainUrl)}</div>
            <div class="segmented" role="group" aria-label="Format d'affichage de l'aperçu">
              <button type="button" class="seg-btn ${appState.previewDevice === 'desktop' ? 'is-active' : ''}" data-preview-device="desktop">Ordinateur</button>
              <button type="button" class="seg-btn ${appState.previewDevice === 'mobile' ? 'is-active' : ''}" data-preview-device="mobile">Mobile</button>
            </div>
          </div>

          <div class="preview-canvas-wrap">
            <div id="live-preview-viewport" class="preview-viewport ${appState.previewDevice === 'mobile' ? 'is-mobile' : ''}">
              ${renderGeneratedSiteHtml(site, appState.previewRoute, false)}
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function renderEditorPanelBody(site) {
    const plan = site.plan;
    if (appState.editorTab === 'couleurs') {
      const p = plan.palette;
      return `
        <p class="field-hint">Toute modification de couleur met à jour l’aperçu immédiatement.</p>

        <div class="field">
          <label for="col-primary">Couleur principale (boutons, liens actifs)</label>
          <div class="color-control">
            <input id="col-primary" type="color" value="${sanitizeHexColor(p.primary, '#1d4ed8')}" data-edit-color="primary" />
            <input type="text" class="input mono" value="${escapeHtml(p.primary)}" aria-label="Code hexadécimal couleur principale" data-edit-color-hex="primary" />
          </div>
        </div>

        <div class="field">
          <label for="col-secondary">Couleur secondaire (titres, marque)</label>
          <div class="color-control">
            <input id="col-secondary" type="color" value="${sanitizeHexColor(p.secondary, '#0f172a')}" data-edit-color="secondary" />
            <input type="text" class="input mono" value="${escapeHtml(p.secondary)}" aria-label="Code hexadécimal couleur secondaire" data-edit-color-hex="secondary" />
          </div>
        </div>

        <div class="field">
          <label for="col-accent">Couleur d’accent (détails, repères)</label>
          <div class="color-control">
            <input id="col-accent" type="color" value="${sanitizeHexColor(p.accent, '#0f766e')}" data-edit-color="accent" />
            <input type="text" class="input mono" value="${escapeHtml(p.accent)}" aria-label="Code hexadécimal couleur d'accent" data-edit-color-hex="accent" />
          </div>
        </div>

        <div class="stack-sm">
          <span class="field-hint">Palettes prédéfinies :</span>
          <div class="row-wrap">
            <button type="button" class="btn btn-sm" data-preset-palette="moderne">Moderne</button>
            <button type="button" class="btn btn-sm" data-preset-palette="editorial">Éditorial</button>
            <button type="button" class="btn btn-sm" data-preset-palette="chaleureux">Chaleureux</button>
            <button type="button" class="btn btn-sm" data-preset-palette="minimaliste">Minimaliste</button>
          </div>
        </div>
      `;
    }

    if (appState.editorTab === 'images') {
      return `
        <p class="field-hint">Importez des images PNG, JPG ou SVG (2 Mo max) et renseignez leur texte alternatif.</p>

        <div class="field">
          <label for="edit-hero-img">Image principale (Accueil)</label>
          <input id="edit-hero-img" type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" class="input" style="padding:0.4rem;" data-upload-section-img="accueil" />
          ${plan.pages.accueil.image ? `<button type="button" class="btn btn-ghost btn-sm" data-clear-section-img="accueil">Revenir à l’illustration par défaut</button>` : ''}
        </div>
        <div class="field">
          <label for="edit-hero-alt">Texte alternatif (Accueil)</label>
          <input id="edit-hero-alt" class="input" type="text" value="${escapeHtml(plan.pages.accueil.imageAlt || '')}" data-edit-field="pages.accueil.imageAlt" />
        </div>

        <hr class="section-divider" style="margin:0.25rem 0;" />

        <div class="field">
          <label for="edit-about-img">Image de présentation (À propos)</label>
          <input id="edit-about-img" type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" class="input" style="padding:0.4rem;" data-upload-section-img="apropos" />
          ${plan.pages.apropos.image ? `<button type="button" class="btn btn-ghost btn-sm" data-clear-section-img="apropos">Revenir à l’illustration par défaut</button>` : ''}
        </div>
        <div class="field">
          <label for="edit-about-alt">Texte alternatif (À propos)</label>
          <input id="edit-about-alt" class="input" type="text" value="${escapeHtml(plan.pages.apropos.imageAlt || '')}" data-edit-field="pages.apropos.imageAlt" />
        </div>
      `;
    }

    // Textes tab — contextually adapts to current preview page + global brand fields
    const page = appState.previewRoute.page;
    return `
      <div class="field">
        <label for="edit-biz-name">Nom de l’entreprise</label>
        <input id="edit-biz-name" class="input" type="text" value="${escapeHtml(plan.businessName)}" data-edit-field="businessName" />
      </div>
      <div class="field">
        <label for="edit-tagline">Slogan</label>
        <input id="edit-tagline" class="input" type="text" value="${escapeHtml(plan.tagline)}" data-edit-field="tagline" />
      </div>

      <hr class="section-divider" style="margin:0.25rem 0;" />

      ${
        page === 'apropos'
          ? `
        <h3 style="font-size:1rem;">Page : À propos</h3>
        <div class="field">
          <label for="edit-about-title">Titre</label>
          <input id="edit-about-title" class="input" type="text" value="${escapeHtml(plan.pages.apropos.title)}" data-edit-field="pages.apropos.title" />
        </div>
        <div class="field">
          <label for="edit-about-story">Histoire de l’entreprise</label>
          <textarea id="edit-about-story" class="textarea" data-edit-field="pages.apropos.story">${escapeHtml(plan.pages.apropos.story)}</textarea>
        </div>`
          : page === 'services'
          ? `
        <h3 style="font-size:1rem;">Page : Services</h3>
        <div class="field">
          <label for="edit-srv-title">Titre</label>
          <input id="edit-srv-title" class="input" type="text" value="${escapeHtml(plan.pages.services.title)}" data-edit-field="pages.services.title" />
        </div>
        <div class="field">
          <label for="edit-srv-intro">Introduction</label>
          <textarea id="edit-srv-intro" class="textarea" style="min-height:80px;" data-edit-field="pages.services.intro">${escapeHtml(plan.pages.services.intro)}</textarea>
        </div>
        ${(plan.pages.services.items || [])
          .map(
            (srv, idx) => `
          <div class="field">
            <label for="edit-srv-item-t-${idx}">Service ${idx + 1} — Titre</label>
            <input id="edit-srv-item-t-${idx}" class="input" type="text" value="${escapeHtml(srv.title)}" data-edit-service="${idx}.title" />
          </div>
          <div class="field">
            <label for="edit-srv-item-d-${idx}">Service ${idx + 1} — Description</label>
            <textarea id="edit-srv-item-d-${idx}" class="textarea" style="min-height:70px;" data-edit-service="${idx}.description">${escapeHtml(srv.description)}</textarea>
          </div>`
          )
          .join('')}`
          : page === 'contact'
          ? `
        <h3 style="font-size:1rem;">Page : Contact</h3>
        <div class="field">
          <label for="edit-cnt-title">Titre</label>
          <input id="edit-cnt-title" class="input" type="text" value="${escapeHtml(plan.pages.contact.title)}" data-edit-field="pages.contact.title" />
        </div>
        <div class="field">
          <label for="edit-cnt-addr">Adresse</label>
          <input id="edit-cnt-addr" class="input" type="text" value="${escapeHtml(plan.pages.contact.address)}" data-edit-field="pages.contact.address" />
        </div>
        <div class="field">
          <label for="edit-cnt-phone">Téléphone</label>
          <input id="edit-cnt-phone" class="input" type="text" value="${escapeHtml(plan.pages.contact.phone)}" data-edit-field="pages.contact.phone" />
        </div>
        <div class="field">
          <label for="edit-cnt-email">E-mail</label>
          <input id="edit-cnt-email" class="input" type="email" value="${escapeHtml(plan.pages.contact.email)}" data-edit-field="pages.contact.email" />
        </div>
        <div class="field">
          <label for="edit-cnt-hours">Horaires</label>
          <input id="edit-cnt-hours" class="input" type="text" value="${escapeHtml(plan.pages.contact.hours)}" data-edit-field="pages.contact.hours" />
        </div>`
          : `
        <h3 style="font-size:1rem;">Page : Accueil</h3>
        <div class="field">
          <label for="edit-home-title">Titre principal</label>
          <input id="edit-home-title" class="input" type="text" value="${escapeHtml(plan.pages.accueil.title)}" data-edit-field="pages.accueil.title" />
        </div>
        <div class="field">
          <label for="edit-home-sub">Sous-titre</label>
          <textarea id="edit-home-sub" class="textarea" style="min-height:96px;" data-edit-field="pages.accueil.subtitle">${escapeHtml(plan.pages.accueil.subtitle)}</textarea>
        </div>
        <div class="field">
          <label for="edit-home-cta">Texte du bouton principal</label>
          <input id="edit-home-cta" class="input" type="text" value="${escapeHtml(plan.pages.accueil.ctaLabel)}" data-edit-field="pages.accueil.ctaLabel" />
        </div>
        <p class="field-hint">Cliquez sur À propos, Services ou Contact dans l’aperçu à droite pour éditer leurs textes.</p>`
      }
    `;
  }

  /* ---- Step 7: Pack 2 E-Commerce Catalogue ---- */

  function renderStep7Catalogue(site) {
    if (site.pack !== 'ecommerce') {
      return `
        <div class="page-header">
          <span class="page-kicker">Étape 7 sur 8 · Catalogue e-commerce</span>
          <h1 class="page-title">Réservé au Pack 2 : Site e-commerce</h1>
          <p class="page-lead">
            Votre site utilise actuellement le Pack 1 (Site vitrine). Vous pouvez passer directement à la publication
            ou basculer vers le Pack 2 pour activer le catalogue produits, les catégories et le panier.
          </p>
        </div>

        <div class="panel row-wrap">
          <button type="button" class="btn" id="upgrade-pack2-btn">Passer au Pack 2 : Site e-commerce</button>
          <button type="button" class="btn btn-primary" data-goto-step="8">Passer à la publication (Étape 8) →</button>
        </div>
      `;
    }

    const catCount = (site.categories || []).length;
    const prodCount = (site.products || []).length;
    const orderCount = (site.orders || []).length;

    return `
      <div class="page-header-row">
        <div>
          <span class="page-kicker">Étape 7 sur 8 · Catalogue Pack 2</span>
          <h1 class="page-title">Gérez vos catégories, produits et commandes</h1>
          <p class="page-lead">
            Créez jusqu’à 2 niveaux (catégorie puis sous-catégorie optionnelle). Les catégories vides ou masquées n’apparaissent pas sur la boutique.
          </p>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm" id="seed-catalogue-btn">Ajouter des exemples (Vêtements & Accessoires)</button>
          <button type="button" class="btn btn-sm" data-open-store-preview>Tester la boutique en aperçu</button>
        </div>
      </div>

      <div class="row-between" style="margin-bottom:1.25rem;">
        <div class="segmented" role="tablist" aria-label="Onglets du catalogue">
          <button type="button" role="tab" aria-selected="${appState.catalogueTab === 'categories'}" class="seg-btn ${appState.catalogueTab === 'categories' ? 'is-active' : ''}" data-cat-tab="categories">
            Catégories (${catCount})
          </button>
          <button type="button" role="tab" aria-selected="${appState.catalogueTab === 'produits'}" class="seg-btn ${appState.catalogueTab === 'produits' ? 'is-active' : ''}" data-cat-tab="produits">
            Produits (${prodCount})
          </button>
          <button type="button" role="tab" aria-selected="${appState.catalogueTab === 'commandes'}" class="seg-btn ${appState.catalogueTab === 'commandes' ? 'is-active' : ''}" data-cat-tab="commandes">
            Commandes (${orderCount})
          </button>
        </div>
        <span class="field-hint">Paiement en ligne : <strong>Bientôt disponible</strong> · Variantes hors v1</span>
      </div>

      ${
        appState.catalogueTab === 'categories'
          ? renderCatalogueCategoriesTab(site)
          : appState.catalogueTab === 'produits'
          ? renderCatalogueProductsTab(site)
          : renderCatalogueOrdersTab(site)
      }

      <div class="wizard-footer">
        <button type="button" class="btn" data-goto-step="6">← Retour à l’aperçu</button>
        <button type="button" class="btn btn-primary" data-goto-step="8">Continuer vers la publication →</button>
      </div>
    `;
  }

  function renderCatalogueCategoriesTab(site) {
    const level1 = getLevel1Categories(site);
    const editing = appState.editingCategoryId
      ? (site.categories || []).find((c) => c.id === appState.editingCategoryId)
      : null;

    const imgPreview = appState.draftCategoryImage
      ? appState.draftCategoryImage.dataUrl
      : editing
      ? editing.image
      : '';
    const imgAlt = appState.draftCategoryImage
      ? appState.draftCategoryImage.alt
      : editing
      ? editing.imageAlt
      : '';

    return `
      <div class="grid-2" style="align-items:start;">
        <section class="panel stack-md">
          <div class="row-between">
            <h2 style="font-size:1.15rem;">${editing ? 'Modifier la catégorie' : 'Nouvelle catégorie ou sous-catégorie'}</h2>
            ${editing ? `<button type="button" class="btn btn-ghost btn-sm" id="cancel-edit-cat-btn">Annuler</button>` : ''}
          </div>

          <form id="category-form" class="stack-sm">
            <div class="field">
              <label for="cat-name">Nom *</label>
              <input id="cat-name" name="name" class="input" type="text" required value="${escapeHtml(editing ? editing.name : '')}" placeholder="Ex. : Vêtements" />
            </div>

            <div class="field">
              <label for="cat-parent">Niveau / Catégorie parente</label>
              <select id="cat-parent" name="parentId" class="select">
                <option value="">Aucune — Catégorie (niveau 1)</option>
                ${level1
                  .filter((c) => !editing || c.id !== editing.id)
                  .map(
                    (c) => `
                  <option value="${escapeHtml(c.id)}" ${editing && editing.parentId === c.id ? 'selected' : ''}>
                    Sous-catégorie de : ${escapeHtml(c.name)} (niveau 2)
                  </option>`
                  )
                  .join('')}
              </select>
              <span class="field-hint">Maximum 2 niveaux : une sous-catégorie ne peut pas avoir ses propres sous-catégories.</span>
            </div>

            <div class="field">
              <label for="cat-desc">Description courte</label>
              <textarea id="cat-desc" name="description" class="textarea" style="min-height:80px;" placeholder="Quelques mots pour présenter cette catégorie…">${escapeHtml(editing ? editing.description : '')}</textarea>
            </div>

            <div class="grid-2">
              <div class="field">
                <label for="cat-order">Ordre d’affichage</label>
                <input id="cat-order" name="order" class="input tabular" type="number" min="0" value="${editing ? Number(editing.order) || 0 : level1.length + 1}" />
              </div>
              <div class="field" style="justify-content:flex-end;">
                <label class="checkbox-row" style="padding-bottom:0.5rem;">
                  <input type="checkbox" name="visible" ${!editing || editing.visible ? 'checked' : ''} />
                  <span>Visible sur la boutique</span>
                </label>
              </div>
            </div>

            <div class="field">
              <label for="cat-img-input">Image (optionnelle — PNG, JPG ou SVG, 2 Mo max)</label>
              <input id="cat-img-input" type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" class="input" style="padding:0.4rem;" />
              ${
                imgPreview
                  ? `<div class="row-wrap" style="margin-top:0.35rem;">
                      <div class="thumb-sm"><img src="${escapeHtml(imgPreview)}" alt="${escapeHtml(imgAlt || 'Aperçu catégorie')}" /></div>
                      <button type="button" class="btn btn-ghost btn-sm" id="clear-cat-img-btn">Retirer l’image</button>
                    </div>`
                  : ''
              }
            </div>

            <div class="field">
              <label for="cat-img-alt">Texte alternatif de l’image</label>
              <input id="cat-img-alt" name="imageAlt" class="input" type="text" value="${escapeHtml(imgAlt || '')}" placeholder="Description courte de l’image" />
            </div>

            <button type="submit" class="btn btn-primary" style="margin-top:0.25rem;">
              ${editing ? 'Enregistrer la catégorie' : 'Ajouter la catégorie'}
            </button>
          </form>
        </section>

        <section class="panel" style="padding:0;overflow:hidden;">
          <div style="padding:1.15rem 1.25rem;border-bottom:1px solid var(--border);">
            <h2 style="font-size:1.15rem;">Arborescence du catalogue</h2>
          </div>

          ${
            level1.length === 0
              ? `<div class="empty-state" style="border:none;border-radius:0;">
                  <p class="page-lead">Aucune catégorie créée. Ajoutez une catégorie de niveau 1 ou utilisez le bouton « Ajouter des exemples ».</p>
                </div>`
              : `<div>
                  ${level1
                    .map((cat) => {
                      const subs = getSubcategoriesOf(site, cat.id);
                      const activeDirect = getActiveProducts(site).filter((p) => p.categoryId === cat.id).length;
                      const shownOnStore = getVisibleLevel1Categories(site).some((c) => c.id === cat.id);
                      return `
                        <div class="cat-item-row">
                          <div class="row-wrap">
                            <div class="thumb-sm">
                              ${
                                cat.image
                                  ? `<img src="${escapeHtml(cat.image)}" alt="${escapeHtml(cat.imageAlt || cat.name)}" />`
                                  : `<span class="mono-inline">N1</span>`
                              }
                            </div>
                            <div>
                              <strong>${escapeHtml(cat.name)}</strong>
                              <div class="meta-line tabular">
                                <span>Ordre ${Number(cat.order) || 0}</span>
                                <span aria-hidden="true">·</span>
                                <span>${activeDirect} produit${activeDirect > 1 ? 's' : ''} actif${activeDirect > 1 ? 's' : ''}</span>
                                <span aria-hidden="true">·</span>
                                <span class="status-text ${shownOnStore ? 'status-success' : 'status-warning'}">
                                  ${!cat.visible ? 'Masquée' : shownOnStore ? 'Affichée sur la boutique' : 'Vide (non affichée)'}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div class="row-wrap">
                            <button type="button" class="btn btn-sm" data-toggle-cat-vis="${escapeHtml(cat.id)}">
                              ${cat.visible ? 'Masquer' : 'Afficher'}
                            </button>
                            <button type="button" class="btn btn-sm" data-edit-cat="${escapeHtml(cat.id)}">Modifier</button>
                            <button type="button" class="btn btn-danger btn-sm" data-delete-cat="${escapeHtml(cat.id)}">Supprimer</button>
                          </div>
                        </div>
                        ${subs
                          .map((sub) => {
                            const subActive = getActiveProducts(site).filter((p) => p.categoryId === sub.id).length;
                            const subShown = cat.visible && sub.visible && subActive > 0;
                            return `
                              <div class="cat-item-row is-sub">
                                <div>
                                  <strong>↳ ${escapeHtml(sub.name)}</strong>
                                  <div class="meta-line tabular">
                                    <span>Niveau 2</span>
                                    <span aria-hidden="true">·</span>
                                    <span>Ordre ${Number(sub.order) || 0}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>${subActive} actif${subActive > 1 ? 's' : ''}</span>
                                    <span aria-hidden="true">·</span>
                                    <span class="status-text ${subShown ? 'status-success' : 'status-warning'}">
                                      ${!sub.visible ? 'Masquée' : subShown ? 'Affichée' : 'Non affichée'}
                                    </span>
                                  </div>
                                </div>
                                <div class="row-wrap">
                                  <button type="button" class="btn btn-sm" data-toggle-cat-vis="${escapeHtml(sub.id)}">
                                    ${sub.visible ? 'Masquer' : 'Afficher'}
                                  </button>
                                  <button type="button" class="btn btn-sm" data-edit-cat="${escapeHtml(sub.id)}">Modifier</button>
                                  <button type="button" class="btn btn-danger btn-sm" data-delete-cat="${escapeHtml(sub.id)}">Supprimer</button>
                                </div>
                              </div>`;
                          })
                          .join('')}`;
                    })
                    .join('')}
                </div>`
          }
        </section>
      </div>
    `;
  }

  function renderCatalogueProductsTab(site) {
    const level1 = getLevel1Categories(site);
    const hasCategories = (site.categories || []).length > 0;
    const editing = appState.editingProductId
      ? (site.products || []).find((p) => p.id === appState.editingProductId)
      : null;

    const categoryOptionsHtml = level1
      .map((cat) => {
        const subs = getSubcategoriesOf(site, cat.id);
        return `
          <option value="${escapeHtml(cat.id)}" ${editing && editing.categoryId === cat.id ? 'selected' : ''}>
            ${escapeHtml(cat.name)}
          </option>
          ${subs
            .map(
              (sub) => `
            <option value="${escapeHtml(sub.id)}" ${editing && editing.categoryId === sub.id ? 'selected' : ''}>
              ↳ ${escapeHtml(cat.name)} / ${escapeHtml(sub.name)}
            </option>`
            )
            .join('')}`;
      })
      .join('');

    const imagesList = appState.draftProductImages;
    const catsById = new Map((site.categories || []).map((c) => [c.id, c]));

    return `
      <div class="grid-2" style="align-items:start;">
        <section class="panel stack-md">
          <div class="row-between">
            <h2 style="font-size:1.15rem;">${editing ? 'Modifier le produit' : 'Nouveau produit'}</h2>
            ${editing ? `<button type="button" class="btn btn-ghost btn-sm" id="cancel-edit-prod-btn">Annuler</button>` : ''}
          </div>

          ${
            !hasCategories
              ? `<div class="notice notice-warning">
                  Créez d’abord au moins une catégorie dans l’onglet « Catégories » avant d’ajouter un produit.
                </div>`
              : `
            <form id="product-form" class="stack-sm">
              <div class="field">
                <label for="prod-name">Nom du produit *</label>
                <input id="prod-name" name="name" class="input" type="text" required value="${escapeHtml(editing ? editing.name : '')}" placeholder="Ex. : T-shirt coton lourd" />
              </div>

              <div class="field">
                <label for="prod-cat">Catégorie ou sous-catégorie (une seule) *</label>
                <select id="prod-cat" name="categoryId" class="select" required>
                  <option value="">Sélectionnez une catégorie…</option>
                  ${categoryOptionsHtml}
                </select>
              </div>

              <div class="grid-2">
                <div class="field">
                  <label for="prod-price">Prix en EUR *</label>
                  <input id="prod-price" name="price" class="input tabular" type="number" step="0.01" min="0" required value="${editing ? Number(editing.price).toFixed(2) : ''}" placeholder="49.90" />
                </div>
                <div class="field">
                  <label for="prod-compare">Prix barré (optionnel)</label>
                  <input id="prod-compare" name="compareAtPrice" class="input tabular" type="number" step="0.01" min="0" value="${editing && editing.compareAtPrice ? Number(editing.compareAtPrice).toFixed(2) : ''}" placeholder="69.90" />
                </div>
              </div>

              <div class="grid-2">
                <div class="field">
                  <label for="prod-stock">Stock *</label>
                  <input id="prod-stock" name="stock" class="input tabular" type="number" min="0" step="1" required value="${editing ? Number(editing.stock) : 10}" />
                </div>
                <div class="field">
                  <label for="prod-status">Statut *</label>
                  <select id="prod-status" name="status" class="select">
                    <option value="actif" ${!editing || editing.status === 'actif' ? 'selected' : ''}>Actif (visible en boutique)</option>
                    <option value="brouillon" ${editing && editing.status === 'brouillon' ? 'selected' : ''}>Brouillon (masqué)</option>
                  </select>
                </div>
              </div>

              <div class="field">
                <label for="prod-desc">Description</label>
                <textarea id="prod-desc" name="description" class="textarea" style="min-height:92px;" placeholder="Matières, dimensions, conseils d’entretien…">${escapeHtml(editing ? editing.description : '')}</textarea>
              </div>

              <div class="field">
                <label for="prod-img-input">Images du produit (PNG, JPG ou SVG — 2 Mo max chacune)</label>
                <input id="prod-img-input" type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" class="input" style="padding:0.4rem;" />
                <div class="field" style="margin-top:0.35rem;">
                  <label for="prod-img-alt">Texte alternatif de la prochaine image</label>
                  <input id="prod-img-alt" class="input" type="text" placeholder="Vue de face du produit" />
                </div>
                ${
                  imagesList.length > 0
                    ? `<div class="img-chip-list" style="margin-top:0.5rem;">
                        ${imagesList
                          .map(
                            (img, idx) => `
                          <div class="img-chip">
                            <img src="${escapeHtml(img.dataUrl)}" alt="${escapeHtml(img.alt || 'Image produit')}" />
                            <button type="button" data-remove-draft-img="${idx}">Retirer</button>
                          </div>`
                          )
                          .join('')}
                      </div>`
                    : ''
                }
              </div>

              <button type="submit" class="btn btn-primary" style="margin-top:0.25rem;">
                ${editing ? 'Enregistrer le produit' : 'Ajouter le produit'}
              </button>
            </form>`
          }
        </section>

        <section class="panel" style="padding:0;overflow:hidden;">
          <div style="padding:1.15rem 1.25rem;border-bottom:1px solid var(--border);">
            <h2 style="font-size:1.15rem;">Produits du catalogue (${(site.products || []).length})</h2>
          </div>

          ${
            (site.products || []).length === 0
              ? `<div class="empty-state" style="border:none;border-radius:0;">
                  <p class="page-lead">Aucun produit ajouté pour le moment.</p>
                </div>`
              : `<div class="table-wrap" style="border:none;border-radius:0;">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>Produit</th>
                        <th>Catégorie</th>
                        <th class="num">Prix</th>
                        <th class="num">Stock</th>
                        <th>Statut</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      ${(site.products || [])
                        .map((p) => {
                          const cat = catsById.get(p.categoryId);
                          return `
                            <tr>
                              <td><strong>${escapeHtml(p.name)}</strong></td>
                              <td>${escapeHtml(cat ? cat.name : '—')}</td>
                              <td class="num">
                                <div>${formatEur(p.price)}</div>
                                ${p.compareAtPrice && Number(p.compareAtPrice) > Number(p.price) ? `<div class="store-price-old">${formatEur(p.compareAtPrice)}</div>` : ''}
                              </td>
                              <td class="num">${Number(p.stock) || 0}</td>
                              <td>
                                <span class="status-text ${p.status === 'actif' ? 'status-success' : 'status-neutral'}">
                                  ${p.status === 'actif' ? 'Actif' : 'Brouillon'}
                                </span>
                              </td>
                              <td class="num">
                                <div class="row-wrap" style="justify-content:flex-end;gap:0.35rem;">
                                  <button type="button" class="btn btn-sm" data-edit-prod="${escapeHtml(p.id)}">Modifier</button>
                                  <button type="button" class="btn btn-danger btn-sm" data-delete-prod="${escapeHtml(p.id)}">Suppr.</button>
                                </div>
                              </td>
                            </tr>`;
                        })
                        .join('')}
                    </tbody>
                  </table>
                </div>`
          }
        </section>
      </div>
    `;
  }

  function renderCatalogueOrdersTab(site) {
    const orders = (site.orders || []).slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    if (orders.length === 0) {
      return `
        <div class="empty-state">
          <h2>Aucune commande enregistrée</h2>
          <p class="page-lead">
            Les commandes soumises via le formulaire du panier apparaissent ici avec le statut « nouvelle » (sans paiement en ligne en version 1).
          </p>
          <button type="button" class="btn" data-open-store-preview>Tester la boutique et passer une commande</button>
        </div>
      `;
    }

    return `
      <div class="stack-md">
        ${orders
          .map(
            (ord) => `
          <article class="panel stack-sm">
            <div class="row-between">
              <div class="meta-line">
                <strong class="mono">${escapeHtml(ord.id)}</strong>
                <span aria-hidden="true">·</span>
                <span class="status-text status-success">Statut : ${escapeHtml(ord.status)}</span>
                <span aria-hidden="true">·</span>
                <span class="tabular">${formatDateTimeFr(ord.createdAt)}</span>
              </div>
              <strong class="tabular" style="font-size:1.05rem;">${formatEur(ord.total)}</strong>
            </div>
            <div style="font-size:0.9rem;color:var(--ink-secondary);">
              <strong>Client :</strong> ${escapeHtml(ord.customer.name)} · ${escapeHtml(ord.customer.email)} · ${escapeHtml(ord.customer.phone)}<br />
              <strong>Adresse :</strong> ${escapeHtml(ord.customer.address)}, ${escapeHtml(ord.customer.postalCode)} ${escapeHtml(ord.customer.city)}
              ${ord.customer.notes ? `<br /><strong>Note :</strong> ${escapeHtml(ord.customer.notes)}` : ''}
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>Article</th><th class="num">Qté</th><th class="num">Prix unitaire</th><th class="num">Total</th></tr>
                </thead>
                <tbody>
                  ${(ord.items || [])
                    .map(
                      (it) => `
                    <tr>
                      <td>${escapeHtml(it.name)}</td>
                      <td class="num">${it.quantity}</td>
                      <td class="num">${formatEur(it.unitPrice)}</td>
                      <td class="num">${formatEur(it.lineTotal)}</td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </article>`
          )
          .join('')}
      </div>
    `;
  }

  /* ---- Step 8: Publish & Simulated Hosting ---- */

  function renderStep8Publish(site) {
    const dom = site.domain || {};
    const hasDomain = Boolean(dom.fullDomain);
    const hasPlan = Boolean(site.plan);
    const isFrBlocked = dom.tld === '.fr' && !dom.afnicAcknowledged;
    const isDomainReady = hasDomain && dom.status === 'libre' && !isFrBlocked;
    const simulatedUrl = hasDomain ? `https://${dom.fullDomain}` : '';

    return `
      <div class="page-header">
        <span class="page-kicker">Étape 8 sur 8 · Publication</span>
        <h1 class="page-title">Publiez votre site web</h1>
        <p class="page-lead">
          Avant la mise en ligne, vérifiez une dernière fois la disponibilité du nom de domaine via RDAP, puis activez la publication.
        </p>
      </div>

      <div class="grid-2" style="align-items:start;">
        <section class="panel stack-md">
          <h2 style="font-size:1.15rem;">Contrôle avant publication</h2>

          <div class="stack-sm" style="font-size:0.9375rem;">
            <div class="row-between">
              <span>Plan de site généré</span>
              <span class="status-text ${hasPlan ? 'status-success' : 'status-danger'}">
                ${hasPlan ? 'Prêt' : 'Manquant (étape 5)'}
              </span>
            </div>
            <div class="row-between">
              <span>Nom de domaine</span>
              <span class="mono-inline">${hasDomain ? escapeHtml(dom.fullDomain) : 'Non configuré (étape 3)'}</span>
            </div>
            <div class="row-between">
              <span>Statut RDAP</span>
              <span class="status-text ${
                dom.status === 'libre'
                  ? 'status-success'
                  : dom.status === 'pris'
                  ? 'status-danger'
                  : 'status-warning'
              }">
                ${
                  dom.status === 'libre'
                    ? 'Libre (à confirmer)'
                    : dom.status === 'pris'
                    ? 'Pris'
                    : dom.status === 'inconnu'
                    ? 'Inconnu'
                    : 'Non vérifié'
                }
              </span>
            </div>
            ${
              dom.tld === '.fr'
                ? `<div class="row-between">
                    <span>Éligibilité AFNIC (.fr)</span>
                    <span class="status-text ${dom.afnicAcknowledged ? 'status-success' : 'status-warning'}">
                      ${dom.afnicAcknowledged ? 'Confirmée' : 'À valider à l’étape 3'}
                    </span>
                  </div>`
                : ''
            }
            ${
              site.pack === 'ecommerce'
                ? `<div class="row-between">
                    <span>Catalogue e-commerce</span>
                    <span class="tabular">${getActiveProducts(site).length} produit(s) actif(s)</span>
                  </div>`
                : ''
            }
          </div>

          ${
            hasDomain
              ? `<div class="row-wrap">
                  <button type="button" class="btn btn-sm" id="publish-recheck-domain-btn" ${appState.publishChecking ? 'disabled' : ''}>
                    ${appState.publishChecking ? '<span class="spinner" aria-hidden="true"></span> Vérification RDAP…' : 'Re-vérifier le domaine maintenant'}
                  </button>
                  ${
                    dom.status === 'inconnu'
                      ? `<button type="button" class="btn btn-sm" id="publish-retry-domain-btn">Réessayer</button>`
                      : ''
                  }
                </div>`
              : `<button type="button" class="btn btn-sm" data-goto-step="3">Configurer un domaine</button>`
          }

          ${
            dom.status === 'pris'
              ? `<div class="notice notice-danger">Ce domaine est indiqué comme « pris ». Choisissez un autre nom de domaine à l’étape 3 avant de publier.</div>`
              : dom.status === 'inconnu'
              ? `<div class="notice notice-warning">La vérification RDAP a retourné « inconnu ». Réessayez la vérification avant de publier.</div>`
              : ''
          }
        </section>

        <section class="panel stack-md">
          <div class="row-between">
            <h2 style="font-size:1.15rem;">Statut de publication</h2>
            <span class="status-text ${site.status === 'publie' ? 'status-success' : 'status-neutral'}">
              ${site.status === 'publie' ? 'Publié' : 'Brouillon'}
            </span>
          </div>

          ${
            site.status === 'publie'
              ? `
            <div class="notice notice-success stack-sm">
              <div class="notice-title">Votre site est en ligne (hébergement simulé)</div>
              <p>URL simulée : <strong class="mono">${escapeHtml(simulatedUrl)}</strong></p>
              <p class="field-hint">Publié le ${formatDateTimeFr(site.publishedAt)}</p>
            </div>
            <div class="row-wrap">
              <button type="button" class="btn btn-primary" id="open-published-site-btn">
                Ouvrir le site publié
              </button>
              <button type="button" class="btn btn-danger" id="unpublish-site-btn">
                Dépublier (repasser en brouillon)
              </button>
            </div>`
              : `
            <p style="color:var(--ink-secondary);font-size:0.9375rem;">
              Lors de la publication, une nouvelle vérification RDAP est exécutée si nécessaire, puis le site devient accessible sur son URL simulée.
            </p>
            <button
              type="button"
              class="btn btn-primary"
              id="publish-site-btn"
              ${!hasPlan || !isDomainReady || appState.publishChecking ? 'disabled' : ''}
            >
              Publier mon site sur ${hasDomain ? escapeHtml(dom.fullDomain) : 'mon domaine'}
            </button>`
          }
        </section>
      </div>

      <div class="wizard-footer">
        <button type="button" class="btn" data-goto-step="${site.pack === 'ecommerce' ? 7 : 6}">
          ← Retour
        </button>
        <button type="button" class="btn" data-nav="sites">Voir tous mes sites</button>
      </div>
    `;
  }

  /* ---- Product Landing Home Page ("Accueil") ---- */

  const LANDING_FAQ_ITEMS = [
    {
      question: 'Ai-je besoin de connaissances techniques ?',
      answer: 'Non. Tout se fait depuis le navigateur.',
    },
    {
      question: 'Puis-je utiliser mon propre nom de domaine ?',
      answer: 'Oui, en version complète. La version initiale publie sur un sous-domaine.',
    },
    {
      question: 'Puis-je modifier mon site après sa publication ?',
      answer: 'Oui, à tout moment.',
    },
    {
      question: 'Que se passe-t-il si je veux quitter le service ?',
      answer: 'Vous pouvez exporter votre site et vos données.',
    },
  ];

  function renderLandingHomeView() {
    const contactContent = appState.homeContactSubmitted
      ? `
        <div class="landing-contact-success">
          <div class="landing-success-mark" aria-hidden="true">✓</div>
          <h3>Message enregistré</h3>
          <p>Merci pour votre message. Notre équipe vous répondra prochainement à l’adresse indiquée.</p>
          <button type="button" class="btn" data-reset-home-contact="true">Envoyer un autre message</button>
        </div>
      `
      : `
        <form id="home-contact-form" class="stack-md" novalidate>
          <div id="home-contact-error" class="notice notice-danger" role="alert" hidden></div>

          <div class="field">
            <label for="home-contact-name">Nom</label>
            <input
              id="home-contact-name"
              name="name"
              type="text"
              class="input"
              placeholder="Votre nom"
              autocomplete="name"
              required
            />
          </div>

          <div class="field">
            <label for="home-contact-email">E-mail</label>
            <input
              id="home-contact-email"
              name="email"
              type="email"
              class="input"
              placeholder="vous@entreprise.fr"
              autocomplete="email"
              required
            />
          </div>

          <div class="field">
            <label for="home-contact-message">Message</label>
            <textarea
              id="home-contact-message"
              name="message"
              class="textarea"
              rows="4"
              placeholder="Décrivez votre question ou votre projet..."
              required
            ></textarea>
          </div>

          <button type="submit" class="btn btn-primary btn-lg">Envoyer</button>
        </form>
      `;

    return `
      <div class="landing-page">
        <!-- Bloc 1 : Accueil (hero) -->
        <section class="landing-hero" aria-labelledby="landing-hero-title">
          <div class="landing-hero-copy">
            <span class="landing-hero-kicker">Atelier Web · Sans code · Entreprises françaises</span>
            <h1 id="landing-hero-title" class="landing-hero-title">
              Créez le site de votre entreprise <span class="landing-hero-accent">en quelques minutes</span>
            </h1>
            <p class="landing-hero-sub">
              Téléversez votre logo, décrivez votre activité, et obtenez un site professionnel que vous pouvez modifier et publier vous-même.
            </p>
            <div class="landing-hero-actions">
              <button type="button" class="btn btn-primary btn-lg" data-start-builder="true">
                Créer mon site
              </button>
              <a href="#comment-ca-marche" class="btn btn-lg">Comment ça marche</a>
            </div>
          </div>

          <div class="landing-stage-card spotlight-card" aria-label="Aperçu de l’éditeur de site">
            <div class="landing-stage-bar">
              <div class="landing-stage-dots" aria-hidden="true">
                <span></span><span></span><span></span>
              </div>
              <div class="landing-stage-url">atelier-du-bois.fr</div>
              <div class="landing-device-toggle" role="group" aria-label="Format d’aperçu">
                <button type="button" class="landing-device-btn is-active" data-hero-device="desktop" aria-pressed="true">Bureau</button>
                <button type="button" class="landing-device-btn" data-hero-device="mobile" aria-pressed="false">Mobile</button>
              </div>
            </div>
            <div class="landing-stage-body">
              <div class="landing-stage-side">
                <div class="landing-stage-label">Identité</div>
                <div class="landing-stage-logo-row">
                  <div class="landing-stage-logo" aria-hidden="true" style="background:#0284c7">AB</div>
                  <div>
                    <strong>Atelier du Bois</strong>
                    <span>Menuiserie · Lyon</span>
                  </div>
                </div>
                <div class="landing-stage-label">Couleurs</div>
                <div class="landing-stage-swatches" role="group" aria-label="Tester une couleur">
                  <button type="button" class="landing-swatch-btn is-active" data-hero-palette="#0284c7" aria-label="Couleur Océan" style="background:#0284c7"></button>
                  <button type="button" class="landing-swatch-btn" data-hero-palette="#059669" aria-label="Couleur Émeraude" style="background:#059669"></button>
                  <button type="button" class="landing-swatch-btn" data-hero-palette="#d97706" aria-label="Couleur Ambre" style="background:#d97706"></button>
                </div>
                <div class="landing-stage-label">Pages</div>
                <ul class="landing-stage-pages">
                  <li class="is-active">Accueil</li>
                  <li>À propos</li>
                  <li>Services</li>
                  <li>Contact</li>
                </ul>
              </div>
              <div id="landing-stage-canvas" class="landing-stage-canvas">
                <div class="landing-stage-nav">
                  <strong>Atelier du Bois</strong>
                  <div aria-hidden="true">
                    <span>Accueil</span>
                    <span>Services</span>
                    <span>Contact</span>
                  </div>
                </div>
                <div class="landing-stage-hero-mock">
                  <div class="landing-stage-mock-title">Agencement sur mesure pour particuliers et professionnels</div>
                  <div class="landing-stage-mock-text">Fabrication artisanale en bois massif, conseil personnalisé et pose soignée en région lyonnaise.</div>
                  <div id="landing-stage-cta-chip" class="landing-stage-mock-cta" style="background:#0284c7">Demander un devis</div>
                </div>
                <div class="landing-stage-mini-grid" aria-hidden="true">
                  <div>
                    <strong>Sur mesure</strong>
                    <span>Bibliothèques &amp; cuisines</span>
                  </div>
                  <div>
                    <strong>Savoir-faire</strong>
                    <span>Bois certifiés français</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Bloc 2 : Présentation -->
        <section class="landing-presentation spotlight-card" aria-labelledby="landing-presentation-title">
          <div class="landing-presentation-grid">
            <h2 id="landing-presentation-title" class="landing-section-title">
              Un site web sans code, pensé pour les entreprises françaises
            </h2>
            <p class="landing-lead">
              Notre outil transforme votre logo et votre description en un site web clair et professionnel. Vous voyez le résultat avant de publier, vous modifiez les textes et les couleurs, puis vous choisissez votre nom de domaine.
            </p>
          </div>
        </section>

        <!-- Bloc 3 : Comment ça marche -->
        <section id="comment-ca-marche" class="landing-dark-panel spotlight-card" aria-labelledby="landing-steps-title">
          <div class="landing-dark-head">
            <span class="landing-dark-kicker">En 3 étapes simples</span>
            <h2 id="landing-steps-title" class="landing-dark-title">Comment ça marche</h2>
          </div>

          <ol class="landing-steps-grid">
            <li class="landing-step-card spotlight-card">
              <div class="landing-step-top">
                <span class="landing-step-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                </span>
                <span class="landing-step-num" aria-hidden="true">01</span>
              </div>
              <h3>Décrivez votre activité</h3>
              <p>Indiquez votre nom, votre métier et vos services.</p>
            </li>
            <li class="landing-step-card spotlight-card">
              <div class="landing-step-top">
                <span class="landing-step-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>
                </span>
                <span class="landing-step-num" aria-hidden="true">02</span>
              </div>
              <h3>Prévisualisez</h3>
              <p>Voyez votre site, puis modifiez les textes et les couleurs.</p>
            </li>
            <li class="landing-step-card spotlight-card">
              <div class="landing-step-top">
                <span class="landing-step-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
                </span>
                <span class="landing-step-num" aria-hidden="true">03</span>
              </div>
              <h3>Publiez</h3>
              <p>Choisissez votre nom de domaine et mettez votre site en ligne.</p>
            </li>
          </ol>
        </section>

        <!-- Bloc 4 : Nos offres -->
        <section class="landing-section" aria-labelledby="landing-offers-title">
          <div class="landing-section-head">
            <span class="page-kicker">Nos offres</span>
            <h2 id="landing-offers-title" class="landing-section-title">
              Deux formules adaptées à votre activité
            </h2>
          </div>

          <div class="landing-offers-grid">
            <article class="landing-offer-card spotlight-card">
              <div class="landing-offer-top">
                <div class="landing-card-head-row">
                  <span class="landing-icon-tile" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="7" x="3" y="3" rx="1"/><rect width="9" height="7" x="3" y="14" rx="1"/><rect width="5" height="7" x="16" y="14" rx="1"/></svg>
                  </span>
                  <span class="landing-offer-index">Pack 01</span>
                </div>
                <h3>Pack Vitrine</h3>
                <p>
                  Pages d'accueil, à propos, services et contact ; logo et couleurs ; aperçu et modification des textes ; vérification du nom de domaine et publication.
                </p>
              </div>
              <div class="landing-offer-foot">
                <button type="button" class="btn" data-start-builder="true" data-pack="vitrine">
                  Créer mon site
                </button>
              </div>
            </article>

            <article class="landing-offer-card is-featured spotlight-card">
              <div class="landing-offer-top">
                <div class="landing-card-head-row">
                  <span class="landing-icon-tile" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                  </span>
                  <span class="landing-offer-index">Pack 02</span>
                </div>
                <h3>Pack E-commerce</h3>
                <p>
                  Tout le pack Vitrine, plus un catalogue de produits par catégorie, un panier et un formulaire de commande. Le paiement en ligne arrive bientôt.
                </p>
              </div>
              <div class="landing-offer-foot">
                <button type="button" class="btn btn-primary" data-start-builder="true" data-pack="ecommerce">
                  Créer mon site
                </button>
              </div>
            </article>
          </div>
        </section>

        <!-- Bloc 5 : Pourquoi nous choisir -->
        <section class="landing-section" aria-labelledby="landing-why-title">
          <div class="landing-section-head">
            <span class="page-kicker">Pourquoi nous choisir</span>
            <h2 id="landing-why-title" class="landing-section-title">
              Conçu pour vous laisser libre et serein
            </h2>
          </div>

          <div class="landing-why-grid">
            <article class="landing-why-card spotlight-card">
              <div class="landing-card-head-row">
                <span class="landing-icon-tile" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-4-4Z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/></svg>
                </span>
                <div class="landing-why-num" aria-hidden="true">01</div>
              </div>
              <p>Vous gardez la maîtrise : vos textes, vos couleurs et vos données vous appartiennent.</p>
            </article>
            <article class="landing-why-card spotlight-card">
              <div class="landing-card-head-row">
                <span class="landing-icon-tile" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                </span>
                <div class="landing-why-num" aria-hidden="true">02</div>
              </div>
              <p>Vous pouvez exporter votre site.</p>
            </article>
            <article class="landing-why-card spotlight-card">
              <div class="landing-card-head-row">
                <span class="landing-icon-tile" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>
                </span>
                <div class="landing-why-num" aria-hidden="true">03</div>
              </div>
              <p>Vos données sont protégées, et vos mots de passe sont chiffrés.</p>
            </article>
          </div>
        </section>

        <!-- Bloc 6 : Questions fréquentes -->
        <section class="landing-section" aria-labelledby="landing-faq-title">
          <div class="landing-faq-layout">
            <div class="landing-section-head">
              <span class="page-kicker">Questions fréquentes</span>
              <h2 id="landing-faq-title" class="landing-section-title">
                Tout savoir avant de commencer
              </h2>
            </div>

            <div class="landing-faq-list" id="landing-faq-list">
              ${LANDING_FAQ_ITEMS.map((item, idx) => {
                const isOpen = appState.homeFaqOpenIndex === idx;
                return `
                  <div class="landing-faq-item spotlight-card ${isOpen ? 'is-open' : ''}">
                    <button
                      type="button"
                      class="landing-faq-trigger"
                      data-faq-toggle="${idx}"
                      aria-expanded="${isOpen ? 'true' : 'false'}"
                      aria-controls="faq-panel-${idx}"
                    >
                      <span>${escapeHtml(item.question)}</span>
                      <span class="landing-faq-icon" aria-hidden="true">${isOpen ? '−' : '+'}</span>
                    </button>
                    <div id="faq-panel-${idx}" class="landing-faq-panel" ${isOpen ? '' : 'hidden'}>
                      <p>${escapeHtml(item.answer)}</p>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </section>

        <!-- Bloc 7 : Contact -->
        <section id="contact-accueil" class="landing-section" aria-labelledby="landing-contact-title">
          <div class="landing-contact-card spotlight-card">
            <div class="landing-contact-grid">
              <div class="landing-contact-intro">
                <span class="page-kicker">Contact</span>
                <h2 id="landing-contact-title" class="landing-section-title">
                  Une question ? Écrivez-nous
                </h2>
                <p class="landing-contact-text">
                  Indiquez votre nom, votre adresse e-mail et votre message. Vous pouvez aussi démarrer directement la création de votre site.
                </p>
                <div class="landing-contact-cta">
                  <button type="button" class="btn" data-start-builder="true">
                    Créer mon site
                  </button>
                </div>
              </div>

              <div class="landing-contact-form-wrap">
                ${contactContent}
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  /* ---- Placeholder Legal Pages ---- */

  function renderLegalMentionsView() {
    return `
      <article class="panel legal-prose">
        <span class="page-kicker">Document juridique provisoire</span>
        <h1 class="page-title">Mentions légales</h1>
        <div class="notice notice-warning">
          <strong>[Texte juridique à fournir]</strong> Ce document est un modèle provisoire. Les mentions légales définitives (raison sociale, forme juridique, siège social, SIRET, directeur de publication et hébergeur) devront être renseignées avant la mise en production.
        </div>

        <h2>1. Éditeur du service</h2>
        <p>Nom de votre société — informations légales complètes à compléter avant mise en ligne.</p>

        <h2>2. Hébergement</h2>
        <p>Dans ce prototype, les données sont conservées localement dans votre navigateur. Les coordonnées de l’hébergeur de production seront précisées dans la version définitive.</p>

        <h2>3. Contact</h2>
        <p>Pour toute question relative au service, vous pouvez utiliser le formulaire de contact disponible sur la page d’accueil.</p>

        <div>
          <button type="button" class="btn" data-nav="home">Retour à l’accueil</button>
        </div>
      </article>
    `;
  }

  function renderLegalCguView() {
    return `
      <article class="panel legal-prose">
        <span class="page-kicker">Document juridique provisoire</span>
        <h1 class="page-title">Conditions d’utilisation</h1>
        <div class="notice notice-warning">
          <strong>[Texte juridique à fournir]</strong> Ce document est un modèle provisoire pour le prototype. Les conditions définitives devront être rédigées et validées par un conseil juridique avant le lancement commercial.
        </div>

        <h2>1. Objet du service</h2>
        <p>Atelier Web fournit un outil en libre-service permettant aux entreprises françaises de concevoir un site vitrine (Pack 1) ou un site e-commerce (Pack 2) sans compétences techniques.</p>

        <h2>2. Propriété intellectuelle des contenus</h2>
        <p>Les logos, images, descriptions et fiches produits téléversés par le client demeurent son entière propriété. Le client garantit disposer des droits nécessaires sur les éléments publiés.</p>

        <h2>3. Disponibilité des noms de domaine</h2>
        <p>Les vérifications effectuées via RDAP sont indicatives. Une réponse « libre (à confirmer) » ne constitue pas une réservation définitive auprès du registre (notamment l’AFNIC pour les noms en .fr).</p>

        <h2>4. Paiement en ligne et évolutions</h2>
        <p>En version 1, le paiement en ligne n’est pas activé (indiqué comme « Bientôt disponible »). Les droits d’export et la licence des composants seront précisés dans la version définitive des présentes conditions.</p>

        <div>
          <button type="button" class="btn" data-nav="home">Retour à l’accueil</button>
        </div>
      </article>
    `;
  }

  function renderLegalPrivacyView() {
    return `
      <article class="panel legal-prose">
        <span class="page-kicker">Document juridique provisoire · RGPD</span>
        <h1 class="page-title">Politique de confidentialité</h1>
        <div class="notice notice-warning">
          <strong>[Texte juridique à fournir]</strong> Cette politique est un contenu provisoire destiné au prototype. Le texte légal définitif (responsable de traitement, DPO, durées de conservation, hébergeur) devra être complété avant la mise en production.
        </div>

        <h2>1. Données collectées</h2>
        <p>Dans ce prototype, toutes les données (nom, adresse e-mail, sites, images, catalogue et commandes) sont stockées uniquement dans le navigateur via <span class="mono-inline">localStorage</span>. Aucun serveur distant n’enregistre vos informations.</p>

        <h2>2. Sécurité des mots de passe</h2>
        <p>Les mots de passe sont hachés localement à l’aide de l’algorithme SHA-256 (<span class="mono-inline">SubtleCrypto</span>) et ne sont jamais enregistrés en clair.</p>

        <h2>3. Vos droits RGPD et portabilité</h2>
        <p>Vous pouvez à tout moment télécharger une copie complète de vos données personnelles au format JSON grâce au bouton « Télécharger mes données » disponible dans votre compte.</p>

        <h2>4. Suppression d’un site</h2>
        <p>La suppression d’un site efface ses données et ses images. En production, un délai de récupération de 30 jours est envisagé (à confirmer avant lancement).</p>

        <div>
          <button type="button" class="btn" data-nav="home">Retour à l’accueil</button>
        </div>
      </article>
    `;
  }

  /* --------------------------------------------------------------------------
     15. Fullscreen Published Site Viewer
     -------------------------------------------------------------------------- */

  function renderPublishedViewer() {
    const shell = document.getElementById('app-shell');
    const viewer = document.getElementById('published-viewer');
    if (!shell || !viewer) return;

    if (!appState.publishedViewerOpen) {
      shell.hidden = false;
      viewer.hidden = true;
      viewer.innerHTML = '';
      return;
    }

    const site = getActiveSite();
    if (!site || !site.plan) {
      appState.publishedViewerOpen = false;
      shell.hidden = false;
      viewer.hidden = true;
      return;
    }

    shell.hidden = true;
    viewer.hidden = false;
    const domainUrl = `https://${site.domain && site.domain.fullDomain ? site.domain.fullDomain : 'mon-entreprise.fr'}`;

    viewer.innerHTML = `
      <div class="published-bar">
        <div class="row-wrap">
          <span>Hébergement simulé</span>
          <span aria-hidden="true">·</span>
          <strong class="mono">${escapeHtml(domainUrl)}</strong>
        </div>
        <button type="button" class="btn btn-sm" id="close-published-viewer-btn">
          ← Retour à l’atelier
        </button>
      </div>
      <div id="published-site-container">
        ${renderGeneratedSiteHtml(site, appState.publishedRoute, true)}
      </div>
    `;
  }

  /* --------------------------------------------------------------------------
     16. Modern Per-Block Reveal Animations & Live Preview Partial Refresh
     -------------------------------------------------------------------------- */

  const BLOCK_ANIM_SELECTORS = [
    '.landing-hero',
    '.landing-stage-card',
    '.landing-presentation',
    '.landing-dark-panel',
    '.landing-step-card',
    '.landing-section-head',
    '.landing-offer-card',
    '.landing-why-card',
    '.landing-faq-item',
    '.landing-contact-card',
    '.page-header',
    '.page-header-row',
    '.panel',
    '.auth-aside',
    '.pack-card',
    '.site-card',
    '.table-wrap',
    '.domain-result-box',
    '.editor-sidebar',
    '.preview-stage',
    '.empty-state',
    '.wizard-footer',
    '.gen-hero',
    '.gen-card',
    '.store-cat-card',
    '.store-prod-card',
    '.store-filter-bar',
    '.pdp-grid',
  ].join(', ');

  let activeBlockObserver = null;

  function observeAnimatedBlocks(rootEl, animateNow) {
    if (!rootEl) return;
    const blocks = Array.from(rootEl.querySelectorAll(BLOCK_ANIM_SELECTORS));
    if (!blocks.length) return;

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || animateNow === false) {
      blocks.forEach((el) => {
        el.classList.remove('anim-block', 'anim-hero', 'anim-clip', 'anim-tilt', 'anim-left', 'anim-right', 'anim-scale');
        el.classList.add('is-revealed');
      });
      return;
    }

    if (activeBlockObserver) {
      activeBlockObserver.disconnect();
      activeBlockObserver = null;
    }

    blocks.forEach((el, idx) => {
      el.classList.remove('anim-hero', 'anim-clip', 'anim-tilt', 'anim-left', 'anim-right', 'anim-scale', 'is-revealed');
      el.classList.add('anim-block');

      if (
        el.classList.contains('landing-hero') ||
        el.classList.contains('page-header') ||
        el.classList.contains('page-header-row') ||
        el.classList.contains('gen-hero')
      ) {
        el.classList.add('anim-hero');
      } else if (el.classList.contains('landing-section-head')) {
        el.classList.add('anim-clip');
      } else if (
        el.classList.contains('landing-stage-card') ||
        el.classList.contains('landing-dark-panel') ||
        el.classList.contains('landing-contact-card')
      ) {
        el.classList.add('anim-tilt');
      } else if (
        el.classList.contains('preview-frame-wrap') ||
        el.classList.contains('table-wrap') ||
        el.classList.contains('pdp-grid')
      ) {
        el.classList.add('anim-scale');
      } else if (
        el.parentElement &&
        (el.parentElement.classList.contains('landing-offers-grid') ||
          el.parentElement.classList.contains('two-col') ||
          el.parentElement.classList.contains('pack-grid') ||
          el.parentElement.classList.contains('preview-layout'))
      ) {
        const siblings = Array.from(el.parentElement.children);
        const pos = siblings.indexOf(el);
        el.classList.add(pos % 2 === 0 ? 'anim-left' : 'anim-right');
      }

      const cappedIdx = Math.min(idx, 10);
      el.style.setProperty('--anim-delay', `${cappedIdx * 55}ms`);
    });

    const revealElement = (el) => {
      el.classList.add('is-revealed');
    };

    if (typeof window.IntersectionObserver === 'function') {
      activeBlockObserver = new IntersectionObserver(
        (entries, obs) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              revealElement(entry.target);
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.04, rootMargin: '0px 0px -16px 0px' }
      );

      // Observe on next animation frame so initial state paints cleanly before transitioning
      window.requestAnimationFrame(() => {
        blocks.forEach((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.top < window.innerHeight * 0.96) {
            revealElement(el);
          } else if (activeBlockObserver) {
            activeBlockObserver.observe(el);
          }
        });
      });
    } else {
      window.requestAnimationFrame(() => blocks.forEach(revealElement));
    }
  }

  function refreshLivePreviewOnly(site, withAnimation) {
    const viewport = document.getElementById('live-preview-viewport');
    if (!viewport || !site) return;
    viewport.innerHTML = renderGeneratedSiteHtml(site, appState.previewRoute, false);
    observeAnimatedBlocks(viewport, Boolean(withAnimation));
  }

  function refreshPublishedContainerOnly(site) {
    const container = document.getElementById('published-site-container');
    if (!container || !site) return;
    container.innerHTML = renderGeneratedSiteHtml(site, appState.publishedRoute, true);
    observeAnimatedBlocks(container, true);
  }

  /* --------------------------------------------------------------------------
     17. Master Render & Event Delegation
     -------------------------------------------------------------------------- */

  function render() {
    document.body.classList.toggle(
      'is-landing-dark',
      appState.view === 'home' && !appState.publishedViewerOpen
    );

    renderHeader();
    renderWizardNav();
    renderMain();
    renderPublishedViewer();
    updateQuotaIndicator();

    if (appState.publishedViewerOpen) {
      observeAnimatedBlocks(document.getElementById('published-site-container'), true);
    } else {
      observeAnimatedBlocks(document.getElementById('main-content'), true);
    }
  }

  function setNestedProperty(obj, path, value) {
    const parts = path.split('.');
    let cursor = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cursor[parts[i]] || typeof cursor[parts[i]] !== 'object') {
        cursor[parts[i]] = {};
      }
      cursor = cursor[parts[i]];
    }
    cursor[parts[parts.length - 1]] = value;
  }

  let activeSpotlightEl = null;

  function bindGlobalEvents() {
    document.addEventListener('click', handleGlobalClick);
    document.addEventListener('submit', handleGlobalSubmit);
    document.addEventListener('input', handleGlobalInput);
    document.addEventListener('change', handleGlobalChange);
    document.addEventListener('mousemove', (e) => {
      const card = e.target && e.target.closest ? e.target.closest('.spotlight-card') : null;
      if (activeSpotlightEl && activeSpotlightEl !== card) {
        activeSpotlightEl.style.setProperty('--spot-opacity', '0');
        activeSpotlightEl = null;
      }
      if (card) {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
        card.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
        card.style.setProperty('--spot-opacity', '1');
        activeSpotlightEl = card;
      }
    });
    document.addEventListener('mouseleave', () => {
      if (activeSpotlightEl) {
        activeSpotlightEl.style.setProperty('--spot-opacity', '0');
        activeSpotlightEl = null;
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('[data-shop-dropdown].is-open').forEach((d) => {
          d.classList.remove('is-open');
          const caret = d.querySelector('[data-toggle-shop-menu]');
          if (caret) caret.setAttribute('aria-expanded', 'false');
        });
      }
    });
  }

  async function handleGlobalClick(e) {
    if (!e.target.closest('[data-shop-dropdown]')) {
      document.querySelectorAll('[data-shop-dropdown].is-open').forEach((d) => {
        d.classList.remove('is-open');
        const caret = d.querySelector('[data-toggle-shop-menu]');
        if (caret) caret.setAttribute('aria-expanded', 'false');
      });
    }

    const target = e.target.closest('button, a');
    if (!target) return;

    // Top navigation
    const navTarget = target.getAttribute('data-nav');
    if (navTarget) {
      e.preventDefault();
      appState.view = navTarget;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Landing page: launch builder (optionally pre-selecting pack)
    if (target.hasAttribute('data-start-builder')) {
      const requestedPack = target.getAttribute('data-pack');
      const user = getCurrentUser();
      appState.view = 'wizard';
      if (user) {
        const site = ensureActiveSite(user);
        if (requestedPack === 'vitrine' || requestedPack === 'ecommerce') {
          site.pack = requestedPack;
          upsertSite(site);
          appState.wizardStep = 3;
        } else {
          appState.wizardStep = 2;
        }
      } else {
        appState.wizardStep = 1;
        appState.authMode = 'signup';
      }
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Landing page: FAQ accordion toggle (in-place DOM update)
    const faqToggleIdx = target.getAttribute('data-faq-toggle');
    if (faqToggleIdx !== null) {
      const idx = parseInt(faqToggleIdx, 10);
      if (Number.isFinite(idx)) {
        appState.homeFaqOpenIndex = appState.homeFaqOpenIndex === idx ? -1 : idx;
        const listEl = document.getElementById('landing-faq-list');
        if (listEl) {
          listEl.querySelectorAll('.landing-faq-item').forEach((itemEl, itemIdx) => {
            const isOpen = appState.homeFaqOpenIndex === itemIdx;
            itemEl.classList.toggle('is-open', isOpen);
            const btn = itemEl.querySelector('.landing-faq-trigger');
            const icon = itemEl.querySelector('.landing-faq-icon');
            const panel = itemEl.querySelector('.landing-faq-panel');
            if (btn) btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            if (icon) icon.textContent = isOpen ? '−' : '+';
            if (panel) panel.hidden = !isOpen;
          });
        }
      }
      return;
    }

    // Landing page: interactive hero swatch preview
    const heroPalette = target.getAttribute('data-hero-palette');
    if (heroPalette) {
      document.querySelectorAll('[data-hero-palette]').forEach((btn) => {
        btn.classList.toggle('is-active', btn === target);
      });
      const ctaChip = document.getElementById('landing-stage-cta-chip');
      if (ctaChip) ctaChip.style.backgroundColor = heroPalette;
      const logoBox = document.querySelector('.landing-stage-logo');
      if (logoBox) logoBox.style.backgroundColor = heroPalette;
      return;
    }

    // Landing page: interactive hero desktop/mobile preview switch
    const heroDevice = target.getAttribute('data-hero-device');
    if (heroDevice) {
      document.querySelectorAll('[data-hero-device]').forEach((btn) => {
        const active = btn === target;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      const canvas = document.getElementById('landing-stage-canvas');
      if (canvas) {
        canvas.classList.toggle('is-mobile', heroDevice === 'mobile');
      }
      return;
    }

    // Landing page: reset contact confirmation
    if (target.hasAttribute('data-reset-home-contact')) {
      appState.homeContactSubmitted = false;
      render();
      return;
    }

    if (target.id === 'header-login-btn') {
      appState.view = 'wizard';
      appState.wizardStep = 1;
      appState.authMode = 'signup';
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (target.id === 'header-logout-btn' || target.id === 'account-logout-btn') {
      saveSession(null);
      appState.activeSiteId = null;
      appState.view = 'home';
      appState.wizardStep = 1;
      appState.authMode = 'login';
      showToast('Vous avez été déconnecté.', 'success');
      render();
      return;
    }

    if (target.id === 'gdpr-export-btn') {
      downloadUserDataGdpr(getCurrentUser());
      return;
    }

    // Auth mode toggle
    const authMode = target.getAttribute('data-auth-mode');
    if (authMode) {
      appState.authMode = authMode;
      render();
      return;
    }

    // Wizard step navigation
    const stepStr = target.getAttribute('data-goto-step');
    if (stepStr) {
      const nextStep = parseInt(stepStr, 10);
      if (Number.isFinite(nextStep)) {
        appState.view = 'wizard';
        appState.wizardStep = nextStep;
        appState.aiStatus.error = '';
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    // Create new site
    if (target.id === 'create-new-site-btn' || target.id === 'create-new-site-empty-btn') {
      const user = getCurrentUser();
      if (!user) return;
      const newSite = createEmptySite(user.id);
      upsertSite(newSite);
      appState.activeSiteId = newSite.id;
      appState.previewRoute = createDefaultRoute();
      appState.view = 'wizard';
      appState.wizardStep = 2;
      showToast('Nouveau site créé.', 'success');
      render();
      return;
    }

    // Open specific site from dashboard
    const openSiteId = target.getAttribute('data-open-site');
    if (openSiteId) {
      appState.activeSiteId = openSiteId;
      appState.previewRoute = createDefaultRoute();
      appState.view = 'wizard';
      appState.wizardStep = parseInt(target.getAttribute('data-step'), 10) || 2;
      render();
      return;
    }

    // View published site from dashboard
    const viewPubId = target.getAttribute('data-view-published');
    if (viewPubId) {
      appState.activeSiteId = viewPubId;
      appState.publishedRoute = createDefaultRoute();
      appState.publishedViewerOpen = true;
      render();
      return;
    }

    // Delete site with confirmation modal
    const deleteSiteId = target.getAttribute('data-delete-site');
    if (deleteSiteId) {
      const siteToDelete = getAllSites().find((s) => s.id === deleteSiteId);
      if (!siteToDelete) return;
      openConfirmModal({
        title: `Supprimer « ${siteToDelete.plan ? siteToDelete.plan.businessName : siteToDelete.name} » ?`,
        bodyHtml: `
          <p>Cette action supprime définitivement les données, le catalogue, les commandes et les images de ce site dans votre navigateur.</p>
          <p><strong>Information :</strong> en version de production, un délai de récupération de 30 jours est prévu (à confirmer).</p>
        `,
        confirmLabel: 'Supprimer définitivement',
        confirmTone: 'danger',
        onConfirm: () => {
          deleteSiteById(deleteSiteId);
          showToast('Le site et ses images ont été supprimés.', 'success');
          render();
        },
      });
      return;
    }

    // Step 2: Select Pack
    const packChoice = target.getAttribute('data-select-pack');
    if (packChoice) {
      const site = getActiveSite();
      if (!site) return;
      site.pack = packChoice;
      upsertSite(site);
      showToast(
        packChoice === 'ecommerce' ? 'Pack 2 (Site e-commerce) sélectionné.' : 'Pack 1 (Site vitrine) sélectionné.',
        'success'
      );
      render();
      return;
    }

    // Step 3: Domain retry & continue
    if (target.id === 'domain-retry-btn') {
      const site = getActiveSite();
      if (!site || !site.domain || !site.domain.fullDomain) return;
      await performDomainCheck(site, site.domain.name, site.domain.tld, true);
      return;
    }

    if (target.id === 'domain-continue-btn') {
      const site = getActiveSite();
      if (site && site.domain && site.domain.tld === '.fr' && site.domain.fullDomain && !site.domain.afnicAcknowledged) {
        showToast('Veuillez confirmer la lecture des règles d’éligibilité AFNIC pour un domaine .fr.', 'error');
        return;
      }
      appState.wizardStep = 4;
      render();
      return;
    }

    // Step 4: Remove logo, fill example, next
    if (target.id === 'remove-logo-btn') {
      const site = getActiveSite();
      if (!site) return;
      site.logo = { dataUrl: '', alt: '', fileName: '', sizeBytes: 0 };
      upsertSite(site);
      render();
      return;
    }

    const exampleKey = target.getAttribute('data-fill-example');
    if (exampleKey) {
      const site = getActiveSite();
      if (!site) return;
      const examples = {
        food: {
          name: 'Boulangerie Martin',
          desc: 'Boulangerie et pâtisserie artisanale située à Bordeaux. Nous pétrissons chaque matin des pains au levain naturel, viennoiseries pur beurre et tartes de saison à partir de farines françaises locales.',
        },
        fashion: {
          name: 'Atelier Valois',
          desc: 'Boutique française indépendante de vêtements essentiels et d’accessoires durables basée à Lyon. Nous proposons des t-shirts en coton biologique, des robes en lin naturel, des sacs cabas et des montres classiques.',
        },
        craft: {
          name: 'Menuiserie Moreau',
          desc: 'Entreprise artisanale de menuiserie intérieure et de rénovation basée près de Toulouse. Nous réalisons des bibliothèques sur mesure, dressings, escaliers bois et poses de parquets avec devis gratuit.',
        },
      };
      const ex = examples[exampleKey];
      if (ex) {
        site.name = ex.name;
        site.description = ex.desc;
        upsertSite(site);
        render();
      }
      return;
    }

    if (target.id === 'step4-next-btn') {
      const site = getActiveSite();
      if (!site || !site.description || site.description.trim().length < 20) {
        showToast('Veuillez décrire votre activité en français (au moins 20 caractères).', 'error');
        return;
      }
      appState.wizardStep = 5;
      render();
      return;
    }

    // Step 5: Run AI Generation
    if (target.id === 'run-ai-gen-btn') {
      const site = getActiveSite();
      if (!site) return;
      await runAiGenerationForSite(site);
      return;
    }

    // Step 6: Editor tabs, preview device, preset palette, clear section image
    const editorTab = target.getAttribute('data-editor-tab');
    if (editorTab) {
      appState.editorTab = editorTab;
      render();
      return;
    }

    const previewDevice = target.getAttribute('data-preview-device');
    if (previewDevice) {
      appState.previewDevice = previewDevice;
      const vp = document.getElementById('live-preview-viewport');
      if (vp) vp.classList.toggle('is-mobile', previewDevice === 'mobile');
      document.querySelectorAll('[data-preview-device]').forEach((b) => {
        b.classList.toggle('is-active', b.getAttribute('data-preview-device') === previewDevice);
      });
      return;
    }

    const presetKey = target.getAttribute('data-preset-palette');
    if (presetKey && STYLE_PALETTES[presetKey]) {
      const site = getActiveSite();
      if (!site || !site.plan) return;
      site.plan.palette = { ...STYLE_PALETTES[presetKey] };
      upsertSite(site);
      render();
      return;
    }

    const clearImgSection = target.getAttribute('data-clear-section-img');
    if (clearImgSection) {
      const site = getActiveSite();
      if (!site || !site.plan) return;
      site.plan.pages[clearImgSection].image = '';
      upsertSite(site);
      render();
      return;
    }

    // Step 7: Upgrade to Pack 2, tabs, seed, open store preview, category/product CRUD buttons
    if (target.id === 'upgrade-pack2-btn') {
      const site = getActiveSite();
      if (!site) return;
      site.pack = 'ecommerce';
      upsertSite(site);
      showToast('Pack 2 (Site e-commerce) activé.', 'success');
      render();
      return;
    }

    const catTab = target.getAttribute('data-cat-tab');
    if (catTab) {
      appState.catalogueTab = catTab;
      render();
      return;
    }

    if (target.id === 'seed-catalogue-btn') {
      const site = getActiveSite();
      if (!site) return;
      seedSampleCatalogue(site);
      showToast('Catégories et produits d’exemple ajoutés.', 'success');
      render();
      return;
    }

    if (target.hasAttribute('data-open-store-preview')) {
      const site = getActiveSite();
      if (!site || !site.plan) {
        showToast('Générez d’abord le plan du site à l’étape 5.', 'error');
        return;
      }
      appState.previewRoute = { ...createDefaultRoute(), page: 'boutique' };
      appState.wizardStep = 6;
      render();
      return;
    }

    if (target.id === 'cancel-edit-cat-btn') {
      appState.editingCategoryId = null;
      appState.draftCategoryImage = null;
      render();
      return;
    }

    if (target.id === 'clear-cat-img-btn') {
      appState.draftCategoryImage = { dataUrl: '', alt: '' };
      render();
      return;
    }

    const toggleCatId = target.getAttribute('data-toggle-cat-vis');
    if (toggleCatId) {
      const site = getActiveSite();
      if (!site) return;
      const cat = (site.categories || []).find((c) => c.id === toggleCatId);
      if (cat) {
        cat.visible = !cat.visible;
        upsertSite(site);
        render();
      }
      return;
    }

    const editCatId = target.getAttribute('data-edit-cat');
    if (editCatId) {
      appState.editingCategoryId = editCatId;
      appState.draftCategoryImage = null;
      render();
      return;
    }

    const deleteCatId = target.getAttribute('data-delete-cat');
    if (deleteCatId) {
      const site = getActiveSite();
      if (!site) return;
      const targetCat = (site.categories || []).find((c) => c.id === deleteCatId);
      if (!targetCat) return;
      openConfirmModal({
        title: `Supprimer la catégorie « ${targetCat.name} » ?`,
        bodyHtml:
          '<p>Les éventuelles sous-catégories rattachées seront également supprimées. Les produits existants resteront dans le catalogue afin que vous puissiez les réaffecter.</p>',
        confirmLabel: 'Supprimer',
        confirmTone: 'danger',
        onConfirm: () => {
          site.categories = (site.categories || []).filter(
            (c) => c.id !== deleteCatId && c.parentId !== deleteCatId
          );
          if (appState.editingCategoryId === deleteCatId) appState.editingCategoryId = null;
          upsertSite(site);
          showToast('Catégorie supprimée.', 'success');
          render();
        },
      });
      return;
    }

    if (target.id === 'cancel-edit-prod-btn') {
      appState.editingProductId = null;
      appState.draftProductImages = [];
      render();
      return;
    }

    const removeDraftImgIdx = target.getAttribute('data-remove-draft-img');
    if (removeDraftImgIdx !== null) {
      const idx = parseInt(removeDraftImgIdx, 10);
      appState.draftProductImages.splice(idx, 1);
      render();
      return;
    }

    const editProdId = target.getAttribute('data-edit-prod');
    if (editProdId) {
      const site = getActiveSite();
      const prod = site && (site.products || []).find((p) => p.id === editProdId);
      if (prod) {
        appState.editingProductId = prod.id;
        appState.draftProductImages = Array.isArray(prod.images) ? prod.images.map((i) => ({ ...i })) : [];
        render();
      }
      return;
    }

    const deleteProdId = target.getAttribute('data-delete-prod');
    if (deleteProdId) {
      const site = getActiveSite();
      if (!site) return;
      site.products = (site.products || []).filter((p) => p.id !== deleteProdId);
      if (appState.editingProductId === deleteProdId) {
        appState.editingProductId = null;
        appState.draftProductImages = [];
      }
      upsertSite(site);
      showToast('Produit supprimé.', 'success');
      render();
      return;
    }

    // Step 8: Publish, unpublish, recheck domain, fullscreen viewer
    if (target.id === 'publish-recheck-domain-btn' || target.id === 'publish-retry-domain-btn') {
      const site = getActiveSite();
      if (!site || !site.domain || !site.domain.fullDomain) return;
      appState.publishChecking = true;
      render();
      await performDomainCheck(site, site.domain.name, site.domain.tld, true);
      appState.publishChecking = false;
      render();
      return;
    }

    if (target.id === 'publish-site-btn') {
      const site = getActiveSite();
      if (!site || !site.plan || !site.domain || !site.domain.fullDomain) return;
      appState.publishChecking = true;
      render();
      const res = await checkDomainAvailability(site.domain.fullDomain, {
        bypassCache: false,
        simMode: appState.domainSimMode,
      });
      appState.publishChecking = false;
      if (!res.rateLimited) {
        site.domain.status = res.status;
        site.domain.checkedAt = res.checkedAt;
        site.domain.message = res.message;
        site.domain.fromCache = Boolean(res.fromCache);
      }
      if (site.domain.status !== 'libre') {
        upsertSite(site);
        showToast(
          site.domain.status === 'pris'
            ? 'Publication annulée : ce domaine est désormais pris.'
            : 'Publication en attente : la vérification RDAP est incertaine (« inconnu »). Réessayez.',
          'error'
        );
        render();
        return;
      }
      site.status = 'publie';
      site.publishedAt = new Date().toISOString();
      upsertSite(site);
      showToast(`Site publié sur https://${site.domain.fullDomain} (simulation).`, 'success');
      render();
      return;
    }

    if (target.id === 'unpublish-site-btn') {
      const site = getActiveSite();
      if (!site) return;
      site.status = 'brouillon';
      upsertSite(site);
      showToast('Le site a été dépublié et repassé en brouillon.', 'success');
      render();
      return;
    }

    if (target.id === 'open-published-site-btn') {
      appState.publishedRoute = createDefaultRoute();
      appState.publishedViewerOpen = true;
      render();
      return;
    }

    if (target.id === 'close-published-viewer-btn') {
      appState.publishedViewerOpen = false;
      render();
      return;
    }

    // Boutique multi-level dropdown toggle (click / touch / keyboard support)
    if (target.hasAttribute('data-toggle-shop-menu')) {
      const dropdown = target.closest('[data-shop-dropdown]');
      if (dropdown) {
        const willOpen = !dropdown.classList.contains('is-open');
        dropdown.classList.toggle('is-open', willOpen);
        target.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        if (!willOpen) {
          dropdown.querySelectorAll('[data-shop-parent].is-open').forEach((p) => {
            p.classList.remove('is-open');
            const btn = p.querySelector('[data-toggle-sub-menu]');
            if (btn) btn.setAttribute('aria-expanded', 'false');
          });
        }
      }
      return;
    }

    if (target.hasAttribute('data-toggle-sub-menu')) {
      const parentItem = target.closest('[data-shop-parent]');
      const dropdown = target.closest('[data-shop-dropdown]');
      if (parentItem && dropdown) {
        const willOpen = !parentItem.classList.contains('is-open');
        dropdown.querySelectorAll('[data-shop-parent].is-open').forEach((p) => {
          p.classList.remove('is-open');
          const btn = p.querySelector('[data-toggle-sub-menu]');
          if (btn) btn.setAttribute('aria-expanded', 'false');
        });
        parentItem.classList.toggle('is-open', willOpen);
        target.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      }
      return;
    }

    // Generated Site & Storefront Navigation (works in BOTH preview and published viewer)
    const siteNavScope = target.getAttribute('data-site-nav');
    if (siteNavScope) {
      const page = target.getAttribute('data-page') || 'accueil';
      updateGeneratedSiteRoute(siteNavScope, { ...createDefaultRoute(), page });
      return;
    }

    const openCatScope = target.getAttribute('data-open-category');
    if (openCatScope) {
      appState.storeFilters = { search: '', sort: 'newest', inStockOnly: false };
      updateGeneratedSiteRoute(openCatScope, {
        ...createDefaultRoute(),
        page: 'categorie',
        categoryId: target.getAttribute('data-category-id'),
      });
      return;
    }

    const openSubScope = target.getAttribute('data-open-subcategory');
    if (openSubScope) {
      appState.storeFilters = { search: '', sort: 'newest', inStockOnly: false };
      updateGeneratedSiteRoute(openSubScope, {
        ...createDefaultRoute(),
        page: 'sous-categorie',
        categoryId: target.getAttribute('data-category-id'),
        subcategoryId: target.getAttribute('data-subcategory-id'),
      });
      return;
    }

    const openProdScope = target.getAttribute('data-open-product');
    if (openProdScope) {
      updateGeneratedSiteRoute(openProdScope, {
        ...createDefaultRoute(),
        page: 'produit',
        productId: target.getAttribute('data-product-id'),
        selectedImageIdx: 0,
      });
      return;
    }

    const pdpImgScope = target.getAttribute('data-select-pdp-img');
    if (pdpImgScope) {
      const idx = parseInt(target.getAttribute('data-img-idx'), 10) || 0;
      const route = pdpImgScope === 'published' ? appState.publishedRoute : appState.previewRoute;
      route.selectedImageIdx = idx;
      refreshSiteScope(pdpImgScope);
      return;
    }

    const resetFilterScope = target.getAttribute('data-reset-store-filters');
    if (resetFilterScope) {
      appState.storeFilters = { search: '', sort: 'newest', inStockOnly: false };
      refreshSiteScope(resetFilterScope);
      return;
    }

    const addCartScope = target.getAttribute('data-add-to-cart');
    if (addCartScope) {
      const site = getActiveSite();
      if (!site) return;
      const prodId = target.getAttribute('data-product-id');
      const qtyInput = document.getElementById(`pdp-qty-${addCartScope}`);
      const qty = qtyInput ? parseInt(qtyInput.value, 10) || 1 : 1;
      const result = addToCart(site, prodId, qty);
      if (!result.ok) {
        showToast(result.error, 'error');
        return;
      }
      showToast(`Produit ajouté au panier (${result.count} article${result.count > 1 ? 's' : ''}).`, 'success');
      refreshSiteScope(addCartScope);
      return;
    }

    const cartQtyScope = target.getAttribute('data-cart-qty');
    if (cartQtyScope) {
      const site = getActiveSite();
      if (!site) return;
      updateCartQuantity(
        site,
        target.getAttribute('data-product-id'),
        parseInt(target.getAttribute('data-delta'), 10) || 0
      );
      refreshSiteScope(cartQtyScope);
      return;
    }

    const cartRemScope = target.getAttribute('data-cart-remove');
    if (cartRemScope) {
      const site = getActiveSite();
      if (!site) return;
      removeFromCart(site.id, target.getAttribute('data-product-id'));
      refreshSiteScope(cartRemScope);
      return;
    }
  }

  function updateGeneratedSiteRoute(scope, nextRoute) {
    if (scope === 'published') {
      appState.publishedRoute = nextRoute;
      refreshPublishedContainerOnly(getActiveSite());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      appState.previewRoute = nextRoute;
      // Re-render Step 6 so editor texts panel switches to the active page
      if (appState.view === 'wizard' && appState.wizardStep === 6 && appState.editorTab === 'textes') {
        render();
      } else {
        refreshLivePreviewOnly(getActiveSite(), true);
      }
    }
  }

  function refreshSiteScope(scope) {
    const site = getActiveSite();
    if (!site) return;
    if (scope === 'published') {
      refreshPublishedContainerOnly(site);
    } else {
      refreshLivePreviewOnly(site);
    }
  }

  async function handleGlobalSubmit(e) {
    const form = e.target;
    if (!form) return;

    // Landing Page: Contact Form
    if (form.id === 'home-contact-form') {
      e.preventDefault();
      const errEl = document.getElementById('home-contact-error');
      const showErr = (msg) => {
        if (errEl) {
          errEl.textContent = msg;
          errEl.hidden = false;
        }
      };
      const name = String(form.name.value || '').trim();
      const email = String(form.email.value || '').trim();
      const message = String(form.message.value || '').trim();
      if (!name) {
        showErr('Veuillez indiquer votre nom.');
        return;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showErr('Veuillez saisir une adresse e-mail valide.');
        return;
      }
      if (message.length < 5) {
        showErr('Veuillez écrire votre message.');
        return;
      }
      appState.homeContactSubmitted = true;
      showToast('Votre message a bien été envoyé.', 'success');
      render();
      return;
    }

    // Step 1: Account Sign Up / Log In
    if (form.id === 'auth-form') {
      e.preventDefault();
      await handleAuthSubmit(form);
      return;
    }

    // Step 3: Domain Check
    if (form.id === 'domain-check-form') {
      e.preventDefault();
      const site = getActiveSite();
      if (!site) return;
      const rawName = form.domainName.value;
      const tld = form.domainTld.value;
      await performDomainCheck(site, rawName, tld, false);
      return;
    }

    // Step 7: Category Save
    if (form.id === 'category-form') {
      e.preventDefault();
      handleCategoryFormSubmit(form);
      return;
    }

    // Step 7: Product Save
    if (form.id === 'product-form') {
      e.preventDefault();
      handleProductFormSubmit(form);
      return;
    }

    // Generated Site: Contact Form
    if (form.hasAttribute('data-gen-contact-form')) {
      e.preventDefault();
      form.reset();
      showToast('Message envoyé (simulation de formulaire de contact).', 'success');
      return;
    }

    // Generated Storefront: Order Checkout Form (no payment -> status: 'nouvelle')
    const checkoutScope = form.getAttribute('data-checkout-form');
    if (checkoutScope) {
      e.preventDefault();
      handleCheckoutSubmit(form, checkoutScope);
    }
  }

  async function handleAuthSubmit(form) {
    const errorEl = document.getElementById('auth-error');
    const showErr = (msg) => {
      if (errorEl) {
        errorEl.textContent = msg;
        errorEl.hidden = false;
      }
    };

    const email = String(form.email.value || '').trim().toLowerCase();
    const password = String(form.password.value || '');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showErr('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (password.length < 6) {
      showErr('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    const passwordHash = await hashPasswordSha256(password);
    const users = getUsers();

    if (appState.authMode === 'signup') {
      const name = String(form.name ? form.name.value : '').trim();
      if (!name) {
        showErr('Veuillez indiquer votre nom complet.');
        return;
      }
      if (users.some((u) => u.email === email)) {
        showErr('Un compte existe déjà avec cette adresse e-mail. Connectez-vous.');
        return;
      }
      const newUser = {
        id: generateId('usr'),
        name,
        email,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      users.push(newUser);
      if (!saveUsers(users)) return;
      saveSession({ userId: newUser.id });

      const firstSite = createEmptySite(newUser.id);
      upsertSite(firstSite);
      appState.activeSiteId = firstSite.id;
      appState.wizardStep = 2;
      showToast('Compte créé avec succès.', 'success');
      render();
    } else {
      const existing = users.find((u) => u.email === email);
      if (!existing || existing.passwordHash !== passwordHash) {
        showErr('Adresse e-mail ou mot de passe incorrect.');
        return;
      }
      saveSession({ userId: existing.id });
      const userSites = getUserSites(existing.id);
      appState.activeSiteId = userSites[0] ? userSites[0].id : null;
      showToast(`Ravi de vous revoir, ${existing.name}.`, 'success');
      render();
    }
  }

  async function performDomainCheck(site, rawName, tld, bypassCache) {
    const cleanName = sanitizeDomainLabel(rawName);
    if (!isValidDomainLabel(cleanName)) {
      appState.domainLastError =
        'Nom de domaine invalide : utilisez uniquement des lettres, chiffres et tirets (sans tiret au début ni à la fin).';
      render();
      return;
    }

    appState.domainLastError = '';
    const fullDomain = `${cleanName}${tld}`;
    site.domain = {
      ...(site.domain || {}),
      name: cleanName,
      tld,
      fullDomain,
    };
    upsertSite(site);

    appState.domainChecking = true;
    render();

    const result = await checkDomainAvailability(fullDomain, {
      bypassCache,
      simMode: appState.domainSimMode,
    });

    appState.domainChecking = false;
    if (result.rateLimited) {
      appState.domainLastError = result.message;
      render();
      return;
    }

    site.domain.status = result.status;
    site.domain.checkedAt = result.checkedAt;
    site.domain.message = result.message;
    site.domain.fromCache = Boolean(result.fromCache);
    upsertSite(site);
    render();
  }

  function handleCategoryFormSubmit(form) {
    const site = getActiveSite();
    if (!site) return;

    const name = String(form.name.value || '').trim();
    if (!name) {
      showToast('Le nom de la catégorie est obligatoire.', 'error');
      return;
    }

    const parentId = form.parentId.value || null;
    // Enforce max depth = 2 (parent must be a level-1 category)
    if (parentId) {
      const parentCat = (site.categories || []).find((c) => c.id === parentId);
      if (!parentCat || parentCat.parentId) {
        showToast('Une sous-catégorie ne peut être rattachée qu’à une catégorie de niveau 1.', 'error');
        return;
      }
    }

    const existing = appState.editingCategoryId
      ? (site.categories || []).find((c) => c.id === appState.editingCategoryId)
      : null;

    // Prevent turning a category that already has subcategories into a subcategory
    if (existing && parentId && getSubcategoriesOf(site, existing.id).length > 0) {
      showToast(
        'Cette catégorie contient déjà des sous-catégories et ne peut pas devenir une sous-catégorie.',
        'error'
      );
      return;
    }

    const imageDataUrl =
      appState.draftCategoryImage !== null
        ? appState.draftCategoryImage.dataUrl
        : existing
        ? existing.image
        : '';

    const record = {
      id: existing ? existing.id : generateId('cat'),
      name,
      description: String(form.description.value || '').trim(),
      image: imageDataUrl,
      imageAlt: String(form.imageAlt.value || '').trim() || name,
      order: parseInt(form.order.value, 10) || 0,
      visible: Boolean(form.visible.checked),
      parentId,
    };

    if (existing) {
      site.categories = site.categories.map((c) => (c.id === existing.id ? record : c));
    } else {
      site.categories = [...(site.categories || []), record];
    }

    appState.editingCategoryId = null;
    appState.draftCategoryImage = null;
    upsertSite(site);
    showToast(existing ? 'Catégorie mise à jour.' : 'Catégorie ajoutée.', 'success');
    render();
  }

  function handleProductFormSubmit(form) {
    const site = getActiveSite();
    if (!site) return;

    const name = String(form.name.value || '').trim();
    const categoryId = String(form.categoryId.value || '');
    const price = Math.round(parseFloat(form.price.value) * 100) / 100;
    const rawCompare = form.compareAtPrice.value;
    const compareAtPrice =
      rawCompare !== '' && Number.isFinite(parseFloat(rawCompare))
        ? Math.round(parseFloat(rawCompare) * 100) / 100
        : null;
    const stock = Math.max(0, parseInt(form.stock.value, 10) || 0);
    const status = form.status.value === 'brouillon' ? 'brouillon' : 'actif';

    if (!name || !categoryId || !Number.isFinite(price) || price < 0) {
      showToast('Veuillez renseigner le nom, la catégorie et un prix valide en euros.', 'error');
      return;
    }

    if (compareAtPrice !== null && compareAtPrice <= price) {
      showToast('Le prix barré doit être strictement supérieur au prix de vente.', 'error');
      return;
    }

    const existing = appState.editingProductId
      ? (site.products || []).find((p) => p.id === appState.editingProductId)
      : null;

    const record = {
      id: existing ? existing.id : generateId('prod'),
      name,
      categoryId,
      price,
      compareAtPrice,
      images: appState.draftProductImages.map((img) => ({ ...img })),
      description: String(form.description.value || '').trim(),
      stock,
      status,
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
    };

    if (existing) {
      site.products = site.products.map((p) => (p.id === existing.id ? record : p));
    } else {
      site.products = [...(site.products || []), record];
    }

    appState.editingProductId = null;
    appState.draftProductImages = [];
    upsertSite(site);
    showToast(existing ? 'Produit mis à jour.' : 'Produit ajouté au catalogue.', 'success');
    render();
  }

  function handleCheckoutSubmit(form, scope) {
    const site = getActiveSite();
    if (!site) return;

    const cart = getCart(site.id);
    if (!cart.length) {
      showToast('Votre panier est vide.', 'error');
      return;
    }

    const productsById = new Map((site.products || []).map((p) => [p.id, p]));
    const items = [];
    let total = 0;

    for (const entry of cart) {
      const prod = productsById.get(entry.productId);
      if (!prod || prod.status !== 'actif') continue;
      const qty = Math.min(entry.quantity, prod.stock);
      if (qty <= 0) {
        showToast(`Stock insuffisant pour « ${prod.name} ».`, 'error');
        return;
      }
      const lineTotal = Math.round(Number(prod.price) * qty * 100) / 100;
      total = Math.round((total + lineTotal) * 100) / 100;
      items.push({
        productId: prod.id,
        name: prod.name,
        unitPrice: Number(prod.price),
        quantity: qty,
        lineTotal,
      });
    }

    if (!items.length) {
      showToast('Aucun article disponible dans votre panier.', 'error');
      return;
    }

    // Decrement product stocks
    items.forEach((it) => {
      const prod = productsById.get(it.productId);
      if (prod) prod.stock = Math.max(0, prod.stock - it.quantity);
    });

    const order = {
      id: `CMD-${Date.now().toString().slice(-6)}`,
      siteId: site.id,
      createdAt: new Date().toISOString(),
      status: 'nouvelle',
      customer: {
        name: String(form.name.value || '').trim(),
        email: String(form.email.value || '').trim(),
        phone: String(form.phone.value || '').trim(),
        address: String(form.address.value || '').trim(),
        postalCode: String(form.postalCode.value || '').trim(),
        city: String(form.city.value || '').trim(),
        notes: String(form.notes.value || '').trim(),
      },
      items,
      total,
    };

    site.orders = [...(site.orders || []), order];
    upsertSite(site);
    saveCart(site.id, []);
    appState.lastOrderConfirmation = order;
    showToast(`Commande ${order.id} enregistrée (statut : nouvelle).`, 'success');
    refreshSiteScope(scope);
  }

  function handleGlobalInput(e) {
    const el = e.target;
    if (!el) return;

    // Step 4: Live character counter & draft saving
    if (el.id === 'business-desc-textarea') {
      const site = getActiveSite();
      if (site) {
        site.description = el.value;
        upsertSite(site);
      }
      const counter = document.getElementById('desc-char-count');
      if (counter) counter.textContent = `${el.value.length} / 1500 caractères`;
      return;
    }

    if (el.id === 'site-name-input') {
      const site = getActiveSite();
      if (site) {
        site.name = el.value.trim() || 'Nouveau site';
        upsertSite(site);
      }
      return;
    }

    if (el.id === 'logo-alt-input') {
      const site = getActiveSite();
      if (site) {
        site.logo = { ...(site.logo || {}), alt: el.value };
        upsertSite(site);
      }
      return;
    }

    // Step 6: Instant live text edits (never re-render editor DOM to preserve cursor)
    const editField = el.getAttribute('data-edit-field');
    if (editField) {
      const site = getActiveSite();
      if (!site || !site.plan) return;
      setNestedProperty(site.plan, editField, el.value);
      if (editField === 'businessName' && el.value.trim()) {
        site.name = el.value.trim();
      }
      upsertSite(site);
      refreshLivePreviewOnly(site);
      return;
    }

    const editService = el.getAttribute('data-edit-service');
    if (editService) {
      const site = getActiveSite();
      if (!site || !site.plan) return;
      const [idxStr, prop] = editService.split('.');
      const idx = parseInt(idxStr, 10);
      if (site.plan.pages.services.items[idx]) {
        site.plan.pages.services.items[idx][prop] = el.value;
        upsertSite(site);
        refreshLivePreviewOnly(site);
      }
      return;
    }

    // Step 6: Instant live color edits
    const colorKey = el.getAttribute('data-edit-color');
    if (colorKey) {
      const site = getActiveSite();
      if (!site || !site.plan) return;
      site.plan.palette[colorKey] = el.value;
      const hexInput = document.querySelector(`[data-edit-color-hex="${colorKey}"]`);
      if (hexInput) hexInput.value = el.value;
      upsertSite(site);
      refreshLivePreviewOnly(site);
      return;
    }

    const colorHexKey = el.getAttribute('data-edit-color-hex');
    if (colorHexKey) {
      const val = el.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(val)) {
        const site = getActiveSite();
        if (!site || !site.plan) return;
        site.plan.palette[colorHexKey] = val;
        const picker = document.querySelector(`[data-edit-color="${colorHexKey}"]`);
        if (picker) picker.value = val;
        upsertSite(site);
        refreshLivePreviewOnly(site);
      }
      return;
    }

    // Storefront live search filter
    if (el.getAttribute('data-store-filter') === 'search') {
      appState.storeFilters.search = el.value;
      const scope = el.getAttribute('data-scope');
      const pos = el.selectionStart;
      refreshSiteScope(scope);
      const restored = document.getElementById(`sf-search-${scope}`);
      if (restored) {
        restored.focus();
        if (pos !== null) restored.setSelectionRange(pos, pos);
      }
    }
  }

  async function handleGlobalChange(e) {
    const el = e.target;
    if (!el) return;

    // Step 3: Extension select (immediately shows/hides AFNIC .fr eligibility block)
    if (el.id === 'domain-tld-select') {
      const site = getActiveSite();
      if (!site) return;
      site.domain = {
        ...(site.domain || {}),
        tld: el.value,
        name: (document.getElementById('domain-name-input') || {}).value || site.domain.name || '',
      };
      upsertSite(site);
      render();
      return;
    }

    if (el.id === 'afnic-ack-checkbox') {
      const site = getActiveSite();
      if (!site) return;
      site.domain = { ...(site.domain || {}), afnicAcknowledged: Boolean(el.checked) };
      upsertSite(site);
      render();
      return;
    }

    if (el.id === 'domain-sim-select') {
      appState.domainSimMode = el.value;
      return;
    }

    if (el.id === 'ai-sim-select') {
      appState.aiSimMode = el.value;
      return;
    }

    // Step 4: Style select & Logo file upload
    if (el.id === 'site-style-select') {
      const site = getActiveSite();
      if (!site) return;
      site.style = el.value;
      upsertSite(site);
      return;
    }

    if (el.id === 'logo-file-input') {
      const site = getActiveSite();
      if (!site || !el.files || !el.files[0]) return;
      const errEl = document.getElementById('logo-error');
      try {
        const res = await readUploadedImageFile(el.files[0]);
        site.logo = {
          dataUrl: res.dataUrl,
          fileName: res.fileName,
          sizeBytes: res.sizeBytes,
          alt: (site.logo && site.logo.alt) || `Logo de ${site.name || 'l’entreprise'}`,
        };
        if (upsertSite(site)) {
          showToast('Logo téléversé avec succès.', 'success');
        }
        render();
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message;
          errEl.hidden = false;
        }
      }
      return;
    }

    // Step 6: Section image upload
    const sectionKey = el.getAttribute('data-upload-section-img');
    if (sectionKey && el.files && el.files[0]) {
      const site = getActiveSite();
      if (!site || !site.plan) return;
      try {
        const res = await readUploadedImageFile(el.files[0]);
        site.plan.pages[sectionKey].image = res.dataUrl;
        if (upsertSite(site)) {
          showToast('Image mise à jour dans l’aperçu.', 'success');
          render();
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    // Step 7: Category image upload
    if (el.id === 'cat-img-input' && el.files && el.files[0]) {
      try {
        const res = await readUploadedImageFile(el.files[0]);
        const altInput = document.getElementById('cat-img-alt');
        appState.draftCategoryImage = {
          dataUrl: res.dataUrl,
          alt: (altInput && altInput.value.trim()) || res.fileName,
        };
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    // Step 7: Product image upload
    if (el.id === 'prod-img-input' && el.files && el.files[0]) {
      try {
        const res = await readUploadedImageFile(el.files[0]);
        const altInput = document.getElementById('prod-img-alt');
        appState.draftProductImages.push({
          dataUrl: res.dataUrl,
          alt: (altInput && altInput.value.trim()) || res.fileName,
        });
        render();
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    // Storefront sort & stock filters
    const filterKey = el.getAttribute('data-store-filter');
    if (filterKey === 'sort' || filterKey === 'inStockOnly') {
      appState.storeFilters[filterKey] =
        filterKey === 'inStockOnly' ? Boolean(el.checked) : el.value;
      refreshSiteScope(el.getAttribute('data-scope'));
    }
  }

  /* --------------------------------------------------------------------------
     18. Application Bootstrap
     -------------------------------------------------------------------------- */

  function bindScrollProgressBar() {
    const bar = document.getElementById('scroll-progress-bar');
    if (!bar) return;
    let ticking = false;
    const update = () => {
      ticking = false;
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      bar.style.transform = `scaleX(${ratio})`;
    };
    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          ticking = true;
          window.requestAnimationFrame(update);
        }
      },
      { passive: true }
    );
    update();
  }

  function init() {
    const user = getCurrentUser();
    if (user) {
      const sites = getUserSites(user.id);
      if (sites.length > 0) {
        appState.activeSiteId = sites[0].id;
      }
    }
    bindGlobalEvents();
    bindScrollProgressBar();
    render();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
