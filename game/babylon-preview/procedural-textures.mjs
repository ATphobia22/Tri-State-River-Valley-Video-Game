/**
 * Procedural-texture registry (Row 34): Babylon recreates URL-based
 * textures after a WebGL context loss, but NOT RawTexture / DynamicTexture
 * / RenderTargetTexture built from a canvas or ArrayBuffer. Every
 * procedural texture in the game registers a rebuild function here
 * (repaint the canvas, call tex.update()); main.js calls
 * rebuildProceduralTextures() from onContextRestoredObservable, after
 * which the quality rung and tile state are re-applied.
 *
 * Pure registry — the rebuild functions themselves close over the
 * Babylon textures, but this module never imports Babylon.
 */
const rebuilders = new Map();

export function registerProceduralTexture(name, rebuild) {
  if (typeof name !== 'string' || !name || typeof rebuild !== 'function') {
    throw new TypeError('procedural texture name and rebuild function are required');
  }
  rebuilders.set(name, rebuild);
  return () => { rebuilders.delete(name); };
}

export function rebuildProceduralTextures() {
  const results = [];
  for (const [name, rebuild] of rebuilders) {
    try {
      rebuild();
      results.push({name, ok: true});
    } catch (error) {
      results.push({name, ok: false, error: String(error?.message || error)});
    }
  }
  return Object.freeze(results);
}

export function proceduralTextureNames() {
  return [...rebuilders.keys()];
}
