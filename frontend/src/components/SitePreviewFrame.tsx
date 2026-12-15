import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

/** Wait after the last edit before the page is rewritten (each rewrite reloads the frame). */
const RENDER_DELAY_MS = 150;

/** The platform script's message asking for another page of the site (`site-runtime/common.ts`). */
const PREVIEW_NAVIGATE = 'sf-preview-navigate';

/**
 * Scrolls the frame to the anchor of `path` (`/#s-about`); false when it has none. An anchor that
 * is no element's id is a state the page's script reads from its hash (« Mon compte »'s tab,
 * `/compte#commandes`): it becomes the frame's hash, whose `hashchange` the script follows.
 */
function scrollToAnchor(frame: HTMLIFrameElement | null, path: string): boolean {
  const anchor = path.split('#')[1];
  const el = anchor ? frame?.contentDocument?.getElementById(anchor) : null;
  if (el) {
    // From a same-origin frame, scrollIntoView also scrolls the builder's page: put it back, or
    // focusing a field that shows its section (a hero slide, step 38) moves the page under the
    // pointer between the press and the release, and the click is lost.
    const { scrollX, scrollY } = window;
    el.scrollIntoView({ behavior: 'instant', block: 'start' });
    window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  }
  if (anchor && !el && frame?.contentWindow) {
    try {
      // Only the fragment of `about:srcdoc` changes: no navigation away from the page.
      frame.contentWindow.location.hash = anchor;
    } catch {
      // The tab stays the default one.
    }
  }
  return Boolean(el);
}

/**
 * Scrolls the slider track holding the anchor of `path` to it (a hero slide, `/#s-<id>-2`, step 38
 * decision `lina-hero-slides`): each edit reloads the frame, whose tracks start at their first
 * slide, so the slide being edited would otherwise slip out of view.
 */
function revealInTrack(frame: HTMLIFrameElement | null, path: string): void {
  const anchor = path.split('#')[1];
  const el = anchor ? frame?.contentDocument?.getElementById(anchor) : null;
  const track = el?.closest<HTMLElement>('[data-sf-track]');
  if (!el || !track) return;
  const left = el.getBoundingClientRect().left - track.getBoundingClientRect().left;
  track.scrollTo({ left: track.scrollLeft + left, behavior: 'instant' });
}

/**
 * The Step 6 preview of a generated site (step 38, T072): the page of `renderSitePage()` (the
 * same HTML as the published site, in preview mode) in an `<iframe srcdoc>`. The frame's width is
 * the page's viewport, so the 390 px « Mobile » frame gets the site's real mobile layout.
 *
 * Sandbox: `allow-scripts allow-same-origin allow-forms`. Same origin because the page links the
 * platform runtime as a module script and the fonts from the builder's origin, which an opaque
 * origin could only load with CORS headers; it is safe here because the only script in the page
 * is our runtime (template values are always escaped, templates carry no script, decision
 * `site-design-files`), and it lets the builder keep the scroll position across reloads. Forms,
 * so the contact form's submit event reaches the runtime, which in preview mode sends nothing and
 * says so. No `allow-popups` or `allow-top-navigation`: links never leave the frame (the runtime
 * also cancels them in preview mode).
 *
 * Pages: the runtime posts `{ type: 'sf-preview-navigate', path }` when a link leads to another
 * page of the site (`/boutique`, `/produit/…`, `/#s-about`); `onNavigate` sets the `path` the
 * builder renders, and the new page shows at once, at its top or at its anchor.
 *
 * Scale (step 48, T096): with `renderWidth` wider than the panel (« Grand écran », 1440 px), the
 * frame's viewport is `renderWidth` CSS pixels wide and as tall as the panel's height divided by
 * the scale, and `transform: scale()` shrinks it into the panel, so the site shows its real desktop
 * layout. The scale follows the panel's size (`ResizeObserver`). The wrapper clips instead of
 * hiding the overflow: `overflow: clip` is no scroll container, so `scrollIntoView` in the frame
 * can't scroll it sideways.
 */
export function SitePreviewFrame({
  html,
  title,
  path = '/',
  onNavigate,
  renderWidth,
}: {
  html: string;
  title: string;
  /** The page shown (`/`, `/produit/…`, `/#s-about`), for its anchor and to reset the scroll. */
  path?: string;
  onNavigate?: (path: string) => void;
  /** The page's viewport width in CSS pixels, scaled down to the panel when wider (step 48). */
  renderWidth?: number;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  /** The panel's size, measured only while a `renderWidth` is set. */
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [shown, setShown] = useState({ html, path });
  // Another page shows at once: state adjusted while rendering (React's pattern for a prop change).
  if (path !== shown.path) setShown({ html, path });
  /** The scroll to restore after an edit's reload (0: the page's top or anchor). */
  const scrollRef = useRef(0);
  /** The page the frame's document was loaded for, and the one last shown. */
  const loadedPathRef = useRef(path);
  const shownRef = useRef(shown);

  // Only messages from this frame's own window, and only a path of the site.
  useEffect(() => {
    if (!onNavigate) return;
    const handle = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      const data = event.data as { type?: unknown; path?: unknown } | null;
      if (data?.type !== PREVIEW_NAVIGATE || typeof data.path !== 'string') return;
      if (/^\/(?![/\\])/.test(data.path)) onNavigate(data.path);
    };
    window.addEventListener('message', handle);
    return () => window.removeEventListener('message', handle);
  }, [onNavigate]);

  // Typing rewrites the plan on every key: render the page once the edits pause.
  useEffect(() => {
    if (html === shown.html) return;
    const timer = window.setTimeout(() => {
      scrollRef.current = frameRef.current?.contentWindow?.scrollY ?? 0;
      setShown((current) => ({ ...current, html }));
    }, RENDER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [html, shown.html]);

  // A new path on the same document (no reload): go to its anchor, or its top.
  useEffect(() => {
    const previous = shownRef.current;
    shownRef.current = shown;
    if (previous.html !== shown.html || previous.path === shown.path) return;
    loadedPathRef.current = shown.path;
    if (!scrollToAnchor(frameRef.current, shown.path)) {
      frameRef.current?.contentWindow?.scrollTo({ top: 0, behavior: 'instant' });
    }
    revealInTrack(frameRef.current, shown.path);
  }, [shown]);

  // Measured before the first paint, then on every resize of the panel (window, sidebar, tab).
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!renderWidth || !el) return;
    // The layout size, not `getBoundingClientRect()`: Step 6's block scales in on arrival, and a
    // transform is no resize, so a size read mid-animation would stick.
    const measure = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      setBox((current) =>
        current && current.width === width && current.height === height
          ? current
          : { width, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [renderWidth]);

  const scale =
    renderWidth && box && box.width > 0 && renderWidth > box.width ? box.width / renderWidth : null;
  const frameStyle: CSSProperties | undefined =
    scale && renderWidth && box
      ? {
          width: `${renderWidth}px`,
          height: `${box.height / scale}px`,
          transform: `scale(${scale})`,
          transformOrigin: '0 0',
        }
      : undefined;

  /** A reload: a new page opens at its anchor (or top), an edited one where the visitor was. */
  const handleLoad = () => {
    const frame = frameRef.current;
    if (loadedPathRef.current !== shown.path) {
      loadedPathRef.current = shown.path;
      scrollRef.current = 0;
      scrollToAnchor(frame, shown.path);
      revealInTrack(frame, shown.path);
      return;
    }
    if (scrollRef.current > 0) {
      frame?.contentWindow?.scrollTo({ top: scrollRef.current, behavior: 'instant' });
    }
    revealInTrack(frame, shown.path);
  };

  return (
    <div
      ref={boxRef}
      data-preview-scale={scale ? scale.toFixed(4) : '1'}
      className="relative h-[min(78vh,900px)] min-h-[560px] w-full overflow-clip bg-white"
    >
      <iframe
        ref={frameRef}
        title={title}
        srcDoc={shown.html}
        sandbox="allow-scripts allow-same-origin allow-forms"
        onLoad={handleLoad}
        style={frameStyle}
        className={`absolute top-0 left-0 block border-0 bg-white ${frameStyle ? '' : 'h-full w-full'}`}
      />
    </div>
  );
}
