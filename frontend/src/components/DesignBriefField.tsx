import { useId } from 'react';
import { DESIGN_BRIEF_EXAMPLES, DESIGN_BRIEF_MAX_LENGTH } from '@siteforge/shared';

/** The French count « 1 234 / 2 000 caractères ». */
function countLabel(length: number): string {
  const format = (n: number) => n.toLocaleString('fr-FR');
  return `${format(length)} / ${format(DESIGN_BRIEF_MAX_LENGTH)} caractères`;
}

/**
 * The client's description of the design they want (step 44, decisions `design-long-brief` and
 * `design-at-creation-mockup`): a multi-line field of up to `DESIGN_BRIEF_MAX_LENGTH` characters
 * with a live count and example prompts that fill it. Used by the Design tab and the wizard's
 * « Design sur mesure par l'IA » choice. The text changes the look, never the rules: the server
 * quotes it as data and cleans and checks the design as always.
 */
export function DesignBriefField({
  value,
  onChange,
  disabled = false,
  rows = 5,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  rows?: number;
}) {
  const fieldId = useId();
  const hintId = useId();
  const countId = useId();
  const examplesId = useId();

  return (
    <div className="@container space-y-2">
      <label htmlFor={fieldId} className="block text-sm font-semibold text-slate-900">
        Décrivez le design que vous souhaitez (facultatif)
      </label>
      <textarea
        id={fieldId}
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, DESIGN_BRIEF_MAX_LENGTH))}
        maxLength={DESIGN_BRIEF_MAX_LENGTH}
        rows={rows}
        disabled={disabled}
        placeholder="Ex. : un site sombre et élégant, des titres fins en majuscules, de grandes photos…"
        aria-describedby={`${hintId} ${countId}`}
        className="block w-full resize-y rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-500 focus:border-blue-700 focus:outline-2 focus:outline-blue-700 disabled:bg-slate-100"
      />
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
        <p id={hintId} className="max-w-xl text-xs leading-relaxed text-slate-600">
          L’IA s’en inspire pour l’apparence : couleurs, ambiance, mise en page. Les règles du site
          (sécurité, lisibilité, boutons accessibles) ne changent pas.
        </p>
        <p id={countId} className="text-xs tabular-nums text-slate-600">
          {countLabel(value.length)}
        </p>
      </div>
      <p id={examplesId} className="pt-1 text-xs font-semibold text-slate-700">
        Exemples pour commencer
      </p>
      <ul aria-labelledby={examplesId} className="grid grid-cols-1 gap-2 @lg:grid-cols-2">
        {DESIGN_BRIEF_EXAMPLES.map((example) => (
          <li key={example}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(example)}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs leading-snug text-slate-800 hover:border-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
