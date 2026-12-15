import { useId, useState } from 'react';
import {
  confirmPriceText,
  DESIGN_MESSAGES,
  designLabel,
  extraDesignsToBillLabel,
  freeDesignsUsedLabel,
  STANDARD_DESIGN_LABEL,
  type ExtraDesignPrice,
  type ExtraDesignRefusal,
  type SiteDesignFiles,
} from '@siteforge/shared';
import { Check, LoaderCircle, Sparkles } from 'lucide-react';
import type { ConfirmModalState } from '../App';
import { DesignBriefField } from './DesignBriefField';

/** « 10/12/2026 ». */
const formatDateFr = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }).format(new Date(iso));
import type { SiteDesignsState } from './useSiteDesigns';

/** The page drawn in a small preview, in CSS px, and the preview's scale. */
const THUMB_PAGE = { width: 1280, height: 800 };
const THUMB_SCALE = 0.09;

interface SiteCustomDesignsProps {
  state: SiteDesignsState;
  /** The site's home page with a design (null: the standard template), as still HTML. */
  renderThumbnail: (files: SiteDesignFiles | null) => string;
  onConfirm: (modal: ConfirmModalState) => void;
  /** Opens Step 8 (« Abonnement »), from a refused extra design's link. */
  onOpenBilling: () => void;
}

/** The link under a refused extra design (decision `paid-design-states`); none when unavailable. */
const REFUSAL_LINKS: Partial<Record<ExtraDesignRefusal, string>> = {
  past_due: 'Gérer mon abonnement',
  canceled: 'Gérer mon abonnement',
  blocked: 'Payer',
};

/**
 * The « Design du site » block of the Step 6 « Design » tab (step 37, T071, decisions `design-tab`
 * and `custom-design-access`): the sector's standard template, then each custom design the AI
 * wrote (« Design IA n° N »), each with a small preview and « Utilisé » / « Utiliser »; the
 * optional description (`DesignBriefField`, step 44) and « Générer un design avec l'IA », with the free designs used; from the 4th
 * design, the app's confirmation modal first, with the extra design's price read from the API (step
 * 47, T095), or the refusal and a link to Step 8 in the states that refuse it. The design is written in the background: the block
 * says so and the new design is applied when it is ready (`useSiteDesigns`).
 */
export function SiteCustomDesigns({
  state,
  renderThumbnail,
  onConfirm,
  onOpenBilling,
}: SiteCustomDesignsProps) {
  const { data, error, activeId, sources, requesting } = state;
  const [brief, setBrief] = useState('');
  /** The server asked for the confirmation the tab didn't know was needed (another tab). */
  const [confirmNotice, setConfirmNotice] = useState(false);
  const titleId = useId();

  const generating = data?.generating ?? false;
  const dailyLimitReached = data ? data.todayCount >= data.dailyLimit : false;
  const busy = !data || generating || requesting;
  // An extra design refused before any generation (billing state, or no price from Stripe).
  const refusal = data?.needsConfirmation ? data.extraRefusal : null;
  const refusalLink = refusal ? REFUSAL_LINKS[refusal] : undefined;
  const toBillLabel = data ? extraDesignsToBillLabel(data.extraDesigns) : null;

  const start = async (confirm: boolean) => {
    setConfirmNotice(false);
    const outcome = await state.generate(brief, confirm);
    if (outcome === 'started') setBrief('');
    if (outcome === 'confirm') {
      if (data?.extraPrice) askConfirmation(data.extraPrice);
      else setConfirmNotice(true);
    }
  };

  const askConfirmation = (price: ExtraDesignPrice) =>
    onConfirm({
      title: DESIGN_MESSAGES.confirmTitle,
      body: DESIGN_MESSAGES.confirmText,
      highlight: confirmPriceText(price),
      note: DESIGN_MESSAGES.confirmNotCharged,
      confirmLabel: DESIGN_MESSAGES.confirmButton,
      tone: 'primary',
      onConfirm: () => void start(true),
    });

  const handleGenerate = () => {
    if (!data?.needsConfirmation) void start(false);
    else if (data.extraPrice && !refusal) askConfirmation(data.extraPrice);
  };

  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <div className="space-y-1">
        <h2 id={titleId} className="text-sm font-bold text-slate-900">
          Design du site
        </h2>
        <p className="text-xs text-slate-600">
          Le design standard de votre secteur, ou un design unique créé par l’IA pour votre site.
          Vos textes, images et couleurs restent les vôtres.
        </p>
      </div>

      {!data && !error && (
        <p className="text-xs text-slate-600" role="status">
          Chargement des designs…
        </p>
      )}

      {data && (
        <ul className="space-y-2" aria-label="Designs disponibles">
          <DesignRow
            label={STANDARD_DESIGN_LABEL}
            detail="Le modèle de votre secteur"
            inUse={activeId === null}
            thumbnail={() => renderThumbnail(null)}
            thumbnailKey="standard"
            onUse={() => state.activate(null)}
          />
          {data.designs.map((design) => {
            const source = sources[design.id];
            const label = designLabel(design.number);
            return (
              <DesignRow
                key={design.id}
                label={label}
                detail={`Créé le ${formatDateFr(design.readyAt)}`}
                brief={design.brief}
                inUse={activeId === design.id}
                thumbnail={
                  source ? () => renderThumbnail({ html: source.html, css: source.css }) : null
                }
                thumbnailKey={design.id}
                onUse={() => state.activate(design.id)}
              />
            );
          })}
        </ul>
      )}

      {data && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <DesignBriefField value={brief} onChange={setBrief} disabled={busy} rows={4} />

          <button
            type="button"
            onClick={handleGenerate}
            disabled={busy || dailyLimitReached || refusal !== null}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-400 cursor-pointer"
          >
            {generating || requesting ? (
              <LoaderCircle
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {generating ? 'Création en cours…' : 'Générer un design avec l’IA'}
          </button>
          <p className="text-xs text-slate-600">
            {freeDesignsUsedLabel(data.usedCount)}
            {data.usedCount > data.freeCount && ` · ${data.usedCount} designs créés au total`}
          </p>
          {toBillLabel && (
            <p className="text-xs font-semibold text-slate-800 tabular-nums">{toBillLabel}</p>
          )}
          {refusal && (
            <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <p>{DESIGN_MESSAGES.extraRefused[refusal]}</p>
              {refusalLink && (
                <button
                  type="button"
                  onClick={onOpenBilling}
                  className="min-h-11 rounded-lg border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                >
                  {refusalLink}
                </button>
              )}
            </div>
          )}
          {confirmNotice && !refusal && (
            <p className="text-xs font-semibold text-amber-900" role="status">
              {DESIGN_MESSAGES.confirmRequired}
            </p>
          )}
          {dailyLimitReached && !generating && (
            <p className="text-xs font-semibold text-amber-900">{DESIGN_MESSAGES.dailyLimit}</p>
          )}
        </div>
      )}

      <div aria-live="polite" className="empty:hidden">
        {generating && (
          <p className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-950">
            <LoaderCircle
              className="mt-0.5 h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {DESIGN_MESSAGES.generating}
          </p>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900"
        >
          {error}
        </p>
      )}
    </section>
  );
}

function DesignRow({
  label,
  detail,
  brief,
  inUse,
  thumbnail,
  thumbnailKey,
  onUse,
}: {
  label: string;
  detail: string;
  brief?: string | null;
  inUse: boolean;
  /** Renders the small preview's HTML; null while the design's files load. */
  thumbnail: (() => string) | null;
  thumbnailKey: string;
  onUse: () => void;
}) {
  return (
    <li
      className={`flex items-start gap-3 rounded-lg border p-2 ${
        inUse ? 'border-blue-700 bg-blue-50 ring-1 ring-blue-700' : 'border-slate-200 bg-white'
      }`}
    >
      {thumbnail ? (
        <DesignThumbnail key={thumbnailKey} render={thumbnail} />
      ) : (
        <span
          aria-hidden="true"
          className="block shrink-0 rounded border border-slate-200 bg-slate-100"
          style={{
            width: THUMB_PAGE.width * THUMB_SCALE,
            height: THUMB_PAGE.height * THUMB_SCALE,
          }}
        />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs leading-snug font-semibold text-slate-900">{label}</p>
        <p className="text-xs leading-snug text-slate-600">{detail}</p>
        {brief && (
          <p className="truncate text-xs leading-snug text-slate-600" title={brief}>
            Souhait : {brief}
          </p>
        )}
        {inUse ? (
          <span className="inline-flex items-center gap-1 rounded bg-blue-700 px-2 py-1 text-xs font-semibold text-white">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Utilisé
          </span>
        ) : (
          <button
            type="button"
            onClick={onUse}
            aria-label={`Utiliser le ${label === STANDARD_DESIGN_LABEL ? 'design standard du secteur' : label}`}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            Utiliser
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * The home page with one design, drawn at 1280 px and scaled down. Rendered once (it doesn't follow
 * each edit), without script (`sandbox` without `allow-scripts`); same origin for the fonts.
 */
function DesignThumbnail({ render }: { render: () => string }) {
  const [html] = useState(render);
  return (
    <span
      aria-hidden="true"
      className="relative block shrink-0 overflow-hidden rounded border border-slate-200 bg-white"
      style={{
        width: THUMB_PAGE.width * THUMB_SCALE,
        height: THUMB_PAGE.height * THUMB_SCALE,
      }}
    >
      <iframe
        title="Aperçu du design"
        srcDoc={html}
        sandbox="allow-same-origin"
        tabIndex={-1}
        loading="lazy"
        className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
        style={{
          width: THUMB_PAGE.width,
          height: THUMB_PAGE.height,
          transform: `scale(${THUMB_SCALE})`,
        }}
      />
    </span>
  );
}
