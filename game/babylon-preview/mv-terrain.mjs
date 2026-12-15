/**
 * Full-town MV terrain: the 200x200 DEM extent (9.1 x 9.2 km) as 2x2 tiled
 * heightmap meshes wearing the graded NAIP (1024x832 per tile, 512x416 low
 * tier via mipmaps), terrain-tint vertex colours, a 70 m skirt ring + a
 * far-ground apron, and channel-masked water quads (DEM cells < 346.5 ft
 * only, scenery only — there is no flood state anywhere in this runtime).
 *
 * Vertical: shipped-frame Y is true metres relative to the courthouse ground
 * (see mv-data.mjs for the ftToY adaptation note). Water pool Y (shipped) is
 * (342.54 - 402.71) * 0.3048 + 0.05 = -18.29 m; the v57-frame reference
 * ftToY(342.54) + 0.05 = 0.39 is recorded in the metadata.
 */
import {Mesh, VertexData, PBRMaterial, Color3, Texture} from '@babylonjs/core';
import naipTile00Url from './data/naip-tile-0-0.jpg?url';
import naipTile10Url from './data/naip-tile-1-0.jpg?url';
import naipTile01Url from './data/naip-tile-0-1.jpg?url';
import naipTile11Url from './data/naip-tile-1-1.jpg?url';
import naipTile00LowUrl from './data/naip-tile-0-0-low.jpg?url';
import naipTile10LowUrl from './data/naip-tile-1-0-low.jpg?url';
import naipTile01LowUrl from './data/naip-tile-0-1-low.jpg?url';
import naipTile11LowUrl from './data/naip-tile-1-1-low.jpg?url';
import grassNorUrl from './data/cc0/grass-nor.jpg?url';
import {createTextureBudget} from './texture-stream.mjs';
import {
  DEG_PER_M_LON,
  DEG_PER_M_LAT,
  COURTHOUSE_LONLAT,
  FT_TO_M,
  WATER_MASK_MAX_FT,
  WATER_POOL_FT,
  createMeshGroundSampler,
} from './mv-data.mjs';

const NAIP_TILE_URLS = Object.freeze({
  '0,0': naipTile00Url,
  '1,0': naipTile10Url,
  '0,1': naipTile01Url,
  '1,1': naipTile11Url,
});

const NAIP_TILE_URLS_LOW = Object.freeze({
  '0,0': naipTile00LowUrl,
  '1,0': naipTile10LowUrl,
  '0,1': naipTile01LowUrl,
  '1,1': naipTile11LowUrl,
});

/**
 * Vite includes KTX2 variants only when the optional encoder produced them.
 * Node tests have no import.meta.glob transform, so they use the JPEG path.
 */
const KTX2_NAIP_ASSETS = typeof import.meta.glob === 'function'
  ? import.meta.glob('./data/naip-tile-*.ktx2', {eager: true, query: '?url', import: 'default'})
  : {};
const NAIP_TILE_URLS_KTX2 = Object.freeze({
  '0,0': KTX2_NAIP_ASSETS['./data/naip-tile-0-0.ktx2'] || null,
  '1,0': KTX2_NAIP_ASSETS['./data/naip-tile-1-0.ktx2'] || null,
  '0,1': KTX2_NAIP_ASSETS['./data/naip-tile-0-1.ktx2'] || null,
  '1,1': KTX2_NAIP_ASSETS['./data/naip-tile-1-1.ktx2'] || null,
});
const NAIP_TILE_URLS_LOW_KTX2 = Object.freeze({
  '0,0': KTX2_NAIP_ASSETS['./data/naip-tile-0-0-low.ktx2'] || null,
  '1,0': KTX2_NAIP_ASSETS['./data/naip-tile-1-0-low.ktx2'] || null,
  '0,1': KTX2_NAIP_ASSETS['./data/naip-tile-0-1-low.ktx2'] || null,
  '1,1': KTX2_NAIP_ASSETS['./data/naip-tile-1-1-low.ktx2'] || null,
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

import {terrainTint} from './mv-geometry.mjs';

function demLonLat(grid, col, row) {
  const g = grid.meta;
  return [
    g.lonMin + (col / (g.cols - 1)) * (g.lonMax - g.lonMin),
    g.latMax - (row / (g.rows - 1)) * (g.latMax - g.latMin),
  ];
}

function repoFromLonLat(lon, lat) {
  return [
    (lon - COURTHOUSE_LONLAT[0]) / DEG_PER_M_LON,
    -(lat - COURTHOUSE_LONLAT[1]) / DEG_PER_M_LAT,
  ];
}

export function mountMvTerrain(scene, pack, {lowDetail = false} = {}) {
  if (!scene || !pack?.grid || !pack?.sampler) throw new TypeError('scene and loaded MV pack are required');
  const {grid, sampler, tilesData} = pack;
  const meshGround = createMeshGroundSampler(grid);
  const meshes = [];
  const tileMeshes = [];
  const waterMeshes = [];
  const disposables = [];
  const courthouseFt = sampler.courthouseFt;
  const toY = (ft) => (ft - courthouseFt) * FT_TO_M;
  const poolY = toY(WATER_POOL_FT) + 0.05;

  // Texture residency budget is a conservative RGBA+mipmap estimate. KTX2
  // may transcode to a smaller hardware block format, but memory accounting
  // deliberately does not assume that every device supports the same format.
  const textureBudget = createTextureBudget({maxBytes: 80 * 1024 * 1024});
  const tileTextureRecords = [];
  let textureStageDisposed = false;
  textureBudget.register('grass-normal', 1024, 1024);
  textureBudget.register('water-bump', 1024, 1024);

  function setTileTextureQuality(record, requestedTier) {
    const requested = requestedTier === 'low' ? 'low' : 'high';
    if (record.tier === requested && record.texture) {
      return Object.freeze({state: 'ready', tier: requested, source: record.source});
    }
    if (record.requestedTier === requested) {
      return Object.freeze({state: 'loading', tier: requested});
    }
    let tier = requested;
    let generation = record.generation + 1;
    let budgetKey = `naip-${record.key}-${tier}-${generation}`;
    let reservation = textureBudget.register(budgetKey, tier === 'high' ? 1024 : 512, tier === 'high' ? 832 : 416);
    if (!reservation.ok && tier === 'high') {
      tier = 'low';
      budgetKey = `naip-${record.key}-${tier}-${generation}`;
      reservation = textureBudget.register(budgetKey, 512, 416);
    }
    if (!reservation.ok) {
      return Object.freeze({state: 'budget-limited', tier: record.tier || 'none', requested});
    }

    record.generation = generation;
    record.requestedTier = requested;
    record.pendingTexture?.dispose();
    record.pendingTexture = null;
    const jpegUrl = tier === 'high' ? NAIP_TILE_URLS[record.key] : NAIP_TILE_URLS_LOW[record.key];
    const ktx2Url = tier === 'high' ? NAIP_TILE_URLS_KTX2[record.key] : NAIP_TILE_URLS_LOW_KTX2[record.key];
    const previousTexture = record.texture;
    const previousBudgetKey = record.budgetKey;

    // Keep a valid JPEG immediately available while an optional KTX2 texture
    // transcodes. This is also the no-KTX2 / decoder-failure fallback.
    const jpegTexture = new Texture(jpegUrl, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
    jpegTexture.wrapU = Texture.CLAMP_ADDRESSMODE;
    jpegTexture.wrapV = Texture.CLAMP_ADDRESSMODE;
    const wasFrozen = record.material.isFrozen;
    if (wasFrozen) record.material.unfreeze();
    record.material.albedoTexture = jpegTexture;
    if (wasFrozen) record.material.freeze();
    record.texture = jpegTexture;
    record.tier = tier;
    record.source = 'jpeg';
    record.requestedTier = null;
    record.budgetKey = budgetKey;
    previousTexture?.dispose();
    if (previousBudgetKey) textureBudget.release(previousBudgetKey);

    if (ktx2Url) {
      const ktx2Texture = new Texture(
        ktx2Url,
        scene,
        false,
        false,
        Texture.TRILINEAR_SAMPLINGMODE,
        () => {
          if (textureStageDisposed || record.generation !== generation) {
            ktx2Texture.dispose();
            return;
          }
          const old = record.texture;
          const frozen = record.material.isFrozen;
          if (frozen) record.material.unfreeze();
          record.material.albedoTexture = ktx2Texture;
          if (frozen) record.material.freeze();
          ktx2Texture.wrapU = Texture.CLAMP_ADDRESSMODE;
          ktx2Texture.wrapV = Texture.CLAMP_ADDRESSMODE;
          record.texture = ktx2Texture;
          record.pendingTexture = null;
          record.source = 'ktx2-uastc';
          old?.dispose();
        },
        () => {
          if (record.generation === generation) record.pendingTexture = null;
          ktx2Texture.dispose();
        },
      );
      record.pendingTexture = ktx2Texture;
    }
    return Object.freeze({state: 'loading', tier, source: ktx2Url ? 'ktx2-uastc-with-jpeg-fallback' : 'jpeg'});
  }

  function setTextureQuality(tier = 'high') {
    const requested = tier === 'low' ? 'low' : 'high';
    const results = tileTextureRecords.map(record => setTileTextureQuality(record, requested));
    return Object.freeze({
      state: results.some(result => result.state === 'loading') ? 'loading' : 'ready',
      tier: requested,
      tiles: results.length,
      ktx2Available: results.filter(result => result.source === 'ktx2-uastc-with-jpeg-fallback').length,
      budget: textureBudget.snapshot(),
    });
  }

  const grassNor = new Texture(grassNorUrl, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
  grassNor.wrapU = Texture.WRAP_ADDRESSMODE;
  grassNor.wrapV = Texture.WRAP_ADDRESSMODE;
  disposables.push(() => grassNor.dispose());
  // Separate bump instance for the water: its uOffset scrolls every
  // frame in updateWater, and sharing the terrain's texture would scroll
  // the ground bump too.
  const waterBump = new Texture(grassNorUrl, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
  waterBump.wrapU = Texture.WRAP_ADDRESSMODE;
  waterBump.wrapV = Texture.WRAP_ADDRESSMODE;
  waterBump.uScale = 8;
  waterBump.vScale = 8;
  disposables.push(() => waterBump.dispose());

  // Water tiers (Row 17): 'low' is the PBR quad + scrolling bump
  // (no reflection pass); 'high' is WaterMaterial with a small render
  // list (terrain tiles only), loaded on demand from @babylonjs/materials
  // so the main chunk never pays for it. One shared record per tile.
  let waterTier = 'low';
  let waterMaterialClass = null;
  const waterRecords = [];
  function applyWaterTier(tier) {
    waterTier = tier;
    for (const rec of waterRecords) {
      if (tier === 'high' && waterMaterialClass && !rec.highMaterial) {
        const wm = new waterMaterialClass(`mv-water-high-${rec.tx}-${rec.ty}`, scene);
        wm.bumpTexture = waterBump;
        wm.waterColor = new Color3(0.13, 0.28, 0.3);
        wm.waterColor2 = new Color3(0.2, 0.42, 0.44);
        wm.alpha = 0.92;
        wm.waveHeight = 0.12;
        wm.waveLength = 0.12;
        wm.windForce = 6;
        for (const tm of tileMeshes) wm.addToRenderList(tm);
        rec.highMaterial = wm;
        disposables.push(() => wm.dispose());
      }
      rec.mesh.material = tier === 'high' && rec.highMaterial ? rec.highMaterial : rec.lowMaterial;
    }
  }
  async function setWaterTier(tier) {
    if (tier === 'high' && !waterMaterialClass) {
      try {
        ({WaterMaterial: waterMaterialClass} = await import('@babylonjs/materials/water/waterMaterial.js'));
      } catch {
        return {tier: waterTier, highAvailable: false};
      }
    }
    applyWaterTier(tier);
    return {tier: waterTier, highAvailable: !!waterMaterialClass};
  }
  // Scroll the low-tier water bump slowly; high tier scrolls its own
  // bump via the same texture. dt is seconds.
  function updateWater(dt) {
    waterBump.uOffset = (waterBump.uOffset + dt * 0.008) % 1;
    waterBump.vOffset = (waterBump.vOffset + dt * 0.005) % 1;
  }

  let totalTris = 0;
  let waterCells = 0;
  for (const demTile of tilesData.demTileIndex) {
    const [tx, ty] = demTile.tile;
    const cols = demTile.colEnd - demTile.colStart; // 100
    const rows = demTile.rowEnd - demTile.rowStart; // 100
    const n = cols + 1;
    const m = rows + 1;
    const positions = new Float32Array(n * m * 3);
    const uvs = new Float32Array(n * m * 2);
    const colors = new Float32Array(n * m * 4);
    const indices = new Uint32Array(cols * rows * 6);
    // Tile lon/lat bounds for UVs (v grows north, matching buildTerrainGeometry).
    const [lonW] = demLonLat(grid, demTile.colStart, 0);
    const [lonE] = demLonLat(grid, demTile.colEnd, 0);
    const [, latN] = demLonLat(grid, 0, demTile.rowStart);
    const [, latS] = demLonLat(grid, 0, demTile.rowEnd);
    const ftAt = (r, c) => {
      const g = grid.meta;
      return g.minFt + grid.samples[r * g.cols + c] * g.stepFt;
    };
    let vi = 0;
    for (let r = demTile.rowStart; r <= demTile.rowEnd; r++) {
      for (let c = demTile.colStart; c <= demTile.colEnd; c++) {
        const [lon, lat] = demLonLat(grid, c, r);
        const [x, z] = repoFromLonLat(lon, lat);
        const ft = ftAt(r, c);
        positions[vi * 3] = x;
        positions[vi * 3 + 1] = toY(ft);
        positions[vi * 3 + 2] = z;
        uvs[vi * 2] = (lon - lonW) / (lonE - lonW);
        uvs[vi * 2 + 1] = (lat - latS) / (latN - latS);
        // Slope from DEM neighbours (rise over ~46 m cell spacing).
        const dEast = ftAt(r, Math.min(grid.cols - 1, c + 1)) - ftAt(r, Math.max(0, c - 1));
        const dSouth = ftAt(Math.min(grid.rows - 1, r + 1), c) - ftAt(Math.max(0, r - 1), c);
        const slope = Math.hypot(dEast, dSouth) * FT_TO_M / (2 * 46);
        const [cr, cg, cb] = terrainTint(ft, slope);
        colors[vi * 4] = cr;
        colors[vi * 4 + 1] = cg;
        colors[vi * 4 + 2] = cb;
        colors[vi * 4 + 3] = 1;
        vi++;
      }
    }
    let k = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * n + c;
        const b = a + 1;
        const d = a + n;
        const e = d + 1;
        indices[k++] = a; indices[k++] = d; indices[k++] = b;
        indices[k++] = b; indices[k++] = d; indices[k++] = e;
      }
    }
    totalTris += cols * rows * 2;
    const material = new PBRMaterial(`mv-terrain-${tx}-${ty}`, scene);
    const tileTextureRecord = {
      key: `${tx},${ty}`, material, texture: null, pendingTexture: null,
      tier: null, requestedTier: null, source: 'jpeg', budgetKey: null,
      generation: 0,
    };
    tileTextureRecords.push(tileTextureRecord);
    setTileTextureQuality(tileTextureRecord, lowDetail ? 'low' : 'high');
    material.bumpTexture = grassNor;
    material.bumpTexture.uScale = 400;
    material.bumpTexture.vScale = 400;
    material.albedoColor = new Color3(1, 1, 1);
    // The NAIP raster is authored colour data; keep it legible at every time of day.
    material.unlit = true;
    material.roughness = 1;
    material.metallic = 0;
    material.backFaceCulling = false;
    const mesh = new Mesh(`mv-terrain-tile-${tx}-${ty}`, scene);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.uvs = uvs;
    data.colors = colors;
    data.normals = [];
    VertexData.ComputeNormals(data.positions, data.indices, data.normals);
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.metadata = {
      gameArt: true,
      layer: 'terrain',
      tile: [tx, ty],
      source: 'USGS 3DEP DEM 200x200 (Indiana 2020 mosaic) + USDA NAIP graded aerial',
      surveyAuthority: false,
      verticalDatumVerified: false,
      elevationClaim: 'DEM_PROXY_NOT_CERTIFIED_LAG',
    };
    mesh.freezeWorldMatrix();
    material.freeze();
    meshes.push(mesh);
    tileMeshes.push(mesh);
    disposables.push(() => {
      tileTextureRecord.generation++;
      tileTextureRecord.pendingTexture?.dispose();
      tileTextureRecord.texture?.dispose();
      tileTextureRecord.pendingTexture = null;
      tileTextureRecord.texture = null;
      mesh.dispose();
      material.dispose();
    });

    // Channel-masked water quads over DEM cells < 346.5 ft only, this tile.
    const cellW = ((grid.meta.lonMax - grid.meta.lonMin) / (grid.cols - 1) / DEG_PER_M_LON) * 1.07;
    const cellD = ((grid.meta.latMax - grid.meta.latMin) / (grid.rows - 1) / DEG_PER_M_LAT) * 1.07;
    const wPos = [];
    const wIdx = [];
    for (let r = demTile.rowStart; r < demTile.rowEnd; r++) {
      for (let c = demTile.colStart; c < demTile.colEnd; c++) {
        if (ftAt(r, c) >= WATER_MASK_MAX_FT) continue;
        const [lon, lat] = demLonLat(grid, c, r);
        const [x, z] = repoFromLonLat(lon, lat);
        const base = wPos.length / 3;
        wPos.push(
          x - cellW / 2, poolY, z - cellD / 2,
          x + cellW / 2, poolY, z - cellD / 2,
          x + cellW / 2, poolY, z + cellD / 2,
          x - cellW / 2, poolY, z + cellD / 2,
        );
        wIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        waterCells++;
      }
    }
    if (wPos.length) {
      const waterMaterial = new PBRMaterial(`mv-water-${tx}-${ty}`, scene);
      waterMaterial.albedoColor = new Color3(0.13, 0.28, 0.3);
      waterMaterial.alpha = 0.92;
      waterMaterial.roughness = 0.18;
      waterMaterial.metallic = 0.05;
      waterMaterial.bumpTexture = waterBump;
      waterMaterial.backFaceCulling = false;
      const water = new Mesh(`mv-water-tile-${tx}-${ty}`, scene);
      const wData = new VertexData();
      wData.positions = wPos;
      wData.indices = wIdx;
      wData.normals = [];
      VertexData.ComputeNormals(wData.positions, wData.indices, wData.normals);
      wData.applyToMesh(water);
      water.material = waterMaterial;
      water.isPickable = false;
      water.receiveShadows = false;
      water.metadata = {
        gameArt: true,
        layer: 'river',
        tile: [tx, ty],
        sceneryOnly: true,
        note: 'Channel-masked scenery water at normal pool; no flood state anywhere',
        poolFt: WATER_POOL_FT,
        surveyAuthority: false,
      };
      water.freezeWorldMatrix();
      // NOT frozen: updateWater scrolls the bump texture every frame.
      waterRecords.push({tx, ty, mesh: water, lowMaterial: waterMaterial, highMaterial: null});
      meshes.push(water);
      waterMeshes.push(water);
      disposables.push(() => { water.dispose(); waterMaterial.dispose(); });
    }
  }

  // 70 m skirt ring: boundary strip dropping from edge ground to pool level.
  const skirt = buildSkirtRing(scene, pack, poolY);
  if (skirt) {
    meshes.push(skirt.mesh);
    disposables.push(skirt.dispose);
  }
  // Far-ground apron: the DEM edge never ends in space.
  const apron = buildApron(scene, pack, poolY);
  meshes.push(apron.mesh);
  disposables.push(apron.dispose);

  // Square tile (tx 0, ty 1) carries the courthouse: physics collision source.
  const squareTile = tileMeshes.find((m) => m.name === 'mv-terrain-tile-0-1') || tileMeshes[0];
  let waterSurfaceOffsetY = 0;
  function setWaterSurfaceElevationMeters(stageMeters, originNavd88Meters, transformationReceipt) {
    if (!Number.isFinite(stageMeters) || !Number.isFinite(originNavd88Meters) ||
        typeof transformationReceipt !== 'string' || !transformationReceipt.trim()) {
      throw new TypeError('verified NAVD88 stage, local origin, and transformation receipt are required');
    }
    if (!waterMeshes.length) return Object.freeze({state:'unavailable',reason:'no channel water meshes'});
    const localWaterY = stageMeters - originNavd88Meters;
    waterSurfaceOffsetY = localWaterY - poolY;
    for (const water of waterMeshes) {
      water.unfreezeWorldMatrix?.();
      water.position.y = waterSurfaceOffsetY;
      water.computeWorldMatrix(true);
      water.freezeWorldMatrix();
    }
    return Object.freeze({
      state:'applied',
      datum:'NAVD88',
      stageMeters,
      originNavd88Meters,
      localWaterY,
      offsetY:waterSurfaceOffsetY,
      waterMeshCount:waterMeshes.length,
      floodExtentUpdated:false
    });
  }
  function resetWaterSurface() {
    waterSurfaceOffsetY = 0;
    for (const water of waterMeshes) {
      water.unfreezeWorldMatrix?.();
      water.position.y = 0;
      water.computeWorldMatrix(true);
      water.freezeWorldMatrix();
    }
    return Object.freeze({state:'reset',waterMeshCount:waterMeshes.length,localWaterY:poolY});
  }

  const metadata = Object.freeze({
    state: 'loaded',
    source: 'USGS 3DEP DEM 200x200 + USDA NAIP graded aerial (v57 pack)',
    extentMeters: {x: 9064, z: 9222},
    tileCount: tileMeshes.length,
    tileResolution: 101,
    triangleCount: totalTris,
    waterCells,
    waterPoolY: poolY,
    waterPoolYFtToY: sampler.poolYFtToY,
    courthouseGroundFt: courthouseFt,
    surveyAuthority: false,
    verticalDatumVerified: false,
    elevationClaim: 'DEM_PROXY_NOT_CERTIFIED_LAG',
    credit: 'USGS 3DEP / USDA NAIP (public domain); © OpenStreetMap contributors (ODbL-1.0)',
    // The MV DEM is a 200x200 grid; its source min/max elevations give the
    // terrain height range. (The suite's old 257 value was the 1.6 km slice
    // grid, replaced by the MV DEM in Phase 1.)
    heightRangeMeters: (grid.meta.srcMaxFt - grid.meta.srcMinFt) * FT_TO_M,
    sourceGridResolution: 200,
    // Live readiness of the NAIP albedo textures on the four terrain tiles.
    // A getter (not a frozen snapshot) so the value is true once the local
    // NAIP textures have reached the GPU, whenever the suite reads it.
    get imageryReady() {
      try {
        return tileMeshes.length > 0 && tileMeshes.every((m) => {
          const t = m.material?.albedoTexture;
          return !!t && typeof t.isReady === 'function' && t.isReady();
        });
      } catch { return false; }
    },
  });
  return Object.freeze({
    meshes,
    tileMeshes,
    waterMeshes,
    mesh: squareTile,
    metadata,
    heightAtLocal: sampler.groundY,
    // Mesh support: the highest terrain-mesh height under a capsule at
    // (x, z). The Havok capsule rests on the mesh, not on the bilinear
    // sampler, so the hero's ground and the capsule's vertical target use
    // this — otherwise the hero floats above (or sinks into) the visible
    // terrain wherever the mesh and the sampler disagree.
    meshSupportAtLocal: meshGround.meshSupportY,
    meshHeightAtLocal: meshGround.meshY,
    setResolution() { return 200; },
    setWaterTier,
    setWaterSurfaceElevationMeters,
    resetWaterSurface,
    setTextureQuality,
    updateWater,
    getWaterTier() { return waterTier; },
    getTextureQuality() {
      return Object.freeze({
        tiers: Object.freeze(tileTextureRecords.map(record => record.tier)),
        sources: Object.freeze(tileTextureRecords.map(record => record.source)),
      });
    },
    textureBudgetSnapshot() { return textureBudget.snapshot(); },
    dispose() {
      textureStageDisposed = true;
      disposables.forEach((fn) => { try { fn(); } catch { /* already disposed */ } });
    },
  });
}

function buildSkirtRing(scene, pack, poolY) {
  const {grid, sampler} = pack;
  const g = grid.meta;
  const toY = (ft) => (ft - sampler.courthouseFt) * FT_TO_M;
  // Boundary loop: north edge (row 0, west->east), east edge, south edge, west edge.
  const loop = [];
  for (let c = 0; c < g.cols; c++) loop.push([c, 0]);
  for (let r = 1; r < g.rows; r++) loop.push([g.cols - 1, r]);
  for (let c = g.cols - 2; c >= 0; c--) loop.push([c, g.rows - 1]);
  for (let r = g.rows - 2; r >= 1; r--) loop.push([0, r]);
  const positions = [];
  const indices = [];
  const colors = [];
  for (let i = 0; i < loop.length; i++) {
    const [c, r] = loop[i];
    const [lon, lat] = demLonLat(grid, c, r);
    const [x, z] = repoFromLonLat(lon, lat);
    const [nc, nr] = loop[(i + 1) % loop.length];
    const [lon2, lat2] = demLonLat(grid, nc, nr);
    const [x2, z2] = repoFromLonLat(lon2, lat2);
    // Outward horizontal normal: the loop runs north edge W->E, east edge
    // N->S, south edge E->W, west edge S->N (clockwise seen from above in
    // the repo frame where +z is south), so (dz, -dx) points outward.
    let nx = z2 - z;
    let nz = -(x2 - x);
    const len = Math.hypot(nx, nz) || 1;
    nx /= len; nz /= len;
    // The loop is clockwise in XZ (north edge west->east), so this normal points outward.
    const ft = g.minFt + grid.samples[r * g.cols + c] * g.stepFt;
    const y = toY(ft);
    const base = positions.length / 3;
    positions.push(x, y, z, x + nx * 70, poolY, z + nz * 70);
    colors.push(0.45, 0.4, 0.3, 1, 0.4, 0.36, 0.27, 1);
    if (i > 0) {
      const prev = base - 2;
      indices.push(prev, base, prev + 1, base, base + 1, prev + 1);
    }
  }
  // Close the loop.
  indices.push(positions.length / 3 - 2, 0, positions.length / 3 - 1, 0, 1, positions.length / 3 - 1);
  const material = new PBRMaterial('mv-terrain-skirt', scene);
  material.albedoColor = new Color3(0.45, 0.4, 0.3);
  material.roughness = 1;
  material.metallic = 0;
  material.backFaceCulling = false;
  const mesh = new Mesh('mv-terrain-skirt-ring', scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.colors = colors;
  data.normals = [];
  VertexData.ComputeNormals(data.positions, data.indices, data.normals);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.receiveShadows = false;
  mesh.metadata = {gameArt: true, layer: 'terrain', detail: '70m skirt ring', surveyAuthority: false};
  mesh.freezeWorldMatrix();
  material.freeze();
  return {mesh, dispose() { mesh.dispose(); material.dispose(); }};
}

function buildApron(scene, pack, poolY) {
  const ext = pack.tilesData.demExtentRepoM;
  const pad = 4000;
  const x0 = ext.xMin - pad;
  const x1 = ext.xMax + pad;
  const z0 = ext.zMin - pad;
  const z1 = ext.zMax + pad;
  const material = new PBRMaterial('mv-far-ground-apron', scene);
  material.albedoColor = new Color3(0.23, 0.3, 0.18);
  material.roughness = 1;
  material.metallic = 0;
  material.backFaceCulling = false;
  const mesh = new Mesh('mv-far-ground-apron', scene);
  const data = new VertexData();
  data.positions = [x0, poolY, z0, x1, poolY, z0, x1, poolY, z1, x0, poolY, z1];
  data.indices = [0, 1, 2, 0, 2, 3];
  data.normals = [];
  VertexData.ComputeNormals(data.positions, data.indices, data.normals);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.receiveShadows = false;
  mesh.metadata = {gameArt: true, layer: 'terrain', detail: 'far-ground apron at pool level', surveyAuthority: false};
  mesh.freezeWorldMatrix();
  material.freeze();
  return {mesh, dispose() { mesh.dispose(); material.dispose(); }};
}
