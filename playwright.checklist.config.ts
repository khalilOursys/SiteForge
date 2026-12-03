import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Step 19 (T029): the backend test checklist (`docs/qa/checklist-backend.md`) run by Playwright
// (decision `test-driver`). Same stack as `npm run e2e` (API :3201 with the stub generator, Vite
// :3200), reused when already running. Each test records one result per checklist item in
// e2e/.output/checklist/<project>.json; `npx tsx e2e/checklist/report.ts` prints them.
// Run: npx playwright test -c playwright.checklist.config.ts [--project desktop-1280]
export default defineConfig({
  ...base,
  testMatch: /checklist[/\\].*\.check\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 300_000,
  globalSetup: undefined,
  reporter: [['list']],
  use: { ...base.use, actionTimeout: 15_000, navigationTimeout: 30_000 },
  // The API's output goes to e2e/.api.log, which item 4.7 reads (generator name, no API key).
  webServer: (Array.isArray(base.webServer) ? base.webServer : []).map((server) => ({
    ...server,
    command: server.env?.SITE_GENERATOR ? `${server.command} > e2e/.api.log 2>&1` : server.command,
    reuseExistingServer: true,
  })),
});
