import { isLegacyPlan, legacyPlanToV2, PLAN_VERSION } from '@siteforge/shared';
import type {
  BusinessInfo,
  CartItem,
  LogoInfo,
  SitePalette,
  SitePlan,
  SiteProject,
  StylePreset,
  UserAccount,
} from '../types/builder';

export const STORAGE_KEYS = {
  // `users` and `session` are read only by the frozen vanilla demo: the React app's accounts and
  // sessions are on the server since step 04.
  users: 'atelier_web_v1_users',
  session: 'atelier_web_v1_session',
  sites: 'atelier_web_v1_sites',
  domainCache: 'atelier_web_v1_domain_cache',
  domainRateLimit: 'atelier_web_v1_domain_rate_limit',
  carts: 'atelier_web_v1_carts',
} as const;

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const STORAGE_LIMIT_ESTIMATE = 5 * 1024 * 1024;
export const STORAGE_WARN_RATIO = 0.75;

export const DOMAIN_TLDS = ['.fr', '.com', '.eu', '.net', '.org', '.shop'] as const;

export const STYLE_PALETTES: Record<StylePreset, SitePalette> = {
  moderne: { primary: '#1d4ed8', secondary: '#0f172a', accent: '#0f766e' },
  editorial: { primary: '#1e293b', secondary: '#09090b', accent: '#9f1239' },
  chaleureux: { primary: '#9a3412', secondary: '#292524', accent: '#15803d' },
  minimaliste: { primary: '#0f172a', secondary: '#334155', accent: '#2563eb' },
};

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function sanitizeHexColor(hex: string | undefined, fallback: string): string {
  if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
    return hex.trim().toLowerCase();
  }
  return fallback;
}

export function formatEur(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '0,00 €';
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateTimeFr(isoOrMs: string | number | null | undefined): string {
  if (!isoOrMs) return '—';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d);
}

export function sanitizeDomainLabel(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

export function isValidDomainLabel(label: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): { ok: boolean; quotaExceeded: boolean } {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return { ok: true, quotaExceeded: false };
  } catch {
    return { ok: false, quotaExceeded: true };
  }
}

export function measureStorageUsage(): {
  bytes: number;
  label: string;
  pct: number;
  nearLimit: boolean;
} {
  let bytes = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      const v = window.localStorage.getItem(k);
      bytes += (k.length + (v ? v.length : 0)) * 2;
    }
  } catch {
    bytes = 0;
  }
  const ratio = bytes / STORAGE_LIMIT_ESTIMATE;
  const pct = Math.min(100, Math.round(ratio * 100));
  const label =
    bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(2)} Mo`
      : `${Math.round(bytes / 1024)} Ko`;
  return { bytes, label, pct, nearLimit: ratio >= STORAGE_WARN_RATIO };
}

export const EMPTY_BUSINESS_INFO: BusinessInfo = {
  activity: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  postalCode: '',
};

/** Sites saved before step 05 (or by the vanilla demo) have no `business` block: filled in empty. */
/**
 * Plan read from storage → v2 plan. A plan in the old fixed four-page shape is converted
 * (`legacyPlanToV2`); a v2 plan is kept as it is, even when an edit left it failing the strict
 * schema (e.g. a blank title), so a stored plan is never dropped for that; anything unreadable
 * becomes null (the site then shows « Aucun plan de site généré »).
 * The converted plan is written back with the site's next save. The frozen vanilla demo can't
 * read v2 plans (decision `vanilla-version`).
 */
export function upgradeStoredPlan(value: unknown): SitePlan | null {
  if (isLegacyPlan(value)) {
    try {
      return legacyPlanToV2(value);
    } catch {
      return null;
    }
  }
  if (
    value &&
    typeof value === 'object' &&
    (value as { version?: unknown }).version === PLAN_VERSION &&
    Array.isArray((value as { pages?: unknown }).pages) &&
    (value as { pages: unknown[] }).pages.length > 0
  ) {
    return value as SitePlan;
  }
  return null;
}

export function loadAllSites(): SiteProject[] {
  return readStorage<SiteProject[]>(STORAGE_KEYS.sites, []).map((site) => ({
    ...site,
    business: { ...EMPTY_BUSINESS_INFO, ...site.business },
    plan: upgradeStoredPlan(site.plan),
  }));
}

export function saveAllSites(sites: SiteProject[]) {
  return writeStorage(STORAGE_KEYS.sites, sites);
}

export function loadCarts(): Record<string, CartItem[]> {
  return readStorage<Record<string, CartItem[]>>(STORAGE_KEYS.carts, {});
}

export function saveCarts(carts: Record<string, CartItem[]>) {
  return writeStorage(STORAGE_KEYS.carts, carts);
}

export function createEmptySite(userId: string): SiteProject {
  const now = new Date().toISOString();
  return {
    id: generateId('site'),
    userId,
    name: 'Nouveau site',
    pack: 'vitrine',
    status: 'brouillon',
    domain: {
      name: '',
      tld: '.fr',
      fullDomain: '',
      status: null,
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
    business: { ...EMPTY_BUSINESS_INFO },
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

export function exportUserDataGdpr(
  user: Pick<UserAccount, 'id' | 'name' | 'email' | 'createdAt'>,
  userSites: SiteProject[],
  carts: Record<string, CartItem[]>,
) {
  const userCarts: Record<string, CartItem[]> = {};
  userSites.forEach((s) => {
    if (carts[s.id]) userCarts[s.id] = carts[s.id];
  });

  const payload = {
    exportFormat: 'Atelier Web — Export RGPD (v1)',
    exportedAt: new Date().toISOString(),
    noteSecurite: 'Les hachages de mots de passe et secrets sont exclus de cet export.',
    compte: {
      id: user.id,
      nom: user.name,
      email: user.email,
      creeLe: user.createdAt,
    },
    sites: userSites,
    paniersLocaux: userCarts,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `atelier-web-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** The image source of a logo: its API URL, or the data URL of an older local logo ('' if none). */
export function logoSrc(logo: LogoInfo | undefined): string {
  return logo?.url || logo?.dataUrl || '';
}

/**
 * Quick check before uploading (the API checks the real content again): the French message to show,
 * or null when the file can be sent.
 */
export function checkImageFile(file: File): string | null {
  const allowed = ['image/png', 'image/jpeg', 'image/svg+xml'];
  if (!allowed.includes(file.type)) {
    return 'Format non pris en charge. Formats acceptés : PNG, JPG ou SVG.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Le fichier dépasse la taille maximale autorisée de 2 Mo.';
  }
  return null;
}

/**
 * Page and product images, still kept as data URLs in the browser until step 12 (the logo goes to
 * the API since step 05).
 */
export function readUploadedImageFile(
  file: File,
): Promise<{ dataUrl: string; fileName: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const error = checkImageFile(file);
    if (error) {
      reject(new Error(error));
      return;
    }
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        dataUrl: String(reader.result || ''),
        fileName: file.name,
        sizeBytes: file.size,
      });
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.readAsDataURL(file);
  });
}
