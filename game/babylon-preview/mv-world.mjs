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

// Per-asset failure isolation (Row 35): every fetch gets a timeout and
// ONE retry; a single bad tile must never kill the scene. The caller
// gets a per-asset status map and honest progress (terrain → buildings
// → roads → hero → ready) for the loading screen.
async function fetchWithRetry(fn, {retries = 1, timeoutMs = 15000, signal} = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal) signal.addEventListener('abort', onAbort, {once: true});
    const timer = setTimeout(() => controller.abort(new Error('request timed out')), timeoutMs);
    try {
      return await fn(controller.signal);
    } catch (error) {
      lastError = error;
      if (signal?.aborted) throw error;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }
  throw lastError;
}

const PACK_ASSETS = Object.freeze([
  {id: 'data', url: dataUrl, kind: 'json'},
  {id: 'platform', url: platformUrl, kind: 'json'},
  {id: 'tiles', url: tilesUrl, kind: 'json'},
  {id: 'provenance', url: provenanceUrl, kind: 'json'},
  {id: 'grid', url: gridUrl, kind: 'bytes'},
]);

export async function loadMvPack(signal, {onProgress} = {}) {
  const status = {};
  const results = {};
  const report = (id, state, detail) => {
    status[id] = {state, ...(detail ? {detail} : {})};
    if (typeof onProgress === 'function') {
      const done = Object.values(status).filter((s) => s.state === 'loaded').length;
      onProgress({asset: id, state, done, total: PACK_ASSETS.length, status: {...status}});
    }
  };
  for (const asset of PACK_ASSETS) {
    report(asset.id, 'loading');
    try {
      const value = await fetchWithRetry(
        (s) => asset.kind === 'json' ? fetchJson(asset.url, s) : fetch(asset.url, {signal: s, credentials: 'same-origin', cache: 'force-cache'}).then((r) => {
          if (!r.ok) throw new Error('MV DEM grid request failed: HTTP ' + r.status);
          return r.arrayBuffer();
        }),
        {signal},
      );
      results[asset.id] = value;
      report(asset.id, 'loaded');
    } catch (error) {
      report(asset.id, 'failed', String(error?.message || error));
      // The DEM grid and the tile data are load-bearing: without them
      // there is no town to stand in. The metadata files are not —
      // provenance can degrade to its baked-in credit string.
      if (asset.id === 'grid' || asset.id === 'tiles' || asset.id === 'data') throw error;
      results[asset.id] = asset.id === 'provenance' ? {credit: 'USGS 3DEP / USDA NAIP; © OpenStreetMap contributors'} : {};
    }
  }
  // PACK_ASSETS ids are data/platform/tiles/provenance/grid — the tiles
  // JSON lands in results.tiles, not results.tilesData. (Phase 3 fix:
  // the old destructure read results.tilesData, which is undefined, so
  // mountMvTerrain threw on tilesData.demTileIndex, mountMvWorld
  // rejected, and the game silently ran with NO real MV world — no DEM
  // terrain, no 4,429 buildings, no OSM roads — while the loading
  // screen and qa reported success.)
  const {data, platform, tiles: tilesData, provenance} = results;
  const validation = validateMvPack(data, platform);
  const grid = decodeMvGrid(results.grid, data.grid);
  const sampler = createGroundSampler(grid);
  return Object.freeze({
    data,
    platform,
    tilesData,
    provenance,
    grid,
    sampler,
    validation,
    assetStatus: status,
    groundY: sampler.groundY,
    groundFt: sampler.groundFt,
  });
}

export async function mountMvWorld(scene, {signal, onProgress, lowDetail = false} = {}) {
  if (!scene) throw new TypeError('scene is required');
  if (signal?.aborted) throw new Error('MV world load aborted');
  const pack = await loadMvPack(signal, {onProgress});
  if (signal?.aborted || scene.isDisposed === true) throw new Error('MV world load cancelled');
  const terrain = mountMvTerrain(scene, pack, {lowDetail});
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
    meshSupportAtLocal: terrain.meshSupportAtLocal,
    meshHeightAtLocal: terrain.meshHeightAtLocal,
    groundHeightFt: pack.sampler.groundFt,
    setResolution() { return 200; },
    setWaterSurfaceElevationMeters(stageMeters, originNavd88Meters, transformationReceipt) {
      return terrain.setWaterSurfaceElevationMeters(stageMeters, originNavd88Meters, transformationReceipt);
    },
    resetWaterSurface() { return terrain.resetWaterSurface(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      terrain.dispose();
      buildings.dispose();
      roads.dispose();
    },
  });
}
