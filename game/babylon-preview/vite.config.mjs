/**
 * Vite production config for the Babylon runtime.
 *
 * Havok WASM (from @babylonjs/havok) must not be pre-bundled by optimizeDeps;
 * the .wasm binary is shipped as a static asset and resolved at init via
 * locateFile in physics-runtime.mjs. Pattern aligned with Babylon community
 * Vite + Havok templates (e.g. eldinor/bp800): exclude the package, include
 * WebAssembly assets, target esnext so modern browsers keep SIMD-capable WASM.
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
    // GitHub Pages project sites parse the whole HTML before first paint.
    // Vite's default modulepreload graph dumped 546 <link> tags into the
    // published index (~60KB of head before the canvas). The entry module
    // still discovers its imports; we only stop advertising the entire
    // Babylon chunk graph up front. Hashed filenames still bust the
    // 600s Pages cache. Relative base './' keeps /Tri-State-River-Valley-Video-Game/ working.
    modulePreload: false,
    rollupOptions: {
      input: 'babylon-preview.html',
    },
  },
};
