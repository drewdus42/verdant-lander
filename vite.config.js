import { defineConfig } from 'vite';

const pwaHeaders = {
  'Service-Worker-Allowed': '/',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-cache'
};

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: false
  },
  server: {
    host: true,
    port: 5173,
    headers: pwaHeaders
  },
  preview: {
    host: true,
    port: 4173,
    headers: pwaHeaders
  }
});
