import {
  CATALOGUE_LIMITS,
  CATALOGUE_MESSAGES,
  compareAtPriceError,
  formatEuroInput,
  parseEuroInput,
  PRODUCT_IMAGE_ACCEPT,
} from '@siteforge/shared';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { ShopCustomerSummary } from '@siteforge/shared';
import type { ShopCategory, ShopProduct, SiteProject } from '../types/builder';
import {
  addProductImage,
  apiErrorMessage,
  createCategory,
  createProduct,
  deleteCategory,
  deleteCategoryImage,
  deleteProduct,
  deleteProductImage,
  fetchCatalogue,
  fetchOrders,
  fetchShopCustomers,
  reorderCategories,
  reorderProductImages,
  updateCategory,
  updateProduct,
  updateProductImage,
  uploadCategoryImage,
} from '../lib/api';
import { checkImageFile, checkProductImageFile, formatDateTimeFr, formatEur } from '../lib/storage';
import {
  createSampleCatalogueData,
  getActiveProducts,
  getLevel1Categories,
  getSubcategoriesOf,
  getVisibleLevel1Categories,
  ORDER_STATUS_LABELS,
  PRODUCT_STATUS_LABELS,
} from '../lib/storefront';
import { MotionBlock } from './MotionBlock';
import { ShopCustomersPanel } from './ShopCustomersPanel';

interface Step7CatalogueProps {
  site: SiteProject;
  /** Applies a change to the latest in-memory copy of the site (after an API answer). */
  onPatchSite: (change: (site: SiteProject) => SiteProject) => void;
  /** Saves the site's pack on the API; the French error to show, or null. */
  onSavePack: (site: SiteProject) => Promise<string | null>;
  onGoToStep: (step: number) => void;
  onOpenStorePreview: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  onConfirmAction: (opts: {
    title: string;
    body: string;
    confirmLabel: string;
    onConfirm: () => void;
  }) => void;
}

/** An image in the product form: already on the API (`id`), or a file to upload on save. */
interface DraftImage {
  id?: string;
  url: string;
  alt: string;
  file?: File;
}

/** The line under a price field: how the amount will show, or why it can't be read. */
function priceHint(value: string, empty: string): { text: string; invalid: boolean } {
  if (!value.trim()) return { text: empty, invalid: false };
  const euros = parseEuroInput(value);
  return euros === null
    ? { text: 'Montant invalide : chiffres et au plus 2 décimales (ex. : 12,50).', invalid: true }
    : { text: `Affiché : ${formatEur(euros)}`, invalid: false };
}

/** Image buttons of the product form: 44 px squares (step 18's tap-target rule). */
const IMAGE_ICON_BUTTON =
  'flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40';

/**
 * Step 7 (Pack 2): categories, products and orders, all on the API since step 12. Every change is
 * sent first and the screen shows the API's answer; validation messages come from the shared
 * schemas (French).
 */
export function Step7Catalogue({
  site,
  onPatchSite,
  onSavePack,
  onGoToStep,
  onOpenStorePreview,
  onToast,
  onConfirmAction,
}: Step7CatalogueProps) {
  const [tab, setTab] = useState<'categories' | 'produits' | 'commandes' | 'clients'>('categories');
  const [busy, setBusy] = useState(false);

  // Category form state
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catParentId, setCatParentId] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catVisible, setCatVisible] = useState(true);
  /** Preview: the saved image's URL or a local object URL for `catImageFile`. */
  const [catImage, setCatImage] = useState('');
  const [catImageFile, setCatImageFile] = useState<File | null>(null);
  const [catImageAlt, setCatImageAlt] = useState('');

  // Product form state
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCatId, setProdCatId] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCompare, setProdCompare] = useState('');
  const [prodStock, setProdStock] = useState('10');
  const [prodStatus, setProdStatus] = useState<ShopProduct['status']>('active');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImages, setProdImages] = useState<DraftImage[]>([]);
  /** The product form's last error (local check or API, French), shown above its button. */
  const [prodError, setProdError] = useState<string | null>(null);

  // The orders tab shows the API's latest list (orders arrive from the storefront).
  const siteId = site.id;
  useEffect(() => {
    if (tab !== 'commandes') return;
    let cancelled = false;
    fetchOrders(siteId)
      .then((orders) => {
        if (!cancelled) onPatchSite((s) => ({ ...s, orders }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [tab, siteId, onPatchSite]);

  // The « Clients » tab (step 38, T080): the shop's customer accounts, fetched when it opens.
  const [customers, setCustomers] = useState<{
    siteId: string;
    list: ShopCustomerSummary[];
  } | null>(null);
  const [customersError, setCustomersError] = useState<{ siteId: string; message: string } | null>(
    null,
  );
  const [customersLoad, setCustomersLoad] = useState(0);
  useEffect(() => {
    if (tab !== 'clients') return;
    let cancelled = false;
    fetchShopCustomers(siteId)
      .then((list) => {
        if (cancelled) return;
        setCustomers({ siteId, list });
        setCustomersError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setCustomersError({
            siteId,
            message: apiErrorMessage(err, 'La liste des clients n’a pas pu être chargée.'),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, siteId, customersLoad]);
  const shopCustomers = customers?.siteId === siteId ? customers.list : null;

  if (site.pack !== 'ecommerce') {
    return (
      <div className="space-y-6">
        <MotionBlock variant="hero" className="space-y-2">
          <p className="font-mono text-xs text-slate-500">Étape 7 sur 8 · Catalogue e-commerce</p>
          <h1 className="text-3xl font-bold text-slate-950">Réservé au Pack 2 : Site e-commerce</h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Votre site utilise actuellement le Pack 1 (Site vitrine). Vous pouvez passer directement
            à la publication ou activer le Pack 2.
          </p>
        </MotionBlock>
        <MotionBlock className="flex flex-wrap gap-3 rounded-2xl border border-slate-900/10 bg-white p-6 shadow-sm">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              const next: SiteProject = { ...site, pack: 'ecommerce' };
              setBusy(true);
              const error = await onSavePack(next);
              setBusy(false);
              if (error) {
                onToast(error, 'error');
                return;
              }
              onPatchSite((s) => ({ ...s, pack: 'ecommerce' }));
              onToast('Pack 2 (Site e-commerce) activé.', 'success');
            }}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer disabled:cursor-wait disabled:opacity-60"
          >
            Passer au Pack 2 : Site e-commerce
          </button>
          <button
            type="button"
            onClick={() => onGoToStep(8)}
            className="min-h-11 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            Passer à la publication (Étape 8) →
          </button>
        </MotionBlock>
      </div>
    );
  }

  const level1 = getLevel1Categories(site);
  const visibleL1Ids = new Set(getVisibleLevel1Categories(site).map((c) => c.id));
  const activeProducts = getActiveProducts(site);
  const catsById = new Map(site.categories.map((c) => [c.id, c]));

  /**
   * Runs one API action with the form locked; errors become a toast, or go to `onError` (the
   * product form shows them inline). True when it succeeded.
   */
  const run = async (
    action: () => Promise<void>,
    fallback: string,
    onError?: (message: string) => void,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
      return true;
    } catch (error) {
      const message = apiErrorMessage(error, fallback);
      if (onError) onError(message);
      else onToast(message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const putCategory = (category: ShopCategory) =>
    onPatchSite((s) => ({
      ...s,
      categories: s.categories.some((c) => c.id === category.id)
        ? s.categories.map((c) => (c.id === category.id ? category : c))
        : [...s.categories, category],
    }));

  const putProduct = (product: ShopProduct) =>
    onPatchSite((s) => ({
      ...s,
      products: s.products.some((p) => p.id === product.id)
        ? s.products.map((p) => (p.id === product.id ? product : p))
        : [product, ...s.products],
    }));

  const reloadCatalogue = async () => {
    const catalogue = await fetchCatalogue(site.id);
    onPatchSite((s) => ({ ...s, categories: catalogue.categories, products: catalogue.products }));
  };

  const resetCatForm = () => {
    setEditingCatId(null);
    setCatName('');
    setCatParentId('');
    setCatDesc('');
    setCatVisible(true);
    setCatImage('');
    setCatImageFile(null);
    setCatImageAlt('');
  };

  const startEditCat = (c: ShopCategory) => {
    setEditingCatId(c.id);
    setCatName(c.name);
    setCatParentId(c.parentId || '');
    setCatDesc(c.description);
    setCatVisible(c.visible);
    setCatImage(c.imageUrl ?? '');
    setCatImageFile(null);
    setCatImageAlt(c.imageAlt);
  };

  const handleCatImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const error = checkImageFile(file);
    if (error) {
      onToast(error, 'error');
      return;
    }
    // Sent with « Enregistrer »; previewed until then.
    setCatImageFile(file);
    setCatImage(URL.createObjectURL(file));
    if (!catImageAlt) setCatImageAlt(file.name.replace(/\.[^.]+$/, ''));
  };

  const toggleCategoryVisible = (category: ShopCategory) =>
    run(async () => {
      putCategory(await updateCategory(site.id, category.id, { visible: !category.visible }));
    }, 'La catégorie n’a pas pu être modifiée.');

  /** Moves a category one place up (-1) or down (+1) among its siblings (step 23, T048). */
  const moveCategory = (category: ShopCategory, siblings: ShopCategory[], delta: -1 | 1) => {
    const from = siblings.findIndex((c) => c.id === category.id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= siblings.length) return;
    const ids = siblings.map((c) => c.id);
    [ids[from], ids[to]] = [ids[to], ids[from]];
    return run(async () => {
      const categories = await reorderCategories(site.id, { parentId: category.parentId, ids });
      onPatchSite((s) => ({ ...s, categories }));
    }, 'L’ordre des catégories n’a pas pu être modifié.');
  };

  /** « Monter » / « Descendre » for one category row. */
  const orderButtons = (category: ShopCategory, siblings: ShopCategory[]) => {
    const index = siblings.findIndex((c) => c.id === category.id);
    const button =
      'flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40';
    return (
      <>
        <button
          type="button"
          disabled={busy || index <= 0}
          onClick={() => void moveCategory(category, siblings, -1)}
          aria-label={`Monter « ${category.name} »`}
          title="Monter"
          className={button}
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={busy || index < 0 || index >= siblings.length - 1}
          onClick={() => void moveCategory(category, siblings, 1)}
          aria-label={`Descendre « ${category.name} »`}
          title="Descendre"
          className={button}
        >
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </button>
      </>
    );
  };

  const removeCategory = (category: ShopCategory) =>
    run(async () => {
      await deleteCategory(site.id, category.id);
      onPatchSite((s) => ({
        ...s,
        categories: s.categories.filter((c) => c.id !== category.id),
      }));
      onToast('Catégorie supprimée.', 'success');
    }, 'La catégorie n’a pas pu être supprimée.');

  const handleCategorySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = catName.trim();
    if (!trimmed) {
      onToast('Le nom de la catégorie est obligatoire.', 'error');
      return;
    }
    const parentId = catParentId || null;
    if (parentId) {
      const parentCat = site.categories.find((c) => c.id === parentId);
      if (!parentCat || parentCat.parentId) {
        onToast(
          'Une sous-catégorie ne peut être rattachée qu’à une catégorie de niveau 1.',
          'error',
        );
        return;
      }
    }
    if (editingCatId && parentId && getSubcategoriesOf(site, editingCatId).length > 0) {
      onToast(
        'Cette catégorie contient déjà des sous-catégories et ne peut pas devenir une sous-catégorie.',
        'error',
      );
      return;
    }

    const editing = editingCatId ? site.categories.find((c) => c.id === editingCatId) : null;
    // No position: a new category, or one moved to another parent, goes last (« Monter » /
    // « Descendre » reorder it).
    const input = {
      name: trimmed,
      description: catDesc.trim(),
      imageAlt: catImageAlt.trim() || trimmed,
      visible: catVisible,
      parentId,
    };
    const ok = await run(async () => {
      let category = editing
        ? await updateCategory(site.id, editing.id, input)
        : await createCategory(site.id, input);
      if (catImageFile) {
        category = await uploadCategoryImage(site.id, category.id, catImageFile, input.imageAlt);
      } else if (!catImage && category.imageUrl) {
        category = await deleteCategoryImage(site.id, category.id);
      }
      putCategory(category);
    }, 'La catégorie n’a pas pu être enregistrée.');
    if (!ok) return;
    onToast(editing ? 'Catégorie mise à jour.' : 'Catégorie ajoutée.', 'success');
    resetCatForm();
  };

  const resetProdForm = () => {
    setEditingProdId(null);
    setProdName('');
    setProdCatId('');
    setProdPrice('');
    setProdCompare('');
    setProdStock('10');
    setProdStatus('active');
    setProdDesc('');
    setProdImages([]);
    setProdError(null);
  };

  const startEditProd = (p: ShopProduct) => {
    setEditingProdId(p.id);
    setProdName(p.name);
    setProdCatId(p.categoryId);
    setProdPrice(formatEuroInput(p.price));
    setProdCompare(p.compareAtPrice !== null ? formatEuroInput(p.compareAtPrice) : '');
    setProdStock(String(p.stock));
    setProdStatus(p.status);
    setProdDesc(p.description);
    setProdImages(p.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt })));
    setProdError(null);
  };

  /**
   * Adds the picked files to the image manager (uploaded with « Enregistrer », previewed until
   * then), up to `productImagesMax`. Their alt text starts empty: the owner describes each one.
   */
  const handleProdImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    const room = CATALOGUE_LIMITS.productImagesMax - prodImages.length;
    const added: DraftImage[] = [];
    for (const file of files) {
      const error = checkProductImageFile(file);
      if (error) {
        onToast(`${file.name} : ${error}`, 'error');
        continue;
      }
      if (added.length >= room) {
        onToast(CATALOGUE_MESSAGES.tooManyImages, 'error');
        break;
      }
      added.push({ url: URL.createObjectURL(file), alt: '', file });
    }
    if (added.length === 0) return;
    const firstNew = prodImages.length;
    setProdImages((prev) => [...prev, ...added]);
    // Straight to the first new alt field, which is required.
    window.setTimeout(() => document.getElementById(`rp-img-alt-${firstNew}`)?.focus(), 0);
  };

  const setProdImageAlt = (index: number, alt: string) =>
    setProdImages((prev) => prev.map((img, i) => (i === index ? { ...img, alt } : img)));

  const moveProdImage = (index: number, delta: -1 | 1) =>
    setProdImages((prev) => {
      const to = index + delta;
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });

  const removeProdImage = (index: number) =>
    setProdImages((prev) => {
      const image = prev[index];
      if (image?.file) URL.revokeObjectURL(image.url);
      return prev.filter((_, i) => i !== index);
    });

  /**
   * Sends the image manager's changes once the product itself is saved: removed images, changed
   * alt texts, new files, then the order if it differs. `drafts` get their ids as uploads succeed,
   * so a retry after a failure doesn't upload the same file twice.
   */
  const syncProductImages = async (start: ShopProduct, drafts: DraftImage[]) => {
    let product = start;
    const kept = new Set(drafts.map((d) => d.id).filter(Boolean));
    for (const image of start.images) {
      if (!kept.has(image.id)) product = await deleteProductImage(site.id, product.id, image.id);
    }
    for (const draft of drafts) {
      const saved = draft.id ? product.images.find((i) => i.id === draft.id) : undefined;
      if (saved && saved.alt !== draft.alt.trim()) {
        product = await updateProductImage(site.id, product.id, saved.id, {
          alt: draft.alt.trim(),
        });
      }
    }
    for (const draft of drafts) {
      if (draft.id || !draft.file) continue;
      const before = new Set(product.images.map((i) => i.id));
      product = await addProductImage(site.id, product.id, draft.file, draft.alt.trim());
      draft.id = product.images.find((i) => !before.has(i.id))?.id;
    }
    const ids = drafts.map((d) => d.id).filter((id): id is string => Boolean(id));
    const savedOrder = product.images.map((i) => i.id);
    if (ids.length === savedOrder.length && ids.join() !== savedOrder.join()) {
      product = await reorderProductImages(site.id, product.id, { ids });
    }
    return product;
  };

  const removeProduct = (product: ShopProduct) =>
    run(async () => {
      await deleteProduct(site.id, product.id);
      onPatchSite((s) => ({ ...s, products: s.products.filter((p) => p.id !== product.id) }));
      onToast('Produit supprimé.', 'success');
    }, 'Le produit n’a pas pu être supprimé.');

  /** The first problem the API would refuse, in its French words, or null (the API checks again). */
  const productFormError = (): string | null => {
    if (!prodName.trim()) return CATALOGUE_MESSAGES.productNameRequired;
    if (!prodCatId) return CATALOGUE_MESSAGES.categoryRequired;
    const price = parseEuroInput(prodPrice);
    if (price === null) return CATALOGUE_MESSAGES.invalidPrice;
    const compareAtPrice = prodCompare.trim() ? parseEuroInput(prodCompare) : null;
    if (prodCompare.trim() && compareAtPrice === null) {
      return CATALOGUE_MESSAGES.invalidCompareAtPrice;
    }
    const compareError = compareAtPriceError(price, compareAtPrice);
    if (compareError) return compareError;
    if (!/^\d+$/.test(prodStock.trim()) || Number(prodStock) > CATALOGUE_LIMITS.stockMax) {
      return CATALOGUE_MESSAGES.invalidStock;
    }
    const missingAlt = prodImages.findIndex((img) => !img.alt.trim());
    if (missingAlt >= 0) return `Image ${missingAlt + 1} : ${CATALOGUE_MESSAGES.imageAltRequired}`;
    if (prodImages.some((img) => img.alt.trim().length > CATALOGUE_LIMITS.imageAltMax)) {
      return CATALOGUE_MESSAGES.imageAltTooLong;
    }
    return null;
  };

  const handleProductSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const localError = productFormError();
    setProdError(localError);
    if (localError) return;

    const compareAtPrice = prodCompare.trim() ? parseEuroInput(prodCompare) : null;
    const editing = editingProdId ? site.products.find((p) => p.id === editingProdId) : null;
    const input = {
      name: prodName.trim(),
      categoryId: prodCatId,
      price: parseEuroInput(prodPrice) ?? 0,
      compareAtPrice,
      description: prodDesc.trim(),
      stock: Number(prodStock),
      status: prodStatus,
    };
    const drafts = prodImages.map((image) => ({ ...image }));
    const ok = await run(
      async () => {
        try {
          let product = editing
            ? await updateProduct(site.id, editing.id, input)
            : await createProduct(site.id, input);
          // Created: a retry after an image error must update it, not create a second one.
          setEditingProdId(product.id);
          putProduct(product);
          product = await syncProductImages(product, drafts);
          putProduct(product);
        } finally {
          setProdImages(drafts);
        }
      },
      'Le produit n’a pas pu être enregistré.',
      setProdError,
    );
    if (!ok) return;
    onToast(editing ? 'Produit mis à jour.' : 'Produit ajouté au catalogue.', 'success');
    resetProdForm();
  };

  /** Creates the sample categories (parents first) and products through the API. */
  const addSamples = () =>
    run(async () => {
      const sample = createSampleCatalogueData();
      const ids = new Map<string, string>();
      try {
        for (const category of sample.categories) {
          const parentId = category.parent ? (ids.get(category.parent) ?? null) : null;
          const created = await createCategory(site.id, { ...category.input, parentId });
          ids.set(category.key, created.id);
        }
        for (const product of sample.products) {
          const categoryId = ids.get(product.category);
          if (categoryId) await createProduct(site.id, { ...product.input, categoryId });
        }
      } finally {
        // Whatever was created shows, even if a later request failed.
        await reloadCatalogue().catch(() => undefined);
      }
      onToast('Catégories et produits d’exemple ajoutés.', 'success');
    }, 'Les exemples n’ont pas pu être ajoutés.');

  return (
    <div className="space-y-6">
      <MotionBlock variant="hero" className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-xs text-slate-500">Étape 7 sur 8 · Catalogue Pack 2</p>
          <h1 className="text-3xl font-bold text-slate-950">
            Gérez vos catégories, produits et commandes
          </h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Maximum 2 niveaux (catégorie puis sous-catégorie optionnelle). Les catégories vides ou
            masquées n’apparaissent pas sur la boutique.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void addSamples()}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:cursor-wait disabled:opacity-60"
          >
            Ajouter des exemples (Vêtements & Accessoires)
          </button>
          <button
            type="button"
            onClick={onOpenStorePreview}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            Tester la boutique en aperçu
          </button>
        </div>
      </MotionBlock>

      <MotionBlock delay={0.04} className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex max-w-full flex-wrap rounded-lg border border-slate-200 bg-slate-100 p-1"
          role="tablist"
        >
          {(
            [
              { id: 'categories', label: `Catégories (${site.categories.length})` },
              { id: 'produits', label: `Produits (${site.products.length})` },
              { id: 'commandes', label: `Commandes (${site.orders.length})` },
              {
                id: 'clients',
                label: shopCustomers ? `Clients (${shopCustomers.length})` : 'Clients',
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-11 rounded-md px-4 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500">
          Paiement en ligne : <strong>Bientôt disponible</strong> · Variantes hors v1
        </span>
      </MotionBlock>

      {tab === 'categories' && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <MotionBlock
            variant="slide-left"
            delay={0.08}
            className="studio-surface rounded-2xl p-6 lg:col-span-5"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-950">
                {editingCatId ? 'Modifier la catégorie' : 'Nouvelle catégorie ou sous-catégorie'}
              </h2>
              {editingCatId && (
                <button
                  type="button"
                  onClick={resetCatForm}
                  className="text-xs font-semibold text-slate-600 underline cursor-pointer"
                >
                  Annuler
                </button>
              )}
            </div>

            <form onSubmit={handleCategorySubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="rcat-name" className="text-xs font-semibold">
                  Nom *
                </label>
                <input
                  id="rcat-name"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Ex. : Vêtements"
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="rcat-parent" className="text-xs font-semibold">
                  Niveau / Catégorie parente
                </label>
                <select
                  id="rcat-parent"
                  value={catParentId}
                  onChange={(e) => setCatParentId(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Aucune — Catégorie (niveau 1)</option>
                  {level1
                    .filter((c) => c.id !== editingCatId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        Sous-catégorie de : {c.name} (niveau 2)
                      </option>
                    ))}
                </select>
                <p className="text-xs text-slate-500">
                  2 niveaux maximum : une sous-catégorie ne peut pas avoir ses propres
                  sous-catégories.
                </p>
              </div>

              <div className="space-y-1">
                <label htmlFor="rcat-desc" className="text-xs font-semibold">
                  Description courte
                </label>
                <textarea
                  id="rcat-desc"
                  rows={3}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                />
              </div>

              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={catVisible}
                  onChange={(e) => setCatVisible(e.target.checked)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Visible sur la boutique</span>
              </label>
              {!editingCatId && (
                <p className="text-xs text-slate-500">
                  La nouvelle catégorie s’ajoute à la fin de son niveau ; utilisez les flèches de
                  l’arborescence pour la déplacer.
                </p>
              )}

              <div className="space-y-1.5">
                <label htmlFor="rcat-img" className="text-xs font-semibold">
                  Image (optionnelle, 2 Mo max)
                </label>
                <input
                  id="rcat-img"
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                  onChange={handleCatImageUpload}
                  className="min-h-11 w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
                {catImage && (
                  <div className="flex items-center gap-3">
                    <img
                      src={catImage}
                      alt={catImageAlt || 'Aperçu'}
                      className="h-11 w-11 rounded-md border object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setCatImage('');
                        setCatImageFile(null);
                      }}
                      className="text-xs text-red-700 underline cursor-pointer"
                    >
                      Retirer
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="rcat-alt" className="text-xs font-semibold">
                  Texte alternatif de l’image
                </label>
                <input
                  id="rcat-alt"
                  value={catImageAlt}
                  onChange={(e) => setCatImageAlt(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                aria-busy={busy}
                className="min-h-[44px] w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer disabled:cursor-wait disabled:opacity-70"
              >
                {editingCatId ? 'Enregistrer la catégorie' : 'Ajouter la catégorie'}
              </button>
            </form>
          </MotionBlock>

          <MotionBlock
            variant="slide-right"
            delay={0.14}
            className="studio-surface overflow-hidden rounded-2xl lg:col-span-7"
          >
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-bold text-slate-950">Arborescence du catalogue</h2>
            </div>

            {level1.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Aucune catégorie créée. Ajoutez une catégorie de niveau 1 ou utilisez le bouton
                d’exemples.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {level1.map((cat) => {
                  const subs = getSubcategoriesOf(site, cat.id);
                  const activeDirect = activeProducts.filter((p) => p.categoryId === cat.id).length;
                  const shown = visibleL1Ids.has(cat.id);
                  return (
                    <div key={cat.id}>
                      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 font-mono text-xs text-slate-500">
                            {cat.imageUrl ? (
                              <img
                                src={cat.imageUrl}
                                alt={cat.imageAlt || cat.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              'N1'
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-950">{cat.name}</div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                              <span>
                                {activeDirect} actif{activeDirect > 1 ? 's' : ''}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-semibold ${shown ? 'text-emerald-700' : 'text-amber-700'}`}
                              >
                                {!cat.visible
                                  ? 'Masquée'
                                  : shown
                                    ? 'Affichée sur la boutique'
                                    : 'Vide (non affichée)'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {orderButtons(cat, level1)}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleCategoryVisible(cat)}
                            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            {cat.visible ? 'Masquer' : 'Afficher'}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditCat(cat)}
                            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            Modifier
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onConfirmAction({
                                title: `Supprimer la catégorie « ${cat.name} » ?`,
                                body: 'Une catégorie qui contient encore des sous-catégories ou des produits ne peut pas être supprimée : déplacez-les ou supprimez-les d’abord.',
                                confirmLabel: 'Supprimer',
                                onConfirm: () => void removeCategory(cat),
                              })
                            }
                            className="min-h-11 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Supprimer
                          </button>
                        </div>
                      </div>

                      {subs.map((sub) => {
                        const subActive = activeProducts.filter(
                          (p) => p.categoryId === sub.id,
                        ).length;
                        const subShown = cat.visible && sub.visible && subActive > 0;
                        return (
                          <div
                            key={sub.id}
                            className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 py-3 pl-10 pr-5"
                          >
                            <div>
                              <div className="text-sm font-semibold text-slate-900">
                                ↳ {sub.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                                <span>Niveau 2</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {subActive} actif{subActive > 1 ? 's' : ''}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-semibold ${subShown ? 'text-emerald-700' : 'text-amber-700'}`}
                                >
                                  {!sub.visible
                                    ? 'Masquée'
                                    : subShown
                                      ? 'Affichée'
                                      : 'Non affichée'}
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {orderButtons(sub, subs)}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void toggleCategoryVisible(sub)}
                                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                              >
                                {sub.visible ? 'Masquer' : 'Afficher'}
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditCat(sub)}
                                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                              >
                                Modifier
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void removeCategory(sub)}
                                className="min-h-11 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                Supprimer
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </MotionBlock>
        </div>
      )}

      {tab === 'produits' && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <MotionBlock
            variant="slide-left"
            delay={0.08}
            className="studio-surface rounded-2xl p-6 lg:col-span-5"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-950">
                {editingProdId ? 'Modifier le produit' : 'Nouveau produit'}
              </h2>
              {editingProdId && (
                <button
                  type="button"
                  onClick={resetProdForm}
                  className="text-xs font-semibold text-slate-600 underline cursor-pointer"
                >
                  Annuler
                </button>
              )}
            </div>

            {site.categories.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Créez d’abord au moins une catégorie dans l’onglet « Catégories ».
              </div>
            ) : (
              <form onSubmit={handleProductSubmit} className="space-y-3.5">
                <div className="space-y-1">
                  <label htmlFor="rp-name" className="text-xs font-semibold">
                    Nom du produit *
                  </label>
                  <input
                    id="rp-name"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    placeholder="Ex. : T-shirt coton lourd"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="rp-cat" className="text-xs font-semibold">
                    Catégorie ou sous-catégorie (une seule) *
                  </label>
                  <select
                    id="rp-cat"
                    required
                    value={prodCatId}
                    onChange={(e) => setProdCatId(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Sélectionnez une catégorie…</option>
                    {level1.map((cat) => (
                      <optgroup key={cat.id} label={cat.name}>
                        <option value={cat.id}>{cat.name}</option>
                        {getSubcategoriesOf(site, cat.id).map((sub) => (
                          <option key={sub.id} value={sub.id}>
                            ↳ {cat.name} / {sub.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 items-start gap-3">
                  <div className="space-y-1">
                    <label htmlFor="rp-price" className="text-xs font-semibold">
                      Prix en EUR *
                    </label>
                    <div className="relative">
                      <input
                        id="rp-price"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        required
                        value={prodPrice}
                        onChange={(e) => setProdPrice(e.target.value)}
                        aria-describedby="rp-price-hint"
                        aria-invalid={priceHint(prodPrice, '').invalid || undefined}
                        className="min-h-11 w-full rounded-lg border border-slate-300 pl-3 pr-8 text-sm tabular-nums"
                        placeholder="49,90"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500"
                      >
                        €
                      </span>
                    </div>
                    <p
                      id="rp-price-hint"
                      className={`text-xs ${priceHint(prodPrice, '').invalid ? 'text-red-700' : 'text-slate-500'}`}
                    >
                      {priceHint(prodPrice, 'Ex. : 12,50').text}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="rp-compare" className="text-xs font-semibold">
                      Prix barré (optionnel)
                    </label>
                    <div className="relative">
                      <input
                        id="rp-compare"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={prodCompare}
                        onChange={(e) => setProdCompare(e.target.value)}
                        aria-describedby="rp-compare-hint"
                        aria-invalid={priceHint(prodCompare, '').invalid || undefined}
                        className="min-h-11 w-full rounded-lg border border-slate-300 pl-3 pr-8 text-sm tabular-nums"
                        placeholder="69,90"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500"
                      >
                        €
                      </span>
                    </div>
                    <p
                      id="rp-compare-hint"
                      className={`text-xs ${priceHint(prodCompare, '').invalid ? 'text-red-700' : 'text-slate-500'}`}
                    >
                      {priceHint(prodCompare, 'Plus élevé que le prix').text}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="rp-stock" className="text-xs font-semibold">
                      Stock *
                    </label>
                    <input
                      id="rp-stock"
                      type="number"
                      min={0}
                      step={1}
                      required
                      value={prodStock}
                      onChange={(e) => setProdStock(e.target.value)}
                      className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="rp-status" className="text-xs font-semibold">
                      Statut *
                    </label>
                    <select
                      id="rp-status"
                      value={prodStatus}
                      onChange={(e) => setProdStatus(e.target.value as ShopProduct['status'])}
                      className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="active">Actif (visible)</option>
                      <option value="draft">Brouillon (masqué)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="rp-desc" className="text-xs font-semibold">
                    Description
                  </label>
                  <textarea
                    id="rp-desc"
                    rows={3}
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                  />
                </div>

                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold">
                    Images ({prodImages.length} / {CATALOGUE_LIMITS.productImagesMax})
                  </legend>
                  <p className="text-xs text-slate-500">
                    PNG, JPG ou WebP, 2 Mo max par image. La première est l’image principale de la
                    boutique. Décrivez chaque image (texte alternatif obligatoire).
                  </p>
                  {prodImages.length > 0 && (
                    <ol className="space-y-2">
                      {prodImages.map((img, idx) => (
                        <li
                          key={img.id ?? img.url}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2"
                        >
                          <img
                            src={img.url}
                            alt=""
                            className="h-14 w-14 shrink-0 rounded-md border border-slate-200 object-cover"
                          />
                          <div className="min-w-0 flex-1 basis-40 space-y-1">
                            <label
                              htmlFor={`rp-img-alt-${idx}`}
                              className="block text-xs font-semibold"
                            >
                              Image {idx + 1}
                              {idx === 0 ? ' (principale)' : ''} : texte alternatif{'\u00a0'}*
                            </label>
                            <input
                              id={`rp-img-alt-${idx}`}
                              value={img.alt}
                              maxLength={CATALOGUE_LIMITS.imageAltMax}
                              onChange={(e) => setProdImageAlt(idx, e.target.value)}
                              placeholder="Ex. : Bougie dans un pot en verre ambré"
                              aria-invalid={!img.alt.trim() || undefined}
                              className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
                            />
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={busy || idx === 0}
                              onClick={() => moveProdImage(idx, -1)}
                              aria-label={`Monter l’image ${idx + 1}`}
                              title="Monter"
                              className={IMAGE_ICON_BUTTON}
                            >
                              <ArrowUp className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={busy || idx === prodImages.length - 1}
                              onClick={() => moveProdImage(idx, 1)}
                              aria-label={`Descendre l’image ${idx + 1}`}
                              title="Descendre"
                              className={IMAGE_ICON_BUTTON}
                            >
                              <ArrowDown className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => removeProdImage(idx)}
                              aria-label={`Retirer l’image ${idx + 1}`}
                              className="min-h-11 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              Retirer
                            </button>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                  {prodImages.length < CATALOGUE_LIMITS.productImagesMax ? (
                    <>
                      <label htmlFor="rp-img" className="block text-xs font-semibold">
                        Ajouter des images
                      </label>
                      <input
                        id="rp-img"
                        type="file"
                        multiple
                        accept={PRODUCT_IMAGE_ACCEPT}
                        onChange={handleProdImageUpload}
                        className="min-h-11 w-full rounded-lg border border-slate-300 p-2 text-xs"
                      />
                    </>
                  ) : (
                    <p className="text-xs text-slate-600">
                      Nombre maximal d’images atteint : retirez-en une pour en ajouter une autre.
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    Les images sont envoyées avec «{'\u00a0'}
                    {editingProdId ? 'Enregistrer' : 'Ajouter'} le produit{'\u00a0'}».
                  </p>
                </fieldset>

                {prodError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                  >
                    {prodError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  aria-busy={busy}
                  className="min-h-[44px] w-full rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer disabled:cursor-wait disabled:opacity-70"
                >
                  {editingProdId ? 'Enregistrer le produit' : 'Ajouter le produit'}
                </button>
              </form>
            )}
          </MotionBlock>

          <MotionBlock
            variant="slide-right"
            delay={0.14}
            className="studio-surface overflow-hidden rounded-2xl lg:col-span-7"
          >
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-bold text-slate-950">
                Produits ({site.products.length})
              </h2>
            </div>

            {site.products.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Aucun produit ajouté pour le moment.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Produit</th>
                      <th className="px-4 py-3 font-semibold">Catégorie</th>
                      <th className="px-4 py-3 text-right font-semibold">Prix</th>
                      <th className="px-4 py-3 text-right font-semibold">Stock</th>
                      <th className="px-4 py-3 font-semibold">Statut</th>
                      <th className="px-4 py-3">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {site.products.map((p) => {
                      const cat = catsById.get(p.categoryId);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-semibold text-slate-950">{p.name}</td>
                          <td className="px-4 py-3 text-slate-600">{cat ? cat.name : '—'}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <div>{formatEur(p.price)}</div>
                            {p.compareAtPrice !== null && p.compareAtPrice > p.price && (
                              <div className="text-xs text-slate-400 line-through">
                                {formatEur(p.compareAtPrice)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{p.stock}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`text-xs font-semibold ${p.status === 'active' ? 'text-emerald-700' : 'text-slate-500'}`}
                            >
                              {PRODUCT_STATUS_LABELS[p.status]}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEditProd(p)}
                                className="min-h-11 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                              >
                                Modifier
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void removeProduct(p)}
                                className="min-h-11 rounded-md border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                              >
                                Suppr.
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </MotionBlock>
        </div>
      )}

      {tab === 'commandes' && (
        <div className="space-y-4">
          {site.orders.length === 0 ? (
            <MotionBlock className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <h2 className="text-lg font-bold">Aucune commande enregistrée</h2>
              <p className="mt-1 text-sm text-slate-600">
                Les commandes soumises depuis le panier de la boutique apparaissent ici avec le
                statut « nouvelle ».
              </p>
              <button
                type="button"
                onClick={onOpenStorePreview}
                className="mt-4 min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Tester la boutique et passer une commande
              </button>
            </MotionBlock>
          ) : (
            [...site.orders]
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
              .map((ord, idx) => (
                <MotionBlock
                  key={ord.id}
                  delay={idx * 0.06}
                  className="space-y-3 rounded-2xl border border-slate-900/10 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <strong className="font-mono text-sm text-slate-950">{ord.reference}</strong>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-emerald-700">
                        Statut : {ORDER_STATUS_LABELS[ord.status] ?? ord.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTimeFr(ord.createdAt)}</span>
                    </div>
                    <strong className="text-base tabular-nums text-slate-950">
                      {formatEur(ord.total)}
                    </strong>
                  </div>
                  <div className="text-sm text-slate-600">
                    <strong className="text-slate-900">Client :</strong> {ord.customer.name} ·{' '}
                    {ord.customer.email} · {ord.customer.phone}
                    <br />
                    <strong className="text-slate-900">Adresse :</strong> {ord.customer.address},{' '}
                    {ord.customer.postalCode} {ord.customer.city}
                    {ord.customer.notes && (
                      <>
                        <br />
                        <strong className="text-slate-900">Note :</strong> {ord.customer.notes}
                      </>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Article</th>
                          <th className="px-3 py-2 text-right font-semibold">Qté</th>
                          <th className="px-3 py-2 text-right font-semibold">Prix unitaire</th>
                          <th className="px-3 py-2 text-right font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {ord.items.map((it, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2">{it.name}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{it.quantity}</td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatEur(it.unitPrice)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              {formatEur(it.lineTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </MotionBlock>
              ))
          )}
        </div>
      )}

      {tab === 'clients' && (
        <ShopCustomersPanel
          siteId={siteId}
          customers={shopCustomers}
          loadError={customersError?.siteId === siteId ? customersError.message : null}
          onRetry={() => {
            setCustomersError(null);
            setCustomersLoad((n) => n + 1);
          }}
          onCustomerChanged={(changed) =>
            setCustomers((current) =>
              current && current.siteId === siteId
                ? {
                    siteId,
                    list: current.list.map((c) => (c.id === changed.id ? changed : c)),
                  }
                : current,
            )
          }
          onToast={onToast}
          onConfirmAction={onConfirmAction}
        />
      )}

      <MotionBlock
        delay={0.12}
        className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5"
      >
        <button
          type="button"
          onClick={() => onGoToStep(6)}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
        >
          ← Retour à l’aperçu
        </button>
        <button
          type="button"
          onClick={() => onGoToStep(8)}
          className="min-h-11 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
        >
          Continuer vers la publication →
        </button>
      </MotionBlock>
    </div>
  );
}
