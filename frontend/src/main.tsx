import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { MANAGE_PATH_PATTERN } from './lib/manageLinks.ts';

// The platform admin panel (step 40, T075; decision `admin-ui`) lives at /admin in the same app,
// in its own chunk: the builder never loads it and nothing links to it.
const AdminApp = lazy(() => import('./admin/AdminApp.tsx'));
const isAdminPage = /^\/admin(\/|$)/.test(window.location.pathname);
// A shop's « Gérer » space (step 49, decision `manage-entry`): its own tree and chunk, with the
// builder's login (the `sf_session` cookie), at /sites/<id>/gerer.
const ManageApp = lazy(() => import('./manage/ManageApp.tsx'));
const manageSite = MANAGE_PATH_PATTERN.exec(window.location.pathname)?.[1];

createRoot(document.getElementById('root')!).render(
  isAdminPage ? (
    <Suspense fallback={null}>
      <AdminApp />
    </Suspense>
  ) : manageSite ? (
    <Suspense fallback={null}>
      <ManageApp siteId={manageSite.toLowerCase()} />
    </Suspense>
  ) : (
    <App />
  ),
);
