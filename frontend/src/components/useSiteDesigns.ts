import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DESIGN_MESSAGES,
  type SiteDesignFiles,
  type SiteDesignSource,
  type SiteDesignsResponse,
} from '@siteforge/shared';
import {
  activateSiteDesign,
  ApiError,
  apiErrorMessage,
  fetchDesignSource,
  fetchSiteDesigns,
  requestSiteDesign,
} from '../lib/api';

/** How often the tab asks whether a running generation is done (a design takes 1 to 6 minutes). */
const POLL_MS = 4000;

const LOAD_ERROR = 'Impossible de charger les designs de votre site. Veuillez réessayer.';

export interface SiteDesignsState {
  /** The list and counts; null until the first answer. */
  data: SiteDesignsResponse | null;
  /** The French message of a failed load, generation or choice, shown in the « Design » tab. */
  error: string | null;
  /** The design in use, optimistic while « Utiliser » is being saved; null: the standard template. */
  activeId: string | null;
  /** Its files, for the preview: null for the standard template, or while they load. */
  activeFiles: SiteDesignFiles | null;
  /** The files of every design loaded so far (the list's small previews). */
  sources: Record<string, SiteDesignSource>;
  /** A `POST` is on its way (the button waits). */
  requesting: boolean;
  /** Starts a design; resolves to `'confirm'` when the server asks for the confirmation first. */
  generate: (brief: string, confirm: boolean) => Promise<'started' | 'confirm' | 'error'>;
  /** Uses a design, or the standard template (null). */
  activate: (designId: string | null) => void;
}

/**
 * The site's custom designs for the Step 6 « Design » tab and the preview (step 37, T071): loads
 * the list, polls it while a design is being written (the `POST` answers 202 at once), loads each
 * design's files for the frame, and keeps the choice of « Utiliser » optimistic so the preview
 * changes at once. Lives in the Step 6 editor, so a generation keeps being followed in every tab.
 */
export function useSiteDesigns(
  siteId: string,
  onToast: (message: string, tone?: 'success' | 'error') => void,
): SiteDesignsState {
  const [data, setData] = useState<SiteDesignsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<{ id: string | null } | null>(null);
  const [sources, setSources] = useState<Record<string, SiteDesignSource>>({});
  const [requesting, setRequesting] = useState(false);
  // Another site: start again from nothing (state adjusted while rendering, React's pattern).
  const [stateSiteId, setStateSiteId] = useState(siteId);
  if (stateSiteId !== siteId) {
    setStateSiteId(siteId);
    setData(null);
    setChosen(null);
    setError(null);
  }
  /** The generation being followed (its id), to tell its outcome once `generating` goes false. */
  const followedRef = useRef<string | null>(null);
  const toastRef = useRef(onToast);
  useEffect(() => {
    toastRef.current = onToast;
  }, [onToast]);

  /** The site shown now: an answer about another one (sent before a switch) is dropped. */
  const siteRef = useRef(siteId);
  useEffect(() => {
    siteRef.current = siteId;
  }, [siteId]);

  /** A fresh answer about `forSite`: says how a followed generation ended. */
  const receiveFor = useCallback((forSite: string, next: SiteDesignsResponse) => {
    if (forSite !== siteRef.current) return;
    setData(next);
    const followed = followedRef.current;
    if (!followed || next.generating) return;
    followedRef.current = null;
    if (next.lastAttempt?.id === followed && next.lastAttempt.status === 'failed') {
      setError(next.lastAttempt.busy ? DESIGN_MESSAGES.busy : DESIGN_MESSAGES.failed);
    } else if (next.activeDesignId && next.lastAttempt?.status === 'ready') {
      setChosen(null);
      toastRef.current(DESIGN_MESSAGES.ready);
    }
  }, []);

  // First load, and again for another site.
  useEffect(() => {
    let cancelled = false;
    followedRef.current = null;
    fetchSiteDesigns(siteId).then(
      (next) => {
        if (cancelled) return;
        // A generation started before this page (another tab, a reload) is followed too.
        if (next.generating) followedRef.current = next.lastAttempt?.id ?? null;
        receiveFor(siteId, next);
      },
      (err: unknown) => {
        if (!cancelled) setError(apiErrorMessage(err, LOAD_ERROR));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [siteId, receiveFor]);

  // While a design is written: ask again every few seconds (a failed poll just waits for the next).
  const generating = data?.generating ?? false;
  useEffect(() => {
    if (!generating) return;
    const timer = window.setInterval(() => {
      fetchSiteDesigns(siteId).then(
        (next) => receiveFor(siteId, next),
        () => undefined,
      );
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [generating, siteId, receiveFor]);

  // Every design's files (they never change): the preview's and the list's small previews.
  const designIds = data?.designs.map((design) => design.id).join(',') ?? '';
  useEffect(() => {
    if (!designIds) return;
    let cancelled = false;
    for (const id of designIds.split(',')) {
      fetchDesignSource(siteId, id).then(
        (source) => {
          if (!cancelled) setSources((current) => ({ ...current, [id]: source }));
        },
        () => undefined,
      );
    }
    return () => {
      cancelled = true;
    };
  }, [designIds, siteId]);

  const activeId = chosen ? chosen.id : (data?.activeDesignId ?? null);
  const activeSource = activeId ? sources[activeId] : undefined;
  const activeFiles = activeSource ? { html: activeSource.html, css: activeSource.css } : null;

  const generate = useCallback(
    async (brief: string, confirm: boolean): Promise<'started' | 'confirm' | 'error'> => {
      setRequesting(true);
      setError(null);
      try {
        const next = await requestSiteDesign(siteId, { brief: brief.trim() || null, confirm });
        followedRef.current = next.lastAttempt?.id ?? null;
        receiveFor(siteId, next);
        return 'started';
      } catch (err) {
        if (err instanceof ApiError && err.message === DESIGN_MESSAGES.confirmRequired) {
          // The free designs ran out elsewhere (another tab): read the price for the modal.
          fetchSiteDesigns(siteId).then(
            (next) => receiveFor(siteId, next),
            () => undefined,
          );
          return 'confirm';
        }
        setError(apiErrorMessage(err, DESIGN_MESSAGES.failed));
        // The counts may have changed (another tab): show the server's.
        fetchSiteDesigns(siteId).then(
          (next) => receiveFor(siteId, next),
          () => undefined,
        );
        return 'error';
      } finally {
        setRequesting(false);
      }
    },
    [siteId, receiveFor],
  );

  const activate = useCallback(
    (designId: string | null) => {
      setChosen({ id: designId });
      setError(null);
      activateSiteDesign(siteId, designId).then(
        (next) => {
          setChosen(null);
          receiveFor(siteId, next);
        },
        (err: unknown) => {
          setChosen(null);
          toastRef.current(
            apiErrorMessage(err, 'Le design n’a pas pu être appliqué. Veuillez réessayer.'),
            'error',
          );
        },
      );
    },
    [siteId, receiveFor],
  );

  return { data, error, activeId, activeFiles, sources, requesting, generate, activate };
}
