import type { DomainSimMode } from '../types/builder';
import { readStorage, STORAGE_KEYS, writeStorage } from './storage';

const DOMAIN_CACHE_TTL_MS = 10 * 60 * 1000; // ~10 minutes
const DOMAIN_RATE_WINDOW_MS = 60 * 1000; // 1 minute
export const DOMAIN_RATE_MAX = 10; // ~10 checks per minute per client

export interface RdapResult {
  status: 'pris' | 'libre' | 'inconnu';
  httpStatus?: number;
  checkedAt: number;
  message: string;
  fromCache?: boolean;
  rateLimited?: boolean;
}

function getRecentTimestamps(): number[] {
  const now = Date.now();
  const list = readStorage<number[]>(STORAGE_KEYS.domainRateLimit, []);
  const recent = list.filter((ts) => now - ts < DOMAIN_RATE_WINDOW_MS);
  if (recent.length !== list.length) {
    writeStorage(STORAGE_KEYS.domainRateLimit, recent);
  }
  return recent;
}

export function getRemainingDomainChecks(): number {
  return Math.max(0, DOMAIN_RATE_MAX - getRecentTimestamps().length);
}

function recordCheckRate() {
  const recent = getRecentTimestamps();
  recent.push(Date.now());
  writeStorage(STORAGE_KEYS.domainRateLimit, recent);
}

function getCachedResult(fullDomain: string): RdapResult | null {
  const cache = readStorage<Record<string, RdapResult>>(STORAGE_KEYS.domainCache, {});
  const entry = cache[fullDomain];
  if (!entry) return null;
  if (Date.now() - entry.checkedAt > DOMAIN_CACHE_TTL_MS) {
    delete cache[fullDomain];
    writeStorage(STORAGE_KEYS.domainCache, cache);
    return null;
  }
  return entry;
}

function saveCachedResult(fullDomain: string, entry: RdapResult) {
  const cache = readStorage<Record<string, RdapResult>>(STORAGE_KEYS.domainCache, {});
  cache[fullDomain] = entry;
  writeStorage(STORAGE_KEYS.domainCache, cache);
}

export async function checkDomainAvailability(
  fullDomain: string,
  options?: { bypassCache?: boolean; simMode?: DomainSimMode },
): Promise<RdapResult> {
  const bypassCache = Boolean(options?.bypassCache);
  const simMode: DomainSimMode = options?.simMode || 'live';

  if (!bypassCache && simMode === 'live') {
    const cached = getCachedResult(fullDomain);
    if (cached && cached.status !== 'inconnu') {
      return { ...cached, fromCache: true };
    }
  }

  if (getRemainingDomainChecks() <= 0) {
    return {
      rateLimited: true,
      status: 'inconnu',
      checkedAt: Date.now(),
      message:
        'Limite de 10 vérifications par minute atteinte. Patientez quelques secondes avant de réessayer.',
    };
  }

  recordCheckRate();

  if (simMode !== 'live') {
    await new Promise((r) => setTimeout(r, 320));
    if (simMode === 'sim-200') {
      const res: RdapResult = {
        status: 'pris',
        httpStatus: 200,
        checkedAt: Date.now(),
        message: 'Ce nom de domaine est déjà enregistré (simulation HTTP 200).',
        fromCache: false,
      };
      saveCachedResult(fullDomain, res);
      return res;
    }
    if (simMode === 'sim-404') {
      const res: RdapResult = {
        status: 'libre',
        httpStatus: 404,
        checkedAt: Date.now(),
        message:
          'Aucune entrée RDAP trouvée (simulation HTTP 404). Un code 404 ne garantit pas toujours que le domaine est libre ; disponibilité à confirmer.',
        fromCache: false,
      };
      saveCachedResult(fullDomain, res);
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
      const res: RdapResult = {
        status: 'pris',
        httpStatus: 200,
        checkedAt: Date.now(),
        message: 'Ce nom de domaine est déjà pris selon le registre RDAP (HTTP 200).',
        fromCache: false,
      };
      saveCachedResult(fullDomain, res);
      return res;
    }

    if (response.status === 404) {
      const res: RdapResult = {
        status: 'libre',
        httpStatus: 404,
        checkedAt: Date.now(),
        message:
          'Aucune fiche trouvée sur RDAP (HTTP 404). Un code 404 ne signifie pas toujours que le nom est libre ; la disponibilité reste à confirmer avant achat.',
        fromCache: false,
      };
      saveCachedResult(fullDomain, res);
      return res;
    }

    return {
      status: 'inconnu',
      httpStatus: response.status,
      checkedAt: Date.now(),
      message: `Réponse incertaine du service RDAP (HTTP ${response.status}). Le statut est « inconnu » et ne doit pas être considéré comme libre.`,
      fromCache: false,
    };
  } catch (err) {
    window.clearTimeout(timeoutId);
    const isAbort = err instanceof Error && err.name === 'AbortError';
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
