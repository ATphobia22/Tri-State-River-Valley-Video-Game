'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

test('WASM SIMD detector follows validate-probe methodology', async () => {
  const mod = await import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/wasm-simd.mjs')).href);
  assert.equal(typeof mod.supportsWasmSimd, 'function');
  assert.equal(mod.supportsWasmSimd({validate: () => false}), false);
  assert.equal(mod.supportsWasmSimd({validate: () => true}), true);
  assert.equal(mod.supportsWasmSimd({validate: () => { throw new Error('x'); }}), false);
  assert.ok(mod.simdProbeBytes().length > 20);
  assert.match(mod.WASM_SIMD_POLICY.reference, /wasm-feature-detect/);
  assert.equal(mod.WASM_SIMD_POLICY.iosMinimum, '16.4');
});

test('mesh LOD bands scale with quality lodDetailM and keep shell hysteresis', async () => {
  const lod = await import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/mesh-lod.mjs')).href);
  const mid = lod.resolveMeshLodBands(800);
  assert.equal(mid.medium, 45);
  assert.ok(mid.cull > mid.impostor);
  const tight = lod.resolveMeshLodBands(400);
  assert.ok(tight.medium < mid.medium);
  const tile = lod.resolveTileLodRadii(800, 200);
  assert.equal(tile.detailM, 800);
  assert.equal(tile.shellM, 1000);
  // Negative hysteresis is clamped to the minimum band, not thrown.
  const clamped = lod.resolveTileLodRadii(800, -1);
  assert.ok(clamped.shellM > clamped.detailM);
  assert.match(lod.MESH_LOD_POLICY.primaryTownPath, /createTileLodManager/);
});

test('applyDistanceLodLevels calls addLODLevel with distance bands', async () => {
  const lod = await import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/mesh-lod.mjs')).href);
  const calls = [];
  const root = {
    addLODLevel(distance, mesh) { calls.push({distance, mesh}); },
  };
  const medium = {setEnabled() {}};
  const low = {setEnabled() {}};
  const result = lod.applyDistanceLodLevels(root, {
    medium, low, impostor: null, cull: null,
  }, {medium: 40, low: 100, impostor: 200, cull: 400});
  assert.equal(result.applied, 4);
  assert.equal(calls[0].distance, 40);
  assert.equal(calls[0].mesh, medium);
  assert.equal(calls[3].mesh, null);
});
