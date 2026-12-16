/**
 * Addresses of a shop's « Gérer » space (step 49, decision `manage-entry`): `/sites/<id>/gerer`
 * and its pages, a separate React tree like /admin (`main.tsx`) with the builder's login. Kept out
 * of the space's own chunk so the dashboard and Step 7 can link to it.
 */

export const MANAGE_PATH_PATTERN = /^\/sites\/([0-9a-f-]{36})\/gerer(\/|$)/i;

/** `/sites/<id>/gerer` plus a page such as `/commandes`. */
export function manageHref(siteId: string, page = ''): string {
  return `/sites/${encodeURIComponent(siteId)}/gerer${page}`;
}

/** The dashboard « Mes sites », where « Retour à mes sites » goes (read by `App`). */
export const SITES_DASHBOARD_HREF = '/#mes-sites';
