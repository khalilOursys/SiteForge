import { useId, type ChangeEvent } from 'react';
import { BRAND_LIMITS, emptyBrand, type SiteBrand } from '@siteforge/shared';

interface BrandsEditorProps {
  /** The plan's brands ([] for none). */
  brands: readonly SiteBrand[];
  /** Receives the whole new list ([] removes the carousel); the caller stores it (autosaved). */
  onChange: (brands: SiteBrand[]) => void;
  /** Uploads the chosen photo of the brand at `index`; the caller sets its URL when it is stored. */
  onUpload: (index: number, e: ChangeEvent<HTMLInputElement>) => void;
}

const inputClass = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const smallButton =
  'min-h-11 rounded-lg px-3 text-xs font-semibold hover:bg-slate-100 cursor-pointer disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent';

/**
 * Step 6 editor of a shop's partner brands (step 38, decision `lina-home-blocks`): up to 10 brands
 * (name, one line, place, optional photo with its description), added, edited, moved and removed
 * here. They show as the « Nos maisons partenaires » carousel of the home page, in place of the
 * call-to-action band; with none, the band stays.
 */
export function BrandsEditor({ brands, onChange, onUpload }: BrandsEditorProps) {
  const uid = useId();
  const copy = () => brands.map((brand) => ({ ...brand }));
  const update = (index: number, patch: Partial<SiteBrand>) =>
    onChange(brands.map((brand, i) => (i === index ? { ...brand, ...patch } : { ...brand })));
  const remove = (index: number) => onChange(copy().filter((_, i) => i !== index));
  const move = (index: number, by: -1 | 1) => {
    const next = copy();
    const [brand] = next.splice(index, 1);
    next.splice(index + by, 0, brand);
    onChange(next);
  };
  const add = () => onChange([...copy(), { ...emptyBrand(), name: 'Nouvelle marque' }]);

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-600">
        {`Les marques, ateliers ou producteurs dont vous vendez les produits (${BRAND_LIMITS.maxItems} au plus). Ils s’affichent en carrousel en bas de la page d’accueil, à la place du bandeau « Un projet, une question ? ».`}
        {brands.length === 0 && ' Sans marque, le bandeau reste affiché.'}
      </p>
      {brands.map((brand, index) => {
        const fid = (name: string) => `${uid}-${index}-${name}`;
        const label = brand.name.trim() || `Marque ${index + 1}`;
        return (
          <fieldset
            key={index}
            className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
          >
            <legend className="px-1 text-xs font-bold text-slate-900">Marque {index + 1}</legend>
            <div className="space-y-1">
              <label htmlFor={fid('name')} className="block text-xs font-semibold">
                Nom *
              </label>
              <input
                id={fid('name')}
                value={brand.name}
                required
                maxLength={BRAND_LIMITS.name}
                onChange={(e) => update(index, { name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={fid('text')} className="block text-xs font-semibold">
                Phrase courte (facultative)
              </label>
              <input
                id={fid('text')}
                value={brand.text}
                maxLength={BRAND_LIMITS.text}
                placeholder="Ex. : Maroquinerie en cuir pleine fleur"
                onChange={(e) => update(index, { text: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={fid('place')} className="block text-xs font-semibold">
                Ville ou lieu (facultatif)
              </label>
              <input
                id={fid('place')}
                value={brand.place}
                maxLength={BRAND_LIMITS.place}
                onChange={(e) => update(index, { place: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={fid('image')} className="block text-xs font-semibold">
                Photo (facultative)
              </label>
              <input
                id={fid('image')}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                onChange={(e) => onUpload(index, e)}
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
              />
              {brand.image && (
                <button
                  type="button"
                  onClick={() => update(index, { image: '', imageAlt: '' })}
                  className="inline-flex min-h-11 items-center text-xs font-medium text-red-700 underline cursor-pointer"
                >
                  Retirer la photo de « {label} »
                </button>
              )}
            </div>
            {brand.image && (
              <div className="space-y-1">
                <label htmlFor={fid('alt')} className="block text-xs font-semibold">
                  Description de la photo
                </label>
                <input
                  id={fid('alt')}
                  value={brand.imageAlt}
                  maxLength={BRAND_LIMITS.imageAlt}
                  aria-describedby={fid('alt-hint')}
                  onChange={(e) => update(index, { imageAlt: e.target.value })}
                  className={inputClass}
                />
                <p id={fid('alt-hint')} className="text-xs text-slate-600">
                  Lue par les lecteurs d’écran. Vide : le nom de la marque.
                </p>
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => move(index, -1)}
                aria-label={`Monter « ${label} »`}
                className={`${smallButton} text-slate-800`}
              >
                ↑ Monter
              </button>
              <button
                type="button"
                disabled={index === brands.length - 1}
                onClick={() => move(index, 1)}
                aria-label={`Descendre « ${label} »`}
                className={`${smallButton} text-slate-800`}
              >
                ↓ Descendre
              </button>
              <button
                type="button"
                onClick={() => remove(index)}
                className={`${smallButton} text-red-700 hover:bg-red-50`}
              >
                Retirer « {label} »
              </button>
            </div>
          </fieldset>
        );
      })}
      {brands.length < BRAND_LIMITS.maxItems && (
        <button
          type="button"
          onClick={add}
          className="min-h-11 w-full rounded-lg border border-dashed border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          + Ajouter une marque
        </button>
      )}
    </div>
  );
}
