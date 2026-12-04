import { Eye, LoaderCircle, Search, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { apiErrorMessage } from '../lib/api';
import { initials, type BadgeTone } from './format';

/** Shared look of the admin panel (`docs/steps/admin-panel-design.md`, « Look »). */

export const CARD =
  'rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgb(15_23_42/0.04)]';

const BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
export const BTN_PRIMARY = `${BUTTON} bg-blue-700 font-bold text-white hover:bg-blue-800`;
export const BTN_OUTLINE = `${BUTTON} border border-slate-300 bg-white text-slate-900 hover:bg-slate-50`;
export const BTN_DANGER_OUTLINE = `${BUTTON} border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100`;
export const BTN_DANGER = `${BUTTON} bg-rose-700 font-bold text-white hover:bg-rose-800`;
export const LINK = 'inline-flex min-h-11 items-center font-semibold text-blue-700 hover:underline';
export const INPUT =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-slate-900 placeholder:text-slate-500';
export const ICON = 'h-5 w-5 shrink-0';
export const ICON_SM = 'h-[18px] w-[18px] shrink-0';
/** Table header cells (« Lists » in the design). */
export const TH =
  'px-5 py-3 text-left text-xs font-semibold uppercase tracking-[0.04em] text-slate-600';
export const TD = 'px-5 py-3 align-middle';

const TONES: Record<BadgeTone, string> = {
  green: 'bg-emerald-50 text-emerald-800',
  slate: 'bg-slate-100 text-slate-700',
  rose: 'bg-rose-50 text-rose-800',
  amber: 'bg-amber-50 text-amber-800',
  blue: 'bg-blue-50 text-blue-800',
};

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** The blue info strip: « Chaque fiche client ouverte… », « Ouverture de cette fiche… ». */
export function InfoStrip({
  children,
  icon = 'shield',
}: {
  children: ReactNode;
  icon?: 'shield' | 'eye';
}) {
  const Icon = icon === 'eye' ? Eye : ShieldCheck;
  return (
    <p className="m-0 flex items-center gap-2.5 rounded-xl bg-blue-50 px-4 py-3 text-[13px] font-medium text-blue-800">
      <Icon className={ICON_SM} strokeWidth={1.8} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export function PageHeader({
  title,
  eyebrow,
  subtitle,
  children,
}: {
  title: string;
  eyebrow?: string;
  subtitle?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="m-0 mb-1 text-[13px] font-semibold text-slate-600">{eyebrow}</p>}
        <h1 className="m-0 font-display text-[34px] leading-[1.15] font-bold tracking-[-0.02em] text-slate-900">
          {title}
        </h1>
        {subtitle && <p className="m-0 mt-1 text-slate-600">{subtitle}</p>}
      </div>
      {children}
    </header>
  );
}

/**
 * A search box (`role="search"`): searches 400 ms after the last keystroke, or at once on Enter.
 * Its visible text is the placeholder; the label is for screen readers.
 */
export function SearchBox({
  id,
  label,
  value,
  onSearch,
  className = 'max-w-[440px] flex-[1_1_300px]',
}: {
  id: string;
  label: string;
  value: string;
  onSearch: (value: string) => void;
  className?: string;
}) {
  const [text, setText] = useState(value);
  // A new value from the URL (back button, a chip) replaces what was typed.
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const change = (next: string) => {
    setText(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onSearch(next.trim()), 400);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    window.clearTimeout(timer.current);
    onSearch(text.trim());
  };
  return (
    <form role="search" onSubmit={submit} className={`relative flex ${className}`}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search
        className="pointer-events-none absolute top-3 left-3.5 h-5 w-5 text-slate-600"
        strokeWidth={1.8}
        aria-hidden="true"
      />
      <input
        id={id}
        type="search"
        value={text}
        maxLength={100}
        placeholder={label}
        onChange={(event) => change(event.target.value)}
        className={`${INPUT} pl-11`}
      />
    </form>
  );
}

export interface ChipOption<T extends string> {
  id: T;
  label: string;
  count: number;
}

/** Filter chips with `aria-pressed` and a count; the selected one is dark. */
export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const pressed = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(option.id)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-semibold ${
              pressed
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {option.label}
            <span className="text-xs font-semibold opacity-85">{option.count}</span>
          </button>
        );
      })}
    </div>
  );
}

/** « 1 à 25 sur 128 clients » with « Précédent » and « Suivant ». */
export function Pagination({
  page,
  pageSize,
  total,
  noun,
  onPage,
  previous = 'Précédent',
  next = 'Suivant',
}: {
  page: number;
  pageSize: number;
  total: number;
  /** Plural noun: « clients », « sites », « entrées ». */
  noun: string;
  onPage: (page: number) => void;
  previous?: string;
  next?: string;
}) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-slate-600">
        {total === 0 ? `0 ${noun}` : `${first} à ${last} sur ${total} ${noun}`}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          className={BTN_OUTLINE}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          {previous}
        </button>
        <button
          type="button"
          className={BTN_OUTLINE}
          disabled={page >= lastPage}
          onClick={() => onPage(page + 1)}
        >
          {next}
        </button>
      </div>
    </nav>
  );
}

export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return (
    <p role="status" className="m-0 flex items-center gap-2 py-8 text-slate-600">
      <LoaderCircle
        className="h-5 w-5 animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      {label}
    </p>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-rose-800"
    >
      <span>{message}</span>
      {onRetry && (
        <button type="button" className={BTN_OUTLINE} onClick={onRetry}>
          Réessayer
        </button>
      )}
    </div>
  );
}

/**
 * The scrolling box around a wide table: a phone scrolls the table, not the page. Focusable and
 * labelled, so a keyboard can scroll it (axe `scrollable-region-focusable`), and `relative`, so
 * visually hidden text in the last column stays inside the box instead of widening the page.
 */
export function TableBox({
  label,
  busy = false,
  card = true,
  children,
}: {
  label: string;
  busy?: boolean;
  card?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      aria-busy={busy}
      tabIndex={0}
      className={`${card ? CARD : ''} relative overflow-x-auto`}
    >
      {children}
    </div>
  );
}

/** A list's empty state: a centred `slate-600` line. */
export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="m-0 px-5 py-8 text-center text-slate-600">{children}</p>;
}

/** A polite live region for the result of an action (« Site dépublié. »). */
export function StatusLine({ message }: { message: string }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={
        message ? 'm-0 rounded-xl bg-emerald-50 px-4 py-3 font-medium text-emerald-800' : 'sr-only'
      }
    >
      {message}
    </p>
  );
}

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
  setData: (update: (current: T) => T) => void;
}

interface LoadState<T> {
  /** Which request the data and error answer (`key` below). */
  key: string | null;
  data: T | null;
  error: string | null;
}

/**
 * Loads `load()` whenever `deps` (plain values) change; keeps the last data on screen while a new
 * load runs. `loading` is true until the answer to the current `deps` arrives.
 */
export function useLoad<T>(load: () => Promise<T>, deps: readonly unknown[]): Loaded<T> {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<LoadState<T>>({ key: null, data: null, error: null });
  const key = JSON.stringify([...deps, tick]);
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });

  useEffect(() => {
    let live = true;
    loader
      .current()
      .then((data) => {
        if (live) setState({ key, data, error: null });
      })
      .catch((err: unknown) => {
        if (!live) return;
        const error = apiErrorMessage(err, 'Le chargement a échoué. Veuillez réessayer.');
        setState((current) => ({ key, data: current.data, error }));
      });
    return () => {
      live = false;
    };
  }, [key]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback(
    (update: (current: T) => T) =>
      setState((current) => (current.data ? { ...current, data: update(current.data) } : current)),
    [],
  );
  const loading = state.key !== key;
  return { data: state.data, error: loading ? null : state.error, loading, reload, setData };
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-blue-50 font-bold text-blue-800 ${
        size === 'lg' ? 'h-14 w-14 text-lg' : 'h-[38px] w-[38px] text-[13px]'
      }`}
    >
      {initials(name)}
    </span>
  );
}
