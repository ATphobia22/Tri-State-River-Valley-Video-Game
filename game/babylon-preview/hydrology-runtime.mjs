/** Verified-only bridge from the canonical NAVD88 timeline to Babylon water and Havok buoyancy. */
import {
  createHydrologyTimeline,
  sampleHydrologyTimeline,
  toLocalWaterHeight
} from './hydrology-timeline.mjs';

const SHA256 = /^[a-f0-9]{64}$/i;
const finite = value => typeof value === 'number' && Number.isFinite(value);

function validateSource(source, label) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    throw new TypeError(label + ' provenance source is required');
  }
  for (const field of ['provider', 'license', 'retrievedAt', 'kind']) {
    if (typeof source[field] !== 'string' || !source[field].trim()) {
      throw new TypeError(label + '.' + field + ' is required');
    }
  }
  if (typeof source.upstreamUrl !== 'string' || !/^https?:\/\//i.test(source.upstreamUrl)) {
    throw new TypeError(label + '.upstreamUrl must be an HTTP(S) URL');
  }
  if (typeof source.sha256 !== 'string' || !SHA256.test(source.sha256)) {
    throw new TypeError(label + '.sha256 must be a SHA-256 digest');
  }
  if (!Number.isSafeInteger(source.byteLength) || source.byteLength <= 0) {
    throw new TypeError(label + '.byteLength must be a positive integer');
  }
  if (!Number.isFinite(Date.parse(source.retrievedAt)) ||
      !/(Z|[+-]\d{2}:?\d{2})$/i.test(source.retrievedAt)) {
    throw new TypeError(label + '.retrievedAt must include an explicit UTC offset');
  }
}

function validateOrigin(origin) {
  if (!origin || typeof origin !== 'object' || Array.isArray(origin)) {
    throw new TypeError('verified NAVD88 local-origin record is required');
  }
  if (origin.datum !== 'NAVD88' || origin.geoidModel !== 'GEOID18' || origin.unit !== 'm') {
    throw new TypeError('local origin must be NAVD88 / GEOID18 in metres');
  }
  if (origin.verification !== 'verified' ||
      typeof origin.transformationReceipt !== 'string' ||
      !origin.transformationReceipt.trim()) {
    throw new TypeError('local origin requires a verified vertical transformation receipt');
  }
  if (!finite(origin.elevationMeters)) {
    throw new TypeError('local origin elevationMeters must be finite');
  }
  if (typeof origin.sourceCrs !== 'string' || !origin.sourceCrs.trim()) {
    throw new TypeError('local origin sourceCrs is required');
  }
  validateSource(origin.source, 'localOrigin.source');
}

export function createHydrologyRuntimeBinding({getGeography, getActivities, onState = null} = {}) {
  if (typeof getGeography !== 'function' || typeof getActivities !== 'function') {
    throw new TypeError('geography and activity accessors are required');
  }
  let timeline = null;
  let origin = null;
  let currentTime = null;
  let lastSample = null;

  function snapshot() {
    return Object.freeze({
      state: timeline ? 'loaded' : 'unloaded',
      scenarioId: timeline?.id ?? null,
      currentTime,
      startTime: timeline ? new Date(timeline.startTime).toISOString() : null,
      endTime: timeline ? new Date(timeline.endTime).toISOString() : null,
      waterSurfaceElevationMeters: lastSample?.waterSurfaceElevationMeters ?? null,
      localWaterHeightMeters: lastSample && origin
        ? toLocalWaterHeight(lastSample, origin.elevationMeters)
        : null,
      verticalDatum: timeline?.datum ?? null,
      verticalVerification: timeline?.verticalVerification ?? null
    });
  }

  function publish() {
    const state = snapshot();
    if (typeof onState === 'function') onState(state);
    return state;
  }

  function applySample(sample, resetBobber = false) {
    const geography = getGeography();
    const activities = getActivities();
    if (!geography || typeof geography.setWaterSurfaceElevationMeters !== 'function' ||
        typeof geography.resetWaterSurface !== 'function') {
      throw new Error('geographic water surface is not ready');
    }
    if (!activities || typeof activities.setWaterSurfaceY !== 'function') {
      throw new Error('Havok fishing-water adapter is not ready');
    }
    const localWaterY = toLocalWaterHeight(sample, origin.elevationMeters);
    let visual;
    let physics;
    try {
      visual = geography.setWaterSurfaceElevationMeters(
        sample.waterSurfaceElevationMeters,
        origin.elevationMeters,
        origin.transformationReceipt
      );
      if (visual?.state !== 'applied' || !finite(visual.localWaterY) ||
          Math.abs(visual.localWaterY - localWaterY) > 1e-9) {
        throw new Error('Babylon water surface rejected the verified NAVD88 stage');
      }
      physics = activities.setWaterSurfaceY(localWaterY, {resetBobber});
      if (physics?.state !== 'applied' || !finite(physics.localWaterY) ||
          Math.abs(physics.localWaterY - localWaterY) > 1e-9) {
        throw new Error('Havok buoyancy did not accept the identical local water height');
      }
    } catch (error) {
      try {
        const reset = geography.resetWaterSurface();
        activities.setWaterSurfaceY(finite(reset?.localWaterY) ? reset.localWaterY : null, {resetBobber:true});
      } catch (rollbackError) {
        throw new AggregateError([error, rollbackError], 'hydrology update and rollback both failed');
      }
      throw error;
    }
    lastSample = sample;
    currentTime = new Date(sample.time).toISOString();
    return Object.freeze({
      state: 'applied',
      timestamp: currentTime,
      waterSurfaceElevationMeters: sample.waterSurfaceElevationMeters,
      localWaterHeightMeters: localWaterY,
      visual,
      physics
    });
  }

  function loadScenario(scenario, localOrigin) {
    if (!scenario || typeof scenario.id !== 'string' || !scenario.id.trim() || scenario.status !== 'verified') {
      throw new TypeError('only a named, verified hydrology scenario can drive the live game');
    }
    if (!scenario.verticalReference ||
        scenario.verticalReference.verification !== 'verified' ||
        !scenario.verticalReference.transformationReceipt) {
      throw new TypeError('scenario vertical reference is not verified');
    }
    validateSource(scenario.source, 'scenario.source');
    validateOrigin(localOrigin);
    const nextTimeline = createHydrologyTimeline(scenario);
    const firstSample = sampleHydrologyTimeline(nextTimeline, nextTimeline.startTime);
    if (!firstSample) throw new RangeError('scenario start time cannot be sampled');
    timeline = nextTimeline;
    origin = Object.freeze({...localOrigin});
    try {
      const applied = applySample(firstSample, true);
      return Object.freeze({...publish(), applied});
    } catch (error) {
      timeline = null;
      origin = null;
      currentTime = null;
      lastSample = null;
      publish();
      throw error;
    }
  }

  function scrub(timestamp) {
    if (!timeline || !origin) throw new Error('load a verified hydrology scenario before scrubbing');
    const sample = sampleHydrologyTimeline(timeline, timestamp);
    if (!sample) throw new RangeError('timestamp is outside the scenario interval; extrapolation is disabled');
    try {
      const applied = applySample(sample, false);
      return Object.freeze({...publish(), applied});
    } catch (error) {
      timeline = null;
      origin = null;
      currentTime = null;
      lastSample = null;
      publish();
      throw error;
    }
  }

  function unload() {
    const geography = getGeography();
    const activities = getActivities();
    const reset = geography?.resetWaterSurface?.();
    const baselineY = finite(reset?.localWaterY) ? reset.localWaterY : null;
    activities?.setWaterSurfaceY?.(baselineY, {resetBobber: true});
    timeline = null;
    origin = null;
    currentTime = null;
    lastSample = null;
    return publish();
  }

  return Object.freeze({loadScenario, scrub, unload, snapshot});
}
