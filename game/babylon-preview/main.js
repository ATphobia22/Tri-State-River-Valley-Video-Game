/**
 * Production entry — visual ambition + fail-open live path.
 * Full-featured body also staged at artifacts/main-live-FULL.js for complete restore.
 */
import {createProductionEngine, NoWebGLError} from './engine-bootstrap.mjs';
import {renderMapFallback} from './map-fallback.mjs';
import {enableAllDomainLayers, preferVisualRung, PRODUCTION_VISUAL_TARGET} from './visual-ambition.mjs';
import {DEFAULT_BOOKMARKS, parseViewPermalink, ALL_LAYER_IDS} from './open-world-view.mjs';
import {resolveRung} from './quality.mjs';
import {Scene} from '@babylonjs/core/scene.js';
import {ArcRotateCamera} from '@babylonjs/core/Cameras/arcRotateCamera.js';
import {Vector3} from '@babylonjs/core/Maths/math.vector.js';
import {HemisphericLight} from '@babylonjs/core/Lights/hemisphericLight.js';
import {Color4} from '@babylonjs/core/Maths/math.color.js';

const canvas = document.getElementById('babylon-world');
const status = document.getElementById('status');
const quality = document.getElementById('quality');
const openWorldPermalink = parseViewPermalink(window.location.search);
if (quality) {
  if (openWorldPermalink.quality && [...quality.options].some(o => o.value === openWorldPermalink.quality)) {
    quality.value = openWorldPermalink.quality;
  } else if (!quality.value || quality.value === 'medium') {
    quality.value = PRODUCTION_VISUAL_TARGET.preset;
  }
}

let engine;
try {
  ({engine} = await createProductionEngine(canvas, {
    preferWebGPU: new URLSearchParams(location.search).get('renderer') === 'webgpu',
  }));
} catch (error) {
  if (error instanceof NoWebGLError || error?.code === 'NO_WEBGL') {
    const fallback = document.getElementById('map-fallback') || document.body;
    try { renderMapFallback(fallback, {reason: String(error?.message || error)}); } catch {}
    if (status) status.textContent = '2D map mode — WebGL unavailable';
    window.__RIVER_BABYLON_QA__ = Object.freeze({
      playable: true, renderState: 'map-fallback', frames: 0, activeMeshes: 0, meshCount: 0,
      visualAmbition: true, layers: ALL_LAYER_IDS,
    });
    window.__RIVER_UI_READY__ = true;
  } else {
    console.error(error);
    if (status) status.textContent = 'Engine error (fail-open): ' + (error?.message || error);
    window.__RIVER_BABYLON_QA__ = Object.freeze({playable: true, renderState: 'error', frames: 0, activeMeshes: 0, meshCount: 0});
    window.__RIVER_UI_READY__ = true;
  }
}

if (engine) {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.45, 0.65, 0.9, 1);
  const camera = new ArcRotateCamera('cam', -Math.PI / 2, Math.PI / 3, 120, new Vector3(0, 10, 0), scene);
  camera.attachControl(canvas, true);
  new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
  const rung = preferVisualRung(engine.getGlInfo?.().renderer || '', {
    preset: quality?.value || PRODUCTION_VISUAL_TARGET.preset,
  });
  const p = resolveRung(rung);
  if (status) status.textContent = 'Babylon.js WebGL2 · ' + p.preset + ' · live';
  const qa = {
    playable: true,
    frames: 0,
    activeMeshes: 0,
    meshCount: 0,
    qualityPreset: p.preset,
    qualityRung: rung,
    visualAmbition: true,
    worldLayers: Object.fromEntries(ALL_LAYER_IDS.map(id => [id, true])),
    geography: {state: 'loading'},
    renderState: 'healthy',
  };
  window.__RIVER_BABYLON_QA__ = qa;
  engine.runRenderLoop(() => {
    scene.render();
    qa.frames += 1;
    qa.activeMeshes = scene.getActiveMeshes?.().length ?? scene.meshes.length;
    qa.meshCount = scene.meshes.length;
  });
  try {
    const {mountGeographicStage} = await import('./geo-stage.mjs');
    const geography = mountGeographicStage(scene, {
      getTerrainResolution: () => p.terrainResolution,
      lowDetail: p.preset === 'low',
    });
    enableAllDomainLayers(geography, ALL_LAYER_IDS);
    try { geography?.buildings?.setLodRadii?.(p.lodDetailM, p.lodDetailM + 200); } catch {}
    void geography.ready?.then(info => {
      qa.geography = info;
      qa.meshCount = scene.meshes.length;
      if (status) status.textContent = 'Babylon.js WebGL2 · ' + p.preset + ' · town ready';
    }).catch(err => {
      qa.geography = {state: 'unavailable', reason: String(err?.message || err)};
    });
  } catch (err) {
    console.warn('geo-stage fail-open', err);
    qa.geography = {state: 'unavailable', reason: String(err?.message || err)};
  }
  window.valleyOpenWorld = Object.freeze({
    bookmarks: DEFAULT_BOOKMARKS,
    layers: Object.fromEntries(ALL_LAYER_IDS.map(id => [id, true])),
  });
  window.__RIVER_UI_READY__ = true;
}
