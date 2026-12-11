'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const mod = () => import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/mesh-lod.mjs')).href);

test('screen-coverage bands and material hints export', async () => {
  const {
    MESH_LOD_SCREEN_BANDS, applyScreenCoverageLodLevels, applyFarLodMaterialHints,
    applyTextureLodHints, clearDistanceLodLevels,
  } = await mod();
  assert.ok(MESH_LOD_SCREEN_BANDS.medium > MESH_LOD_SCREEN_BANDS.low);
  const levels = [];
  const root = {
    useLODScreenCoverage: false,
    addLODLevel(v, m) { levels.push([v, m]); },
    getLODLevels() { return levels.map(([, mesh]) => ({mesh})); },
    removeLODLevel() { levels.pop(); },
  };
  applyScreenCoverageLodLevels(root, {medium: 'm', low: 'l', impostor: 'i'}, MESH_LOD_SCREEN_BANDS);
  assert.equal(root.useLODScreenCoverage, true);
  assert.ok(levels.length >= 3);
  const mat = {bumpTexture: {}, freeze() { this.frozen = true; }, maxSimultaneousLights: 4};
  applyFarLodMaterialHints(mat);
  assert.equal(mat.bumpTexture, null);
  assert.equal(mat.frozen, true);
  const tex = {anisotropicFilteringLevel: 1};
  applyTextureLodHints(tex, {anisotropic: 8});
  assert.equal(tex.anisotropicFilteringLevel, 8);
  clearDistanceLodLevels(root);
});
