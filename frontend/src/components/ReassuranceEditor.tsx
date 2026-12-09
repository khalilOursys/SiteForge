import { useId } from 'react';
import {
  REASSURANCE_ICON_LABELS,
  REASSURANCE_ICONS,
  REASSURANCE_LIMITS,
  type ReassuranceIcon,
  type ReassuranceItem,
} from '@siteforge/shared';

interface ReassuranceEditorProps {
  /** The strip the site shows: the plan's own, else the sector's set. */
  items: readonly ReassuranceItem[];
  /** True when the plan has no strip of its own (the sector's set is shown). */
  isDefault: boolean;
  /** Receives the whole new strip; the caller stores it in the plan (autosaved). */
  onChange: (items: ReassuranceItem[]) => void;
}

const inputClass = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

/**
 * Step 6 editor of the reassurance strip (step 38, T082): 3 or 4 items, each an icon from the
 * platform's list, a short title and one line. The first edit of a plan without a strip copies the
 * sector's set into the plan.
 */
export function ReassuranceEditor({ items, isDefault, onChange }: ReassuranceEditorProps) {
  const uid = useId();
  const update = (index: number, patch: Partial<ReassuranceItem>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : { ...item })));
  const remove = (index: number) => onChange(items.filter((_, i) => i !== index));
  const add = () => {
    const used = new Set(items.map((item) => item.icon));
    const icon = REASSURANCE_ICONS.find((value) => !used.has(value)) ?? 'check';
    onChange([...items.map((item) => ({ ...item })), { icon, title: 'Nouvel argument', text: '' }]);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-600">
        {`Le bandeau en bas de chaque page : de ${REASSURANCE_LIMITS.minItems} à ${REASSURANCE_LIMITS.maxItems} arguments courts qui rassurent vos visiteurs. N’indiquez que ce que vous pouvez tenir.`}
        {isDefault &&
          ' Ce sont les arguments proposés pour votre secteur : modifiez-les librement.'}
      </p>
      {items.map((item, index) => {
        const fid = (name: string) => `${uid}-${index}-${name}`;
        return (
          <fieldset
            key={index}
            className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
          >
            <legend className="px-1 text-xs font-bold text-slate-900">Argument {index + 1}</legend>
            <div className="space-y-1">
              <label htmlFor={fid('icon')} className="block text-xs font-semibold">
                Icône
              </label>
              <select
                id={fid('icon')}
                value={item.icon}
                onChange={(e) => update(index, { icon: e.target.value as ReassuranceIcon })}
                className={inputClass}
              >
                {REASSURANCE_ICONS.map((icon) => (
                  <option key={icon} value={icon}>
                    {REASSURANCE_ICON_LABELS[icon]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor={fid('title')} className="block text-xs font-semibold">
                Titre
              </label>
              <input
                id={fid('title')}
                value={item.title}
                maxLength={REASSURANCE_LIMITS.title}
                onChange={(e) => update(index, { title: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={fid('text')} className="block text-xs font-semibold">
                Précision (facultative)
              </label>
              <input
                id={fid('text')}
                value={item.text}
                maxLength={REASSURANCE_LIMITS.text}
                onChange={(e) => update(index, { text: e.target.value })}
                className={inputClass}
              />
            </div>
            {items.length > REASSURANCE_LIMITS.minItems && (
              <button
                type="button"
                onClick={() => remove(index)}
                className="min-h-11 rounded-lg px-3 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
              >
                Retirer l’argument {index + 1}
              </button>
            )}
          </fieldset>
        );
      })}
      {items.length < REASSURANCE_LIMITS.maxItems && (
        <button
          type="button"
          onClick={add}
          className="min-h-11 w-full rounded-lg border border-dashed border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          + Ajouter un argument
        </button>
      )}
    </div>
  );
}
