import {
  ACCOUNT_DELETED_CODE,
  type CategoryCreateInput,
  type CategoryOrderInput,
  CategoryUpdateInput,
  type DomainCheckResult,
  type DomainCheckStatus,
  type DomainSimulation,
  type PlanSection,
  type SectionType,
  type ProductCreateInput,
  type ProductImageOrderInput,
  type ProductImageUpdateInput,
  type ProductUpdateInput,
  type ShopCatalogue,
  type ShopCategory,
  type ShopCustomerTemporaryPassword,
  type ShopProduct,
  type SitePalette,
  type SitePlanV2,
  type FaqItem,
  type ReassuranceItem,
  type SiteBrand,
  type SiteLegalInfo,
  type SiteTheme,
  type DesignRequest,
  type SiteDesignSource,
  type SiteDesignsResponse,
  type BillingCheckoutForm,
  type BillingCheckoutHosted,
  type BillingCheckoutResponse,
  type BillingCheckoutUi,
  type BillingCheckoutStatusResponse,
  type BillingInterval,
  type BillingRedirectResponse,
  type SiteBillingResponse,
  type SiteBillingSummary,
  type ShopOnboardingLink,
  type ShopPaymentSettings,
  type ShopPaymentSettingsInput,
} from '@siteforge/shared';
import type { PackType, StylePreset } from '../types/builder';

/**
 * Client for the SiteForge API (NestJS, under /api; Vite proxies it to :3001 in dev).
 * The session lives in an httpOnly cookie set by the API, so the browser never sees the token:
 * every call sends `credentials: 'include'`.
 */

/** The logged-in client as the API returns it (backend `src/auth/auth.types.ts`). */
export interface AuthClient {
  id: string;
  name: string;
  email: string;
  /** ISO date. */
  createdAt: string;
}

/** Same rule as the API's RegisterDto (decision `password-min-length`). */
export const PASSWORD_MIN_LENGTH = 8;

const NETWORK_ERROR_MESSAGE =
  'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.';
const GENERIC_ERROR_MESSAGE = 'Une erreur est survenue. Veuillez réessayer.';

/** A failed API call. `message` is the French message from the API, ready to show. */
export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when the server couldn't be reached. */
    readonly status: number,
    message: string,
    /** The parsed JSON body of the error, for routes that send more than a message. */
    readonly body: unknown = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The French message of a failed call (`ApiError`), else `fallback`. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Nest errors carry `message` as a string, or a string[] for validation errors (first one shown). */
function messageOf(body: unknown): string | null {
  const message = (body as { message?: unknown } | null)?.message;
  if (typeof message === 'string' && message) return message;
  if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  return null;
}

export async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      // FormData sets its own multipart Content-Type (with the boundary).
      headers:
        body === undefined || body instanceof FormData
          ? undefined
          : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    // A 5xx from the Vite proxy (backend down) has no JSON body.
    const fallback = res.status >= 500 ? NETWORK_ERROR_MESSAGE : GENERIC_ERROR_MESSAGE;
    throw new ApiError(res.status, messageOf(data) ?? fallback, data);
  }
  return data as T;
}

export interface ApiDownload {
  blob: Blob;
  /** From `Content-Disposition`, null when the answer names none. */
  fileName: string | null;
}

/**
 * A call that answers a file (the admin's site export, step 31): the body as a Blob and the name
 * from `Content-Disposition`. Errors are JSON like `apiRequest()`'s.
 */
export async function apiDownload(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<ApiDownload> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }
  if (!res.ok) {
    let data: unknown;
    try {
      data = JSON.parse(await res.text());
    } catch {
      data = null;
    }
    const fallback = res.status >= 500 ? NETWORK_ERROR_MESSAGE : GENERIC_ERROR_MESSAGE;
    throw new ApiError(res.status, messageOf(data) ?? fallback, data);
  }
  let blob: Blob;
  try {
    blob = await res.blob();
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? null;
  return { blob, fileName };
}

export function register(data: {
  name: string;
  email: string;
  password: string;
  /** The sign-up checkbox (step 18, T026): the API refuses the account without it. */
  acceptTerms: true;
  /** `TERMS_VERSION` from `@siteforge/shared`: the version of the texts this page showed. */
  termsVersion: string;
}): Promise<AuthClient> {
  return apiRequest<AuthClient>('POST', '/auth/register', data);
}

export function login(data: { email: string; password: string }): Promise<AuthClient> {
  return apiRequest<AuthClient>('POST', '/auth/login', data);
}

/**
 * When a login fails because the account was deleted (step 22: 403 `account-deleted`, only with
 * the right password), the date it will be erased for good (ISO); else null.
 */
export function deletedAccountPurgeAt(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  const body = error.body as { code?: unknown; purgeAt?: unknown } | null;
  return body?.code === ACCOUNT_DELETED_CODE && typeof body.purgeAt === 'string'
    ? body.purgeAt
    : null;
}

/** « Restaurer mon compte » (step 22): same credentials as a login; logs in on success. */
export function restoreAccount(data: { email: string; password: string }): Promise<AuthClient> {
  return apiRequest<AuthClient>('POST', '/auth/restore', data);
}

/**
 * « Supprimer mon compte » (step 22): 204 and logged out; sites offline at once, everything
 * restorable for `RECOVERY_DAYS`. 403 « Mot de passe incorrect. ».
 */
export async function deleteAccount(password: string): Promise<void> {
  await apiRequest<null>('DELETE', '/auth/account', { password });
}

export async function logout(): Promise<void> {
  await apiRequest<null>('POST', '/auth/logout');
}

/** The logged-in client, or null when there's no valid session (401). Other errors throw. */
export async function fetchCurrentClient(): Promise<AuthClient | null> {
  try {
    return await apiRequest<AuthClient>('GET', '/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/* Sites (step 05; since step 12 the API is the only copy: nothing about a site stays in the browser). */

/** Pack values on the API (decision `enum-values`); the prototype keeps its French values. */
export type ApiPack = 'showcase' | 'ecommerce';

export function toApiPack(pack: PackType): ApiPack {
  return pack === 'vitrine' ? 'showcase' : 'ecommerce';
}

/** A site as the API returns it (backend `src/sites/sites.types.ts`). */
export interface ApiSite {
  id: string;
  name: string;
  pack: ApiPack;
  status: 'draft' | 'published';
  style: StylePreset;
  palette: { primary: string; secondary: string; accent: string };
  activity: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  facebook: string | null;
  instagram: string | null;
  tiktok: string | null;
  linkedin: string | null;
  whatsapp: string | null;
  logoAlt: string | null;
  /** `/api/files/logos/…`, or null. */
  logoUrl: string | null;
  /** The chosen domain (`label.tld`), or null (step 09). */
  domain: string | null;
  /** The API's newest live check of `domain` when it was saved; null when never checked live. */
  domainStatus: DomainCheckStatus | null;
  domainCheckedAt: string | null;
  afnicAcknowledged: boolean;
  /** Successful generations of the plan. */
  generationCount: number;
  /** Start of the current online period (step 13), or null for a draft. */
  publishedAt: string | null;
  /** Latest publish or republish: the date of what the public site shows; null for a draft. */
  lastPublishedAt: string | null;
  /** Subdomain given at the first publication, kept while unpublished; null before. */
  subdomain: string | null;
  /** `http(s)://<subdomain>.<base>`, or null without a subdomain. */
  publicUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

/** PATCH body: a field left out is unchanged; an empty optional field is cleared by the API. */
export interface ApiSitePatch {
  name?: string;
  pack?: ApiPack;
  style?: StylePreset;
  activity?: string;
  description?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  postalCode?: string;
  facebook?: string;
  instagram?: string;
  tiktok?: string;
  linkedin?: string;
  whatsapp?: string;
  logoAlt?: string;
  /** The plan's tagline (step 08); an empty string clears it. */
  tagline?: string;
  /** The chosen domain (step 09); null clears it. The API sets its status from its own checks. */
  domain?: string | null;
  afnicAcknowledged?: boolean;
}

/** The client's sites, most recently updated first. */
export function listSites() {
  return apiRequest<ApiSite[]>('GET', '/sites');
}

/** A site on the client dashboard (step 22). */
export interface ApiDashboardSite extends ApiSite {
  /** Published, and the draft differs from what the public site shows (« Republier » needed). */
  unpublishedChanges: boolean;
  /** Subscription state and trial end (step 45, T091). */
  billing: SiteBillingSummary;
}

/** A deleted site still restorable (step 22). */
export interface ApiDeletedSite extends ApiSite {
  deletedAt: string;
  /** When the API's daily purge erases it for good. */
  purgeAt: string;
}

/**
 * The client dashboard (step 22): every site with its publication state, latest update first, and
 * the deleted sites still restorable, most recently deleted first.
 */
export function fetchDashboard() {
  return apiRequest<{ sites: ApiDashboardSite[]; deletedSites: ApiDeletedSite[] }>(
    'GET',
    '/dashboard',
  );
}

export function createSite(data: { name?: string; pack: ApiPack; style?: StylePreset }) {
  return apiRequest<ApiSite>('POST', '/sites', data);
}

/** 400 with French messages when the business info is incomplete; 404 if the site is gone. */
export function updateSite(id: string, patch: ApiSitePatch) {
  return apiRequest<ApiSite>('PATCH', `/sites/${encodeURIComponent(id)}`, patch);
}

/**
 * Publishes the site on its subdomain, or republishes it (step 13): the public site then shows the
 * draft as it is now. 400 when it has no plan yet.
 */
export function publishSite(id: string) {
  return apiRequest<ApiSite>('POST', `/sites/${encodeURIComponent(id)}/publish`);
}

/** Takes the site offline at once (back to draft); its subdomain stays reserved (step 13). */
export function unpublishSite(id: string) {
  return apiRequest<ApiSite>('POST', `/sites/${encodeURIComponent(id)}/unpublish`);
}

/**
 * Uploads the logo (multipart `file` + `alt`). The API checks the real type, sanitizes SVG and
 * refuses with a French message: 413 over 2 MB, 415 wrong type, 400 broken file.
 */
export function uploadLogo(siteId: string, file: File, alt: string) {
  const form = new FormData();
  form.append('alt', alt);
  form.append('file', file);
  return apiRequest<ApiSite>('POST', `/sites/${encodeURIComponent(siteId)}/logo`, form);
}

export function deleteLogo(siteId: string) {
  return apiRequest<ApiSite>('DELETE', `/sites/${encodeURIComponent(siteId)}/logo`);
}

/**
 * Deletes the site (step 22): offline at once, restorable for `RECOVERY_DAYS`, then erased with its
 * files by the API's daily purge.
 */
export async function deleteSite(siteId: string): Promise<void> {
  await apiRequest<null>('DELETE', `/sites/${encodeURIComponent(siteId)}`);
}

/** « Restaurer » a deleted site within the recovery window (step 22): back as a draft. */
export function restoreSite(siteId: string) {
  return apiRequest<ApiSite>('POST', `/sites/${encodeURIComponent(siteId)}/restore`);
}

/** Uploads an image for a section of the plan (hero, about) and returns its URL. */
export async function uploadSectionImage(siteId: string, file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const res = await apiRequest<{ url: string }>(
    'POST',
    `/sites/${encodeURIComponent(siteId)}/images`,
    form,
  );
  return res.url;
}

/** GDPR export (step 12): the account and every site, without the password hash or sessions. */
export function fetchAccountExport() {
  return apiRequest<unknown>('GET', '/me/export');
}

/* Pack 2 catalogue and orders (step 12). Prices are euros; the API stores cents. Validation
   errors carry the French messages of the shared schemas (`shared/src/catalogue.ts`). */

const sitePath = (siteId: string) => `/sites/${encodeURIComponent(siteId)}`;

/** Everything, hidden categories and drafts included (the owner's view). */
export function fetchCatalogue(siteId: string) {
  return apiRequest<ShopCatalogue>('GET', `${sitePath(siteId)}/catalogue`);
}

export function createCategory(siteId: string, input: CategoryCreateInput) {
  return apiRequest<ShopCategory>('POST', `${sitePath(siteId)}/categories`, input);
}

export function updateCategory(siteId: string, categoryId: string, input: CategoryUpdateInput) {
  return apiRequest<ShopCategory>(
    'PATCH',
    `${sitePath(siteId)}/categories/${encodeURIComponent(categoryId)}`,
    input,
  );
}

/**
 * `PUT …/categories/order` (step 23): the new order of one level (every level-1 category, or every
 * subcategory of `parentId`). Answers with all the site's categories, in order.
 */
export function reorderCategories(siteId: string, input: CategoryOrderInput) {
  return apiRequest<ShopCategory[]>('PUT', `${sitePath(siteId)}/categories/order`, input);
}

/** 409 while the category still has subcategories or products. */
export async function deleteCategory(siteId: string, categoryId: string): Promise<void> {
  await apiRequest<null>(
    'DELETE',
    `${sitePath(siteId)}/categories/${encodeURIComponent(categoryId)}`,
  );
}

export function uploadCategoryImage(siteId: string, categoryId: string, file: File, alt: string) {
  const form = new FormData();
  form.append('alt', alt);
  form.append('file', file);
  return apiRequest<ShopCategory>(
    'POST',
    `${sitePath(siteId)}/categories/${encodeURIComponent(categoryId)}/image`,
    form,
  );
}

export function deleteCategoryImage(siteId: string, categoryId: string) {
  return apiRequest<ShopCategory>(
    'DELETE',
    `${sitePath(siteId)}/categories/${encodeURIComponent(categoryId)}/image`,
  );
}

export function createProduct(siteId: string, input: ProductCreateInput) {
  return apiRequest<ShopProduct>('POST', `${sitePath(siteId)}/products`, input);
}

export function updateProduct(siteId: string, productId: string, input: ProductUpdateInput) {
  return apiRequest<ShopProduct>(
    'PATCH',
    `${sitePath(siteId)}/products/${encodeURIComponent(productId)}`,
    input,
  );
}

export async function deleteProduct(siteId: string, productId: string): Promise<void> {
  await apiRequest<null>('DELETE', `${sitePath(siteId)}/products/${encodeURIComponent(productId)}`);
}

/**
 * Appends an image to the product (PNG, JPG or WebP, ≤ 2 MB, alt required, at most 6: decision
 * `product-image-limits`); returns the product with its images.
 */
export function addProductImage(siteId: string, productId: string, file: File, alt: string) {
  const form = new FormData();
  form.append('alt', alt);
  form.append('file', file);
  return apiRequest<ShopProduct>(
    'POST',
    `${sitePath(siteId)}/products/${encodeURIComponent(productId)}/images`,
    form,
  );
}

/** Changes an image's alt text (step 23). */
export function updateProductImage(
  siteId: string,
  productId: string,
  imageId: string,
  input: ProductImageUpdateInput,
) {
  return apiRequest<ShopProduct>(
    'PATCH',
    `${sitePath(siteId)}/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
    input,
  );
}

/** Every image id of the product once, in the new order; the first is the main image (step 23). */
export function reorderProductImages(
  siteId: string,
  productId: string,
  input: ProductImageOrderInput,
) {
  return apiRequest<ShopProduct>(
    'PUT',
    `${sitePath(siteId)}/products/${encodeURIComponent(productId)}/images/order`,
    input,
  );
}

export function deleteProductImage(siteId: string, productId: string, imageId: string) {
  return apiRequest<ShopProduct>(
    'DELETE',
    `${sitePath(siteId)}/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
  );
}

/* The shop's customer accounts (step 38, T080): the « Gérer » space's customer page (step 49). */

/**
 * Sets a temporary password for a customer who forgot theirs (decision `customer-password-reset`):
 * returned once, the customer must change it at the next login and their sessions end.
 */
export async function setShopCustomerTemporaryPassword(
  siteId: string,
  customerId: string,
): Promise<string> {
  const res = await apiRequest<ShopCustomerTemporaryPassword>(
    'POST',
    `${sitePath(siteId)}/customers/${encodeURIComponent(customerId)}/temporary-password`,
  );
  return res.temporaryPassword;
}

/* Plan editing (step 08): the Step 6 editor autosaves through these. */

/** The saved plan, or null when the site was never generated on the API. */
export async function fetchSitePlan(siteId: string): Promise<SitePlanV2 | null> {
  const res = await apiRequest<{ plan: SitePlanV2 | null }>(
    'GET',
    `/sites/${encodeURIComponent(siteId)}/plan`,
  );
  return res.plan;
}

/** 400 « Couleur invalide… » unless all three colors are `#rrggbb`. */
export function updateSitePalette(siteId: string, palette: SitePalette) {
  return apiRequest<ApiSite>('PATCH', `/sites/${encodeURIComponent(siteId)}/palette`, palette);
}

/**
 * Saves a section's content and, since step 35, its layout (`variant`), and since step 51 a hero's
 * or services' section model (`model`, what a custom design draws it with). 400 when the content
 * doesn't match the section type's schema or the variant or model is unknown; 404 unknown section.
 */
export function updateSectionContent(siteId: string, section: PlanSection) {
  const model = 'model' in section ? section.model : undefined;
  return apiRequest<PlanSection>(
    'PATCH',
    `/sites/${encodeURIComponent(siteId)}/sections/${encodeURIComponent(section.id)}`,
    {
      content: section.content,
      ...(section.variant ? { variant: section.variant } : {}),
      ...(model ? { model } : {}),
    },
  );
}

/**
 * « Ajouter une section » in Step 6 (step 21, T043): a section of a type the site lacks, with its
 * French starting content, saved at the end before the footer. Answers the new section.
 */
export function addSiteSection(siteId: string, type: SectionType) {
  return apiRequest<PlanSection>('POST', `/sites/${encodeURIComponent(siteId)}/sections`, {
    type,
  });
}

/** Deletes a section in Step 6 (step 21, T043); never the footer nor the last other one. */
export async function deleteSiteSection(siteId: string, sectionId: string): Promise<void> {
  await apiRequest<null>(
    'DELETE',
    `/sites/${encodeURIComponent(siteId)}/sections/${encodeURIComponent(sectionId)}`,
  );
}

/** The site's sections in their new order (step 21, T043): every id once, the footer last. */
export function reorderSiteSections(siteId: string, order: string[]) {
  return apiRequest<{ order: string[] }>(
    'PUT',
    `/sites/${encodeURIComponent(siteId)}/sections/order`,
    { order },
  );
}

/**
 * The reassurance strip edited in Step 6 (step 38, T082): 3–4 items, or null for the sector's set.
 */
export function updateSiteReassurance(siteId: string, reassurance: ReassuranceItem[] | null) {
  return apiRequest<{ reassurance: ReassuranceItem[] | null }>(
    'PATCH',
    `/sites/${encodeURIComponent(siteId)}/reassurance`,
    { reassurance },
  );
}

/** The FAQ edited in Step 6 (step 38, T081): 1–12 questions, or null to remove the FAQ page. */
export function updateSiteFaq(siteId: string, faq: FaqItem[] | null) {
  return apiRequest<{ faq: FaqItem[] | null }>(
    'PATCH',
    `/sites/${encodeURIComponent(siteId)}/faq`,
    { faq },
  );
}

/**
 * The legal page's company details from Step 6's « Mentions légales » tab (step 38, T081), as
 * typed: the API trims and normalises them, and answers what it stored (null: none).
 */
export function updateSiteLegal(siteId: string, legal: SiteLegalInfo | null) {
  return apiRequest<{ legal: SiteLegalInfo | null }>(
    'PATCH',
    `/sites/${encodeURIComponent(siteId)}/legal`,
    { legal },
  );
}

/**
 * The partner brands of a shop's home page from Step 6 (step 38, decision `lina-home-blocks`):
 * 1–10 brands, or null for none.
 */
export function updateSiteBrands(siteId: string, brands: SiteBrand[] | null) {
  return apiRequest<{ brands: SiteBrand[] | null }>(
    'PATCH',
    `/sites/${encodeURIComponent(siteId)}/brands`,
    { brands },
  );
}

/** A FAQ draft written by the AI from the business info (step 38, T081); not saved. */
export function draftSiteFaq(siteId: string) {
  return apiRequest<{ faq: FaqItem[] }>('POST', `/sites/${encodeURIComponent(siteId)}/faq/draft`);
}

export function updateSiteTheme(siteId: string, theme: SiteTheme | null) {
  return apiRequest<{ theme: SiteTheme }>('PATCH', `/sites/${encodeURIComponent(siteId)}/theme`, {
    theme,
  });
}

/* Custom designs (step 37, T071): written by the AI on request, kept, and picked in Step 6. */

const designsPath = (siteId: string) => `/sites/${encodeURIComponent(siteId)}/designs`;

/** `GET /api/sites/:id/designs`: the site's designs, the one in use, the counts (polled). */
export function fetchSiteDesigns(siteId: string) {
  return apiRequest<SiteDesignsResponse>('GET', designsPath(siteId));
}

/**
 * Starts a design in the background (202, `generating: true`); poll `fetchSiteDesigns()`. Rejects
 * with an `ApiError`: 400 wish too long, 409 one already running or `confirm` needed, 429 ten today.
 */
export function requestSiteDesign(siteId: string, input: DesignRequest) {
  return apiRequest<SiteDesignsResponse>('POST', designsPath(siteId), input);
}

/** The design the draft uses, or null for the sector's standard template. */
export function activateSiteDesign(siteId: string, designId: string | null) {
  return apiRequest<SiteDesignsResponse>('POST', `${designsPath(siteId)}/active`, { designId });
}

/** A design's files never change (decision `design-storage`): fetched once per page load. */
const designSources = new Map<string, Promise<SiteDesignSource>>();

/** A design's `index.html` and `style.css`, for the Step 6 frame (owner only). */
export function fetchDesignSource(siteId: string, designId: string): Promise<SiteDesignSource> {
  const key = `${siteId}/${designId}`;
  let source = designSources.get(key);
  if (!source) {
    source = apiRequest<SiteDesignSource>(
      'GET',
      `${designsPath(siteId)}/${encodeURIComponent(designId)}/source`,
    );
    // A failed fetch is tried again next time.
    source.catch(() => designSources.delete(key));
    designSources.set(key, source);
  }
  return source;
}

/** Dev-only simulation of invalid AI output (decision `generation-sim`); production ignores it. */
export type GenerationSimulation = 'invalid-once' | 'invalid-always';

/** Answer of `POST /api/generate-site` (backend `GenerationResult`). */
export interface GenerationResult {
  /** The validated plan, as the API saved it. */
  plan: SitePlanV2;
  /** 1, or 2 when the first output was invalid and the automatic retry succeeded. */
  attempts: number;
  /** The site's successful generations, this one included. */
  generationCount: number;
}

/**
 * Generates the site plan on the server (the AI key never reaches the browser). The API
 * validates the output, retries once, and saves the plan. Rejects with an `ApiError`: 400
 * incomplete business info, 404 unknown site, 429 generation limit, 502 both attempts failed.
 */
export function generateSite(siteId: string, simulate?: GenerationSimulation) {
  return apiRequest<GenerationResult>('POST', '/generate-site', {
    siteId,
    ...(simulate ? { simulate } : {}),
  });
}

/* Domain check (step 09). The server queries RDAP, caches the result 10 minutes and limits
   checks to 10 per minute per client. */

/**
 * `GET /api/domains/check`. `fresh` skips the server cache; `simulate` is dev only (decision
 * `domain-sim`). Rejects with an `ApiError`: 400 invalid domain, 429 over the limit.
 */
export function checkDomain(
  domain: string,
  options: { fresh?: boolean; simulate?: DomainSimulation } = {},
) {
  const query = new URLSearchParams({ domain });
  if (options.fresh) query.set('fresh', 'true');
  if (options.simulate) query.set('simulate', options.simulate);
  return apiRequest<DomainCheckResult>('GET', `/domains/check?${query.toString()}`);
}

/** The site's subscription (step 45, T091–T092): state, trial end, the pack's prices. */
export function fetchSiteBilling(siteId: string) {
  return apiRequest<SiteBillingResponse>('GET', `/sites/${encodeURIComponent(siteId)}/billing`);
}

/**
 * « Payer » (step 50, T100): a new Checkout session for the site, which expires the earlier open
 * one (its pending extra designs move to the new one, never billed twice). `elements` (default)
 * answers what the payment modal needs (client secret, publishable key, Stripe's lines and total);
 * `hosted` answers Stripe's hosted page, the fallback when Stripe.js can't load.
 */
export function createBillingCheckout(
  siteId: string,
  interval: BillingInterval,
  ui: 'elements',
): Promise<BillingCheckoutForm>;
export function createBillingCheckout(
  siteId: string,
  interval: BillingInterval,
  ui: 'hosted',
): Promise<BillingCheckoutHosted>;
export async function createBillingCheckout(
  siteId: string,
  interval: BillingInterval,
  ui: BillingCheckoutUi,
): Promise<BillingCheckoutResponse> {
  const res = await apiRequest<BillingCheckoutResponse>(
    'POST',
    `/sites/${encodeURIComponent(siteId)}/billing/checkout`,
    { interval, ui },
  );
  if (res.ui !== ui) throw new Error('Unexpected checkout answer');
  return res;
}

/**
 * The site's last « Payer » session's status (step 50), read from Stripe by the server: Step 8
 * asks after a bank's 3-D Secure page.
 */
export function fetchBillingCheckoutState(siteId: string) {
  return apiRequest<BillingCheckoutStatusResponse>(
    'GET',
    `/sites/${encodeURIComponent(siteId)}/billing/checkout`,
  );
}

/** « Gérer mon abonnement »: the Stripe customer portal to open (`url`). */
export function openBillingPortal(siteId: string) {
  return apiRequest<BillingRedirectResponse>(
    'POST',
    `/sites/${encodeURIComponent(siteId)}/billing/portal`,
  );
}

// ---------------------------------------------------------------------------------------------
// The shop's own payments (step 28, T057)

/** The shop's payment settings and its Stripe account's state (`refresh`: read from Stripe). */
export function fetchShopPayments(siteId: string, refresh = false) {
  return apiRequest<ShopPaymentSettings>(
    'GET',
    `/sites/${encodeURIComponent(siteId)}/payments${refresh ? '?refresh=true' : ''}`,
  );
}

/** Saves part of the settings (VAT status, methods, in-person means). */
export function updateShopPayments(siteId: string, input: ShopPaymentSettingsInput) {
  return apiRequest<ShopPaymentSettings>(
    'PATCH',
    `/sites/${encodeURIComponent(siteId)}/payments`,
    input,
  );
}

/** Stripe's onboarding page for the shop's account (created the first time), to open at once. */
export function startShopOnboarding(siteId: string) {
  return apiRequest<ShopOnboardingLink>(
    'POST',
    `/sites/${encodeURIComponent(siteId)}/payments/onboarding`,
  );
}
