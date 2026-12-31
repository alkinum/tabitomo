import { geoPlugin } from './server/geoPlugin';
import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import UnoCSS from '@unocss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';
import type { PluginOption } from 'vite';

// Missing static files can return the SPA shell with status 200. Validate
// both reads (including old installations) and writes. Workbox serializes
// each callback into the service worker, so keep each one self-contained.
const runtimeFiles = [{
  cacheWillUpdate: async ({ response }: { response: Response }) =>
    response.status === 200 && !/\b(?:html|json|xml)\b/i.test(response.headers.get('Content-Type') ?? '')
      && !/\bno-store\b/i.test(response.headers.get('Cache-Control') ?? '') ? response : null,
  cachedResponseWillBeUsed: async ({ cachedResponse }: { cachedResponse?: Response }) =>
    cachedResponse?.status === 200 && !/\b(?:html|json|xml)\b/i.test(cachedResponse.headers.get('Content-Type') ?? '')
      && !/\bno-store\b/i.test(cachedResponse.headers.get('Cache-Control') ?? '') ? cachedResponse : null,
}];

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    UnoCSS(),
    geoPlugin(),
    {
      name: 'kuromoji-browser-loader',
      enforce: 'pre',
      transform(code, id) {
        // zlibjs publishes a Closure script whose top-level `this` is its CJS
        // export object. Preserve that object when Rolldown converts it to ESM.
        if (id.includes('/zlibjs/bin/gunzip.min.js')) {
          return { code: code.replace('}).call(this);', '}).call(exports);'), map: null };
        }
        if (id.includes('kuromoji') && id.endsWith('/loader/BrowserDictionaryLoader.js')) {
          // Some hosts send .gz as Content-Encoding:gzip, so XHR has already
          // decompressed it. Accept both representations and settle failures.
          return {
            code: code.replace(/var gz = new zlib\.Zlib\.Gunzip\(new Uint8Array\(arraybuffer\)\);\s*var typed_array = gz\.decompress\(\);\s*callback\(null, typed_array\.buffer\);/, `try {
              var bytes = new Uint8Array(arraybuffer);
              var data = bytes[0] === 31 && bytes[1] === 139
                ? new zlib.Zlib.Gunzip(bytes).decompress() : bytes;
              callback(null, data.buffer);
            } catch (error) { callback(error, null); }`),
            map: null,
          };
        }
        // Replace NodeDictionaryLoader with BrowserDictionaryLoader for kuromoji
        if (id.includes('kuromoji') && id.includes('TokenizerBuilder')) {
          return {
            code: code.replace(
              './loader/NodeDictionaryLoader',
              './loader/BrowserDictionaryLoader'
            ),
            map: null
          };
        }
      }
    },
    {
      name: 'configure-response-headers',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          // Add cross-origin isolation headers for local WASM runtimes (SharedArrayBuffer support)
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');

          // Serve kuromoji .gz files with proper headers
          if (req.url?.includes('/kuromoji/dict/') && req.url?.endsWith('.gz')) {
            // Don't let the browser auto-decompress
            res.setHeader('Content-Type', 'application/gzip');
            res.setHeader('Content-Encoding', 'identity');
          }

          next();
        });
      }
    },
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['kuromoji/dict/*.gz'],
      pwaAssets: {
        config: true,
        overrideManifestIcons: true,
      },
      manifest: {
        name: 'tabitomo · Travel Companion',
        short_name: 'tabitomo',
        description: 'Plan a day, explore nearby places and practice local conversations with your travel companion.',
        theme_color: '#f2f2f7',
        background_color: '#f2f2f7',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/app',
      },
      workbox: {
        skipWaiting: false,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,woff,woff2,wasm}'],
        globIgnores: [
          // Local PP-OCR pulls large ONNX/OpenCV assets. Keep them lazy and cache on demand.
          '**/vendor-ocr-*.js',
          '**/localPpocrWorker-*.js',
          '**/worker-entry-*.js',
          '**/ort.bundle.min-*.js',
          '**/ort-*.wasm',
          // Keep the optional map renderer out of the first install. Tiles are never precached.
          '**/openMap-*.{js,css}',
          // The app provides the speech library. Only model data comes from the configured directory.
          '**/sherpa-onnx-*.js',
          '**/sherpa-onnx-*.wasm',
          '**/sherpa-onnx-*.data',
          '**/*.onnx',
          '**/tokens.txt',
        ],
        runtimeCaching: [
          {
            // The old translator can reload its cached HTML before the new
            // worker takes control. The new entry is already in the precache.
            urlPattern: ({ sameOrigin, url, request }) => sameOrigin && !url.search
              && request.destination === 'script' && !request.headers.has('Authorization')
              && !request.headers.has('Range') && /^\/assets\/index-[\w-]+\.js$/.test(url.pathname),
            handler: 'NetworkOnly',
            options: {
              plugins: [{
                fetchDidSucceed: async ({ response }: { response: Response }) => {
                  if (!response.ok || /\bhtml\b/i.test(response.headers.get('Content-Type') ?? '')) {
                    throw new Error('App entry is no longer available');
                  }
                  return response;
                },
              }],
              precacheFallback: { fallbackURL: '/recover-entry.js' },
            },
          },
          {
            urlPattern: ({ sameOrigin, url, request }) => sameOrigin && !url.search
              && !request.headers.has('Authorization') && !request.headers.has('Range')
              && /^\/assets\/openMap-[\w-]+\.(?:js|css)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-renderer',
              expiration: { maxEntries: 4, maxAgeSeconds: 30 * 24 * 60 * 60 },
              plugins: runtimeFiles,
            },
          },
          {
            urlPattern: ({ url, request, sameOrigin }) => !request.headers.has('Range')
              && !request.headers.has('Authorization') && !url.search && (
                (sameOrigin && /^\/assets\/sherpa-onnx-[\w-]+\.(?:wasm|js)$/.test(url.pathname))
                || (request.credentials === 'omit' && /\/(?:tokens\.txt|(?:encoder|decoder|model|silero_vad)\.onnx)$/.test(url.pathname))
              ),
            handler: 'CacheFirst',
            options: {
              cacheName: 'local-asr-runtime-cache-v2',
              expiration: {
                maxEntries: 24,
                maxAgeSeconds: 30 * 24 * 60 * 60 // 30 days
              },
              plugins: runtimeFiles,
            }
          },
          {
            urlPattern: ({ sameOrigin, url, request }) => sameOrigin && !url.search
              && !request.headers.has('Authorization') && !request.headers.has('Range')
              && /^\/assets\/(?:vendor-ocr|localPpocrWorker|worker-entry|ort\.bundle\.min)-[\w-]+\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'ocr-runtime-cache',
              expiration: {
                maxEntries: 8,
                maxAgeSeconds: 365 * 24 * 60 * 60 // 1 year
              },
              plugins: runtimeFiles,
            }
          },
          {
            urlPattern: ({ sameOrigin, url, request }) => sameOrigin && !url.search
              && !request.headers.has('Authorization') && !request.headers.has('Range')
              && /^\/kuromoji\/dict\/[\w.-]+\.gz$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'kuromoji-dict-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 365 * 24 * 60 * 60 // 1 year
              },
              plugins: runtimeFiles,
            }
          },
          {
            // Only tabitomo's lazy WebAssembly binaries are eligible.
            urlPattern: ({ sameOrigin, url, request }) => sameOrigin && !url.search
              && !request.headers.has('Authorization') && !request.headers.has('Range')
              && /^\/assets\/(?:ort-wasm-|mozjpeg_enc-|zxing_reader-)[\w-]+\.wasm$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'wasm-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 365 * 24 * 60 * 60 // 1 year
              },
              plugins: runtimeFiles,
            }
          }
        ],
        navigateFallback: '/index.html',
        navigateFallbackAllowlist: [/^\/(?:app(?:\/[^?]*)?|welcome)?(?:\?.*)?$/]
      }
    }),
    // Bundle analyzer - only in analyze mode
    ...(mode === 'analyze' ? [visualizer({
      open: true,
      filename: 'dist/stats.html',
      gzipSize: true,
      brotliSize: true,
    }) as PluginOption] : [])
  ],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, './src') },
      // Local PP-OCR selects backend: 'wasm'. The CPU entry preserves that
      // backend and avoids bundling the unused 25.6 MiB WebGPU/JSEP binary,
      // which exceeds Cloudflare Pages' 25 MiB asset limit.
      { find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/wasm' },
      // Use ESM version of kuroshiro-analyzer-kuromoji
      { find: 'kuroshiro-analyzer-kuromoji', replacement: 'kuroshiro-analyzer-kuromoji/src/index.js' },
      // Provide browser-compatible path module for kuromoji
      { find: 'path', replacement: 'path-browserify' },
    ],
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    include: ['kuromoji', 'kuroshiro-analyzer-kuromoji', 'react', 'react-dom'],
  },
  publicDir: 'public',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    copyPublicDir: true,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          // Keep the runtime stable across routes. Leave secondary React components
          // (translation, Markdown and image tools) in their lazy import graphs.
          if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(id)) {
            return 'vendor-react';
          }

          // AI/ML libraries (heavy, don't use React) - bundle together
          if (id.includes('node_modules/ai/') ||
              id.includes('@ai-sdk/') ||
              id.includes('node_modules/openai/')) {
            return 'vendor-ai';
          }

          // Local PP-OCR dependencies are large and are only needed for image OCR.
          if (id.includes('node_modules/@paddleocr/paddleocr-js/') ||
              id.includes('node_modules/onnxruntime-web/') ||
              id.includes('node_modules/@techstark/opencv-js/') ||
              id.includes('node_modules/clipper-lib/') ||
              id.includes('node_modules/protobufjs/')) {
            return 'vendor-ocr';
          }

          // Utilities used throughout the app
          if (id.includes('clsx') || id.includes('tailwind-merge')) {
            return 'vendor-css-utils';
          }
          if (id.includes('node_modules/zod/')) {
            return 'vendor-zod';
          }

          // Let Vite auto-bundle everything else, including:
          // - QR libraries (dynamically imported)
          // - Japanese libs (dynamically imported)
          // - Image processing (dynamically imported)
          // - Markdown (dynamically imported)
        }
      }
    }
  },
}));
