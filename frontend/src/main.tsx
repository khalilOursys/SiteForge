import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// The platform admin panel (step 40, T075; decision `admin-ui`) lives at /admin in the same app,
// in its own chunk: the builder never loads it and nothing links to it.
const AdminApp = lazy(() => import('./admin/AdminApp.tsx'));
const isAdminPage = /^\/admin(\/|$)/.test(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  isAdminPage ? (
    <Suspense fallback={null}>
      <AdminApp />
    </Suspense>
  ) : (
    <App />
  ),
);
