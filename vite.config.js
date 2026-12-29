import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        navigateFallback: null,
        runtimeCaching: [{
          urlPattern: ({ request }) => request.mode === 'navigate',
          handler: 'NetworkOnly',
          options: {
            fetchOptions: { cache: 'no-cache' },
            precacheFallback: { fallbackURL: 'index.html' },
          },
        }],
      },
      manifest: {
        name: '掌握 · 本地智能刷题',
        short_name: '掌握刷题',
        theme_color: '#122033',
        background_color: '#f7f9fc',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
    }),
  ],
});
