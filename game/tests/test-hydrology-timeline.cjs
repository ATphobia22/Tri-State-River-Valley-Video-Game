const test = require('node:test');
const assert = require('node:assert/strict');
const {createHydrologyTimeline, sampleHydrologyTimeline, toLocalWaterHeight} = require('../babylon-preview/hydrology-timeline.mjs');

function scenario() {
  return {
    schema: 'tri-state-river-valley-hydrology-scenario/v1',
    id: 'design-100yr',
    name: 'Design event',
    kind: 'design-event',
    status: 'candidate',
    verticalReference: {datum: 'NAVD88', geoidModel: 'GEOID18', unit: 'ft', verification: 'unverified'},
    timeSeries: [
      {time: '2026-12-15T00:00:00Z', waterSurfaceElevation: 370, discharge: 100},
      {time: '2026-12-15T01:00:00Z', waterSurfaceElevation: 372, discharge: 140}
    ]
  };
}

test('converts NAVD88 feet to metres and samples exact timestamps', () => {
  const timeline = createHydrologyTimeline(scenario());
  const sample = sampleHydrologyTimeline(timeline, '2026-12-15T00:00:00Z');
  assert.ok(Math.abs(sample.waterSurfaceElevationMeters - 370 * 0.304800609601219) < 1e-10);
  assert.equal(sample.discharge, 100);
});

test('interpolates stage deterministically between samples', () => {
  const timeline = createHydrologyTimeline(scenario());
  const sample = sampleHydrologyTimeline(timeline, '2026-12-15T00:30:00Z');
  assert.ok(Math.abs(sample.waterSurfaceElevationMeters - 371 * 0.304800609601219) < 1e-10);
  assert.equal(sample.discharge, 120);
});

test('does not extrapolate outside scenario time bounds', () => {
  const timeline = createHydrologyTimeline(scenario());
  assert.equal(sampleHydrologyTimeline(timeline, '2026-12-14T23:59:59Z'), null);
  assert.equal(sampleHydrologyTimeline(timeline, '2026-12-15T01:00:01Z'), null);
});

test('rejects non-monotonic timestamps and wrong datums', () => {
  const input = scenario();
  input.timeSeries[1].time = input.timeSeries[0].time;
  assert.throws(() => createHydrologyTimeline(input), /strictly increasing/);
  const wrongDatum = scenario();
  wrongDatum.verticalReference.datum = 'NGVD29';
  assert.throws(() => createHydrologyTimeline(wrongDatum), /NAVD88/);
  const falselyVerified = scenario();
  falselyVerified.status = 'verified';
  assert.throws(() => createHydrologyTimeline(falselyVerified), /vertical-transformation receipt/);
});

test('converts absolute NAVD88 stage to an explicit local render origin', () => {
  const timeline = createHydrologyTimeline(scenario());
  const sample = sampleHydrologyTimeline(timeline, '2026-12-15T00:00:00Z');
  assert.ok(Math.abs(toLocalWaterHeight(sample, 100) - (370 * 0.304800609601219 - 100)) < 1e-10);
  assert.throws(() => toLocalWaterHeight(sample, NaN), /explicit NAVD88 local origin/);
});
