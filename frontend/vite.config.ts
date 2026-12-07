import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { publicSitePagesDev } from './vite.public-site.ts';
import { siteAssetsMeta } from './vite.site-assets.ts';

/**
 * The NestJS backend in dev (backend/.env PORT). The Playwright checks (`e2e/`) run their own
 * backend on another port and point `API_PROXY_TARGET` at it.
 */
const API_TARGET = process.env.API_PROXY_TARGET || 'http://localhost:3001';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Dev only: published sites on http://<sub>.localhost:3000 (step 13).
      publicSitePagesDev(API_TARGET),
      // The runtime and font URLs for the Step 6 preview frame, in index.html (step 38).
      ...siteAssetsMeta(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
          const vanillaDir = path.resolve(import.meta.dirname, 'vanilla');
          const distVanilla = path.resolve(distDir, 'vanilla');
          if (fs.existsSync(distDir) && fs.existsSync(vanillaDir)) {
            fs.cpSync(vanillaDir, distVanilla, { recursive: true, force: true });
          }
        },
      },
    ],
    build: {
      // `.vite/manifest.json`: the server finds the generated sites' hashed files in it (step 38).
      manifest: true,
      // Two pages: the builder, and the published sites' bundle (step 13), which the backend
      // serves on <sub>.<base> hosts from dist/public-site.html and dist/assets/. Since step 38
      // also the generated sites' platform script (`src/site-runtime/`), linked by the pages
      // `renderSitePage()` writes, found through the manifest (key `SITE_RUNTIME_ENTRY`).
      rolldownOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          'public-site': path.resolve(import.meta.dirname, 'public-site.html'),
          'site-runtime': path.resolve(import.meta.dirname, 'src/site-runtime/index.ts'),
          // One stylesheet per theme with its self-hosted fonts (`siteFontsEntry()` in shared).
          ...Object.fromEntries(
            fs
              .readdirSync(path.resolve(import.meta.dirname, 'src/site-runtime/fonts'))
              .filter((file) => file.endsWith('.css'))
              .map((file) => [
                `site-fonts-${file.slice(0, -4)}`,
                path.resolve(import.meta.dirname, 'src/site-runtime/fonts', file),
              ]),
          ),
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // Dev only: forward API calls to the NestJS backend. `xfwd` adds X-Forwarded-Host, so the
      // backend (which trusts loopback proxies) sees the <sub>.localhost host of a public site.
      proxy: {
        '/api': {
          target: API_TARGET,
          changeOrigin: true,
          xfwd: true,
        },
      },
    },
  };
});
