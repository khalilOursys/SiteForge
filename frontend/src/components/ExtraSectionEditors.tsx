import { useId, useState, type ChangeEvent } from 'react';
import {
  GALLERY_LIMITS,
  HOURS_RANGES_MAX,
  mapLinks,
  TIME_PATTERN,
  WEEK_DAYS,
  type GalleryContent,
  type HoursContent,
  type HoursDay,
  type MapContent,
} from '@siteforge/shared';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';

// Step 6 fields of the section types added in step 21 (T044): the gallery's photos, the opening
// hours' week and the map link's address. Each gets the content and a mutator of a draft copy,
// like `SectionContentEditor`.

const inputClass = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const smallButton =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';

/** The photos of the gallery (decision `gallery-limits`: 12 at most, 2 Mo each, alt required). */
export function GalleryPhotosEditor({
  content,
  onEdit,
  onUpload,
}: {
  content: GalleryContent;
  onEdit: (mutate: (draft: GalleryContent) => void) => void;
  /** Checks and uploads the file; the photo's URL, or null when it failed (the caller says why). */
  onUpload: (file: File) => Promise<string | null>;
}) {
  const uid = useId();
  const [uploading, setUploading] = useState(false);
  const full = content.images.length >= GALLERY_LIMITS.maxImages;

  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await onUpload(file);
      if (url) {
        onEdit((d) => {
          if (d.images.length < GALLERY_LIMITS.maxImages) {
            d.images.push({ image: url, imageAlt: '', caption: '' });
          }
        });
      }
    } finally {
      setUploading(false);
      input.value = '';
    }
  };

  const move = (index: number, direction: -1 | 1) =>
    onEdit((d) => {
      const target = index + direction;
      if (target < 0 || target >= d.images.length) return;
      [d.images[index], d.images[target]] = [d.images[target], d.images[index]];
    });

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        {`${content.images.length} photo${content.images.length > 1 ? 's' : ''} sur ${GALLERY_LIMITS.maxImages}. `}
        La page « Galerie » et son aperçu sur l’accueil apparaissent dès la première photo.
      </p>
      {content.images.length > 0 && (
        <ul className="space-y-3">
          {content.images.map((photo, idx) => {
            const altId = `${uid}-alt-${idx}`;
            const altMissing = !photo.imageAlt.trim();
            return (
              <li
                key={`${photo.image}-${idx}`}
                className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={photo.image}
                    alt=""
                    className="h-16 w-16 shrink-0 rounded-md border border-slate-200 bg-white object-cover"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => move(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Monter la photo ${idx + 1}`}
                      className={smallButton}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(idx, 1)}
                      disabled={idx === content.images.length - 1}
                      aria-label={`Descendre la photo ${idx + 1}`}
                      className={smallButton}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEdit((d) => void d.images.splice(idx, 1))}
                      aria-label={`Retirer la photo ${idx + 1}`}
                      className={`${smallButton} text-red-700`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Retirer
                    </button>
                  </div>
                </div>
                <label htmlFor={altId} className="block text-xs font-semibold">
                  {`Photo ${idx + 1} — Texte alternatif *`}
                </label>
                <input
                  id={altId}
                  value={photo.imageAlt}
                  required
                  maxLength={250}
                  aria-invalid={altMissing}
                  aria-describedby={altMissing ? `${altId}-error` : undefined}
                  onChange={(e) =>
                    onEdit((d) => {
                      if (d.images[idx]) d.images[idx].imageAlt = e.target.value;
                    })
                  }
                  className={inputClass}
                />
                {altMissing && (
                  <p id={`${altId}-error`} className="text-xs font-medium text-red-700">
                    Décrivez la photo en une courte phrase : ce texte est obligatoire pour publier
                    le site.
                  </p>
                )}
                <label htmlFor={`${uid}-caption-${idx}`} className="block text-xs font-semibold">
                  Légende (facultative)
                </label>
                <input
                  id={`${uid}-caption-${idx}`}
                  value={photo.caption}
                  maxLength={160}
                  onChange={(e) =>
                    onEdit((d) => {
                      if (d.images[idx]) d.images[idx].caption = e.target.value;
                    })
                  }
                  className={inputClass}
                />
              </li>
            );
          })}
        </ul>
      )}
      {full ? (
        <p className="text-xs font-medium text-slate-700">
          La galerie est complète : retirez une photo pour en ajouter une autre.
        </p>
      ) : (
        <div className="space-y-1">
          <label htmlFor={`${uid}-add`} className="block text-xs font-semibold">
            Ajouter une photo (PNG, JPG ou SVG, 2 Mo max)
          </label>
          <input
            id={`${uid}-add`}
            type="file"
            accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
            onChange={add}
            disabled={uploading}
            className="min-h-11 w-full rounded-lg border border-slate-300 p-2 text-xs"
          />
          {uploading && (
            <p role="status" className="text-xs text-slate-600">
              Envoi de la photo…
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** A day opened again: one range, 9 h to 18 h. */
const OPEN_DAY: HoursDay = { closed: false, ranges: [{ open: '09:00', close: '18:00' }] };

/** The week of the opening hours: each day closed, or open in one or two ranges. */
export function HoursWeekEditor({
  content,
  onEdit,
}: {
  content: HoursContent;
  onEdit: (mutate: (draft: HoursContent) => void) => void;
}) {
  const uid = useId();
  /** A time input's value, kept only when complete (the schema wants `HH:MM`). */
  const setTime = (day: number, range: number, field: 'open' | 'close', value: string) => {
    if (!TIME_PATTERN.test(value)) return;
    onEdit((d) => {
      const target = d.days[day]?.ranges[range];
      if (target) target[field] = value;
    });
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        Les horaires s’affichent sur la page « Contact », sous vos coordonnées, et en bas de chaque
        page. Ils remplacent alors le champ « Horaires » de la section Contact.
      </p>
      {content.days.map((day, idx) => {
        const name = WEEK_DAYS[idx];
        const closed = day.closed || day.ranges.length === 0;
        return (
          <fieldset
            key={name}
            className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
          >
            <legend className="px-1 text-xs font-bold text-slate-900">{name}</legend>
            <label className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={closed}
                onChange={(e) =>
                  onEdit((d) => {
                    if (e.target.checked) d.days[idx] = { closed: true, ranges: [] };
                    else d.days[idx] = structuredClone(OPEN_DAY);
                  })
                }
                className="h-5 w-5"
              />
              Fermé
            </label>
            {!closed &&
              day.ranges.map((range, r) => (
                <div key={r} className="flex flex-wrap items-end gap-2">
                  <div className="space-y-1">
                    <label htmlFor={`${uid}-${idx}-${r}-open`} className="block text-xs">
                      {`${r === 0 ? 'Ouverture' : 'Réouverture'}`}
                    </label>
                    <input
                      id={`${uid}-${idx}-${r}-open`}
                      type="time"
                      value={range.open}
                      onChange={(e) => setTime(idx, r, 'open', e.target.value)}
                      className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor={`${uid}-${idx}-${r}-close`} className="block text-xs">
                      Fermeture
                    </label>
                    <input
                      id={`${uid}-${idx}-${r}-close`}
                      type="time"
                      value={range.close}
                      onChange={(e) => setTime(idx, r, 'close', e.target.value)}
                      className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm"
                    />
                  </div>
                  {r > 0 && (
                    <button
                      type="button"
                      onClick={() => onEdit((d) => void d.days[idx]?.ranges.splice(r, 1))}
                      aria-label={`Retirer la deuxième plage du ${name.toLowerCase()}`}
                      className={`${smallButton} text-red-700`}
                    >
                      Retirer
                    </button>
                  )}
                </div>
              ))}
            {!closed && day.ranges.length < HOURS_RANGES_MAX && (
              <button
                type="button"
                onClick={() =>
                  onEdit((d) => {
                    const target = d.days[idx];
                    const last = target?.ranges[target.ranges.length - 1];
                    target?.ranges.push({
                      open: last && last.close < '14:00' ? '14:00' : '15:00',
                      close: '19:00',
                    });
                  })
                }
                aria-label={`Ajouter une plage horaire le ${name.toLowerCase()}`}
                className={smallButton}
              >
                + Ajouter une plage (pause de midi)
              </button>
            )}
          </fieldset>
        );
      })}
      {content.days.length === 7 && (
        <button
          type="button"
          onClick={() =>
            onEdit((d) => {
              const monday = d.days[0];
              if (!monday) return;
              for (let i = 1; i < 6; i += 1) d.days[i] = structuredClone(monday);
            })
          }
          className={smallButton}
        >
          Copier le lundi du mardi au samedi
        </button>
      )}
    </div>
  );
}

/** The map link's hint: the buttons it makes (decision `map-link`). */
export function MapLinkHint({ content }: { content: MapContent }) {
  const links = mapLinks(content.address);
  return (
    <p className="text-xs text-slate-500">
      Le site affiche l’adresse avec deux boutons qui l’ouvrent dans{' '}
      <a
        href={links.osm}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-blue-800 underline"
      >
        OpenStreetMap
      </a>{' '}
      ou{' '}
      <a
        href={links.google}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-blue-800 underline"
      >
        Google Maps
      </a>
      . Aucune carte n’est intégrée à la page : pas de cookie tiers, pas de bandeau de consentement.
    </p>
  );
}
