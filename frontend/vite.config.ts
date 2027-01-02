import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';

import {
  API_CACHE_NAME,
  isCacheableApiRead,
  isReportRead,
  markCachedResponse,
} from './src/lib/offline/apiCache.ts';

const BACKEND = process.env.VITE_DEV_API ?? 'http://localhost:8000';

// Kanonische Versions-Quelle ist ``.release-please-manifest.json`` im
// Repo-Root (von release-please gepflegt). frontend/package.json wird
// NICHT gebumpt und taugt deshalb nicht. Fallback auf "dev", falls die
// Datei in einem ungewoehnlichen Setup fehlt — kein Build-Fail.
function readAppVersion(): string {
  try {
    const manifest = JSON.parse(
      fs.readFileSync(
        path.resolve(import.meta.dirname, '../.release-please-manifest.json'),
        'utf-8',
      ),
    ) as Record<string, string>;
    return manifest['.'] ?? 'dev';
  } catch {
    return 'dev';
  }
}
const APP_VERSION = readAppVersion();

/** Große Bibliotheken, die erst die Seite laden darf, die sie braucht. */
const LAZY_CHUNKS = ['recharts', 'leaflet'];

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [
    {
      name: 'inject-font-preload',
      // Nach build: in der erzeugten index.html die emittierten WOFF2-Hashes
      // für die Schriftschnitte 400 + 600 als <link rel="preload"> in den <head>
      // einsetzen. So bleibt der Hash auch nach Re-Builds korrekt.
      transformIndexHtml: {
        order: 'post' as const,
        handler(html, ctx) {
          if (!ctx.bundle) return html; // dev: kein Hash, skip
          // Nur .woff2 — der Filter im Patch matchte ueber includes() auch
          // die .woff-Fallbacks und liess den Browser sie mit dem falschen
          // type="font/woff2"-Hint laden (doppelte Bytes Above-the-Fold).
          const fonts = Object.keys(ctx.bundle).filter(
            (f) =>
              f.endsWith('.woff2') &&
              (f.includes('atkinson-hyperlegible-next-latin-400-normal') ||
                f.includes('atkinson-hyperlegible-next-latin-600-normal')),
          );
          const tags = fonts
            .map(
              (f) =>
                `    <link rel="preload" as="font" type="font/woff2" crossorigin href="/${f}" />`,
            )
            .join('\n');
          return html.replace('</head>', `${tags}\n  </head>`);
        },
      },
    },
    {
      name: 'check-start-bundle',
      // Bricht den Build ab, wenn Diagramme oder Karten schon beim Start der App
      // geladen würden. Das fällt sonst nicht auf: Alles funktioniert, nur langsamer.
      generateBundle(_options, bundle) {
        const pending = Object.values(bundle).flatMap((file) =>
          file.type === 'chunk' && file.isEntry ? [file.fileName] : [],
        );
        const seen = new Set<string>();
        for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
          const file = bundle[name];
          if (seen.has(name) || file?.type !== 'chunk') continue;
          seen.add(name);
          if (LAZY_CHUNKS.includes(file.name)) {
            this.error(`Der Chunk "${file.name}" gehört nicht ins Startpaket.`);
          }
          pending.push(...file.imports);
        }
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Manifest liegt schon unter public/ — wir lassen ihn da und
      // referenzieren ihn nur, statt ihn doppelt zu generieren.
      manifest: false,
      // Workbox-Caching: assets per Precache, OSM/Esri-Tiles + API-GETs
      // mit Runtime-Cache. Schreib-Endpoints werden NICHT gecached
      // (siehe `dontCacheBustURLsMatching` und `urlPattern`-Filter).
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.tile\.openstreetmap\.org\/.*$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'osm-tiles',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            urlPattern: /^https:\/\/server\.arcgisonline\.com\/.*$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'esri-tiles',
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            // Muss vor der allgemeinen Regel stehen: die erste passende gilt.
            urlPattern: isReportRead,
            handler: 'NetworkFirst',
            options: {
              cacheName: API_CACHE_NAME,
              networkTimeoutSeconds: 30,
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
              plugins: [{ cachedResponseWillBeUsed: markCachedResponse }],
            },
          },
          {
            // Nur JSON-Lesedaten der App; Downloads, Fotos und Auth nie.
            urlPattern: isCacheableApiRead,
            handler: 'NetworkFirst',
            options: {
              cacheName: API_CACHE_NAME,
              networkTimeoutSeconds: 5,
              // Offline-Lesemodus: Einträge lange behalten, damit unterwegs
              // (Server nur im Heimnetz erreichbar) der letzte bekannte Stand
              // angezeigt werden kann. NetworkFirst fragt online IMMER zuerst
              // den Server — die lange TTL ändert am Online-Verhalten nichts,
              // sie bestimmt nur, wie alt ein Cache-FALLBACK sein darf.
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [200] },
              plugins: [{ cachedResponseWillBeUsed: markCachedResponse }],
            },
          },
        ],
      },
      // Tests / Storybook brauchen den SW nicht — und `npm run dev` lädt
      // ihn nur, wenn `devOptions.enabled=true`. Wir lassen ihn aus,
      // damit dev und Tests deterministisch sind.
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: BACKEND,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: '../backend/src/meters/static',
    emptyOutDir: true,
    // Source-Maps in Produktion AUS — exposiert sonst die unminifizierte
    // Komponentenstruktur im public Repo. Für Dev (`pnpm dev`) erzeugt Vite
    // ohnehin transparente Maps zur Laufzeit.
    sourcemap: false,
    rolldownOptions: {
      output: {
        // Vendor-Chunks separieren, damit App-Updates nicht den Browser-Cache
        // der schweren Libraries (recharts, leaflet) invalidieren. Die hier
        // gelisteten Pakete bekommen jeweils einen eigenen, langlebigen Chunk.
        // (Vite 8 bündelt mit Rolldown — die Objekt-Form von ``manualChunks``
        // gibt es dort nicht mehr, ``codeSplitting.groups`` ersetzt sie.)
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
              // Eine Gruppe nimmt ihre Abhängigkeiten mit. Ohne Vorrang landete React
              // im recharts-Chunk, und jeder Start der App lud die Diagramme mit.
              priority: 1,
            },
            { name: 'recharts', test: /[\\/]node_modules[\\/]recharts[\\/]/ },
            {
              name: 'leaflet',
              test: /[\\/]node_modules[\\/](leaflet|react-leaflet|@react-leaflet[\\/]core)[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/tests/setup.ts'],
    css: true,
    // pool=threads statt des Defaults forks: Tinypool 1.1 + Node 24 +
    // jsdom crashen den fork-Worker beim Spinup mancher Komponenten
    // (Detail-Page mit Recharts-Imports, mehrere vi.mock-Hoists). Threads
    // umgehen das. Falls eine Test-Datei tatsaechlich Worker-Isolation
    // braucht (rare), kann sie das per docblock-Kommentar beantragen.
    pool: 'threads',
  },
});
