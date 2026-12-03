import type { SiteResponse } from '../sites/sites.types';

/** A site on the client dashboard (step 22). */
export interface DashboardSite extends SiteResponse {
  /** Published, and the draft differs from what the public site shows (« Republier » needed). */
  unpublishedChanges: boolean;
}

/** `GET /api/dashboard`. */
export interface DashboardResponse {
  /** The client's sites, most recently updated first. */
  sites: DashboardSite[];
}
