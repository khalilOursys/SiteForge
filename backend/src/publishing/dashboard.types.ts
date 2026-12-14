import type { SiteBillingSummary } from '@siteforge/shared';
import type { SiteResponse } from '../sites/sites.types';

/** A site on the client dashboard (step 22). */
export interface DashboardSite extends SiteResponse {
  /** Published, and the draft differs from what the public site shows (« Republier » needed). */
  unpublishedChanges: boolean;
  /** Subscription state, trial end and paid period (step 45, T091). */
  billing: SiteBillingSummary;
}

/** A deleted site that can still be restored (step 22, T047). */
export interface DeletedSite extends SiteResponse {
  deletedAt: Date;
  /** When the daily purge erases it for good (`deletedAt` + `RECOVERY_DAYS`). */
  purgeAt: Date;
}

/** `GET /api/dashboard`. */
export interface DashboardResponse {
  /** The client's sites, most recently updated first. */
  sites: DashboardSite[];
  /** Deleted sites still within the recovery window, most recently deleted first. */
  deletedSites: DeletedSite[];
}
