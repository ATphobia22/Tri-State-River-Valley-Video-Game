/**
 * Vite production config for the Babylon runtime.
 *
 * Havok WASM (from @babylonjs/havok) must not be pre-bundled by optimizeDeps;
 * the WebAssembly binary is emitted as a same-origin asset and resolved by
 * Emscripten's locateFile(file, scriptDirectory) callback in physics-runtime.mjs.
 * Exclude the package from dependency prebundling, include WASM assets, and
 * target esnext so the browser keeps the SIMD-capable module intact.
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
