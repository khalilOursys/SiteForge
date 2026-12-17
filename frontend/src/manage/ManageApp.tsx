import type { ApiSite } from '../lib/api';
import { ApiError, fetchCurrentClient, logout, type AuthClient } from '../lib/api';
import {
  ArrowLeft,
  ExternalLink,
  FolderTree,
  LayoutGrid,
  LogOut,
  Package,
  ShoppingBag,
  Store,
  Users,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { AdminLink, hrefUnder, useLocationUnder, type AdminLocation } from '../admin/router';
import { ErrorState, ICON, Loading } from '../admin/ui';
import { manageHref, SITES_DASHBOARD_HREF } from '../lib/manageLinks';
import { SINGLE_SITE } from '../lib/singleSite';
import { CataloguePage } from './CataloguePage';
import { CustomerPage } from './CustomerPage';
import { CustomersPage } from './CustomersPage';
import { fetchManagedSite } from './manageApi';
import { ManageLogin } from './ManageLogin';
import { OrderPage } from './OrderPage';
import { OrdersPage } from './OrdersPage';
import { OverviewPage } from './OverviewPage';

/**
 * A shop's « Gérer » space (step 49, T098 and T054; decisions `shop-management-panel`,
 * `manage-entry`, `manage-pages`, `guest-customers`): a separate React tree at `/sites/<id>/gerer`, loaded only there
 * (`main.tsx`), laid out like the admin panel (a sidebar, a menu on top at 375 px), on the
 * builder's own session: the site's owner only, nothing kept in the browser.
 */

type State =
  | { status: 'checking' }
  | { status: 'error'; message: string }
  | { status: 'out' }
  | { status: 'missing'; message: string }
  | { status: 'in'; client: AuthClient; site: ApiSite };

export interface ManageContext {
  siteId: string;
  site: ApiSite;
  /** `/sites/<id>/gerer/commandes?…` (empty values, `all` and page 1 left out). */
  href: (path: string, params?: Record<string, string | number | undefined>) => string;
}

interface Route {
  title: string;
  section: 'overview' | 'orders' | 'customers' | 'products' | 'categories';
  render: (location: AdminLocation, context: ManageContext) => ReactNode;
}

const UUID = '[0-9a-f-]{36}';
const GUEST_KEY = '[0-9a-f]{32}';

function routeOf(path: string): Route | null {
  if (path === '/') {
    return {
      title: 'Vue d’ensemble',
      section: 'overview',
      render: (_loc, ctx) => <OverviewPage context={ctx} />,
    };
  }
  if (path === '/commandes') {
    return {
      title: 'Commandes',
      section: 'orders',
      render: (loc, ctx) => <OrdersPage context={ctx} params={loc.params} />,
    };
  }
  const order = new RegExp(`^/commandes/(${UUID})$`, 'i').exec(path);
  if (order) {
    return {
      title: 'Commande',
      section: 'orders',
      render: (_loc, ctx) => <OrderPage key={order[1]} context={ctx} orderId={order[1]} />,
    };
  }
  if (path === '/produits') {
    return {
      title: 'Produits',
      section: 'products',
      render: (_loc, ctx) => <CataloguePage key="produits" context={ctx} tab="produits" />,
    };
  }
  if (path === '/categories') {
    return {
      title: 'Catégories',
      section: 'categories',
      render: (_loc, ctx) => <CataloguePage key="categories" context={ctx} tab="categories" />,
    };
  }
  if (path === '/clients') {
    return {
      title: 'Clients',
      section: 'customers',
      render: (loc, ctx) => <CustomersPage context={ctx} params={loc.params} />,
    };
  }
  const account = new RegExp(`^/clients/(${UUID})$`, 'i').exec(path);
  if (account) {
    return {
      title: 'Client',
      section: 'customers',
      render: (_loc, ctx) => (
        <CustomerPage key={account[1]} context={ctx} kind="account" id={account[1]} />
      ),
    };
  }
  const guest = new RegExp(`^/clients/sans-compte/(${GUEST_KEY})$`).exec(path);
  if (guest) {
    return {
      title: 'Client sans compte',
      section: 'customers',
      render: (_loc, ctx) => (
        <CustomerPage key={guest[1]} context={ctx} kind="guest" id={guest[1]} />
      ),
    };
  }
  return null;
}

type IconType = ComponentType<{
  className?: string;
  strokeWidth?: number;
  'aria-hidden'?: boolean | 'true';
}>;

const MENU: { section: Route['section']; label: string; path: string; icon: IconType }[] = [
  { section: 'overview', label: 'Vue d’ensemble', path: '/', icon: LayoutGrid },
  { section: 'orders', label: 'Commandes', path: '/commandes', icon: ShoppingBag },
  { section: 'customers', label: 'Clients', path: '/clients', icon: Users },
  { section: 'products', label: 'Produits', path: '/produits', icon: Package },
  { section: 'categories', label: 'Catégories', path: '/categories', icon: FolderTree },
];

/** The space's state from the API: logged out, missing (404 or a showcase site), or open. */
async function loadSession(siteId: string): Promise<State> {
  const client = await fetchCurrentClient();
  if (!client) return { status: 'out' };
  try {
    const site = await fetchManagedSite(siteId);
    if (site.pack !== 'ecommerce') {
      return {
        status: 'missing',
        message: 'Cet espace est réservé aux sites boutique (Pack 2). Ce site est un site vitrine.',
      };
    }
    return { status: 'in', client, site };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return {
        status: 'missing',
        message:
          'Site introuvable. Il a peut-être été supprimé, ou il appartient à un autre compte.',
      };
    }
    if (error instanceof ApiError && error.status === 401) return { status: 'out' };
    throw error;
  }
}

export default function ManageApp({ siteId }: { siteId: string }) {
  const base = manageHref(siteId);
  const location = useLocationUnder(base);
  const [state, setState] = useState<State>({ status: 'checking' });
  const main = useRef<HTMLElement>(null);

  /** Who is logged in, then the site; only sets state once the API answers. */
  const probe = useCallback(() => {
    loadSession(siteId).then(setState, () =>
      setState({
        status: 'error',
        message: 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.',
      }),
    );
  }, [siteId]);

  useEffect(() => {
    probe();
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    return () => robots.remove();
  }, [probe]);

  const route = state.status === 'in' ? routeOf(location.path) : null;
  const siteName = state.status === 'in' ? state.site.name : '';
  const title = state.status === 'in' ? (route?.title ?? 'Page introuvable') : 'Gérer la boutique';

  useEffect(() => {
    // The exported shop (step 31) carries no SiteForge brand.
    document.title = `${title}${siteName ? ` · ${siteName}` : ''}${SINGLE_SITE ? '' : ' — Atelier Web'}`;
  }, [title, siteName]);

  // Each page change moves the focus to the main content, as a new page load would.
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    main.current?.focus({ preventScroll: true });
  }, [location.path]);

  if (state.status === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-sm">
        <Loading label="Chargement de votre boutique…" />
      </div>
    );
  }
  if (state.status === 'out' && SINGLE_SITE) {
    // The exported shop (step 31): no builder to log in on, so the space has its own form.
    return (
      <ManageLogin
        onLoggedIn={() => {
          setState({ status: 'checking' });
          probe();
        }}
      />
    );
  }
  if (state.status !== 'in') {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4 text-sm text-slate-700">
        <h1 className="m-0 font-display text-[28px] font-bold text-slate-900">Gérer la boutique</h1>
        {state.status === 'error' ? (
          <ErrorState
            message={state.message}
            onRetry={() => {
              setState({ status: 'checking' });
              probe();
            }}
          />
        ) : (
          <p className="m-0">
            {state.status === 'out'
              ? 'Connectez-vous avec le compte qui a créé ce site pour gérer sa boutique.'
              : state.message}
          </p>
        )}
        {!SINGLE_SITE && (
          <a
            href={SITES_DASHBOARD_HREF}
            className="inline-flex min-h-11 items-center font-semibold text-blue-700 hover:underline"
          >
            {state.status === 'out' ? 'Se connecter' : 'Retour à mes sites'}
          </a>
        )}
      </main>
    );
  }

  const context: ManageContext = {
    siteId,
    site: state.site,
    href: (path, params) => hrefUnder(base, path, params),
  };
  const section = route?.section;
  const online = state.site.status === 'published' && state.site.publicUrl;

  return (
    <div className="flex min-h-screen flex-wrap items-stretch bg-slate-50 text-sm leading-normal text-slate-700">
      <a
        href="#manage-main"
        className="sr-only font-semibold text-blue-800 focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3"
      >
        Aller au contenu
      </a>
      <aside className="box-border flex max-w-full flex-[1_1_256px] flex-col gap-7 bg-slate-900 px-4 py-6 text-slate-300">
        <div className="flex items-center gap-3 px-2">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
            <Store className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="font-display text-[19px] leading-tight font-bold [overflow-wrap:anywhere] text-white">
              {state.site.name}
            </span>
            <span className="text-xs text-slate-400">Gérer la boutique</span>
          </div>
        </div>
        <nav aria-label="Gestion de la boutique" className="flex flex-wrap gap-1">
          {MENU.map(({ section: id, label, path, icon: Icon }) => {
            const current = id === section;
            return (
              <AdminLink
                key={id}
                href={context.href(path)}
                aria-current={current ? 'page' : undefined}
                className={`box-border flex min-h-11 flex-[1_1_150px] items-center gap-3 rounded-[10px] px-3 no-underline focus-visible:outline-blue-300 ${
                  current
                    ? 'bg-slate-800 font-semibold text-white'
                    : 'font-medium text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <Icon className={ICON} strokeWidth={1.8} aria-hidden="true" />
                {label}
              </AdminLink>
            );
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-1 border-t border-slate-800 px-2 pt-4">
          <span className="text-xs text-slate-400">Connecté en tant que</span>
          <span className="font-semibold [overflow-wrap:anywhere] text-white">
            {state.client.email}
          </span>
          {online && (
            <a
              href={state.site.publicUrl ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center gap-2.5 font-medium text-slate-300 no-underline hover:text-white focus-visible:outline-blue-300"
            >
              <ExternalLink className={ICON} strokeWidth={1.8} aria-hidden="true" />
              Voir le site
              <span className="sr-only">(nouvel onglet)</span>
            </a>
          )}
          {SINGLE_SITE ? (
            <button
              type="button"
              onClick={() => {
                void logout()
                  .catch(() => undefined)
                  .then(() => setState({ status: 'out' }));
              }}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left font-medium text-slate-300 hover:text-white focus-visible:outline-blue-300"
            >
              <LogOut className={ICON} strokeWidth={1.8} aria-hidden="true" />
              Se déconnecter
            </button>
          ) : (
            <a
              href={SITES_DASHBOARD_HREF}
              className="flex min-h-11 items-center gap-2.5 font-medium text-slate-300 no-underline hover:text-white focus-visible:outline-blue-300"
            >
              <ArrowLeft className={ICON} strokeWidth={1.8} aria-hidden="true" />
              Retour à mes sites
            </a>
          )}
        </div>
      </aside>

      <main
        id="manage-main"
        ref={main}
        tabIndex={-1}
        className="box-border min-w-0 flex-[999_1_560px] px-4 pt-8 pb-12 outline-none sm:px-6"
      >
        <div className="mx-auto flex max-w-[1160px] flex-col gap-6">
          {route ? (
            route.render(location, context)
          ) : (
            <>
              <h1 className="m-0 font-display text-[34px] font-bold text-slate-900">
                Page introuvable
              </h1>
              <p className="m-0 text-slate-600">
                Cette adresse ne correspond à aucune page de l’espace de gestion.{' '}
                <AdminLink href={context.href('/')} className="font-semibold text-blue-700">
                  Revenir à la vue d’ensemble
                </AdminLink>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
