import {
  DOMAIN_CACHE_TTL_MS,
  type DomainCheckResult,
  type DomainSimulation,
} from '@siteforge/shared';
import type { DomainSimMode, DomainStatus } from '../types/builder';
import { apiErrorMessage, checkDomain } from './api';

/**
 * Domain availability in the wizard (step 09). The server queries the extension's RDAP registry, caches the
 * result and limits the checks (`GET /api/domains/check`); this module only calls it and turns
 * its answer into the prototype's French status and message. Errors from RDAP are `inconnu`,
 * never `libre`: that rule lives on the server.
 */

/** How long the server reuses a result (decision `domain-cache-ttl`), for the UI labels. */
export const DOMAIN_CACHE_MINUTES = DOMAIN_CACHE_TTL_MS / 60_000;
/** The server's limit (`RATE_LIMIT_RULES.domain`), for the UI labels. */
export const DOMAIN_CHECKS_PER_MINUTE = 10;

/** French labels of the API statuses (decision `enum-values`). */
export const DOMAIN_STATUS_FR: Record<DomainCheckResult['status'], Exclude<DomainStatus, null>> = {
  available: 'libre',
  taken: 'pris',
  unknown: 'inconnu',
};

/** Dev-only simulation (decision `domain-sim`): the prototype's modes → the API's `simulate`. */
const SIMULATE: Record<DomainSimMode, DomainSimulation | undefined> = {
  live: undefined,
  'sim-404': 'available',
  'sim-200': 'taken',
  'sim-error': 'error',
};

/** A check result, ready for `DomainInfo`. */
export interface DomainCheckView {
  status: Exclude<DomainStatus, null>;
  checkedAt: number;
  message: string;
  fromCache: boolean;
}

export type DomainCheckOutcome =
  | { ok: true; result: DomainCheckView }
  /** No result: the API refused (400, 429) or couldn't be reached. `message` is in French. */
  | { ok: false; message: string };

const RETRY = 'Statut « inconnu » : cliquez sur « Réessayer ».';

/** The French explanation of a result, from its status, HTTP status and reason. */
export function domainCheckMessage(result: DomainCheckResult): string {
  const http = result.httpStatus;
  if (result.status === 'available') {
    return result.simulated
      ? 'Aucune entrée RDAP trouvée (simulation HTTP 404). Un code 404 ne garantit pas toujours que le domaine est libre ; disponibilité à confirmer.'
      : 'Aucune fiche trouvée sur RDAP (HTTP 404). Un code 404 ne signifie pas toujours que le nom est libre ; la disponibilité reste à confirmer avant achat.';
  }
  if (result.status === 'taken') {
    return result.simulated
      ? 'Ce nom de domaine est déjà enregistré (simulation HTTP 200).'
      : 'Ce nom de domaine est déjà pris selon le registre RDAP (HTTP 200).';
  }
  if (result.simulated) {
    return 'Réponse incertaine ou erreur réseau (simulation HTTP 503). Ce domaine ne peut pas être considéré comme libre. Cliquez sur « Réessayer ».';
  }
  switch (result.reason) {
    case 'timeout':
      return `Délai dépassé lors de la consultation RDAP. ${RETRY}`;
    case 'network':
      return `Erreur réseau lors de la consultation RDAP. ${RETRY}`;
    case 'no-registry':
      return 'Aucun registre RDAP n’est connu pour cette extension : sa disponibilité ne peut pas être vérifiée automatiquement. Le statut est « inconnu » et ne doit pas être considéré comme libre.';
    case 'invalid-response':
      return 'Réponse illisible du service RDAP. Le statut est « inconnu » et ne doit pas être considéré comme libre.';
    default:
      return http === 429
        ? `Le service RDAP limite temporairement les requêtes (HTTP 429). Patientez quelques secondes. ${RETRY}`
        : `Réponse incertaine du service RDAP (HTTP ${http ?? '—'}). Le statut est « inconnu » et ne doit pas être considéré comme libre.`;
  }
}

/**
 * Checks `fullDomain` through the API. `fresh` skips the server's cache (« Re-vérifier »);
 * `simMode` is sent only in dev, and the API ignores it in production anyway.
 */
export async function checkDomainAvailability(
  fullDomain: string,
  options: { fresh?: boolean; simMode?: DomainSimMode } = {},
): Promise<DomainCheckOutcome> {
  const simulate = import.meta.env.DEV ? SIMULATE[options.simMode ?? 'live'] : undefined;
  try {
    const result = await checkDomain(fullDomain, { fresh: options.fresh, simulate });
    return {
      ok: true,
      result: {
        status: DOMAIN_STATUS_FR[result.status],
        checkedAt: Date.parse(result.checkedAt),
        message: domainCheckMessage(result),
        fromCache: result.fromCache,
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: apiErrorMessage(error, 'La vérification a échoué. Veuillez réessayer.'),
    };
  }
}
