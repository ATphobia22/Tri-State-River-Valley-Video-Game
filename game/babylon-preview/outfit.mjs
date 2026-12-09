/**
 * River outfit — an OUTFIT Slim wears, never a character. Slim stays the
 * hero. progress.outfit === 'river' -> skull-pattern gaiter, glasses,
 * curly hair, gold chain + medallion, backpack + bedroll; cap hidden.
 * Re-applied on focus / storage events (v57 applyHeroOutfit).
 */
export const RIVER_OUTFIT = Object.freeze({
  id: 'river',
  pieces: Object.freeze(['skull-gaiter', 'glasses', 'curly-hair', 'gold-chain-medallion', 'backpack-bedroll']),
  hidden: Object.freeze(['cap']),
});
export function isRiverOutfit(progress) {
  return progress?.outfit === 'river';
}
/** Pure decision: given the save's outfit, which parts show/hide. */
export function outfitVisibility(progress) {
  const on = isRiverOutfit(progress);
  return {
    outfitOn: on,
    show: on ? [...RIVER_OUTFIT.pieces] : [],
    hide: on ? [...RIVER_OUTFIT.hidden] : [],
  };
}
/** Apply to a Babylon hero rig: outfitRoot is a TransformNode holding the
 * river pieces; capParts are the meshes hidden while the outfit is on.
 * Returns whether the outfit is on. No-ops when the rig is absent. */
export function applyHeroOutfit(progress, {outfitRoot = null, capParts = []} = {}) {
  const vis = outfitVisibility(progress);
  try { if (outfitRoot) outfitRoot.setEnabled(vis.outfitOn); } catch {}
  for (const part of capParts) {
    try { if (part) part.isVisible = !vis.outfitOn; } catch {}
  }
  return vis.outfitOn;
}
