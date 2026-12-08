import { useId } from 'react';
import {
  LEGAL_FIELD_HINTS,
  LEGAL_FIELD_LABELS,
  LEGAL_FORM_LABELS,
  LEGAL_FORMS,
  LEGAL_LIMITS,
  LEGAL_TEXT_FIELDS,
  legalFieldError,
  type LegalForm,
  type LegalTextField,
  type SiteLegalInfo,
} from '@siteforge/shared';

interface LegalInfoEditorProps {
  /** The plan's details, as typed (the API normalises them when it saves). */
  legal: SiteLegalInfo | undefined;
  /** Receives the new details; undefined when every field is empty. The caller autosaves them. */
  onChange: (legal: SiteLegalInfo | undefined) => void;
  /** Opens the site's legal page in the preview. */
  onShowPage: () => void;
}

const inputClass = 'min-h-11 w-full rounded-lg border bg-white px-3 text-sm';

/** The `inputMode` / `autoComplete` of each field. */
const FIELD_INPUT: Record<LegalTextField, { inputMode?: 'numeric'; autoComplete: string }> = {
  siret: { inputMode: 'numeric', autoComplete: 'off' },
  registration: { autoComplete: 'off' },
  vatNumber: { autoComplete: 'off' },
  director: { autoComplete: 'name' },
  registeredAddress: { autoComplete: 'street-address' },
};

/**
 * Step 6 « Mentions légales » tab (step 38, T081, decision `shop-legal-fields`): the company
 * details the site's legal page shows (« à compléter » while missing). Every field is optional;
 * a typed value is checked at once with the shared rules (`legalFieldError`).
 */
export function LegalInfoEditor({ legal, onChange, onShowPage }: LegalInfoEditorProps) {
  const uid = useId();
  const set = (field: 'legalForm' | LegalTextField, value: string) => {
    const next: SiteLegalInfo = { ...legal };
    if (field === 'legalForm') {
      if (value) next.legalForm = value as LegalForm;
      else delete next.legalForm;
    } else if (value) next[field] = value;
    else delete next[field];
    onChange(Object.keys(next).length > 0 ? next : undefined);
  };

  return (
    <div className="space-y-3.5">
      <p className="text-xs text-slate-600">
        La page « Mentions légales » de votre site affiche ces informations, avec les coordonnées de
        l’étape 4. Tant qu’un champ est vide, la page indique « à compléter ».
      </p>
      <div className="space-y-1">
        <label htmlFor={`${uid}-legalForm`} className="block text-xs font-semibold">
          {LEGAL_FIELD_LABELS.legalForm}
        </label>
        <select
          id={`${uid}-legalForm`}
          value={legal?.legalForm ?? ''}
          onChange={(e) => set('legalForm', e.target.value)}
          className={`${inputClass} border-slate-300`}
        >
          <option value="">Non renseignée</option>
          {LEGAL_FORMS.map((form) => (
            <option key={form} value={form}>
              {LEGAL_FORM_LABELS[form]}
            </option>
          ))}
        </select>
      </div>
      {LEGAL_TEXT_FIELDS.map((field) => {
        const id = `${uid}-${field}`;
        const value = legal?.[field] ?? '';
        const error = legalFieldError(field, value);
        const max = field in LEGAL_LIMITS ? LEGAL_LIMITS[field as keyof typeof LEGAL_LIMITS] : 40;
        return (
          <div key={field} className="space-y-1">
            <label htmlFor={id} className="block text-xs font-semibold">
              {LEGAL_FIELD_LABELS[field]}
            </label>
            <input
              id={id}
              value={value}
              maxLength={max}
              {...FIELD_INPUT[field]}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
              onChange={(e) => set(field, e.target.value)}
              className={`${inputClass} ${error ? 'border-red-600' : 'border-slate-300'}`}
            />
            <p id={`${id}-hint`} className="text-xs text-slate-500">
              {LEGAL_FIELD_HINTS[field]}
            </p>
            {error && (
              <p id={`${id}-error`} className="text-xs text-red-700">
                {error}
              </p>
            )}
          </div>
        );
      })}
      <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
        <p>
          Les textes de cette page (mentions légales, confidentialité et, pour une boutique,
          conditions de vente, livraison et retours) sont un modèle fourni par la plateforme. Vous
          êtes responsable de leur contenu : relisez-les et faites-les vérifier si besoin.
        </p>
        <p>L’hébergeur du site (la plateforme) reste « à compléter » pour le moment.</p>
      </div>
      <button
        type="button"
        onClick={onShowPage}
        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
      >
        Voir la page dans l’aperçu
      </button>
    </div>
  );
}
