import { Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog, type ConfirmRequest } from '../admin/ConfirmDialog';
import { ErrorState, ICON, Loading, PageHeader, useLoad } from '../admin/ui';
import { Step7Catalogue, type CatalogueTab } from '../components/Step7Catalogue';
import { fetchCatalogue } from '../lib/api';
import { siteFromApi } from '../lib/sites';
import type { SiteProject } from '../types/builder';
import type { ManageContext } from './ManageApp';

interface Notice {
  message: string;
  tone: 'success' | 'error';
}

/**
 * « Catégories » and « Produits » of the « Gérer » space (step 49, decision `manage-pages`): Step 7's
 * own forms and lists (`Step7Catalogue` with `manageTab`), on the same catalogue routes, so the
 * builder's Step 7 and this page always show each other's changes. The catalogue is read when the
 * page opens; nothing is kept in the browser.
 */
export function CataloguePage({ context, tab }: { context: ManageContext; tab: CatalogueTab }) {
  const catalogue = useLoad(() => fetchCatalogue(context.siteId), [context.siteId]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  // The catalogue as Step 7 expects it: a site with its categories and products, then the copy
  // Step 7's actions patch after each API answer.
  const loaded = catalogue.data;
  const base = useMemo(
    () =>
      loaded
        ? siteFromApi(context.site, {
            plan: null,
            categories: loaded.categories,
            products: loaded.products,
          })
        : null,
    [loaded, context.site],
  );
  const [edited, setEdited] = useState<SiteProject | null>(null);
  const site = edited ?? base;

  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  const showNotice = (message: string, tone: Notice['tone'] = 'success') => {
    setNotice({ message, tone });
    window.clearTimeout(noticeTimer.current);
    if (tone === 'success') noticeTimer.current = window.setTimeout(() => setNotice(null), 6000);
  };

  const products = tab === 'produits';
  return (
    <>
      <PageHeader
        title={products ? 'Produits' : 'Catégories'}
        subtitle={
          products
            ? 'Ajoutez, modifiez ou retirez les produits de votre boutique. Les changements sont aussi visibles à l’étape 7 du créateur.'
            : 'Deux niveaux au plus : une catégorie, puis une sous-catégorie si besoin. Les catégories vides ou masquées n’apparaissent pas sur la boutique.'
        }
      />
      <div aria-live="polite" className="empty:hidden">
        {notice && (
          <p
            role={notice.tone === 'error' ? 'alert' : undefined}
            className={`m-0 rounded-xl px-4 py-3 font-semibold ${
              notice.tone === 'error'
                ? 'bg-rose-50 text-rose-800'
                : 'bg-emerald-50 text-emerald-900'
            }`}
          >
            {notice.message}
          </p>
        )}
      </div>
      {catalogue.error && <ErrorState message={catalogue.error} onRetry={catalogue.reload} />}
      {!site && !catalogue.error && <Loading />}
      {site && (
        <Step7Catalogue
          site={site}
          manageTab={tab}
          onPatchSite={(change) =>
            setEdited((current) => {
              const from = current ?? base;
              return from ? change(from) : from;
            })
          }
          onSavePack={async () => null}
          onGoToStep={() => undefined}
          onOpenStorePreview={() => undefined}
          onToast={showNotice}
          onConfirmAction={({ title, body, confirmLabel, onConfirm }) =>
            setConfirm({
              title,
              description: body,
              confirmLabel,
              tone: 'danger',
              icon: <Trash2 className={ICON} strokeWidth={1.8} aria-hidden="true" />,
              noReason: true,
              run: async () => onConfirm(),
            })
          }
        />
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
