import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PlanSection,
  FaqItem,
  ReassuranceItem,
  SiteBrand,
  SiteLegalInfo,
  SitePalette,
  SitePlanV2,
  SiteTheme,
} from '@siteforge/shared';
import {
  ApiError,
  fetchSitePlan,
  updateSectionContent,
  updateSiteBrands,
  updateSite,
  updateSitePalette,
  updateSiteFaq,
  updateSiteLegal,
  updateSiteReassurance,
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

/** What `usePlanAutosave` returns: the state, and a way to count an image upload as saving. */
export interface PlanAutosave extends AutosaveState {
  /**
   * Shows « Enregistrement… » until `upload` ends and, when it succeeds, until the plan edit made
   * right after it (the image URL in a section) is saved, sent at once without the delay (T069).
   */
  trackUpload: <T>(upload: Promise<T>) => Promise<T>;
  /**
   * Adds, deletes or reorders sections (step 21, T043), which change the plan's structure and so
   * can't go through the diff: waits for the save under way, holds the autosave while `request`
   * runs, then applies `apply` to the server's copy. The caller then applies the same change to
   * the local plan; the edits still waiting are sent after. Throws `request`'s error (nothing
   * applied), or an `Error` with `NOT_ON_SERVER_MESSAGE` while saving is off.
   */
  runStructural: <T>(
    request: () => Promise<T>,
    apply: (saved: SitePlanV2, result: T) => void,
  ) => Promise<T>;
}

export const NOT_ON_SERVER_MESSAGE =
  'Ce plan n’est pas encore enregistré en ligne : relancez la génération (étape 5) pour activer l’enregistrement automatique.';

type SavedParts = {
  palette?: SitePalette;
  name?: string;
  tagline?: string;
  theme?: SiteTheme;
  reassurance?: ReassuranceItem[] | null;
  faq?: FaqItem[] | null;
  legal?: SiteLegalInfo | null;
  brands?: SiteBrand[] | null;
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
    if (changes.reassurance !== undefined) {
      await updateSiteReassurance(siteId, changes.reassurance);
      done.reassurance = changes.reassurance;
    }
    if (changes.faq !== undefined) {
      await updateSiteFaq(siteId, changes.faq);
      done.faq = changes.faq;
    }
    if (changes.legal !== undefined) {
      // Kept as typed (not the API's normalised copy), so the next diff compares like with like.
      await updateSiteLegal(siteId, changes.legal);
      done.legal = changes.legal;
    }
    if (changes.brands !== undefined) {
      await updateSiteBrands(siteId, changes.brands);
      done.brands = changes.brands;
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
 * (palette, name/tagline, theme, reassurance strip, FAQ, legal details, each changed section). A failed save keeps the local edit, shows a
 * French toast (once per run of failures) and is retried on the next edit. Pending edits are sent
 * right away when the editor closes. Image uploads count as saving (`trackUpload`), and leaving
 * the page while something is still being saved asks the browser's confirmation (T069).
 */
export function usePlanAutosave(
  siteId: string | undefined,
  plan: SitePlanV2 | null,
  onToast: (message: string, tone?: 'success' | 'error') => void,
): PlanAutosave {
  const [state, setState] = useState<AutosaveState>({ status: 'loading', message: '' });

  const latestRef = useRef(plan);
  const toastRef = useRef(onToast);
  /** The server's copy of the plan, or null while saving is off. */
  const savedRef = useRef<SitePlanV2 | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  /** The save run under way (`flush`), to wait for before a structural change. */
  const runRef = useRef<Promise<void> | null>(null);
  /** A structural change is being sent: the autosave waits (`runStructural`). */
  const holdRef = useRef(false);
  const failingRef = useRef(false);
  /** Image uploads in progress (`trackUpload`). */
  const uploadsRef = useRef(0);
  /** The next plan edit is an uploaded image's URL: save it without the delay. */
  const saveNowRef = useRef(false);

  // Declared first, so the effects below see the current plan.
  useEffect(() => {
    latestRef.current = plan;
    toastRef.current = onToast;
  });

  const flush = useCallback((): Promise<void> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!siteId || holdRef.current) return Promise.resolve();
    const id = siteId;
    if (inFlightRef.current) {
      // A run is already going: its loop picks up the edits made meanwhile.
      return runRef.current ?? Promise.resolve();
    }
    inFlightRef.current = true;
    const run = saveLoop().finally(() => {
      inFlightRef.current = false;
      runRef.current = null;
    });
    runRef.current = run;
    return run;

    async function saveLoop(): Promise<void> {
      for (;;) {
        const saved = savedRef.current;
        const local = latestRef.current;
        if (!saved || !local) return;

        const changes = diffPlans(saved, local);
        if (!hasChanges(changes)) {
          failingRef.current = false;
          // An image still uploading isn't saved yet: its URL comes with the next edit.
          setState({ status: uploadsRef.current > 0 ? 'saving' : 'saved', message: '' });
          return;
        }
        const invalid = localValidationError(changes);
        if (invalid) {
          setState({ status: 'error', message: invalid });
          return;
        }

        setState({ status: 'saving', message: '' });
        const { done, error } = await sendChanges(id, changes, local.sector);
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
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!hasChanges(diffPlans(savedRef.current, plan))) {
      // Back to the saved values (say, after an invalid edit): nothing to send, so drop the
      // pending save and show the real state again (T068). A run in flight sets it itself.
      timerRef.current = null;
      if (!inFlightRef.current) {
        setState((s) =>
          s.status === 'error' || s.status === 'saving'
            ? { status: uploadsRef.current > 0 ? 'saving' : 'saved', message: '' }
            : s,
        );
      }
      return;
    }
    if (saveNowRef.current) {
      saveNowRef.current = false;
      timerRef.current = null;
      void flush();
      return;
    }
    timerRef.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS);
    setState((s) => (s.status === 'saving' ? s : { status: 'saving', message: '' }));
  }, [plan, flush]);

  const trackUpload = useCallback(
    async <T>(upload: Promise<T>): Promise<T> => {
      // Saving off (no saved plan yet): nothing to show or to send.
      const tracked = savedRef.current !== null;
      if (tracked) {
        uploadsRef.current += 1;
        setState({ status: 'saving', message: '' });
      }
      let ok = false;
      try {
        const result = await upload;
        ok = true;
        // The caller puts the URL in the plan right after this resolves.
        if (tracked) saveNowRef.current = true;
        return result;
      } finally {
        if (tracked) {
          uploadsRef.current -= 1;
          // A failed upload changes nothing: show the real state again.
          if (!ok) void flush();
        }
      }
    },
    [flush],
  );

  const runStructural = useCallback(
    async <T>(
      request: () => Promise<T>,
      apply: (saved: SitePlanV2, result: T) => void,
    ): Promise<T> => {
      if (!savedRef.current) throw new Error(NOT_ON_SERVER_MESSAGE);
      holdRef.current = true;
      let result: T;
      try {
        if (runRef.current) await runRef.current;
        result = await request();
      } catch (error) {
        holdRef.current = false;
        // Nothing changed: the edits that waited go now.
        void flush();
        throw error;
      }
      if (savedRef.current) {
        const next = structuredClone(savedRef.current);
        apply(next, result);
        savedRef.current = next;
      }
      holdRef.current = false;
      // The edits that waited are sent once the caller's local change restarts the timer: before
      // it, the local plan still has the old structure.
      return result;
    },
    [flush],
  );

  // Leaving or reloading the page while a save is under way: send what waits, and ask first.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const busy =
        timerRef.current !== null ||
        inFlightRef.current ||
        holdRef.current ||
        uploadsRef.current > 0;
      if (!busy) return;
      if (timerRef.current) void flush();
      event.preventDefault();
      // Older browsers show the prompt only when returnValue is set.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [flush]);

  // Leaving Step 6: send what is still waiting instead of dropping it.
  useEffect(
    () => () => {
      if (timerRef.current) void flush();
    },
    [flush],
  );

  if (!siteId || !plan) {
    return { status: 'off', message: NOT_ON_SERVER_MESSAGE, trackUpload, runStructural };
  }
  return { ...state, trackUpload, runStructural };
}
