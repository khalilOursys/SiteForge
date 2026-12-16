import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';

/**
 * The admin panel's own tiny router (the builder has none): real URLs under /admin, so the
 * browser's back and forward buttons and « open in a new tab » work. Since step 49 the shop's
 * « Gérer » space (`/sites/<id>/gerer`) uses it too, through `useLocationUnder()` and
 * `hrefUnder()`.
 */

export const ADMIN_BASE = '/admin';

export interface AdminLocation {
  /** The path after /admin, e.g. `/clients/3f1c…` (`/` for the overview). */
  path: string;
  params: URLSearchParams;
}

function readUnder(base: string): AdminLocation {
  const rest = window.location.pathname.slice(base.length).replace(/\/+$/, '');
  return { path: rest || '/', params: new URLSearchParams(window.location.search) };
}

const listeners = new Set<() => void>();

/** Goes to an admin URL (`/admin/...`) without reloading the page. */
export function navigate(href: string, options: { replace?: boolean } = {}): void {
  if (options.replace) window.history.replaceState(null, '', href);
  else window.history.pushState(null, '', href);
  listeners.forEach((listener) => listener());
  if (!options.replace) window.scrollTo({ top: 0 });
}

export function useAdminLocation(): AdminLocation {
  return useLocationUnder(ADMIN_BASE);
}

/** The path after `base` and the query, kept up to date by `navigate()` and back / forward. */
export function useLocationUnder(base: string): AdminLocation {
  const [location, setLocation] = useState(() => readUnder(base));
  useEffect(() => {
    const update = () => setLocation(readUnder(base));
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, [base]);
  return location;
}

/** `/admin/clients?q=…` from a path and parameters (empty values left out). */
export function adminHref(
  path: string,
  params: Record<string, string | number | undefined> = {},
): string {
  return hrefUnder(ADMIN_BASE, path, params);
}

/** `<base><path>?…` (empty values, `all` and page 1 left out). */
export function hrefUnder(
  base: string,
  path: string,
  params: Record<string, string | number | undefined> = {},
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '' && value !== 'all' && value !== 1) {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return `${base}${path === '/' ? '' : path}${text ? `?${text}` : ''}`;
}

/** A real link that navigates in place on a plain click (new tab and the like still work). */
export function AdminLink({
  href,
  onClick,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const handle = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    navigate(href);
  };
  return <a href={href} onClick={handle} {...rest} />;
}
