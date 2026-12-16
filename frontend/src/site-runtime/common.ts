// Helpers of the generated sites' platform script (step 38, T072): the page's mode, motion
// preference, API error messages and the forms' status box. No dependency.

/** The Step 6 preview (`<meta name="sf-mode" content="preview">`): nothing is sent from it. */
export const isPreview = () =>
  document.querySelector('meta[name="sf-mode"]')?.getAttribute('content') === 'preview';

/**
 * A copy of the site exported from SiteForge (step 31, `<meta name="sf-mode" content="static">`):
 * there is no SiteForge server behind it, so nothing is posted to `/api`.
 */
export const isStaticSite = () =>
  document.querySelector('meta[name="sf-mode"]')?.getAttribute('content') === 'static';

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The message the builder's Step 6 listens to, to show another page of the site in its frame. */
export const PREVIEW_NAVIGATE = 'sf-preview-navigate';

/**
 * Preview mode: asks the builder to show `path` (a page of the site, `/produit/…`, `/#s-about`).
 * The payload is only a path of the site, so any listener may read it; the builder checks that
 * the message comes from its own frame.
 */
export function previewNavigate(path: string): void {
  window.parent.postMessage({ type: PREVIEW_NAVIGATE, path }, '*');
}

/** A path of the site itself (`/…`, never `//host`). */
export const isSitePath = (href: string) => href.startsWith('/') && !/^\/[/\\]/.test(href);

/** The French message of a failed API call (Nest sends a string, or a list for validation). */
export async function apiErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === 'string' && body.message) return body.message;
    if (Array.isArray(body.message) && typeof body.message[0] === 'string') return body.message[0];
  } catch {
    // Not JSON: the generic message.
  }
  return fallback;
}

export type StatusKind = 'success' | 'error' | 'info';

/**
 * Shows a form's result in its `role="status"` box: errors as an alert list, anything else as a
 * paragraph, optionally followed by a link (« Voir le panier »).
 */
export function showStatus(
  box: HTMLElement | null,
  kind: StatusKind,
  messages: string[],
  link?: { href: string; label: string },
): void {
  if (!box) return;
  box.replaceChildren();
  const alert = document.createElement(kind === 'error' ? 'ul' : 'p');
  alert.className = `sf-alert sf-alert--${kind}`;
  if (kind === 'error') {
    alert.setAttribute('role', 'alert');
    for (const message of messages) {
      const li = document.createElement('li');
      li.textContent = message;
      alert.append(li);
    }
  } else {
    alert.textContent = messages[0];
  }
  if (link) {
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.label;
    alert.append(' ', a);
  }
  box.append(alert);
}

/** Marks the fields named in `errors` invalid (`aria-invalid`) and clears the others. */
export function markInvalid(
  form: HTMLFormElement,
  fields: readonly string[],
  errors: readonly { field: string }[],
): void {
  for (const name of fields) {
    const el = form.elements.namedItem(name);
    if (!(el instanceof HTMLElement)) continue;
    if (errors.some((e) => e.field === name)) el.setAttribute('aria-invalid', 'true');
    else el.removeAttribute('aria-invalid');
  }
}

/** A field's trimmed-free value (`''` when absent). */
export function fieldValue(form: HTMLFormElement, name: string): string {
  const el = form.elements.namedItem(name);
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : '';
}
