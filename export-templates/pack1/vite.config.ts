import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The site's engine (`src/engine/`) is the code SiteForge renders the published site with: its
// imports of `@siteforge/shared` point to the copy in `src/engine/shared/`.
const engine = (path: string) => fileURLToPath(new URL(`./src/engine/${path}`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  // The engine holds every template's HTML: one bundle of about 700 kB (185 kB compressed).
  build: { chunkSizeWarningLimit: 1000 },
  resolve: {
    alias: [
      { find: /^@siteforge\/shared$/, replacement: engine('shared/index.ts') },
      {
        find: /^@siteforge\/shared\/(contact-rules|shop-rules|customer-rules)$/,
        replacement: `${engine('shared')}/$1.ts`,
      },
    ],
  },
});
