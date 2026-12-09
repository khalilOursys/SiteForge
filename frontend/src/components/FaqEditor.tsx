import { useId, useState } from 'react';
import { FAQ_LIMITS, type FaqItem } from '@siteforge/shared';

interface FaqEditorProps {
  /** The plan's questions; empty when the site has no FAQ. */
  items: readonly FaqItem[];
  /** Receives the whole new list; an empty list removes the FAQ page. The caller autosaves it. */
  onChange: (items: FaqItem[]) => void;
  /** Asks the AI for a draft (`POST /api/sites/:id/faq/draft`); rejects with the French error. */
  onDraft: () => Promise<FaqItem[]>;
}

const inputClass = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

/**
 * Step 6 editor of the FAQ (step 38, T081, decision `shop-faq-source`): each question has its
 * topic (questions of one topic show together on `/faq`), its text and its answer. Without
 * questions the site has no FAQ page; the AI can propose some from the business info.
 */
export function FaqEditor({ items, onChange, onDraft }: FaqEditorProps) {
  const uid = useId();
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState('');
  const topics = [...new Set(items.map((item) => item.topic.trim()).filter(Boolean))];

  const update = (index: number, patch: Partial<FaqItem>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : { ...item })));
  const remove = (index: number) => onChange(items.filter((_, i) => i !== index));
  const move = (index: number, by: -1 | 1) => {
    const next = items.map((item) => ({ ...item }));
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };
  const add = () =>
    onChange([
      ...items.map((item) => ({ ...item })),
      { topic: items.at(-1)?.topic ?? 'Questions générales', question: '', answer: '' },
    ]);
  const draft = async () => {
    setDrafting(true);
    setDraftError('');
    try {
      onChange(await onDraft());
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : String(error));
    } finally {
      setDrafting(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-600">
        {`La page « Questions fréquentes » de votre site : jusqu’à ${FAQ_LIMITS.maxItems} questions, regroupées par thème. Sans question, la page n’apparaît pas. Ne répondez que ce que vous pouvez tenir.`}
      </p>
      {items.length === 0 && (
        <div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3">
          <p className="text-xs text-slate-700">
            Votre site n’a pas encore de questions fréquentes.
          </p>
          <button
            type="button"
            onClick={() => void draft()}
            disabled={drafting}
            aria-busy={drafting}
            className="min-h-11 w-full rounded-lg bg-blue-700 px-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          >
            {drafting ? 'Rédaction en cours…' : 'Proposer des questions avec l’IA'}
          </button>
          {draftError && (
            <p role="alert" className="text-xs text-red-700">
              {draftError}
            </p>
          )}
        </div>
      )}
      <datalist id={`${uid}-topics`}>
        {topics.map((topic) => (
          <option key={topic} value={topic} />
        ))}
      </datalist>
      {items.map((item, index) => {
        const fid = (name: string) => `${uid}-${index}-${name}`;
        return (
          <fieldset
            key={index}
            className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
          >
            <legend className="px-1 text-xs font-bold text-slate-900">Question {index + 1}</legend>
            <div className="space-y-1">
              <label htmlFor={fid('topic')} className="block text-xs font-semibold">
                Thème
              </label>
              <input
                id={fid('topic')}
                value={item.topic}
                list={`${uid}-topics`}
                maxLength={FAQ_LIMITS.topic}
                onChange={(e) => update(index, { topic: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={fid('question')} className="block text-xs font-semibold">
                Question
              </label>
              <input
                id={fid('question')}
                value={item.question}
                maxLength={FAQ_LIMITS.question}
                onChange={(e) => update(index, { question: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={fid('answer')} className="block text-xs font-semibold">
                Réponse
              </label>
              <textarea
                id={fid('answer')}
                value={item.answer}
                rows={4}
                maxLength={FAQ_LIMITS.answer}
                onChange={(e) => update(index, { answer: e.target.value })}
                className={`${inputClass} py-2`}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {index > 0 && (
                <button
                  type="button"
                  onClick={() => move(index, -1)}
                  className="min-h-11 rounded-lg px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  Monter la question {index + 1}
                </button>
              )}
              {index < items.length - 1 && (
                <button
                  type="button"
                  onClick={() => move(index, 1)}
                  className="min-h-11 rounded-lg px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  Descendre la question {index + 1}
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(index)}
                className="min-h-11 rounded-lg px-3 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
              >
                Retirer la question {index + 1}
              </button>
            </div>
          </fieldset>
        );
      })}
      {items.length < FAQ_LIMITS.maxItems && (
        <button
          type="button"
          onClick={add}
          className="min-h-11 w-full rounded-lg border border-dashed border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          + Ajouter une question
        </button>
      )}
    </div>
  );
}
