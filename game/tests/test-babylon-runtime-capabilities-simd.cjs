'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

test('detectBrowserCapabilities reports explicit SIMD true/false/not-tested', async () => {
  const mod = await import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/runtime-capabilities.mjs')).href);
  const base = {
    webgl2: true,
    webAssembly: true,
    worker: true,
    sharedArrayBuffer: false,
    crossOriginIsolated: false,
    hardwareConcurrency: 8,
  };
  assert.equal(mod.detectBrowserCapabilities(base).simd, 'not-tested');
  assert.equal(mod.detectBrowserCapabilities({...base, simd: true}).simd, true);
  assert.equal(mod.detectBrowserCapabilities({...base, simd: false}).simd, false);
  const simdMod = await import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/wasm-simd.mjs')).href);
  const live = simdMod.supportsWasmSimd();
  assert.equal(typeof live, 'boolean');
  // Node process usually has WASM SIMD; either way the probe must be deterministic.
  assert.equal(simdMod.supportsWasmSimd(), live);
});
