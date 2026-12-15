/** Deterministic NAVD88 stage timeline adapter shared by scenario playback and game UI. */
const FOOT_TO_METRE = 0.304800609601219;
const finite = value => typeof value === 'number' && Number.isFinite(value);

function parseInstant(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(label + ' must be an ISO-8601 timestamp');
  const time = Date.parse(value);
  if (!Number.isFinite(time) || !/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    throw new TypeError(label + ' must include an explicit UTC offset');
  }
  return time;
}

export function createHydrologyTimeline(scenario) {
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) {
    throw new TypeError('hydrology scenario must be an object');
  }
  if (scenario.schema !== 'tri-state-river-valley-hydrology-scenario/v1') {
    throw new TypeError('unsupported hydrology scenario schema');
  }
  if (!['candidate', 'verified'].includes(scenario.status)) {
    throw new TypeError('rejected or unknown scenarios cannot be played');
  }
  const reference = scenario.verticalReference;
  if (!reference || reference.datum !== 'NAVD88' || reference.geoidModel !== 'GEOID18') {
    throw new TypeError('scenario must use the NAVD88 / GEOID18 vertical reference');
  }
  if (!['m', 'ft'].includes(reference.unit)) throw new TypeError('vertical unit must be m or ft');
  if (scenario.status === 'verified' &&
      (reference.verification !== 'verified' || typeof reference.transformationReceipt !== 'string' || !reference.transformationReceipt.trim())) {
    throw new TypeError('verified scenarios require a vertical-transformation receipt');
  }
  if (!Array.isArray(scenario.timeSeries) || scenario.timeSeries.length === 0) {
    throw new TypeError('scenario requires at least one time-series sample');
  }
  const factor = reference.unit === 'ft' ? FOOT_TO_METRE : 1;
  let previous = -Infinity;
  const samples = scenario.timeSeries.map((sample, index) => {
    if (!sample || typeof sample !== 'object') throw new TypeError('timeSeries[' + index + '] must be an object');
    const time = parseInstant(sample.time, 'timeSeries[' + index + '].time');
    if (time <= previous) throw new RangeError('hydrology timestamps must be strictly increasing');
    previous = time;
    if (!finite(sample.waterSurfaceElevation)) throw new TypeError('waterSurfaceElevation must be finite');
    if (sample.discharge !== undefined && !finite(sample.discharge)) throw new TypeError('discharge must be finite');
    if (sample.gageHeight !== undefined && !finite(sample.gageHeight)) throw new TypeError('gageHeight must be finite');
    return Object.freeze({
      time,
      waterSurfaceElevationMeters: sample.waterSurfaceElevation * factor,
      discharge: sample.discharge === undefined ? null : sample.discharge,
      gageHeightMeters: sample.gageHeight === undefined ? null : sample.gageHeight * factor
    });
  });
  return Object.freeze({
    id: scenario.id,
    name: scenario.name,
    kind: scenario.kind,
    status: scenario.status,
    datum: 'NAVD88',
    geoidModel: 'GEOID18',
    verticalVerification: reference.verification,
    startTime: samples[0].time,
    endTime: samples[samples.length - 1].time,
    samples: Object.freeze(samples)
  });
}

/** Sample without extrapolation. Interior samples use deterministic linear interpolation. */
export function sampleHydrologyTimeline(timeline, timestamp) {
  if (!timeline || !Array.isArray(timeline.samples) || timeline.samples.length === 0) {
    throw new TypeError('validated hydrology timeline required');
  }
  const time = typeof timestamp === 'number' ? timestamp : parseInstant(timestamp, 'timestamp');
  if (!Number.isFinite(time) || time < timeline.startTime || time > timeline.endTime) return null;
  const samples = timeline.samples;
  let low = 0;
  let high = samples.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const sample = samples[middle];
    if (sample.time === time) return sample;
    if (sample.time < time) low = middle + 1;
    else high = middle - 1;
  }
  const left = samples[high];
  const right = samples[low];
  const ratio = (time - left.time) / (right.time - left.time);
  const interpolate = (a, b) => a === null || b === null ? null : a + (b - a) * ratio;
  return Object.freeze({
    time,
    waterSurfaceElevationMeters: interpolate(left.waterSurfaceElevationMeters, right.waterSurfaceElevationMeters),
    discharge: interpolate(left.discharge, right.discharge),
    gageHeightMeters: interpolate(left.gageHeightMeters, right.gageHeightMeters)
  });
}

/** Convert absolute NAVD88 elevation to the game's documented local vertical origin. */
export function toLocalWaterHeight(sample, originNavd88Meters) {
  if (!sample || !finite(sample.waterSurfaceElevationMeters)) throw new TypeError('valid sampled water elevation required');
  if (!finite(originNavd88Meters)) throw new TypeError('explicit NAVD88 local origin elevation required');
  return sample.waterSurfaceElevationMeters - originNavd88Meters;
}
