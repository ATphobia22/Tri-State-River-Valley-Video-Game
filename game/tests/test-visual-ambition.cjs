'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const mod = () => import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/visual-ambition.mjs')).href);

test('policy never refuses layers or locks out cinematic', async () => {
  const {VISUAL_AMBITION_POLICY, PRODUCTION_VISUAL_TARGET, CINEMATIC_CEILING, VISUAL_DOMAIN_LAYERS} = await mod();
  assert.equal(VISUAL_AMBITION_POLICY.neverRefuseLayers, true);
  assert.equal(VISUAL_AMBITION_POLICY.neverBlankPlayer, true);
  assert.equal(PRODUCTION_VISUAL_TARGET.preset, 'high');
  assert.equal(CINEMATIC_CEILING.preset, 'cinematic');
  assert.ok(VISUAL_DOMAIN_LAYERS.includes('buildings'));
  assert.ok(VISUAL_DOMAIN_LAYERS.includes('river'));
});

test('enableAllDomainLayers turns every layer on', async () => {
  const {enableAllDomainLayers, VISUAL_DOMAIN_LAYERS} = await mod();
  const seen = {};
  const geo = {setLayerVisible(id, v) { seen[id] = v; }};
  const out = enableAllDomainLayers(geo);
  assert.equal(out.applied, VISUAL_DOMAIN_LAYERS.length);
  for (const id of VISUAL_DOMAIN_LAYERS) assert.equal(seen[id], true);
});

test('preferVisualRung keeps high on unknown discrete GPUs', async () => {
  const {preferVisualRung} = await mod();
  assert.equal(preferVisualRung('NVIDIA GeForce RTX 3060', {preset: 'high'}), 4);
  assert.ok(preferVisualRung('Google SwiftShader', {preset: 'high'}) >= 9);
});
