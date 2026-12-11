/**
 * Extra Babylon LOD helpers: screen-coverage levels, far PBR materials, texture paint/skin hints.
 * Import from here or from mesh-lod.mjs re-exports once wired.
 */
export const MESH_LOD_SCREEN_BANDS = Object.freeze({
  medium: 0.12,
  low: 0.05,
  impostor: 0.02,
  cull: 0.008,
});

/**
 * Apply screen-coverage LOD levels (Babylon useLODScreenCoverage = true).
 * Clears prior distance levels first when the engine supports getLODLevels.
 */
export function applyScreenCoverageLodLevels(root, levels = {}, bands = MESH_LOD_SCREEN_BANDS) {
  if (!root || typeof root.addLODLevel !== 'function') {
    return Object.freeze({applied: 0, reason: 'no-addLODLevel'});
  }
  try {
    if (typeof root.getLODLevels === 'function') {
      for (const entry of [...(root.getLODLevels() || [])]) {
        root.removeLODLevel?.(entry.mesh ?? entry);
      }
    }
  } catch {}
  try { root.useLODScreenCoverage = true; } catch {}
  const b = bands && Number.isFinite(bands.medium) ? bands : MESH_LOD_SCREEN_BANDS;
  let applied = 0;
  const pairs = [
    [b.medium, levels.medium],
    [b.low, levels.low],
    [b.impostor, levels.impostor],
    [b.cull, levels.cull === undefined ? null : levels.cull],
  ];
  for (const [coverage, mesh] of pairs) {
    if (!Number.isFinite(coverage)) continue;
    if (mesh === undefined && coverage !== b.cull) continue;
    try {
      if (mesh && typeof mesh.setEnabled === 'function') mesh.setEnabled(false);
      root.addLODLevel(coverage, mesh ?? null);
      applied++;
    } catch { /* fail-open */ }
  }
  return Object.freeze({applied, bands: Object.freeze({...b}), mode: 'screen-coverage'});
}

/**
 * Downgrade a PBR material for far LOD / shell use: freeze, cheaper specular.
 * Safe no-op when APIs are missing. Use on shell/impostor materials only.
 */
export function applyFarLodMaterialHints(material, {freeze = true, disableBump = true} = {}) {
  if (!material) return material;
  try {
    if (disableBump && 'bumpTexture' in material) material.bumpTexture = null;
  } catch {}
  try {
    if ('forceIrradianceInFragment' in material) material.forceIrradianceInFragment = false;
  } catch {}
  try {
    if ('maxSimultaneousLights' in material) material.maxSimultaneousLights = 1;
  } catch {}
  try {
    if (freeze) material.freeze?.();
  } catch {}
  return material;
}

/**
 * Texture/anisotropy hints for near vs far game materials (paint / skin / masonry).
 * Does not load textures — only sets sampler limits when the texture exists.
 */
export function applyTextureLodHints(texture, {anisotropic = 4, level = 0} = {}) {
  if (!texture) return texture;
  try {
    if (Number.isFinite(anisotropic) && 'anisotropicFilteringLevel' in texture) {
      texture.anisotropicFilteringLevel = Math.max(1, Math.min(16, anisotropic));
    }
  } catch {}
  try {
    if (Number.isFinite(level) && 'level' in texture) texture.level = level;
  } catch {}
  return texture;
}
