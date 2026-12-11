'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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


test('production Babylon entry restores local runtime and wires visual ambition', async () => {
  const root = path.resolve(__dirname, '..');
  const main = fs.readFileSync(path.join(root, 'babylon-preview', 'main.js'), 'utf8');
  const page = fs.readFileSync(path.join(root, 'babylon-preview.html'), 'utf8');
  assert.match(main, /from '\.\/visual-ambition\.mjs'/);
  assert.match(main, /from '\.\/open-world-view\.mjs'/);
  assert.match(main, /preferVisualRung\(/);
  assert.match(main, /enableAllDomainLayers\(geography,ALL_LAYER_IDS\)/);
  assert.match(main, /window\.valleyOpenWorld/);
  assert.doesNotMatch(main, /cdn\.jsdelivr\.net/);
  assert.match(page, /<option value="high" selected>High detail<\/option>/);
  assert.match(page, /data-world-layer="tiles" checked/);
});


test('environment coordinator does not demote the selected production visual target', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../babylon-preview/environment-coordinator.mjs'), 'utf8');
  assert.match(source, /quality: 'high'/);
  assert.match(source, /quality: qa\?\.qualityPreset \|\| 'high'/);
});


test('production quality rung applies texture detail to PBR and NAIP terrain maps', () => {
  const root = path.resolve(__dirname, '..');
  const main = fs.readFileSync(path.join(root, 'babylon-preview', 'main.js'), 'utf8');
  const geo = fs.readFileSync(path.join(root, 'babylon-preview', 'geo-stage.mjs'), 'utf8');
  assert.match(main, /geography\?\.setTextureQuality\?\.\(rung\)/);
  assert.match(geo, /import \{applyTextureLodHints\} from '\.\/mesh-lod\.mjs'/);
  assert.match(geo, /setTextureQuality\(rung=4\)/);
  assert.match(geo, /terrain\?\.terrain\?\.setTextureQuality\?\.\(level<=5\?'high':'low'\)/);
});

test('late terrain mount inherits the latest adaptive quality rung', () => {
  const root = path.resolve(__dirname, '..');
  const main = fs.readFileSync(path.join(root, 'babylon-preview', 'main.js'), 'utf8');
  const geo = fs.readFileSync(path.join(root, 'babylon-preview', 'geo-stage.mjs'), 'utf8');
  assert.match(main, /getQualityRung:\(\)=>currentRung/);
  assert.match(geo, /getQualityRung=\(\)=>4/);
  assert.match(geo, /Number\(getQualityRung\(\)\)/);
  assert.match(geo, /texture selection must not block world availability/);
});
