import { defineConfig } from 'vite';
import { resolve } from 'node:path';

/** Offline-first production bundle: relative base, wasm/ktx workers local, no CDN. */
export default defineConfig({
  root: resolve(__dirname),
  base: './',
  publicDir: resolve(__dirname, 'public'),
  assetsInclude: ['**/*.wasm', '**/*.basis', '**/*.ktx2'],
  build: {
    outDir: resolve(__dirname, '../dist-babylon-runtime'),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      input: resolve(__dirname, 'index.html'),
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  server: {
    port: 5174,
    strictPort: true,
  },
  optimizeDeps: {
    exclude: ['@babylonjs/havok'],
  },
});
