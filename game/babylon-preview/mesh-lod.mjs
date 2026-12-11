/**
 * Babylon.js mesh Level-of-Detail helpers for hero/prop meshes.
 *
 * Town buildings already use a *tile* LOD system (detail thin-instances vs
 * windowless shell) in tile-buffers.mjs / createTileLodManager — that is the
 * primary path for 4k+ footprints. This module covers the Babylon-native
 * mesh.addLODLevel path for discrete meshes (hero variants, landmarks,
 * vehicles, props) following official docs:
 *
 * - https://doc.babylonjs.com/features/featuresDeepDive/mesh/LOD
 * - Distance thresholds by default; optional screen-coverage mode
 * - null LOD disables rendering beyond the farthest band
 * - Instances inherit root LOD (hide root when instancing)
 *
 * Open-source methodology referenced (techniques, not copied code):
 * - AssetScattering PatchManager: distance → LOD level for instance patches
 * - babylonjs-mapping buildingLOD: swap detailed building for billboard/shell
 * - Forum best practices: LODs + thin instances for vegetation/props
 *
 * Radii align with quality.mjs lodDetailM rungs so a quality governor step
 * can call resolveMeshLodBands(rung) and re-apply thresholds.
 */

/** Default distance bands (meters, world space). */
export const MESH_LOD_BANDS = Object.freeze({
  /** Full detail → medium */
  medium: 45,
  /** Medium → low */
  low: 120,
  /** Low → impostor / simplified */
  impostor: 280,
  /** Beyond → culled (null LOD) */
  cull: 520,
});

/**
 * Scale mesh LOD bands from a quality ladder detail radius (lodDetailM).
 * Nearer rungs (higher detail) keep medium/low cuts closer; cheap rungs
 * cull earlier to protect mobile GPUs.
 */
export function resolveMeshLodBands(lodDetailM = 800) {
  const d = Number.isFinite(lodDetailM) ? Math.max(200, Math.min(3000, lodDetailM)) : 800;
  const scale = d / 800;
  return Object.freeze({
    medium: Math.round(MESH_LOD_BANDS.medium * scale),
    low: Math.round(MESH_LOD_BANDS.low * scale),
    impostor: Math.round(MESH_LOD_BANDS.impostor * scale),
    cull: Math.round(MESH_LOD_BANDS.cull * scale),
    lodDetailM: d,
  });
}

/**
 * Tile shell hysteresis from quality lodDetailM (matches createTileLodManager).
 * shell radius is always > detail radius to avoid thrash at the boundary.
 */
export function resolveTileLodRadii(lodDetailM = 800, hysteresisM = 200) {
  const detail = Number.isFinite(lodDetailM) ? Math.max(200, Math.min(3000, lodDetailM)) : 800;
  const hyst = Number.isFinite(hysteresisM) ? Math.max(50, Math.min(800, hysteresisM)) : 200;
  return Object.freeze({
    detailM: detail,
    shellM: detail + hyst,
  });
}

/**
 * Wire Babylon distance LODs on a root mesh.
 *
 * @param {object} root - Babylon mesh with addLODLevel
 * @param {object} levels - { medium?, low?, impostor?, cull? } meshes or null
 * @param {object} [bands] - distance cutoffs from resolveMeshLodBands
 * @param {{ useScreenCoverage?: boolean }} [options]
 * @returns {{ applied: number, bands: object }}
 */
export function applyDistanceLodLevels(root, levels = {}, bands = MESH_LOD_BANDS, options = {}) {
  if (!root || typeof root.addLODLevel !== 'function') {
    throw new TypeError('root mesh with addLODLevel is required');
  }
  const b = bands && Number.isFinite(bands.medium) ? bands : MESH_LOD_BANDS;
  if (options.useScreenCoverage === true) {
    try { root.useLODScreenCoverage = true; } catch {}
  }
  let applied = 0;
  const pick = (key) => (Object.hasOwn(levels, key) ? levels[key] : undefined);
  const pairs = [
    [b.medium, pick('medium')],
    [b.low, pick('low')],
    [b.impostor, pick('impostor')],
    // Explicit null is Babylon's "stop drawing" LOD. `??` treated that
    // null as missing and dropped the band, so a 4-level chain became 3.
    [b.cull, Object.hasOwn(levels, 'cull') ? levels.cull : null],
  ];
  for (const [distance, mesh] of pairs) {
    if (!Number.isFinite(distance) || distance < 0) continue;
    if (mesh === undefined) continue;
    try {
      if (mesh && typeof mesh.setEnabled === 'function') mesh.setEnabled(false);
      root.addLODLevel(distance, mesh);
      applied++;
    } catch {
      // Missing engine methods in NullEngine unit tests — skip.
    }
  }
  return Object.freeze({applied, bands: Object.freeze({...b})});
}

/**
 * Clear previously applied LOD levels when the engine supports it.
 */
export function clearDistanceLodLevels(root) {
  if (!root) return false;
  try {
    if (typeof root.getLODLevels === 'function') {
      const existing = root.getLODLevels() || [];
      for (const entry of [...existing]) {
        root.removeLODLevel?.(entry.mesh ?? entry);
      }
      return true;
    }
  } catch {}
  return false;
}

export const MESH_LOD_POLICY = Object.freeze({
  primaryTownPath: 'tile thin-instance detail vs shell (createTileLodManager)',
  discreteMeshPath: 'mesh.addLODLevel via applyDistanceLodLevels / screen-coverage extras',
  qualityCoupling: 'resolveMeshLodBands(lodDetailM) + resolveTileLodRadii(lodDetailM)',
  materials: 'applyFarLodMaterialHints + applyTextureLodHints',
  references: Object.freeze([
    'Babylon LOD docs (distance + screen coverage)',
    'AssetScattering PatchManager distance LOD',
    'babylonjs-mapping buildingLOD distance swap',
  ]),
});

export {
  MESH_LOD_SCREEN_BANDS,
  applyScreenCoverageLodLevels,
  applyFarLodMaterialHints,
  applyTextureLodHints,
} from './mesh-lod-extras.mjs';
