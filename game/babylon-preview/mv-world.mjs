/**
 * MV world orchestrator: loads the real Vite data assets, mounts the
 * full-town terrain + buildings + roads, and exposes the terrain adapter the
 * geographic stage (and every actor-placement caller) uses.
 *
 * The adapter keeps the repo's existing contracts: heightAtLocal(x, z) is the
 * analytic DEM ground height (never physics-derived), mesh is the square's
 * terrain tile (the physics collision source), setResolution() reports the
 * fixed tiled resolution (200) because the tiled terrain has no adaptive
 * re-mesh — quality tiers change other things instead.
 *
 * No flood state exists anywhere in this module or its children. Water is
 * channel-masked scenery at normal pool.
 */
import dataUrl from './data/mv-data.json?url';
import platformUrl from './data/mv-platform.json?url';
import gridUrl from './data/mv-grid.bin?url';
import tilesUrl from './data/mv-tiles.json?url';
import provenanceUrl from './data/mv-provenance.json?url';
import {
  decodeMvGrid,
  createGroundSampler,
  validateMvPack,
  ftToY,
  WATER_POOL_FT,
  ELEVATION_CLAIM,
  REGULATORY_STATUS,
} from './mv-data.mjs';
import {mountMvTerrain} from './mv-terrain.mjs';
import {mountMvBuildings} from './mv-buildings.mjs';
import {mountMvRoads} from './mv-roads.mjs';

async function fetchJson(url, signal) {
  const response = await fetch(url, {signal, credentials: 'same-origin', cache: 'force-cache'});
  if (!response.ok) throw new Error('MV data request failed: HTTP ' + response.status + ' for ' + url);
  return response.json();
}

export async function loadMvPack(signal) {
  const [data, platform, tilesData, provenance] = await Promise.all([
    fetchJson(dataUrl, signal),
    fetchJson(platformUrl, signal),
    fetchJson(tilesUrl, signal),
    fetchJson(provenanceUrl, signal),
  ]);
  const gridResponse = await fetch(gridUrl, {signal, credentials: 'same-origin', cache: 'force-cache'});
  if (!gridResponse.ok) throw new Error('MV DEM grid request failed: HTTP ' + gridResponse.status);
  const gridBytes = await gridResponse.arrayBuffer();
  const validation = validateMvPack(data, platform);
  const grid = decodeMvGrid(gridBytes, data.grid);
  const sampler = createGroundSampler(grid);
  return Object.freeze({
    data,
    platform,
    tilesData,
    provenance,
    grid,
    sampler,
    validation,
    groundY: sampler.groundY,
    groundFt: sampler.groundFt,
  });
}

export async function mountMvWorld(scene, {signal} = {}) {
  if (!scene) throw new TypeError('scene is required');
  if (signal?.aborted) throw new Error('MV world load aborted');
  const pack = await loadMvPack(signal);
  if (signal?.aborted || scene.isDisposed === true) throw new Error('MV world load cancelled');
  const terrain = mountMvTerrain(scene, pack);
  const buildings = mountMvBuildings(scene, pack);
  const roads = mountMvRoads(scene, pack);
  if (signal?.aborted || scene.isDisposed === true) {
    terrain.dispose();
    buildings.dispose();
    roads.dispose();
    throw new Error('MV world load cancelled');
  }
  const meshes = [...terrain.meshes, ...buildings.meshes, ...roads.meshes];
  const metadata = Object.freeze({
    state: 'loaded',
    source: 'v57 MV_DATA + MV_PLATFORM packs (see game/babylon-preview/data/mv-provenance.json)',
    terrain: terrain.metadata,
    buildings: buildings.metadata,
    roads: roads.metadata,
    meshCount: meshes.length,
    extentMeters: {x: 9064, z: 9222},
    buildingCount: 4429,
    roadCount: 719,
    poiCount: 44,
    platformMatched: 3693,
    platformGameOnly: 736,
    waterPoolY: terrain.metadata.waterPoolY,
    waterPoolYFtToY: ftToY(WATER_POOL_FT) + 0.05,
    courthouseGroundFt: pack.sampler.courthouseFt,
    elevationClaim: ELEVATION_CLAIM,
    regulatoryStatus: REGULATORY_STATUS,
    surveyAuthority: false,
    verticalDatumVerified: false,
    credit: 'USGS 3DEP / USDA NAIP (public domain); IGIO footprints; © OpenStreetMap contributors (ODbL-1.0)',
    note: 'Full-town real-data world: 200x200 DEM, 4,429 platform-height buildings, 719 OSM roads. Scenery water only; no flood state.',
  });
  let disposed = false;
  return Object.freeze({
    pack,
    terrain,
    buildings,
    roads,
    meshes,
    metadata,
    // Terrain adapter: the geographic stage's existing terrain contract.
    get mesh() { return terrain.mesh; },
    get overlayMesh() { return null; },
    get resolution() { return 200; },
    heightAtLocal: pack.sampler.groundY,
    groundHeightFt: pack.sampler.groundFt,
    setResolution() { return 200; },
    dispose() {
      if (disposed) return;
      disposed = true;
      terrain.dispose();
      buildings.dispose();
      roads.dispose();
    },
  });
}
