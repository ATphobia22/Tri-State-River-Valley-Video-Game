/**
 * Quality ladder (Row 19) + the original named presets.
 *
 * The five named presets are the public contract — the settings dialog
 * shows exactly these five options, the browser acceptance suite selects
 * them by value, and their terrainResolution/shadowMap/hardwareScaling
 * numbers are unchanged from 1.17.0. The ladder is the internal governor
 * scale: 11 rungs (0 = designed look, 10 = cheapest), each rung changing
 * one or two knobs of the rung above it, largest saving first
 * (shadow -> post -> props -> hardware scaling -> textures -> water/sky).
 * A preset maps to a rung; the governor then moves one rung at a time.
 * Simulation (clock, AI, driving, quests) is identical on every rung —
 * only looks change.
 */
export const SETTINGS = Object.freeze({
  low: {scale: .65, shadowMap: 512, maxTiles: 35, vegetation: .25, terrainResolution: 65, hardwareScaling: 1.5},
  medium: {scale: .85, shadowMap: 1024, maxTiles: 70, vegetation: .5, terrainResolution: 129, hardwareScaling: 1.2},
  high: {scale: 1, shadowMap: 2048, maxTiles: 120, vegetation: .8, terrainResolution: 193, hardwareScaling: 1},
  ultra: {scale: 1, shadowMap: 4096, maxTiles: 180, vegetation: 1, terrainResolution: 257, hardwareScaling: 1},
  cinematic: {scale: 1.5, shadowMap: 4096, maxTiles: 220, vegetation: 1, terrainResolution: 257, hardwareScaling: .67},
});
export function resolve(name) {
  return Object.freeze({name: SETTINGS[name] ? name : 'medium', ...(SETTINGS[name] || SETTINGS.medium)});
}

/** Named preset -> ladder rung. */
export const PRESET_RUNGS = Object.freeze({cinematic: 0, ultra: 2, high: 4, medium: 6, low: 9});
export function rungForPreset(name) {
  return PRESET_RUNGS[name] ?? PRESET_RUNGS.medium;
}
export function presetForRung(rung) {
  const r = Math.max(0, Math.min(10, Math.round(rung)));
  if (r <= 1) return 'cinematic';
  if (r <= 3) return 'ultra';
  if (r <= 5) return 'high';
  if (r <= 7) return 'medium';
  return 'low';
}

/**
 * One ladder rung. Fields the renderer actually consumes:
 * shadowMap/shadowCascades/shadowRefreshFrames (CSM, tamed — Row 16),
 * hardwareScaling (render resolution — the single biggest mobile win),
 * terrainResolution, vegetation, maxTiles, waterTier, skyTier, particles,
 * propDensity, lodDetailM (building-tile detail radius; beyond it a tile
 * renders its merged windowless shell — Row 13).
 */
const RUNG_TABLE = [
  // 0 cinematic
  {shadowMap: 4096, shadowCascades: 3, shadowRefreshFrames: 1, hardwareScaling: .67, terrainResolution: 257, vegetation: 1, maxTiles: 220, waterTier: 'high', skyTier: 'full', particles: true, propDensity: 1, lodDetailM: 2600},
  // 1
  {shadowMap: 4096, shadowCascades: 3, shadowRefreshFrames: 2, hardwareScaling: .8, terrainResolution: 257, vegetation: 1, maxTiles: 200, waterTier: 'high', skyTier: 'full', particles: true, propDensity: 1, lodDetailM: 2200},
  // 2 ultra
  {shadowMap: 4096, shadowCascades: 3, shadowRefreshFrames: 6, hardwareScaling: 1, terrainResolution: 257, vegetation: 1, maxTiles: 180, waterTier: 'high', skyTier: 'full', particles: true, propDensity: .9, lodDetailM: 1800},
  // 3
  {shadowMap: 2048, shadowCascades: 3, shadowRefreshFrames: 12, hardwareScaling: 1, terrainResolution: 193, vegetation: .9, maxTiles: 150, waterTier: 'low', skyTier: 'full', particles: true, propDensity: .85, lodDetailM: 1500},
  // 4 high
  {shadowMap: 2048, shadowCascades: 3, shadowRefreshFrames: 30, hardwareScaling: 1, terrainResolution: 193, vegetation: .8, maxTiles: 120, waterTier: 'low', skyTier: 'full', particles: true, propDensity: .8, lodDetailM: 1200},
  // 5
  {shadowMap: 2048, shadowCascades: 2, shadowRefreshFrames: 30, hardwareScaling: 1.1, terrainResolution: 129, vegetation: .65, maxTiles: 100, waterTier: 'low', skyTier: 'full', particles: true, propDensity: .7, lodDetailM: 1000},
  // 6 medium
  {shadowMap: 1024, shadowCascades: 2, shadowRefreshFrames: 30, hardwareScaling: 1.2, terrainResolution: 129, vegetation: .5, maxTiles: 70, waterTier: 'low', skyTier: 'full', particles: true, propDensity: .6, lodDetailM: 800},
  // 7
  {shadowMap: 1024, shadowCascades: 2, shadowRefreshFrames: 60, hardwareScaling: 1.35, terrainResolution: 129, vegetation: .4, maxTiles: 60, waterTier: 'low', skyTier: 'gradient', particles: false, propDensity: .5, lodDetailM: 650},
  // 8
  {shadowMap: 1024, shadowCascades: 2, shadowRefreshFrames: 0, hardwareScaling: 1.5, terrainResolution: 65, vegetation: .3, maxTiles: 45, waterTier: 'low', skyTier: 'gradient', particles: false, propDensity: .4, lodDetailM: 500},
  // 9 low
  {shadowMap: 512, shadowCascades: 2, shadowRefreshFrames: 0, hardwareScaling: 1.5, terrainResolution: 65, vegetation: .25, maxTiles: 35, waterTier: 'low', skyTier: 'gradient', particles: false, propDensity: .3, lodDetailM: 400},
  // 10 cheapest: shadows off (blob shadows only), lowest everything
  {shadowMap: 512, shadowCascades: 0, shadowRefreshFrames: 0, hardwareScaling: 2, terrainResolution: 65, vegetation: .15, maxTiles: 25, waterTier: 'low', skyTier: 'gradient', particles: false, propDensity: .2, lodDetailM: 300},
];
export const LADDER_RUNGS = RUNG_TABLE.length;
export function resolveRung(rung) {
  const r = Math.max(0, Math.min(RUNG_TABLE.length - 1, Math.round(rung)));
  return Object.freeze({rung: r, preset: presetForRung(r), ...RUNG_TABLE[r]});
}

/**
 * Initial rung from the GPU string (Nitro Legends pattern, own regexes).
 * Parses UNMASKED_RENDERER_WEBGL / engine.getGlInfo().renderer. Weak GPUs
 * and software renderers start 2-3 rungs down; unknown strings keep the
 * preset rung. `deviceMemory`/`hardwareConcurrency` only ever push down.
 */
const WEAK_GPU = /(swiftshader|software|llvmpipe|softpipe|adreno[^0-9]*6[0-3]\d|mali-g5\d|mali-t\d|powervr|apple\s*a1[0-2]\b|intel\s*\(r\)?\s*hd\s*graphics\s*4[0-9]00)/i;
const MID_GPU = /(adreno[^0-9]*7\d\d|mali-g7\d|apple\s*a1[3-5]\b|intel\s*\(r\)?\s*uhd\s*graphics)/i;
export function initialRungForRenderer(renderer, {
  preset = 'medium', hardwareConcurrency = null, deviceMemory = null,
} = {}) {
  let rung = rungForPreset(preset);
  const text = typeof renderer === 'string' ? renderer : '';
  if (WEAK_GPU.test(text)) rung = Math.max(rung, 9);
  else if (MID_GPU.test(text)) rung = Math.max(rung, 6);
  if (Number.isFinite(deviceMemory) && deviceMemory <= 4) rung = Math.max(rung, 8);
  else if (Number.isFinite(hardwareConcurrency) && hardwareConcurrency <= 4) rung = Math.max(rung, 7);
  return Math.max(0, Math.min(10, rung));
}
export const GPU_TIER_PATTERNS = Object.freeze({weak: WEAK_GPU, mid: MID_GPU});
