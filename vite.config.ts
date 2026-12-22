/// <reference types="vitest/config" />
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { normalizeBasePath } from './src/lib/basePath.ts';

const APP_BASE = normalizeBasePath(process.env.VITE_BASE_PATH);

export default defineConfig({
  base: APP_BASE,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'icons/apple-touch-icon-180x180.png',
        'icons/favicon.ico',
        'icons/icon.svg',
      ],
      manifest: {
        name: 'Reviso',
        short_name: 'Reviso',
        lang: 'fr',
        description:
          'Révisions universitaires hors-ligne (chimie, médecine, sciences)',
        display: 'standalone',
        start_url: APP_BASE,
        scope: APP_BASE,
        theme_color: '#111827',
        background_color: '#ffffff',
        icons: [
          {
            src: 'icons/pwa-64x64.png',
            sizes: '64x64',
            type: 'image/png',
          },
          {
            src: 'icons/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        globIgnores: ['**/decks/**', '**/icons/**'],
        runtimeCaching: [
          {
            urlPattern: /\/decks\/.*\.json$/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'reviso-decks-cache',
              networkTimeoutSeconds: 3,
            },
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
            {
              name: 'vendor-katex',
              test: /node_modules[\\/]katex[\\/]/,
            },
            {
              name: 'vendor-dexie',
              test: /node_modules[\\/](dexie|dexie-react-hooks)[\\/]/,
            },
            {
              name: 'vendor-import',
              test: /node_modules[\\/](zod|papaparse)[\\/]/,
            },
            {
              name: 'vendor-ui',
              test: /node_modules[\\/](lucide-react|@dnd-kit|ts-fsrs)[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    css: false,
    alias: {
      'virtual:pwa-register/react': path.resolve(
        import.meta.dirname,
        'src/test/pwaRegisterMock.ts',
      ),
    },
  },
});
