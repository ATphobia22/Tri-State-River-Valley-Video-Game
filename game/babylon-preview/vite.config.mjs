export default {
  base: './',
  assetsInclude: ['**/*.wasm'],
  build: {
    outDir: 'dist-babylon',
    emptyOutDir: true,
    rollupOptions: {input: 'babylon-preview.html'}
  }
};
