import type {
  CartItem,
  SitePalette,
  SiteProject,
  StylePreset,
  UserAccount,
  UserSession,
} from '../types/builder';

export const STORAGE_KEYS = {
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

/**
 * Hash password with SubtleCrypto SHA-256 (never stores plain text).
 */
export async function hashPasswordSha256(plainText: string): Promise<string> {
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

function fallbackSha256(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));
  const maxWord = Math.pow(2, 32);
  const words: number[] = [];
  const utf8 = unescape(encodeURIComponent(ascii));
  const asciiBitLength = utf8.length * 8;
  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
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
  for (let i = 0; i < padded.length; i++) {
    words[i >> 2] |= padded.charCodeAt(i) << (((3 - i) % 4) * 8);
  }
  const totalWords = ((padded.length + 8) >> 6) * 16 + 16;
  while (words.length < totalWords) words.push(0);
  words[totalWords - 2] = Math.floor(asciiBitLength / maxWord);
  words[totalWords - 1] = asciiBitLength | 0;

  for (let j = 0; j < words.length; j += 16) {
    const w = words.slice(j, j + 16);
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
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
  return hash.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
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

export function loadUsers(): UserAccount[] {
  return readStorage<UserAccount[]>(STORAGE_KEYS.users, []);
}

export function saveUsers(users: UserAccount[]) {
  return writeStorage(STORAGE_KEYS.users, users);
}

export function loadSession(): UserSession | null {
  return readStorage<UserSession | null>(STORAGE_KEYS.session, null);
}

export function saveSession(session: UserSession | null) {
  return writeStorage(STORAGE_KEYS.session, session);
}

export function loadAllSites(): SiteProject[] {
  return readStorage<SiteProject[]>(STORAGE_KEYS.sites, []);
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
  user: UserAccount,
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

export function readUploadedImageFile(
  file: File,
): Promise<{ dataUrl: string; fileName: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/svg+xml'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Format non pris en charge. Formats acceptés : PNG, JPG ou SVG.'));
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      reject(new Error('Le fichier dépasse la taille maximale autorisée de 2 Mo.'));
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
