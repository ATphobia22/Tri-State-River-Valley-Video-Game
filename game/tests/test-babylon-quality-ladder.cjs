'use strict';
/* Phase 3 quality ladder + governor + fixed stepper (Row 19).
 * The five named presets keep their exact values (browser suite
 * contract: low terrainResolution 65, high 193, cinematic 257). */
const test = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const preview = path.join(root, 'babylon-preview');
const mod = (name) => import(pathToFileURL(path.join(preview, name)).href);

test('quality presets keep their exact values (suite contract)', async () => {
  const {resolve, SETTINGS} = await mod('quality.mjs');
  assert.equal(Object.keys(SETTINGS).length, 5, 'exactly five presets');
  assert.deepEqual(Object.keys(SETTINGS).sort(), ['cinematic', 'high', 'low', 'medium', 'ultra']);
  assert.equal(resolve('low').terrainResolution, 65, 'low terrainResolution 65');
  assert.equal(resolve('high').terrainResolution, 193, 'high terrainResolution 193');
  assert.equal(resolve('cinematic').terrainResolution, 257, 'cinematic terrainResolution 257');
  assert.equal(resolve('bogus').name, 'high', 'unknown preset resolves to the production visual target');
});

test('preset -> rung mapping and rung monotonicity', async () => {
  const {rungForPreset, presetForRung, resolveRung, LADDER_RUNGS} = await mod('quality.mjs');
  assert.equal(LADDER_RUNGS, 11, '11-rung ladder');
  assert.equal(rungForPreset('cinematic'), 0, 'cinematic is rung 0');
  assert.equal(rungForPreset('ultra'), 2, 'ultra is rung 2');
  assert.equal(rungForPreset('high'), 4, 'high is rung 4');
  assert.equal(rungForPreset('medium'), 6, 'medium is rung 6');
  assert.equal(rungForPreset('low'), 9, 'low is rung 9');
  assert.equal(presetForRung(0), 'cinematic', 'rung 0 is cinematic');
  assert.equal(presetForRung(9), 'low', 'rung 9 is low');
  let prev = null;
  for (let r = 0; r < LADDER_RUNGS; r++) {
    const s = resolveRung(r);
    assert.equal(s.rung, r, 'rung ' + r + ' resolves to itself');
    if (prev) {
      assert.ok(s.hardwareScaling >= prev.hardwareScaling, 'hardwareScaling non-decreasing with rung (rung ' + r + ')');
      assert.ok(s.shadowMap <= prev.shadowMap, 'shadowMap non-increasing with rung (rung ' + r + ')');
      assert.ok(s.terrainResolution <= prev.terrainResolution, 'terrainResolution non-increasing with rung (rung ' + r + ')');
    }
    prev = s;
  }
  assert.equal(resolveRung(10).shadowCascades, 0, 'cheapest rung has no shadows');
  assert.equal(resolveRung(0).waterTier, 'high', 'cinematic rung gets WaterMaterial');
  assert.equal(resolveRung(6).waterTier, 'low', 'medium rung gets the cheap water shader');
});

test('governor hysteresis: down after ~2 s below 28 fps, up after ~5 s above 55 fps, one rung per change', async () => {
  const {createQualityGovernor} = await mod('frame-supervisor.mjs');
  let nowMs = 0;
  const changes = [];
  const gov = createQualityGovernor({
    rung: 6,
    now: () => nowMs,
    onRungChange: (rung) => changes.push({rung, at: nowMs}),
  });
  // 1 s at 20 fps: no step down yet (needs ~2 s sustained below 28 fps,
  // plus the EMA lag — the governor steps down at ~2.9 s of 20 fps).
  for (let i = 0; i < 20; i++) { nowMs += 50; gov.sample(0.05); }
  assert.equal(changes.length, 0, 'no step-down inside the first second');
  // Another 2 s at 20 fps: exactly one step down.
  for (let i = 0; i < 40; i++) { nowMs += 50; gov.sample(0.05); }
  assert.equal(changes.length, 1, 'one step down after ~2 s below 28 fps');
  assert.equal(changes[0].rung, 7, 'stepped down one rung (6 -> 7)');
  // Immediate recovery to 60 fps: no step up for ~5 s.
  for (let i = 0; i < 200; i++) { nowMs += 16.7; gov.sample(1 / 60); }
  assert.equal(changes.length, 1, 'no step-up inside the first ~3.3 s above 55 fps');
  for (let i = 0; i < 200; i++) { nowMs += 16.7; gov.sample(1 / 60); }
  assert.equal(changes.length, 2, 'one step up after ~5 s above 55 fps');
  assert.equal(changes[1].rung, 6, 'stepped back up one rung (7 -> 6)');
  // setRung jumps directly (user preset change).
  gov.setRung(2);
  assert.equal(gov.rung, 2, 'setRung jumps to the preset rung');
});

test('GPU-string initial tier: weak GPUs start cheap, unknown GPUs take the preset', async () => {
  const {initialRungForRenderer} = await mod('quality.mjs');
  assert.ok(initialRungForRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero))', {preset: 'high'}) >= 9,
    'SwiftShader starts at rung >= 9');
  assert.ok(initialRungForRenderer('ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0)', {preset: 'high'}) >= 9,
    'Intel HD 4000 starts at rung >= 9');
  assert.equal(initialRungForRenderer('ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified)', {preset: 'high'}), 4,
    'Apple M1 takes the high preset rung 4');
  assert.equal(initialRungForRenderer('Some Unknown Renderer 9000', {preset: 'medium'}), 6,
    'unknown GPU takes the preset rung');
  assert.ok(initialRungForRenderer('ANGLE (Qualcomm, Adreno (TM) 618)', {preset: 'cinematic'}) >= 9,
    'Adreno 6xx starts cheap even on the cinematic preset');
});

test('fixed stepper: 30 Hz cadence, alpha in [0,1], spiral-of-death guard', async () => {
  const {createFixedStepper} = await mod('frame-supervisor.mjs');
  let stepped = 0;
  const stepper = createFixedStepper({rateHz: 30, maxStepsPerFrame: 4, step: () => { stepped++; }});
  const r1 = stepper.advance(1 / 30);
  assert.equal(r1.steps, 1, 'one step per 33 ms');
  assert.equal(stepped, 1, 'step callback ran once');
  assert.ok(r1.alpha >= 0 && r1.alpha <= 1, 'alpha in [0,1]');
  // A 1 s stall runs at most 4 steps, then discards the backlog.
  const r2 = stepper.advance(1);
  assert.equal(r2.steps, 4, 'spiral guard caps steps at 4 per frame');
  assert.equal(stepper.stepsRun, 5, '5 steps total');
  const r3 = stepper.advance(0.01);
  assert.equal(r3.steps, 0, 'backlog discarded, no catch-up storm');
});
