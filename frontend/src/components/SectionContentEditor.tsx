import { useId, type ReactNode } from 'react';
import type { PlanSection, SectionType, SiteHighlight } from '@siteforge/shared';

/** French name of each section type, for the editor and the step 5 summary. */
export const SECTION_LABELS: Record<SectionType, string> = {
  hero: 'Accueil',
  about: 'À propos',
  services: 'Services',
  contact: 'Contact',
  footer: 'Pied de page',
};

interface SectionContentEditorProps {
  section: PlanSection;
  /** Receives a mutator for a copy of the section; the caller saves the updated plan. */
  onEdit: (mutate: (draft: PlanSection) => void) => void;
}

const inputClass = 'min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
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
export function SectionContentEditor({ section, onEdit }: SectionContentEditorProps) {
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
      return (
        <>
          {text('title', 'Titre principal', c.title, (d, v) => {
            const h = hero(d);
            if (h) h.title = v;
          })}
          {text(
            'subtitle',
            'Sous-titre',
            c.subtitle,
            (d, v) => {
              const h = hero(d);
              if (h) h.subtitle = v;
            },
            4,
          )}
          {text('cta', 'Texte du bouton principal', c.ctaLabel, (d, v) => {
            const h = hero(d);
            if (h) h.ctaLabel = v;
          })}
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
    case 'footer':
      return text('text', 'Texte du pied de page', section.content.text, (d, v) => {
        if (d.type === 'footer') d.content.text = v;
      });
    default:
      return null;
  }
}
