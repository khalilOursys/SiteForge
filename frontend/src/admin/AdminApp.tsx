import type { AdminAccount } from '@siteforge/shared';
import { Globe, KeyRound, LayoutGrid, List, LogOut, ShieldCheck, Users } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { adminLogout, fetchAdmin, onAdminSessionLost } from './adminApi';
import { LoginPage, PasswordPage } from './AuthPages';
import { ClientPage } from './ClientPage';
import { ClientsPage } from './ClientsPage';
import { JournalPage } from './JournalPage';
import { OverviewPage } from './OverviewPage';
import { AdminLink, adminHref, navigate, useAdminLocation, type AdminLocation } from './router';
import { SitesPage } from './SitesPage';
import { ErrorState, ICON, Loading } from './ui';

/**
 * The platform admin panel (step 40, T075; decisions `admin-ui`, `admin-ui-design`): a separate
 * React tree at /admin, loaded only there (`main.tsx`), with its own login on the admin session
 * (`sf_admin` cookie). Nothing in the builder links to it.
 */

type Session =
  | { status: 'checking' }
  | { status: 'error'; message: string }
  | { status: 'out'; notice: string }
  | { status: 'in'; admin: AdminAccount };

interface Route {
  title: string;
  /** Which menu entry is current. */
  section: 'overview' | 'clients' | 'sites' | 'journal' | 'password';
  render: (location: AdminLocation, admin: AdminAccount) => ReactNode;
}

const UUID = '[0-9a-f-]{36}';

function routeOf(path: string): Route | null {
  if (path === '/')
    return { title: 'Vue d’ensemble', section: 'overview', render: () => <OverviewPage /> };
  if (path === '/clients') {
    return {
      title: 'Clients',
      section: 'clients',
      render: (loc) => <ClientsPage params={loc.params} />,
    };
  }
  const client = new RegExp(`^/clients/(${UUID})$`, 'i').exec(path);
  if (client) {
    return {
      title: 'Fiche client',
      section: 'clients',
      render: (_loc, admin) => <ClientPage key={client[1]} clientId={client[1]} admin={admin} />,
    };
  }
  if (path === '/sites') {
    return { title: 'Sites', section: 'sites', render: (loc) => <SitesPage params={loc.params} /> };
  }
  if (path === '/journal') {
    return {
      title: 'Journal des actions',
      section: 'journal',
      render: (loc) => <JournalPage params={loc.params} />,
    };
  }
  return null;
}

const MENU: {
  section: Route['section'];
  label: string;
  href: string;
  icon: ComponentType<{
    className?: string;
    strokeWidth?: number;
    'aria-hidden'?: boolean | 'true';
  }>;
}[] = [
  { section: 'overview', label: 'Vue d’ensemble', href: adminHref('/'), icon: LayoutGrid },
  { section: 'clients', label: 'Clients', href: adminHref('/clients'), icon: Users },
  { section: 'sites', label: 'Sites', href: adminHref('/sites'), icon: Globe },
  { section: 'journal', label: 'Journal', href: adminHref('/journal'), icon: List },
];

export default function AdminApp() {
  const location = useAdminLocation();
  const [session, setSession] = useState<Session>({ status: 'checking' });
  const main = useRef<HTMLElement>(null);

  /** Asks the API who is logged in; only sets state once it answers. */
  const probe = useCallback(() => {
    fetchAdmin()
      .then((admin) => setSession(admin ? { status: 'in', admin } : { status: 'out', notice: '' }))
      .catch(() =>
        setSession({
          status: 'error',
          message: 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.',
        }),
      );
  }, []);

  const retry = () => {
    setSession({ status: 'checking' });
    probe();
  };

  useEffect(() => {
    probe();
    // Search engines stay out of the panel.
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    onAdminSessionLost(() =>
      setSession({
        status: 'out',
        notice: 'Votre session a pris fin. Reconnectez-vous pour continuer.',
      }),
    );
    return () => {
      robots.remove();
      onAdminSessionLost(null);
    };
  }, [probe]);

  const route = session.status === 'in' ? routeOf(location.path) : null;
  const passwordPage = location.path === '/mot-de-passe';
  const title =
    session.status !== 'in'
      ? 'Connexion'
      : passwordPage
        ? 'Mot de passe'
        : (route?.title ?? 'Page introuvable');

  useEffect(() => {
    document.title = `Administration · ${title} — Atelier Web`;
  }, [title]);

  // Each page change moves the focus to the main content, as a new page load would.
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    main.current?.focus({ preventScroll: true });
  }, [location.path]);

  if (session.status === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 text-sm text-slate-300">
        <Loading label="Vérification de la session…" />
      </div>
    );
  }
  if (session.status === 'error') {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg items-center px-4 text-sm">
        <ErrorState message={session.message} onRetry={retry} />
      </main>
    );
  }
  if (session.status === 'out') {
    return (
      <LoginPage
        notice={session.notice}
        onLoggedIn={(admin) => {
          setSession({ status: 'in', admin });
          if (location.path === '/mot-de-passe') navigate(adminHref('/'), { replace: true });
        }}
      />
    );
  }

  const admin = session.admin;
  const section = passwordPage ? 'password' : route?.section;
  const logout = async () => {
    await adminLogout().catch(() => undefined);
    setSession({ status: 'out', notice: 'Vous êtes déconnecté.' });
    navigate(adminHref('/'), { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-wrap items-stretch bg-slate-50 text-sm leading-normal text-slate-700">
      <a
        href="#admin-main"
        className="sr-only font-semibold text-blue-800 focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3"
      >
        Aller au contenu
      </a>
      <aside className="box-border flex max-w-full flex-[1_1_256px] flex-col gap-7 bg-slate-900 px-4 py-6 text-slate-300">
        <div className="flex items-center gap-3 px-2">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
            <ShieldCheck className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="font-display text-[19px] leading-tight font-bold text-white">
              Atelier Web
            </span>
            <span className="text-xs text-slate-400">Administration</span>
          </div>
        </div>
        <nav aria-label="Administration" className="flex flex-wrap gap-1">
          {MENU.map(({ section: id, label, href, icon: Icon }) => {
            const current = id === section;
            return (
              <AdminLink
                key={id}
                href={href}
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
          <span className="font-semibold [overflow-wrap:anywhere] text-white">{admin.email}</span>
          <AdminLink
            href={adminHref('/mot-de-passe')}
            aria-current={passwordPage ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-2.5 font-medium no-underline hover:text-white focus-visible:outline-blue-300 ${
              passwordPage ? 'text-white' : 'text-slate-300'
            }`}
          >
            <KeyRound className={ICON} strokeWidth={1.8} aria-hidden="true" />
            Mot de passe
          </AdminLink>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex min-h-11 items-center gap-2.5 bg-transparent p-0 text-left font-medium text-slate-300 hover:text-white focus-visible:outline-blue-300"
          >
            <LogOut className={ICON} strokeWidth={1.8} aria-hidden="true" />
            Se déconnecter
          </button>
        </div>
      </aside>

      <main
        id="admin-main"
        ref={main}
        tabIndex={-1}
        className="box-border min-w-0 flex-[999_1_560px] px-4 pt-8 pb-12 outline-none sm:px-6"
      >
        <div className="mx-auto flex max-w-[1160px] flex-col gap-6">
          {passwordPage ? (
            <PasswordPage
              admin={admin}
              onChanged={(updated) => setSession({ status: 'in', admin: updated })}
            />
          ) : route ? (
            route.render(location, admin)
          ) : (
            <NotFound />
          )}
        </div>
      </main>
    </div>
  );
}

function NotFound() {
  return (
    <>
      <h1 className="m-0 font-display text-[34px] font-bold text-slate-900">Page introuvable</h1>
      <p className="m-0 text-slate-600">
        Cette adresse ne correspond à aucune page de l’administration.{' '}
        <AdminLink href={adminHref('/')} className="font-semibold text-blue-700">
          Revenir à la vue d’ensemble
        </AdminLink>
      </p>
    </>
  );
}
