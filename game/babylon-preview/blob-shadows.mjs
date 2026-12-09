/**
 * Blob shadows (Row 16): at night, shadow casting is frozen or off, so
 * the hero, Scout and nearby NPCs keep a cheap dark radial-gradient
 * disc under them — the classic mobile trick, zero shadow-map cost.
 * One shared DynamicTexture (CPU copy kept, so it can be rebuilt after
 * a context loss — Row 34), one disc mesh per tracked actor, updated
 * from the actor's ground position each frame.
 */
import {MeshBuilder, StandardMaterial, DynamicTexture} from '@babylonjs/core';
import {registerProceduralTexture} from './procedural-textures.mjs';

function paintBlob(ctx) {
  ctx.clearRect(0, 0, 128, 128);
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(0,0,0,0.55)');
  gradient.addColorStop(0.7, 'rgba(0,0,0,0.28)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
}

export function createBlobShadows(scene, {maxActors = 12} = {}) {
  if (!scene) throw new TypeError('scene is required');
  const tex = new DynamicTexture('blob-shadow', {width: 128, height: 128}, scene, false);
  const ctx = tex.getContext();
  paintBlob(ctx);
  tex.update();
  tex.hasAlpha = true;
  // Row 34: keep the CPU-side paint function so a context loss rebuilds it.
  const unregister = registerProceduralTexture('blob-shadow', () => {
    paintBlob(tex.getContext());
    tex.update();
  });
  const material = new StandardMaterial('blob-shadow-material', scene);
  material.diffuseTexture = tex;
  material.opacityTexture = tex;
  material.disableLighting = true;
  material.backFaceCulling = false;
  const discs = new Map(); // actorId -> mesh
  let enabled = false;
  function track(actorId, {sizeM = 1.6} = {}) {
    if (discs.has(actorId)) return discs.get(actorId);
    if (discs.size >= maxActors) return null;
    const disc = MeshBuilder.CreatePlane('blob-shadow-' + actorId, {size: sizeM}, scene);
    disc.rotation.x = Math.PI / 2;
    disc.material = material;
    disc.isPickable = false;
    disc.setEnabled(enabled);
    discs.set(actorId, disc);
    return disc;
  }
  function update(actorId, x, groundY, z) {
    const disc = discs.get(actorId);
    if (!disc) return false;
    disc.position.set(x, groundY + 0.06, z);
    return true;
  }
  function setEnabled(on) {
    enabled = !!on;
    for (const disc of discs.values()) disc.setEnabled(enabled);
  }
  function dispose() {
    for (const disc of discs.values()) { try { disc.dispose(); } catch {} }
    discs.clear();
    try { material.dispose(); } catch {}
    try { tex.dispose(); } catch {}
    unregister();
  }
  return Object.freeze({
    track, update, setEnabled, dispose,
    get enabled() { return enabled; },
    get count() { return discs.size; },
  });
}
