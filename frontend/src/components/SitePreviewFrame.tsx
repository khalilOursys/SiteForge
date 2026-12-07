import { useEffect, useRef, useState } from 'react';

/** Wait after the last edit before the page is rewritten (each rewrite reloads the frame). */
const RENDER_DELAY_MS = 150;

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
 */
export function SitePreviewFrame({ html, title }: { html: string; title: string }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [shownHtml, setShownHtml] = useState(html);
  const scrollRef = useRef(0);

  // Typing rewrites the plan on every key: render the page once the edits pause.
  useEffect(() => {
    if (html === shownHtml) return;
    const timer = window.setTimeout(() => {
      scrollRef.current = frameRef.current?.contentWindow?.scrollY ?? 0;
      setShownHtml(html);
    }, RENDER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [html, shownHtml]);

  /** A rewrite reloads the page: put the visitor back where they were. */
  const handleLoad = () => {
    const win = frameRef.current?.contentWindow;
    if (win && scrollRef.current > 0) win.scrollTo({ top: scrollRef.current, behavior: 'instant' });
  };

  return (
    <iframe
      ref={frameRef}
      title={title}
      srcDoc={shownHtml}
      sandbox="allow-scripts allow-same-origin allow-forms"
      onLoad={handleLoad}
      className="block h-[min(78vh,900px)] min-h-[560px] w-full border-0 bg-white"
    />
  );
}
