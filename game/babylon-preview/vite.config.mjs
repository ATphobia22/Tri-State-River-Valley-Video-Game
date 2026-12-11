/**
 * Vite production config for the Babylon runtime.
 *
 * Havok WASM (from @babylonjs/havok) must not be pre-bundled by optimizeDeps;
 * the .wasm binary is shipped as a static asset and resolved at init via
 * locateFile in physics-runtime.mjs. Pattern aligned with Babylon community
 * Vite + Havok templates (e.g. eldinor/bp800): exclude the package, include
 * the WASM asset glob, and target esnext so modern browsers keep SIMD-capable WASM.
 */
export default {
  base: './',
  assetsInclude: ['**/*.wasm'],
  optimizeDeps: {
    exclude: ['@babylonjs/havok'],
  },
  build: {
    target: 'esnext',
    outDir: 'dist-babylon',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: 'babylon-preview.html',
    },
  },
};
