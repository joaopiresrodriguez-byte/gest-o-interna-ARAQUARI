import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        // Injetar o manifesto no index.html automaticamente
        injectRegister: 'auto',
        // O SW gerado pelo Workbox fica em /sw.js
        filename: 'sw.js',

        manifest: {
          id: '/',
          name: 'SIGORA — Gestão Interna',
          short_name: 'SIGORA',
          description: 'SIGORA — Plataforma White-Label de Prontidão & Operações. Gestão estratégica, operacional, efetivo, patrimônio e escalas.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'portrait-primary',
          background_color: '#080B1A',
          theme_color: '#131B4D',
          lang: 'pt-BR',
          dir: 'ltr',
          categories: ['productivity', 'utilities', 'government'],
          prefer_related_applications: false,
          icons: [
            {
              src: '/icons/icon-72x72.png',
              sizes: '72x72',
              type: 'image/png',
            },
            {
              src: '/icons/icon-96x96.png',
              sizes: '96x96',
              type: 'image/png',
            },
            {
              src: '/icons/icon-128x128.png',
              sizes: '128x128',
              type: 'image/png',
            },
            {
              src: '/icons/icon-144x144.png',
              sizes: '144x144',
              type: 'image/png',
            },
            {
              src: '/icons/icon-152x152.png',
              sizes: '152x152',
              type: 'image/png',
            },
            {
              src: '/icons/icon-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icons/icon-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-384x384.png',
              sizes: '384x384',
              type: 'image/png',
            },
            {
              src: '/icons/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icons/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
          ],
          shortcuts: [
            {
              name: 'Avisos',
              short_name: 'Avisos',
              description: 'Painel de avisos e passagem de plantão',
              url: '/avisos',
              icons: [{ src: '/icons/icon-96x96.png', sizes: '96x96' }],
            },
            {
              name: 'Operacional',
              short_name: 'Operacional',
              description: 'Missões e conferências diárias',
              url: '/operacional',
              icons: [{ src: '/icons/icon-96x96.png', sizes: '96x96' }],
            },
            {
              name: 'B4 – Logística',
              short_name: 'B4',
              description: 'Gestão de patrimônio e viaturas',
              url: '/b4',
              icons: [{ src: '/icons/icon-96x96.png', sizes: '96x96' }],
            },
          ],
        },

        workbox: {
          // Precache todos os assets gerados pelo build (JS, CSS, HTML, ícones)
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,woff,woff2}'],
          globIgnores: ['**/node_modules/**', '**/pdf.worker.min*', '**/pdfExtractor-*', '**/jspdf*', '**/html2canvas*'],

          // Estratégias de cache por tipo de rota
          runtimeCaching: [
            {
              urlPattern: /pdf\.worker.*\.js$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'pdf-worker-cache',
                expiration: {
                  maxEntries: 2,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Fontes do Google: Cache first com validade de 1 ano
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 15,
                  maxAgeSeconds: 60 * 60 * 24 * 365, // 1 ano
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Material Symbols: Cache first, 1 ano
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/css.*Material/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'material-icons-cache',
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Supabase API: Network Only — nunca cachear dados do backend
              urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              // Imagens do app: Stale While Revalidate, max 60 entradas
              urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|ico)$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'images-cache',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30, // 30 dias
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              // Demais assets estáticos: Stale While Revalidate
              urlPattern: /\.(?:js|css|woff|woff2)$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'static-assets-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 7, // 7 dias
                },
              },
            },
          ],

          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
        },

        devOptions: {
          // Habilitar PWA em modo dev para testar
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            supabase: ['@supabase/supabase-js'],
            jspdf: ['jspdf', 'jspdf-autotable'],
            pdfjs: ['pdfjs-dist'],
          },
        },
      },
    },
    test: {
      globals: true,
      environment: 'node',
      envFile: '.env.test',
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
      coverage: {
        provider: 'v8',
        all: true,
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/vite-env.d.ts'],
        reporter: ['text-summary', 'text'],
        // Catraca gradual: sobe conforme a suíte cresce (medido em 2026-12-15).
        thresholds: { lines: 2.0, functions: 1.0, branches: 1.0, statements: 1.9 },
      },
    },
  };
});
