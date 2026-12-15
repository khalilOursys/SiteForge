import { useId, type ReactNode } from 'react';
import {
  addHeroSlide,
  HERO_SLIDES_MAX,
  heroSlides,
  removeHeroSlide,
  SECTION_TYPE_LABELS,
  updateHeroSlide,
  type HeroSlidePatch,
  type PlanSection,
  type SectionType,
  type SiteHighlight,
} from '@siteforge/shared';
import { GalleryPhotosEditor, HoursWeekEditor, MapLinkHint } from './ExtraSectionEditors';

/** French name of each section type, for the editor and the step 5 summary. */
export const SECTION_LABELS: Record<SectionType, string> = SECTION_TYPE_LABELS;

interface SectionContentEditorProps {
  section: PlanSection;
  /** Receives a mutator for a copy of the section; the caller saves the updated plan. */
  onEdit: (mutate: (draft: PlanSection) => void) => void;
  /** The hero's slide being edited (0-based), for the preview to show it (step 38). */
  onShowSlide?: (index: number) => void;
  /**
   * Checks and uploads a gallery photo (step 21): its URL, or null when it failed (the caller
   * shows why).
   */
  onUploadImage?: (file: File) => Promise<string | null>;
}

const inputClass = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const textareaClass = 'w-full rounded-lg border border-slate-300 bg-white p-3 text-sm';

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: (id: string) => ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

/** Field set of one section's content (step 06): one form per section type. */
export function SectionContentEditor({
  section,
  onEdit,
  onShowSlide,
  onUploadImage,
}: SectionContentEditorProps) {
  const uid = useId();
  const fid = (name: string) => `${uid}-${section.id}-${name}`;

  const text = (
    name: string,
    label: string,
    value: string,
    set: (draft: PlanSection, value: string) => void,
    rows?: number,
  ) => (
    <Field key={name} id={fid(name)} label={label}>
      {(id) =>
        rows ? (
          <textarea
            id={id}
            rows={rows}
            value={value}
            onChange={(e) => onEdit((d) => set(d, e.target.value))}
            className={textareaClass}
          />
        ) : (
          <input
            id={id}
            value={value}
            onChange={(e) => onEdit((d) => set(d, e.target.value))}
            className={inputClass}
          />
        )
      }
    </Field>
  );

  /** Cards with a title and a text (hero highlights, about values). */
  const cards = (
    name: string,
    label: string,
    items: SiteHighlight[],
    pick: (draft: PlanSection) => SiteHighlight[] | undefined,
  ) =>
    items.map((item, idx) => (
      <div
        key={`${name}-${idx}`}
        className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
      >
        {text(`${name}-${idx}-title`, `${label} ${idx + 1} — Titre`, item.title, (d, v) => {
          const list = pick(d);
          if (list?.[idx]) list[idx].title = v;
        })}
        {text(
          `${name}-${idx}-text`,
          'Texte',
          item.text,
          (d, v) => {
            const list = pick(d);
            if (list?.[idx]) list[idx].text = v;
          },
          2,
        )}
      </div>
    ));

  switch (section.type) {
    case 'hero': {
      const c = section.content;
      const hero = (d: PlanSection) => (d.type === 'hero' ? d.content : null);
      const slides = heroSlides(c);
      const setSlide = (index: number, patch: HeroSlidePatch) => (d: PlanSection) => {
        const h = hero(d);
        if (h) updateHeroSlide(h, index, patch);
      };
      // Lina's carousel (decision `lina-hero-slides`): 1 to 3 slides. Slide 1 keeps the labels
      // the hero always had; its pictures are in the « Images » tab.
      return (
        <>
          <p className="text-xs text-slate-500">
            Le haut de la page d’accueil affiche de 1 à {HERO_SLIDES_MAX} diapositives. Leurs photos
            se choisissent dans l’onglet « Images ».
          </p>
          {slides.map((slide, idx) => {
            const first = idx === 0;
            const prefix = first ? '' : `Diapositive ${idx + 1} — `;
            return (
              <div
                key={`slide-${idx}`}
                role="group"
                aria-labelledby={fid(`slide-${idx}-heading`)}
                onFocus={() => onShowSlide?.(idx)}
                className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 id={fid(`slide-${idx}-heading`)} className="text-xs font-bold text-slate-900">
                    {`Diapositive ${idx + 1} sur ${slides.length}`}
                  </h3>
                  {slides.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        onEdit((d) => {
                          const h = hero(d);
                          if (h) removeHeroSlide(h, idx);
                        });
                        onShowSlide?.(Math.max(0, idx - 1));
                      }}
                      aria-label={`Supprimer la diapositive ${idx + 1}`}
                      className="inline-flex min-h-11 items-center text-xs font-medium text-red-700 underline cursor-pointer"
                    >
                      Supprimer
                    </button>
                  )}
                </div>
                {text(
                  `slide-${idx}-title`,
                  first ? 'Titre principal' : `${prefix}Titre`,
                  slide.title,
                  (d, v) => setSlide(idx, { title: v })(d),
                )}
                {text(
                  `slide-${idx}-subtitle`,
                  first ? 'Sous-titre' : `${prefix}Sous-titre`,
                  slide.subtitle,
                  (d, v) => setSlide(idx, { subtitle: v })(d),
                  first ? 4 : 3,
                )}
                {text(
                  `slide-${idx}-cta`,
                  first ? 'Texte du bouton principal' : `${prefix}Texte du bouton`,
                  slide.ctaLabel,
                  (d, v) => setSlide(idx, { ctaLabel: v })(d),
                )}
              </div>
            );
          })}
          {slides.length < HERO_SLIDES_MAX && (
            <button
              type="button"
              onClick={() => {
                onEdit((d) => {
                  const h = hero(d);
                  if (h) addHeroSlide(h);
                });
                onShowSlide?.(slides.length);
              }}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              + Ajouter une diapositive
            </button>
          )}
          {cards('highlight', 'Engagement', c.highlights, (d) => hero(d)?.highlights)}
        </>
      );
    }
    case 'about': {
      const c = section.content;
      const about = (d: PlanSection) => (d.type === 'about' ? d.content : null);
      return (
        <>
          {text('title', 'Titre', c.title, (d, v) => {
            const a = about(d);
            if (a) a.title = v;
          })}
          {text(
            'story',
            'Histoire',
            c.story,
            (d, v) => {
              const a = about(d);
              if (a) a.story = v;
            },
            5,
          )}
          {cards('value', 'Valeur', c.values, (d) => about(d)?.values)}
        </>
      );
    }
    case 'services': {
      const c = section.content;
      const services = (d: PlanSection) => (d.type === 'services' ? d.content : null);
      return (
        <>
          {text('title', 'Titre', c.title, (d, v) => {
            const s = services(d);
            if (s) s.title = v;
          })}
          {text(
            'intro',
            'Introduction',
            c.intro,
            (d, v) => {
              const s = services(d);
              if (s) s.intro = v;
            },
            3,
          )}
          {c.items.map((item, idx) => (
            <div
              key={`item-${idx}`}
              className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
            >
              {text(`item-${idx}-title`, `Service ${idx + 1} — Titre`, item.title, (d, v) => {
                const s = services(d);
                if (s?.items[idx]) s.items[idx].title = v;
              })}
              {text(
                `item-${idx}-desc`,
                'Description',
                item.description,
                (d, v) => {
                  const s = services(d);
                  if (s?.items[idx]) s.items[idx].description = v;
                },
                2,
              )}
              {text(`item-${idx}-price`, 'Prix indicatif', item.priceHint, (d, v) => {
                const s = services(d);
                if (s?.items[idx]) s.items[idx].priceHint = v;
              })}
            </div>
          ))}
        </>
      );
    }
    case 'contact': {
      const c = section.content;
      const contact = (d: PlanSection) => (d.type === 'contact' ? d.content : null);
      const fields = [
        { k: 'title', label: 'Titre' },
        { k: 'intro', label: 'Introduction', rows: 3 },
        { k: 'address', label: 'Adresse' },
        { k: 'phone', label: 'Téléphone' },
        { k: 'email', label: 'E-mail' },
        { k: 'hours', label: 'Horaires' },
      ] as const;
      return (
        <>
          {fields.map((field) =>
            text(
              field.k,
              field.label,
              c[field.k],
              (d, v) => {
                const ct = contact(d);
                if (ct) ct[field.k] = v;
              },
              'rows' in field ? field.rows : undefined,
            ),
          )}
          <p className="text-xs text-slate-500">
            Le formulaire de contact est ajouté automatiquement sous ces informations.
          </p>
        </>
      );
    }
    case 'gallery': {
      const c = section.content;
      const gallery = (d: PlanSection) => (d.type === 'gallery' ? d.content : null);
      return (
        <>
          {text('title', 'Titre', c.title, (d, v) => {
            const g = gallery(d);
            if (g) g.title = v;
          })}
          {text(
            'intro',
            'Introduction',
            c.intro,
            (d, v) => {
              const g = gallery(d);
              if (g) g.intro = v;
            },
            2,
          )}
          <GalleryPhotosEditor
            content={c}
            onEdit={(mutate) =>
              onEdit((d) => {
                const g = gallery(d);
                if (g) mutate(g);
              })
            }
            onUpload={onUploadImage ?? (async () => null)}
          />
        </>
      );
    }
    case 'hours': {
      const c = section.content;
      const hours = (d: PlanSection) => (d.type === 'hours' ? d.content : null);
      return (
        <>
          {text('title', 'Titre', c.title, (d, v) => {
            const h = hours(d);
            if (h) h.title = v;
          })}
          <HoursWeekEditor
            content={c}
            onEdit={(mutate) =>
              onEdit((d) => {
                const h = hours(d);
                if (h) mutate(h);
              })
            }
          />
          {text(
            'note',
            'Remarque (facultative, ex. « Fermé les jours fériés »)',
            c.note,
            (d, v) => {
              const h = hours(d);
              if (h) h.note = v;
            },
            2,
          )}
        </>
      );
    }
    case 'map': {
      const c = section.content;
      const map = (d: PlanSection) => (d.type === 'map' ? d.content : null);
      return (
        <>
          {text('title', 'Titre', c.title, (d, v) => {
            const m = map(d);
            if (m) m.title = v;
          })}
          {text('address', 'Adresse complète *', c.address, (d, v) => {
            const m = map(d);
            if (m) m.address = v;
          })}
          {text('label', 'Précision (facultative, ex. « Parking gratuit »)', c.label, (d, v) => {
            const m = map(d);
            if (m) m.label = v;
          })}
          <MapLinkHint content={c} />
        </>
      );
    }
    case 'footer':
      return text('text', 'Texte du pied de page', section.content.text, (d, v) => {
        if (d.type === 'footer') d.content.text = v;
      });
    default:
      return null;
  }
}
