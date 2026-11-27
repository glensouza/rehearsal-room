import { defineConfig } from 'vite';
export default defineConfig({
  root: 'client',
  build: { outDir: '../dist', assetsDir: 'app', emptyOutDir: true },
  server: { proxy: Object.fromEntries(['/api', '/assets', '/media', '/library-assets', '/library-media'].map(p => [p, 'http://127.0.0.1:3000'])) },
});
