import { useEffect, useId, useRef, useState } from 'react';
import {
  addableSectionTypes,
  insertIndexOf,
  SECTION_TYPE_LABELS,
  type PlanSection,
  type SectionType,
} from '@siteforge/shared';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

/** Where each type shows on the site (decisions `showcase-pages`, `section-pages`). */
const SECTION_PLACES: Record<SectionType, string> = {
  hero: 'Haut de la page d’accueil',
  about: 'Page « À propos » et aperçu sur l’accueil',
  services: 'Page « Services » et aperçu sur l’accueil',
  gallery: 'Page « Galerie » et aperçu sur l’accueil, dès la première photo',
  hours: 'Page « Contact », sous les coordonnées, et bas de chaque page',
  map: 'Page « Contact », sous les coordonnées',
  contact: 'Page « Contact »',
  footer: 'Bas de chaque page',
};

interface SectionListEditorProps {
  sections: PlanSection[];
  /** A change is being sent: every button waits. */
  busy: boolean;
  /** Why the list can't be changed (saving off), or null. */
  disabledReason: string | null;
  onAdd: (type: SectionType) => void;
  /** Asks for confirmation first (the caller's modal). */
  onDelete: (section: PlanSection) => void;
  onMove: (index: number, direction: -1 | 1) => Promise<boolean>;
}

/**
 * « Sections du site » in Step 6 (step 21, T043): the site's sections in order, each with
 * « Monter », « Descendre » and « Supprimer » (decision `reorder-ux`: buttons, keyboard
 * accessible), and « Ajouter une section » with the types the site doesn't have yet (decision
 * `section-one-per-type`). The footer stays last and has no button (decision `section-order`).
 */
export function SectionListEditor({
  sections,
  busy,
  disabledReason,
  onAdd,
  onDelete,
  onMove,
}: SectionListEditorProps) {
  const ids = useId();
  const addable = addableSectionTypes(sections);
  const [typeToAdd, setTypeToAdd] = useState<SectionType | ''>('');
  const chosen =
    typeToAdd && (addable as SectionType[]).includes(typeToAdd) ? typeToAdd : (addable[0] ?? '');
  /** The button to focus again after a move (the moved row's, or its other one at an end). */
  const focusAfterMove = useRef<string | null>(null);
  const last = insertIndexOf(sections) - 1;
  const locked = busy || disabledReason !== null;
  const movable = sections.filter((s) => s.type !== 'footer').length;

  /** Focuses the button of the last move once it is enabled again (after the list re-renders). */
  const restoreFocus = () => {
    const id = focusAfterMove.current;
    const button = id ? (document.getElementById(id) as HTMLButtonElement | null) : null;
    if (!button || button.disabled) return;
    button.focus();
    focusAfterMove.current = null;
  };
  useEffect(restoreFocus);

  const buttonId = (sectionId: string, action: 'up' | 'down') => `${ids}-${action}-${sectionId}`;

  const move = async (index: number, direction: -1 | 1) => {
    const section = sections[index];
    if (!(await onMove(index, direction))) return;
    const target = index + direction;
    // At the top or the bottom the pressed button is disabled: focus the other one.
    const atEnd = direction === -1 ? target === 0 : target === last;
    const action = (direction === -1) !== atEnd ? 'up' : 'down';
    focusAfterMove.current = buttonId(section.id, action);
    requestAnimationFrame(restoreFocus);
  };

  const iconButton =
    'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer';

  return (
    <section aria-labelledby={`${ids}-title`} className="space-y-3">
      <div>
        <h2 id={`${ids}-title`} className="text-sm font-bold text-slate-900">
          Sections du site
        </h2>
        <p className="text-xs text-slate-600">
          L’ordre des sections est celui de la page d’accueil et du menu. Le pied de page reste
          toujours en bas.
        </p>
      </div>
      {disabledReason && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{disabledReason}</p>
      )}
      <ol className="space-y-2" aria-busy={busy}>
        {sections.map((section, index) => {
          const label = SECTION_TYPE_LABELS[section.type] ?? section.type;
          const fixed = section.type === 'footer';
          return (
            <li
              key={section.id}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">
                  {index + 1}. {label}
                </p>
                <p className="text-xs text-slate-600">{SECTION_PLACES[section.type]}</p>
              </div>
              {!fixed && (
                <>
                  <button
                    type="button"
                    id={buttonId(section.id, 'up')}
                    className={iconButton}
                    disabled={locked || index === 0}
                    onClick={() => void move(index, -1)}
                    aria-label={`Monter la section « ${label} »`}
                    title="Monter"
                  >
                    <ArrowUp size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    id={buttonId(section.id, 'down')}
                    className={iconButton}
                    disabled={locked || index >= last}
                    onClick={() => void move(index, 1)}
                    aria-label={`Descendre la section « ${label} »`}
                    title="Descendre"
                  >
                    <ArrowDown size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`${iconButton} text-red-700 hover:bg-red-50`}
                    disabled={locked || movable <= 1}
                    onClick={() => onDelete(section)}
                    aria-label={`Supprimer la section « ${label} »`}
                    title={movable <= 1 ? 'Le site doit garder au moins une section' : 'Supprimer'}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ol>
      {addable.length > 0 ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <label htmlFor={`${ids}-add`} className="text-xs font-semibold">
              Ajouter une section
            </label>
            <select
              id={`${ids}-add`}
              value={chosen}
              onChange={(e) => setTypeToAdd(e.target.value as SectionType)}
              disabled={locked}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {addable.map((type) => (
                <option key={type} value={type}>
                  {SECTION_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={locked || !chosen}
            onClick={() => chosen && onAdd(chosen)}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <Plus size={16} aria-hidden="true" /> Ajouter
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-600">Le site a déjà une section de chaque type.</p>
      )}
    </section>
  );
}
