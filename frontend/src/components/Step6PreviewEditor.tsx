import { useState, type ChangeEvent } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import type {
  CartItem,
  GeneratedRoute,
  SitePalette,
  SiteProject,
  StoreOrder,
  StylePreset,
} from '../types/builder';
import { readUploadedImageFile, sanitizeHexColor, STYLE_PALETTES } from '../lib/storage';
import { GeneratedSiteView } from './GeneratedSiteView';
import { MotionBlock } from './MotionBlock';

interface Step6PreviewEditorProps {
  site: SiteProject;
  route: GeneratedRoute;
  onRouteChange: (route: GeneratedRoute) => void;
  onUpdateSite: (next: SiteProject) => void;
  onGoToStep: (step: number) => void;
  cart: CartItem[];
  onAddToCart: (productId: string, qty: number) => void;
  onUpdateCartQty: (productId: string, delta: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onPlaceOrder: (customer: StoreOrder['customer']) => StoreOrder | null;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  lastOrderConfirmation: StoreOrder | null;
}

export function Step6PreviewEditor({
  site,
  route,
  onRouteChange,
  onUpdateSite,
  onGoToStep,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onRemoveFromCart,
  onPlaceOrder,
  onToast,
  lastOrderConfirmation,
}: Step6PreviewEditorProps) {
  const [editorTab, setEditorTab] = useState<'couleurs' | 'textes' | 'images'>('couleurs');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');

  if (!site.plan) {
    return (
      <MotionBlock className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
        <h1 className="text-2xl font-bold text-slate-950">Aucun site généré pour le moment</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
          Générez d’abord votre plan de site à l’étape 5 pour accéder à l’aperçu en direct.
        </p>
        <button
          type="button"
          onClick={() => onGoToStep(5)}
          className="mt-5 min-h-[42px] rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
        >
          Aller à l’étape 5 (Génération IA)
        </button>
      </MotionBlock>
    );
  }

  const plan = site.plan;
  const domainUrl = `https://${site.domain?.fullDomain || 'mon-entreprise.fr'}`;

  const updatePlan = (updater: (draft: NonNullable<SiteProject['plan']>) => void) => {
    const cloned = structuredClone(plan);
    updater(cloned);
    onUpdateSite({
      ...site,
      name: cloned.businessName.trim() || site.name,
      plan: cloned,
    });
  };

  const handleColorChange = (key: keyof SitePalette, val: string) => {
    updatePlan((d) => {
      d.palette[key] = val;
    });
  };

  const handleSectionImageUpload = async (
    section: 'accueil' | 'apropos',
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await readUploadedImageFile(file);
      updatePlan((d) => {
        d.pages[section].image = res.dataUrl;
      });
      onToast('Image mise à jour dans l’aperçu.', 'success');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Erreur lors du chargement de l’image.',
        'error',
      );
    }
  };

  return (
    <div className="space-y-5">
      <MotionBlock variant="hero" className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs text-slate-500">Étape 6 sur 8 · Aperçu en direct</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950 sm:text-3xl">
            Personnalisez votre site en temps réel
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onGoToStep(5)}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            ← Retour
          </button>
          <button
            type="button"
            onClick={() => onGoToStep(site.pack === 'ecommerce' ? 7 : 8)}
            className="min-h-[40px] rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            {site.pack === 'ecommerce'
              ? 'Gérer le catalogue (Étape 7) →'
              : 'Publier le site (Étape 8) →'}
          </button>
        </div>
      </MotionBlock>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
        {/* Left Live Editor Panel */}
        <MotionBlock
          variant="slide-left"
          delay={0.06}
          className="studio-surface space-y-4 rounded-2xl p-5 xl:sticky xl:top-20 xl:col-span-4 xl:max-h-[calc(100vh-100px)] xl:overflow-y-auto"
        >
          <div
            className="inline-flex w-full rounded-lg border border-slate-200 bg-slate-100 p-1"
            role="tablist"
          >
            {(['couleurs', 'textes', 'images'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={editorTab === tab}
                onClick={() => setEditorTab(tab)}
                className={`min-h-[36px] flex-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  editorTab === tab
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {tab === 'couleurs' ? 'Couleurs' : tab === 'textes' ? 'Textes' : 'Images'}
              </button>
            ))}
          </div>

          {editorTab === 'couleurs' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-500">
                Toute modification de couleur met à jour l’aperçu immédiatement.
              </p>

              {(
                [
                  { key: 'primary', label: 'Couleur principale (boutons, liens)' },
                  { key: 'secondary', label: 'Couleur secondaire (titres, marque)' },
                  { key: 'accent', label: 'Couleur d’accent (détails, repères)' },
                ] as const
              ).map(({ key, label }) => (
                <div key={key} className="space-y-1.5">
                  <label htmlFor={`color-${key}`} className="text-xs font-semibold text-slate-800">
                    {label}
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      id={`color-${key}`}
                      type="color"
                      value={sanitizeHexColor(plan.palette[key], '#1d4ed8')}
                      onChange={(e) => handleColorChange(key, e.target.value)}
                      className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                    />
                    <input
                      type="text"
                      aria-label={`Code hexadécimal ${label}`}
                      value={plan.palette[key]}
                      onChange={(e) => {
                        const v = e.target.value;
                        handleColorChange(key, v);
                      }}
                      className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                    />
                  </div>
                </div>
              ))}

              <div className="space-y-2 pt-2">
                <p className="text-xs font-medium text-slate-500">Palettes prédéfinies :</p>
                <div className="flex flex-wrap gap-2">
                  {(['moderne', 'editorial', 'chaleureux', 'minimaliste'] as StylePreset[]).map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          updatePlan((d) => {
                            d.palette = { ...STYLE_PALETTES[preset] };
                          })
                        }
                        className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold capitalize hover:bg-slate-50 cursor-pointer"
                      >
                        {preset === 'editorial' ? 'Éditorial' : preset}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
          )}

          {editorTab === 'textes' && (
            <div className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="ed-biz" className="text-xs font-semibold">
                  Nom de l’entreprise
                </label>
                <input
                  id="ed-biz"
                  value={plan.businessName}
                  onChange={(e) =>
                    updatePlan((d) => {
                      d.businessName = e.target.value;
                    })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ed-tag" className="text-xs font-semibold">
                  Slogan
                </label>
                <input
                  id="ed-tag"
                  value={plan.tagline}
                  onChange={(e) =>
                    updatePlan((d) => {
                      d.tagline = e.target.value;
                    })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <hr className="border-slate-200" />

              {route.page === 'apropos' ? (
                <>
                  <h3 className="text-sm font-bold text-slate-900">Page : À propos</h3>
                  <div className="space-y-1">
                    <label htmlFor="ed-ab-t" className="text-xs font-semibold">
                      Titre
                    </label>
                    <input
                      id="ed-ab-t"
                      value={plan.pages.apropos.title}
                      onChange={(e) =>
                        updatePlan((d) => {
                          d.pages.apropos.title = e.target.value;
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="ed-ab-s" className="text-xs font-semibold">
                      Histoire
                    </label>
                    <textarea
                      id="ed-ab-s"
                      rows={5}
                      value={plan.pages.apropos.story}
                      onChange={(e) =>
                        updatePlan((d) => {
                          d.pages.apropos.story = e.target.value;
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                    />
                  </div>
                </>
              ) : route.page === 'services' ? (
                <>
                  <h3 className="text-sm font-bold text-slate-900">Page : Services</h3>
                  <div className="space-y-1">
                    <label htmlFor="ed-sv-t" className="text-xs font-semibold">
                      Titre
                    </label>
                    <input
                      id="ed-sv-t"
                      value={plan.pages.services.title}
                      onChange={(e) =>
                        updatePlan((d) => {
                          d.pages.services.title = e.target.value;
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="ed-sv-i" className="text-xs font-semibold">
                      Introduction
                    </label>
                    <textarea
                      id="ed-sv-i"
                      rows={3}
                      value={plan.pages.services.intro}
                      onChange={(e) =>
                        updatePlan((d) => {
                          d.pages.services.intro = e.target.value;
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                    />
                  </div>
                  {plan.pages.services.items.map((srv, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                    >
                      <label htmlFor={`srv-t-${idx}`} className="block text-xs font-semibold">
                        Service {idx + 1} — Titre
                      </label>
                      <input
                        id={`srv-t-${idx}`}
                        value={srv.title}
                        onChange={(e) =>
                          updatePlan((d) => {
                            d.pages.services.items[idx].title = e.target.value;
                          })
                        }
                        className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                      />
                      <label htmlFor={`srv-d-${idx}`} className="block text-xs font-semibold">
                        Description
                      </label>
                      <textarea
                        id={`srv-d-${idx}`}
                        rows={2}
                        value={srv.description}
                        onChange={(e) =>
                          updatePlan((d) => {
                            d.pages.services.items[idx].description = e.target.value;
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                      />
                    </div>
                  ))}
                </>
              ) : route.page === 'contact' ? (
                <>
                  <h3 className="text-sm font-bold text-slate-900">Page : Contact</h3>
                  {(
                    [
                      { k: 'title', label: 'Titre' },
                      { k: 'address', label: 'Adresse' },
                      { k: 'phone', label: 'Téléphone' },
                      { k: 'email', label: 'E-mail' },
                      { k: 'hours', label: 'Horaires' },
                    ] as const
                  ).map(({ k, label }) => (
                    <div key={k} className="space-y-1">
                      <label htmlFor={`ed-cnt-${k}`} className="text-xs font-semibold">
                        {label}
                      </label>
                      <input
                        id={`ed-cnt-${k}`}
                        value={plan.pages.contact[k]}
                        onChange={(e) =>
                          updatePlan((d) => {
                            d.pages.contact[k] = e.target.value;
                          })
                        }
                        className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                      />
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <h3 className="text-sm font-bold text-slate-900">Page : Accueil</h3>
                  <div className="space-y-1">
                    <label htmlFor="ed-h-t" className="text-xs font-semibold">
                      Titre principal
                    </label>
                    <input
                      id="ed-h-t"
                      value={plan.pages.accueil.title}
                      onChange={(e) =>
                        updatePlan((d) => {
                          d.pages.accueil.title = e.target.value;
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="ed-h-s" className="text-xs font-semibold">
                      Sous-titre
                    </label>
                    <textarea
                      id="ed-h-s"
                      rows={4}
                      value={plan.pages.accueil.subtitle}
                      onChange={(e) =>
                        updatePlan((d) => {
                          d.pages.accueil.subtitle = e.target.value;
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="ed-h-cta" className="text-xs font-semibold">
                      Texte du bouton principal
                    </label>
                    <input
                      id="ed-h-cta"
                      value={plan.pages.accueil.ctaLabel}
                      onChange={(e) =>
                        updatePlan((d) => {
                          d.pages.accueil.ctaLabel = e.target.value;
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <p className="text-xs text-slate-500">
                    Cliquez sur À propos, Services ou Contact dans l’aperçu à droite pour modifier
                    leurs textes.
                  </p>
                </>
              )}
            </div>
          )}

          {editorTab === 'images' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-500">
                Formats acceptés : PNG, JPG ou SVG (2 Mo max). Ajoutez toujours un texte alternatif.
              </p>
              <div className="space-y-2">
                <label htmlFor="img-hero" className="block text-xs font-semibold">
                  Image principale (Accueil)
                </label>
                <input
                  id="img-hero"
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                  onChange={(e) => handleSectionImageUpload('accueil', e)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
                {plan.pages.accueil.image && (
                  <button
                    type="button"
                    onClick={() =>
                      updatePlan((d) => {
                        d.pages.accueil.image = '';
                      })
                    }
                    className="text-xs font-medium text-red-700 underline cursor-pointer"
                  >
                    Revenir à l’illustration par défaut
                  </button>
                )}
                <label htmlFor="img-hero-alt" className="block text-xs font-semibold">
                  Texte alternatif (Accueil)
                </label>
                <input
                  id="img-hero-alt"
                  value={plan.pages.accueil.imageAlt}
                  onChange={(e) =>
                    updatePlan((d) => {
                      d.pages.accueil.imageAlt = e.target.value;
                    })
                  }
                  className="min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>

              <hr className="border-slate-200" />

              <div className="space-y-2">
                <label htmlFor="img-about" className="block text-xs font-semibold">
                  Image de présentation (À propos)
                </label>
                <input
                  id="img-about"
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                  onChange={(e) => handleSectionImageUpload('apropos', e)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
                {plan.pages.apropos.image && (
                  <button
                    type="button"
                    onClick={() =>
                      updatePlan((d) => {
                        d.pages.apropos.image = '';
                      })
                    }
                    className="text-xs font-medium text-red-700 underline cursor-pointer"
                  >
                    Revenir à l’illustration par défaut
                  </button>
                )}
                <label htmlFor="img-about-alt" className="block text-xs font-semibold">
                  Texte alternatif (À propos)
                </label>
                <input
                  id="img-about-alt"
                  value={plan.pages.apropos.imageAlt}
                  onChange={(e) =>
                    updatePlan((d) => {
                      d.pages.apropos.imageAlt = e.target.value;
                    })
                  }
                  className="min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>
          )}
        </MotionBlock>

        {/* Right Gallery Preview Frame */}
        <MotionBlock
          variant="scale"
          delay={0.12}
          className="studio-surface overflow-hidden rounded-2xl xl:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-4 py-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              </div>
              <div className="truncate rounded-md border border-slate-200 bg-white px-3 py-1 font-mono text-xs text-slate-600">
                {domainUrl}
              </div>
            </div>

            <div
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
              role="group"
              aria-label="Format d'aperçu"
            >
              <button
                type="button"
                onClick={() => setDevice('desktop')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all cursor-pointer ${
                  device === 'desktop' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ordinateur</span>
              </button>
              <button
                type="button"
                onClick={() => setDevice('mobile')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all cursor-pointer ${
                  device === 'mobile' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mobile</span>
              </button>
            </div>
          </div>

          <div className="studio-dot-stage flex min-h-[640px] justify-center p-4 sm:p-5">
            <div
              className={`w-full overflow-hidden rounded-xl border border-slate-900/12 bg-white shadow-xl transition-[max-width] duration-300 ${
                device === 'mobile' ? 'max-w-[390px]' : 'max-w-full'
              }`}
            >
              <GeneratedSiteView
                site={site}
                route={route}
                onRouteChange={onRouteChange}
                cart={cart}
                onAddToCart={onAddToCart}
                onUpdateCartQty={onUpdateCartQty}
                onRemoveFromCart={onRemoveFromCart}
                onPlaceOrder={onPlaceOrder}
                onToast={onToast}
                lastOrderConfirmation={lastOrderConfirmation}
              />
            </div>
          </div>
        </MotionBlock>
      </div>
    </div>
  );
}
