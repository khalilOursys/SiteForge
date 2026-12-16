import { CATALOGUE_LIMITS, CATALOGUE_MESSAGES, PRODUCT_IMAGE_MIME_TYPES } from '@siteforge/shared';
import type { CartItem, LogoInfo, SitePalette, StylePreset } from '../types/builder';

/**
 * The localStorage keys the React app still uses: shop visitors' carts (step 12, decision
 * `cart-storage`), the only site data kept in the browser, and the Step 6 preview's chosen tab
 * (step 48, decision `preview-device-memory`), a UI preference. Accounts, sessions, sites,
 * catalogues and orders are on the API. The frozen vanilla demo keeps its own `atelier_web_v1_*`
 * keys (users, session, sites, domain cache…).
 */
export const STORAGE_KEYS = {
  carts: 'atelier_web_v1_carts',
  previewDevice: 'atelier_web_v1_preview_device',
} as const;

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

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

export function loadCarts(): Record<string, CartItem[]> {
  return readStorage<Record<string, CartItem[]>>(STORAGE_KEYS.carts, {});
}

/** Shop visitors' carts, one per site id: the only site data the React app keeps in the browser. */
export function saveCarts(carts: Record<string, CartItem[]>) {
  return writeStorage(STORAGE_KEYS.carts, carts);
}

/** Saves `data` as a pretty-printed JSON file through a temporary download link. */
export function downloadJson(data: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  downloadBlob(blob, fileName);
}

/** Saves `blob` on this device under `fileName` (a zip, a JSON file…). */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** The image source of a logo: its API URL ('' if none). */
export function logoSrc(logo: LogoInfo | undefined): string {
  return logo?.url ?? '';
}

/**
 * Quick check before uploading (the API checks the real content again): the French message to show,
 * or null when the file can be sent.
 */
/**
 * `checkImageFile()` for product images (decision `product-image-limits`): PNG, JPG or WebP, no
 * SVG, 2 MB.
 */
export function checkProductImageFile(file: File): string | null {
  if (!(PRODUCT_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return CATALOGUE_MESSAGES.productImageType;
  }
  if (file.size > CATALOGUE_LIMITS.productImageMaxBytes) {
    return CATALOGUE_MESSAGES.productImageTooLarge;
  }
  return null;
}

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
