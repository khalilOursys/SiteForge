import { useEffect, useLayoutEffect, useMemo } from 'react';

// Marks the head elements this component added, to replace them when the page changes.
const PAGE_ATTR = 'data-sf-page';
// Tells the site's script that there is no SiteForge server behind this copy (the contact form
// opens the visitor's e-mail app instead of sending to an API).
const STATIC_MODE = '<meta name="sf-mode" content="static">';

/**
 * Shows a page rendered by the engine (a complete HTML document): its `<head>` (title,
 * description, styles) goes into the document's head, its `<body>` into the React root, then
 * the site's script (`engine/runtime/`) gives the page its behaviour (menu, slider, form…).
 */
export function SitePage({ html }: { html: string }) {
  const page = useMemo(() => new DOMParser().parseFromString(html, 'text/html'), [html]);

  useLayoutEffect(() => {
    const added: Element[] = [];
    const add = (node: Element) => {
      const copy = document.importNode(node, true);
      copy.setAttribute(PAGE_ATTR, '');
      document.head.append(copy);
      added.push(copy);
    };
    add(new DOMParser().parseFromString(STATIC_MODE, 'text/html').head.firstElementChild!);
    for (const node of Array.from(page.head.children)) {
      // index.html already has the charset and viewport; the title is set below.
      if (node.matches('meta[charset], meta[name="viewport"], title')) continue;
      add(node);
    }
    document.title = page.title;
    document.documentElement.lang = page.documentElement.lang || 'fr';
    for (const { name, value } of Array.from(page.body.attributes)) {
      document.body.setAttribute(name, value);
    }
    return () => {
      for (const node of added) node.remove();
    };
  }, [page]);

  useEffect(() => {
    // The script finds the page's `data-sf` blocks once they are in the document.
    void import('./engine/runtime/index').then(({ initSiteRuntime }) => {
      initSiteRuntime();
      // The browser looked for `#section` before the page was there.
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id) document.getElementById(id)?.scrollIntoView();
    });
  }, [page]);

  return <div className="sf-page-root" dangerouslySetInnerHTML={{ __html: page.body.innerHTML }} />;
}
