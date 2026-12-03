import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlanSection, SitePalette, SitePlanV2, SiteTheme } from '@siteforge/shared';
import {
  ApiError,
  fetchSitePlan,
  updateSectionContent,
  updateSite,
  updateSitePalette,
  updateSiteTheme,
} from '../lib/api';
import {
  applySaved,
  diffPlans,
  hasChanges,
  localValidationError,
  sameStructure,
  type PlanChanges,
} from '../lib/planSync';

/** Decision `save-mode`: save after this long without a new edit. */
export const AUTOSAVE_DELAY_MS = 800;

/**
 * - `off`: nothing to save to (no API site, or its saved plan isn't this one): edits stay local.
 * - `loading`: reading the saved plan.
 * - `saving`: edits waiting for the delay, or being sent.
 * - `saved`: the API has every edit.
 * - `error`: the last save failed, or an edit is invalid; the local edit is kept.
 */
export type AutosaveStatus = 'off' | 'loading' | 'saving' | 'saved' | 'error';

export interface AutosaveState {
  status: AutosaveStatus;
  /** French detail for `off` and `error`. */
  message: string;
}

export const NOT_ON_SERVER_MESSAGE =
  'Ce plan n’est pas encore enregistré en ligne : relancez la génération (étape 5) pour activer l’enregistrement automatique.';

type SavedParts = {
  palette?: SitePalette;
  name?: string;
  tagline?: string;
  theme?: SiteTheme;
  sections: PlanSection[];
};

/** Sends `changes` in order; returns what the API accepted, and the error that stopped it. */
async function sendChanges(
  siteId: string,
  changes: PlanChanges,
  sector: SiteTheme | undefined,
): Promise<{ done: SavedParts; error: unknown }> {
  const done: SavedParts = { sections: [] };
  try {
    if (changes.palette) {
      await updateSitePalette(siteId, changes.palette);
      done.palette = changes.palette;
    }
    if (changes.header) {
      await updateSite(siteId, changes.header);
      Object.assign(done, changes.header);
    }
    if (changes.theme) {
      // The sector's own theme is saved as null, so it follows the sector if that changes.
      await updateSiteTheme(siteId, changes.theme === sector ? null : changes.theme);
      done.theme = changes.theme;
    }
    for (const section of changes.sections) {
      await updateSectionContent(siteId, section);
      // Keep what was sent, not the API's copy, so the next diff compares like with like.
      done.sections.push(section);
    }
    return { done, error: null };
  } catch (error) {
    return { done, error };
  }
}

/**
 * Autosaves the Step 6 edits of `plan` (step 08, T015/T016, decision `save-mode`). The preview
 * reads the local plan, so it updates at once; this only mirrors it to the API. On open it reads
 * the saved plan; then every edit restarts an 800 ms timer, after which the differences are sent
 * (palette, name/tagline, each changed section). A failed save keeps the local edit, shows a
 * French toast (once per run of failures) and is retried on the next edit. Pending edits are sent
 * right away when the editor closes.
 */
export function usePlanAutosave(
  siteId: string | undefined,
  plan: SitePlanV2 | null,
  onToast: (message: string, tone?: 'success' | 'error') => void,
): AutosaveState {
  const [state, setState] = useState<AutosaveState>({ status: 'loading', message: '' });

  const latestRef = useRef(plan);
  const toastRef = useRef(onToast);
  /** The server's copy of the plan, or null while saving is off. */
  const savedRef = useRef<SitePlanV2 | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const failingRef = useRef(false);

  // Declared first, so the effects below see the current plan.
  useEffect(() => {
    latestRef.current = plan;
    toastRef.current = onToast;
  });

  const flush = useCallback(async (): Promise<void> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!siteId) return;
    if (inFlightRef.current) {
      // A run is already going: its loop picks up the edits made meanwhile.
      return;
    }
    inFlightRef.current = true;
    try {
      for (;;) {
        const saved = savedRef.current;
        const local = latestRef.current;
        if (!saved || !local) return;

        const changes = diffPlans(saved, local);
        if (!hasChanges(changes)) {
          failingRef.current = false;
          setState({ status: 'saved', message: '' });
          return;
        }
        const invalid = localValidationError(changes);
        if (invalid) {
          setState({ status: 'error', message: invalid });
          return;
        }

        setState({ status: 'saving', message: '' });
        const { done, error } = await sendChanges(siteId, changes, local.sector);
        savedRef.current = applySaved(saved, done);
        if (error) {
          const message =
            error instanceof ApiError ? error.message : 'L’enregistrement a échoué. Réessayez.';
          setState({ status: 'error', message });
          if (!failingRef.current) {
            toastRef.current(`Modification non enregistrée : ${message}`, 'error');
          }
          failingRef.current = true;
          return;
        }
        failingRef.current = false;
        // Loop: edits typed during the requests are compared and sent right away.
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [siteId]);

  // Read the saved plan when the editor opens (or the site gets its API id).
  const hasPlan = Boolean(plan);
  useEffect(() => {
    let cancelled = false;
    savedRef.current = null;
    if (!siteId || !hasPlan) {
      return () => {
        cancelled = true;
      };
    }
    fetchSitePlan(siteId)
      .then((serverPlan) => {
        if (cancelled) return;
        const local = latestRef.current;
        if (!serverPlan || !local || !sameStructure(serverPlan, local)) {
          setState({ status: 'off', message: NOT_ON_SERVER_MESSAGE });
          return;
        }
        // The local copy wins: edits that failed to save earlier are sent now.
        savedRef.current = serverPlan;
        void flush();
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Can't tell what the server has: diff against the local copy, so new edits still save.
        savedRef.current = latestRef.current;
        setState({
          status: 'error',
          message:
            error instanceof ApiError ? error.message : 'Impossible de lire le plan enregistré.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [siteId, hasPlan, flush]);

  // Every edit restarts the timer.
  useEffect(() => {
    if (!savedRef.current || !plan) return;
    if (!hasChanges(diffPlans(savedRef.current, plan))) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    setState((s) => (s.status === 'saving' ? s : { status: 'saving', message: '' }));
  }, [plan, flush]);

  // Leaving Step 6: send what is still waiting instead of dropping it.
  useEffect(
    () => () => {
      if (timerRef.current) void flush();
    },
    [flush],
  );

  if (!siteId || !plan) return { status: 'off', message: NOT_ON_SERVER_MESSAGE };
  return state;
}
