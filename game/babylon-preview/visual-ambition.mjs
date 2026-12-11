/**
 * Visual ambition policy for the River Valley family game.
 *
 * Architecture must never refuse layers, landmarks, materials, particles,
 * water, sky, or town detail. Adaptive quality may step down under measured
 * frame pressure; it must not permanently disable content or blank the player.
 *
 * Fail-open for playability + fail-open for visual completeness:
 * every domain layer is allowed; the designed look is the production target.
 */

export const VISUAL_DOMAIN_LAYERS = Object.freeze([
  'terrain',
  'buildings',
  'river',
  'vegetation',
  'courthouse',
  'street-context',
  'tiles',
  'interiors',
]);

/** Production target when the device can hold it (Pages default). */
export const PRODUCTION_VISUAL_TARGET = Object.freeze({
  preset: 'high',
  rung: 4,
  lodDetailM: 1800,
  preferAllLayers: true,
  particles: true,
  waterTier: 'high',
  skyTier: 'full',
  shadowCascades: 3,
});

/**
 * Cinematic ceiling — available from the quality menu; never locked out by architecture.
 */
export const CINEMATIC_CEILING = Object.freeze({
  preset: 'cinematic',
  rung: 0,
  lodDetailM: 2600,
  maxTiles: 220,
  shadowMap: 4096,
});

export const VISUAL_AMBITION_POLICY = Object.freeze({
  neverRefuseLayers: true,
  neverBlankPlayer: true,
  neverPermanentVisualGate: true,
  adaptiveStepDownOnlyUnderFramePressure: true,
  allLayersDefaultOn: true,
  productionTarget: PRODUCTION_VISUAL_TARGET.preset,
  ceiling: CINEMATIC_CEILING.preset,
  surveyAuthority: false,
});

/**
 * Ensure every known domain layer is visible. Fail-open if setLayerVisible missing.
 */
export function enableAllDomainLayers(geography, layerIds = VISUAL_DOMAIN_LAYERS) {
  if (!geography || typeof geography.setLayerVisible !== 'function') {
    return Object.freeze({applied: 0, reason: 'no-layer-api'});
  }
  let applied = 0;
  for (const id of layerIds) {
    try {
      geography.setLayerVisible(id, true);
      applied++;
    } catch { /* keep going */ }
  }
  return Object.freeze({applied, layers: Object.freeze([...layerIds])});
}

/**
 * Prefer high visual rung; only demote on software/very-weak GPUs.
 * Does not lock out cinematic/ultra from the settings menu.
 */
export function preferVisualRung(rendererString, {
  preset = PRODUCTION_VISUAL_TARGET.preset,
  deviceMemory = null,
  hardwareConcurrency = null,
} = {}) {
  const text = typeof rendererString === 'string' ? rendererString : '';
  let rung = preset === 'cinematic' ? 0
    : preset === 'ultra' ? 2
    : preset === 'high' ? 4
    : preset === 'medium' ? 6
    : preset === 'low' ? 9
    : 4;
  // Only software / known-broken paths force a low floor — not mid-range discrete GPUs.
  if (/swiftshader|llvmpipe|softpipe|microsoft basic render/i.test(text)) {
    rung = Math.max(rung, 9);
  } else if (/mali-4|adreno \(tm\) [23]|powervr sgx/i.test(text)) {
    rung = Math.max(rung, 7);
  }
  // Very low RAM phones may need help, but do not strip content permanently.
  if (Number.isFinite(deviceMemory) && deviceMemory > 0 && deviceMemory <= 2) {
    rung = Math.max(rung, 8);
  }
  return Math.max(0, Math.min(10, rung));
}
