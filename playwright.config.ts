import path from 'node:path';
import { defineConfig } from '@playwright/test';

// Browser checks of step 18 (decision `ui-check-tool`): the builder and sample generated sites at
// 375 px (phone) and 1280 px (desktop), with screenshots and axe. They start their own backend and
// Vite on other ports than `npm run dev` (3201 and 3200), with the stub generator (no Gemini
// quota), and their own DATA_DIR. They need the local PostgreSQL (backend/.env DATABASE_URL); the
// accounts they create (`e2e-…@siteforge.test`) are deleted at the end. See e2e/README.md.

export const E2E_WEB_PORT = 3200;
export const E2E_API_PORT = 3201;
const root = import.meta.dirname;

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e/.output/test-results',
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  // 4 min: the step 35 pages are taller (longer full-page audits), Step 6 has a Design round trip,
  // and starting the browser alone took over a minute on the dev machine under load.
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 2,
  reporter: [['list'], ['html', { outputFolder: 'e2e/.output/report', open: 'never' }]],
  use: {
    baseURL: `http://localhost:${E2E_WEB_PORT}`,
    locale: 'fr-FR',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'mobile-375',
      use: {
        browserName: 'chromium',
        viewport: { width: 375, height: 812 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop-1280',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: [
    {
      // `nest start` compiles to backend/dist first, like `npm run start -w backend`.
      command: 'npm run build -w shared && npm run start -w backend',
      url: `http://127.0.0.1:${E2E_API_PORT}/api/health`,
      cwd: root,
      // 5 min: `nest start` compiles the backend first (2 min alone on the dev machine under load).
      timeout: 300_000,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
      env: {
        PORT: String(E2E_API_PORT),
        SITE_GENERATOR: 'stub',
        SITES_BASE_URL: `http://localhost:${E2E_WEB_PORT}`,
        // Stripe's return links (step 45): back to this run's builder, not to :3000.
        BUILDER_URL: `http://localhost:${E2E_WEB_PORT}`,
        DATA_DIR: path.join(root, 'e2e', '.data'),
        // Step 28: e-mails are written to e2e/.data/emails/, never sent, whatever backend/.env says.
        BREVO_API_KEY: '',
      },
    },
    {
      command: `npx vite --port ${E2E_WEB_PORT} --strictPort --host 127.0.0.1 --bypass-lock`,
      url: `http://127.0.0.1:${E2E_WEB_PORT}/`,
      cwd: path.join(root, 'frontend'),
      timeout: 60_000,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
      env: { API_PROXY_TARGET: `http://127.0.0.1:${E2E_API_PORT}` },
    },
  ],
});
