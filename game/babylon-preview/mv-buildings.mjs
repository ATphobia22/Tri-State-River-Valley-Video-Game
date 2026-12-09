/**
 * All 4,429 MV buildings as per-tile thin instances.
 *
 * Design (the task's own spec): footprints are classified into archetypes;
 * each archetype's template is ONE real footprint polygon (the median-area
 * building of the archetype, normalised to a unit OBB) extruded once, and
 * rendered with Babylon thin instances SPLIT PER SPATIAL TILE (one cloned
 * template per tile per archetype, tight bounding box) so frustum culling
 * skips whole tiles — never one town-wide thin-instance mesh.
 *
 * Adaptation, recorded honestly: a thin-instance template is shared, so
 * walls follow the archetype's representative real polygon scaled to each
 * building's OBB — not each building's exact ring (v57 merged geometry did
 * extrude every exact ring). Per building, the OBB, ground clamp, height,
 * roof rule and roof height are all exact (v57 rules, ported verbatim).
 *
 * Walls: extruded from the template polygon, height hM = clamp(hM, 3.6, 30) m
 * (3.6 m minimum eave), ground clamp sampling every vertex + long-edge
 * midpoints + OBB corners/centre, dark plinth band, facade UVs world-scaled
 * (window size constant at the archetype reference size), two procedural
 * facade atlas variants, backFaceCulling=false.
 * Roofs: pitched gable on house-like footprints (ridge along OBB long axis,
 * roofH = clamp(min(span*(0.30+rh*0.12), (yTop-gTop)*0.8), 1.3, 3.4), 0.24 m
 * overhang, soffit + gable-end triangles); three PBR roof skins (asphalt
 * shingle / standing-seam metal / barrel tile, low-contrast to kill moiré);
 * ridge caps + fascia near the square, chimneys, downtown awnings.
 * Non-house footprints: ear-clipped flat cap + parapet band.
 * All static meshes/materials frozen (freezeWorldMatrix, material.freeze,
 * doNotSyncBoundingInfo after one tight refreshBoundingInfo).
 */
import {
  Mesh, VertexData, Matrix, Quaternion, Vector3,
  PBRMaterial, Color3, DynamicTexture, Texture,
} from '@babylonjs/core';
import shingleUrl from './data/cc0/shingle.jpg?url';
import {buildWallTemplateGeometry, buildGableTemplateGeometry, buildFlatCapTemplateGeometry} from './mv-geometry.mjs';
import {
  wallColorFor, roofColorFor,
  buildShellBuffers, createTileLodManager,
} from './tile-buffers.mjs';
import {createTileStreamer} from './tile-streamer.mjs';
import {registerProceduralTexture} from './procedural-textures.mjs';
const SQUARE = Object.freeze({x: 0.6, z: 0.7}); // courthouse square, repo frame
const NEAR_SQUARE_M = 600;

// Facade atlas paint function, kept separate from the texture so a WebGL
// context loss can repaint it (Row 34): Babylon recreates URL textures
// itself, but DynamicTextures built from a canvas come back black unless
// the app repaints them. Registered once per mount below.
function paintFacadeAtlas(ctx, variant) {
  ctx.clearRect(0, 0, 512, 512);
  if (variant === 0) {
    // Brick courses.
    ctx.fillStyle = '#a8674f';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < 512; y += 16) ctx.fillRect(0, y, 512, 2);
    for (let y = 0; y < 512; y += 16) {
      for (let x = ((y / 16) % 2) * 32; x < 512; x += 64) ctx.fillRect(x, y, 2, 16);
    }
  } else {
    // Painted siding.
    ctx.fillStyle = '#c9b18a';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < 512; y += 24) ctx.fillRect(0, y, 512, 3);
  }
  // Cornice band (top of the atlas = top of the wall).
  ctx.fillStyle = 'rgba(240,230,205,0.9)';
  ctx.fillRect(0, 470, 512, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 468, 512, 2);
  // Storefront band (bottom of the wall).
  ctx.fillStyle = 'rgba(52,40,30,0.85)';
  ctx.fillRect(0, 0, 512, 26);
  // Windows: lit / dark grid, constant size in atlas space.
  let lit = false;
  for (let y = 64; y < 440; y += 64) {
    for (let x = 24; x < 500; x += 64) {
      lit = !lit;
      ctx.fillStyle = lit ? '#ffe9a8' : '#2c3542';
      ctx.fillRect(x, y, 34, 44);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(x, y, 34, 3);
    }
  }
}

function makeFacadeAtlas(scene, variant) {
  const tex = new DynamicTexture(`mv-facade-atlas-${variant}`, {width: 512, height: 512}, scene, true);
  paintFacadeAtlas(tex.getContext(), variant);
  tex.update();
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

function buildTemplateMesh(scene, name, geometry, material) {
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = geometry.positions;
  data.indices = geometry.indices;
  data.uvs = geometry.uvs;
  data.colors = geometry.colors;
  data.normals = [];
  VertexData.ComputeNormals(data.positions, data.indices, data.normals);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  return mesh;
}

function setInstances(mesh, matrices, colors, registry, bis) {
  const buf = new Float32Array(matrices.length * 16);
  matrices.forEach((m, i) => m.copyToArray(buf, i * 16));
  mesh.thinInstanceSetBuffer('matrix', buf, 16);
  if (registry) registry.push({mesh, matrices, bis: bis || matrices.map((_, i) => i)});
  if (colors) {
    const cbuf = new Float32Array(colors.length * 4);
    colors.forEach((c, i) => cbuf.set(c, i * 4));
    mesh.thinInstanceSetBuffer('color', cbuf, 4);
  }
  mesh.refreshBoundingInfo();
  mesh.freezeWorldMatrix();
  mesh.doNotSyncBoundingInfo = true;
  return mesh;
}

function composeMatrix(x, y, z, yaw, sx, sy, sz) {
  return Matrix.Compose(
    new Vector3(sx, sy, sz),
    Quaternion.RotationYawPitchRoll(yaw, 0, 0),
    new Vector3(x, y, z),
  );
}

export function mountMvBuildings(scene, pack) {
  if (!scene || !pack?.tilesData) throw new TypeError('scene and loaded MV pack are required');
  const {tilesData} = pack;
  const meshes = [];
  const disposables = [];
  const instanceRegistry = [];
  const buildingCenters = new Map();
  const detailMeshesByTile = new Map();
  const shellMeshesByTile = new Map();
  let instanceCount = 0;
  let drawCalls = 0;
  const tileKey = (tx, ty) => `${tx},${ty}`;

  // --- materials (frozen after setup) ---
  const atlases = [makeFacadeAtlas(scene, 0), makeFacadeAtlas(scene, 1)];
  atlases.forEach((atlas, i) => {
    registerProceduralTexture(`mv-facade-atlas-${i}`, () => {
      paintFacadeAtlas(atlas.getContext(), i);
      atlas.update();
    });
  });
  const wallMaterials = atlases.map((atlas, i) => {
    const m = new PBRMaterial(`mv-wall-facade-${i}`, scene);
    m.albedoTexture = atlas;
    m.albedoColor = new Color3(1, 1, 1);
    m.roughness = 0.91;
    m.metallic = 0.015;
    m.backFaceCulling = false;
    m.freeze();
    return m;
  });
  const shingleBump = new Texture(shingleUrl, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
  shingleBump.wrapU = Texture.WRAP_ADDRESSMODE;
  shingleBump.wrapV = Texture.WRAP_ADDRESSMODE;
  // Row 19: ONE roof material for all three skins. The skin tint travels
  // as a per-instance colour (INSTANCESCOLOR) instead of a material per
  // skin, collapsing up to 3 roof meshes per (tile, archetype) into 1.
  // The shingle bump stays (low contrast); metal/tile lose their distinct
  // roughness/metallic — the shared values below are the asphalt ones,
  // the most common skin. The three skin colours live in tile-buffers.
  const roofMaterial = new PBRMaterial('mv-roof-merged', scene);
  roofMaterial.albedoColor = new Color3(1, 1, 1);
  roofMaterial.bumpTexture = shingleBump;
  roofMaterial.roughness = 0.88;
  roofMaterial.metallic = 0.02;
  roofMaterial.backFaceCulling = false;
  roofMaterial.freeze();
  const flatMaterial = new PBRMaterial('mv-roof-membrane', scene);
  flatMaterial.albedoColor = new Color3(0.34, 0.36, 0.33);
  flatMaterial.roughness = 0.9;
  flatMaterial.metallic = 0.02;
  flatMaterial.backFaceCulling = false;
  flatMaterial.freeze();
  const trimMaterial = new PBRMaterial('mv-roof-trim', scene);
  trimMaterial.albedoColor = new Color3(0.35, 0.38, 0.39);
  trimMaterial.roughness = 0.72;
  trimMaterial.metallic = 0.28;
  trimMaterial.backFaceCulling = false;
  trimMaterial.freeze();
  disposables.push(() => {
    wallMaterials.forEach((m) => m.dispose());
    roofMaterial.dispose();
    flatMaterial.dispose();
    trimMaterial.dispose();
    atlases.forEach((t) => t.dispose());
    shingleBump.dispose();
  });

  // --- template geometries (extruded once per archetype) ---
  const gableGeo = buildGableTemplateGeometry();
  const boxGeo = (() => {
    // Unit box template for chimneys / awnings / ridge caps / fascia.
    const positions = [];
    const indices = [];
    const uvs = [];
    const colors = [];
    const c = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
      [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]];
    const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
    for (const f of faces) {
      const base = positions.length / 3;
      for (const vi of f) { positions.push(...c[vi]); uvs.push(0.5, 0.5); colors.push(1, 1, 1, 1); }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return {positions, indices, uvs, colors};
  })();

  const wallColour = (index) => wallColorFor(index);

  let wallMeshes = 0;
  let roofMeshes = 0;
  let flatMeshes = 0;
  let dressingMeshes = 0;
  for (const tile of tilesData.tiles) {
    const [tx, ty] = tile.tile;
    const detailStartIndex = meshes.length;
    const byArchetype = new Map();
    for (const b of tile.buildings) {
      if (!byArchetype.has(b.archetype)) byArchetype.set(b.archetype, []);
      byArchetype.get(b.archetype).push(b);
    }
    const chimneys = [];
    const chimneyBis = [];
    const awnings = [];
    const awningBis = [];
    const ridges = [];
    const ridgeBis = [];
    const fascias = [];
    const fasciaBis = [];
    for (const [archetype, list] of byArchetype) {
      const arch = tilesData.archetypes[archetype];
      const refScale = (arch.refLongM + arch.refShortM) / 2;
      const wallGeo = buildWallTemplateGeometry(arch.templateRing, refScale);
      const useB = list[0].i % 3 === 0;
      const wallMesh = buildTemplateMesh(scene, `mv-buildings-${tx}-${ty}-${archetype}`, wallGeo, wallMaterials[useB ? 1 : 0]);
      const matrices = [];
      const colors = [];
      const bis = [];
      for (const b of list) {
        matrices.push(composeMatrix(b.cx, b.yBase, b.cz, -b.angle, b.longM, b.yTop - b.yBase, b.shortM));
        colors.push(wallColour(b.colourIndex));
        bis.push(b.i);
        buildingCenters.set(b.i, [b.cx, b.cz]);
      }
      setInstances(wallMesh, matrices, colors, instanceRegistry, bis);
      wallMesh.metadata = {gameArt: true, layer: 'buildings', tile: [tx, ty], archetype, buildingCount: list.length, surveyAuthority: false};
      meshes.push(wallMesh);
      disposables.push(() => wallMesh.dispose());
      wallMeshes++;
      instanceCount += list.length;

      // Roofs: ONE merged mesh per (tile, archetype) for all gable skins —
      // the skin tint is a per-instance colour (roofColorFor), not a
      // material split. Flat roofs keep their cap + parapet mesh.
      const gables = [];
      const flats = [];
      for (const b of list) {
        if (b.roofH > 0 && b.roofSkin !== null) gables.push(b);
        else flats.push(b);
      }
      if (gables.length) {
        const roofMesh = buildTemplateMesh(scene, `mv-roofs-${tx}-${ty}-${archetype}`, gableGeo, roofMaterial);
        const mats = [];
        const cols = [];
        for (const b of gables) {
          const ridgeLen = Math.max(b.longM, b.shortM);
          const span = Math.min(b.longM, b.shortM);
          mats.push(composeMatrix(b.cx, b.yTop - 0.06, b.cz, -b.angle, ridgeLen + 0.48, b.roofH, span + 0.48));
          cols.push(roofColorFor(b));
        }
        setInstances(roofMesh, mats, cols, instanceRegistry, gables.map((b) => b.i));
        roofMesh.metadata = {gameArt: true, layer: 'buildings', tile: [tx, ty], archetype, roof: 'gable-merged-skins', buildingCount: gables.length, surveyAuthority: false};
        meshes.push(roofMesh);
        disposables.push(() => roofMesh.dispose());
        roofMeshes++;
        instanceCount += gables.length;
      }
      if (flats.length) {
        const flatGeo = buildFlatCapTemplateGeometry(arch.templateRing);
        const capMesh = buildTemplateMesh(scene, `mv-flat-caps-${tx}-${ty}-${archetype}`, flatGeo, flatMaterial);
        const mats = flats.map((b) => composeMatrix(b.cx, b.yTop, b.cz, -b.angle, b.longM, 1, b.shortM));
        setInstances(capMesh, mats, null, instanceRegistry, flats.map((b) => b.i));
        capMesh.metadata = {gameArt: true, layer: 'buildings', tile: [tx, ty], archetype, roof: 'flat-cap-parapet', buildingCount: flats.length, surveyAuthority: false};
        meshes.push(capMesh);
        disposables.push(() => capMesh.dispose());
        flatMeshes++;
        instanceCount += flats.length;
      }
    }
    // Dressing near the square: chimneys (every 8th house-like), ridge caps +
    // fascia (house-like within 600 m), awnings (downtown commercial within 600 m).
    for (const b of tile.buildings) {
      const distSq = Math.hypot(b.cx - SQUARE.x, b.cz - SQUARE.z);
      const ridgeLen = Math.max(b.longM, b.shortM);
      const span = Math.min(b.longM, b.shortM);
      if (b.roofH > 0 && b.i % 8 === 0) {
        chimneys.push(composeMatrix(b.cx + Math.cos(b.angle) * ridgeLen * 0.2, b.yTop + b.roofH * 0.55, b.cz + Math.sin(b.angle) * ridgeLen * 0.2, -b.angle, 0.6, 1.4, 0.6));
        chimneyBis.push(b.i);
      }
      if (b.roofH > 0 && distSq < NEAR_SQUARE_M) {
        ridges.push(composeMatrix(b.cx, b.yTop + b.roofH - 0.02, b.cz, -b.angle, ridgeLen + 0.5, 1, 1));
        ridgeBis.push(b.i);
        // Fascia runs along the eaves: offset from the centre along the OBB
        // short axis (-sin(angle), cos(angle)) in world XZ.
        const px = -Math.sin(b.angle) * (span / 2 + 0.24);
        const pz = Math.cos(b.angle) * (span / 2 + 0.24);
        fascias.push(composeMatrix(b.cx + px, b.yTop + 0.02, b.cz + pz, -b.angle, ridgeLen + 0.5, 1, 1));
        fascias.push(composeMatrix(b.cx - px, b.yTop + 0.02, b.cz - pz, -b.angle, ridgeLen + 0.5, 1, 1));
        fasciaBis.push(b.i, b.i);
      }
      if (b.roofH === 0 && distSq < NEAR_SQUARE_M && ['rect-med', 'rect-large', 'long-bar', 'bar-large'].includes(b.archetype)) {
        const fx = (SQUARE.x - b.cx) / (distSq || 1);
        const fz = (SQUARE.z - b.cz) / (distSq || 1);
        awnings.push(composeMatrix(
          b.cx + fx * (b.shortM / 2 + 0.7), b.yBase + 3.0, b.cz + fz * (b.shortM / 2 + 0.7),
          Math.atan2(fx, fz), Math.min(b.longM * 0.6, 8), 1, 1.2,
        ));
        awningBis.push(b.i);
      }
    }
    // Dressing (Row 19): chimneys, ridge caps, fascia and awnings all use
    // the same box template and the same trim material, so they merge into
    // ONE thin-instance mesh per tile instead of four.
    const dressing = [];
    const dressingBis = [];
    dressing.push(...chimneys); dressingBis.push(...chimneyBis);
    dressing.push(...ridges); dressingBis.push(...ridgeBis);
    dressing.push(...fascias); dressingBis.push(...fasciaBis);
    dressing.push(...awnings); dressingBis.push(...awningBis);
    if (dressing.length) {
      const mesh = buildTemplateMesh(scene, `mv-dressing-${tx}-${ty}`, boxGeo, trimMaterial);
      setInstances(mesh, dressing, null, instanceRegistry, dressingBis);
      mesh.metadata = {gameArt: true, layer: 'buildings', tile: [tx, ty], detail: 'dressing-merged', surveyAuthority: false};
      meshes.push(mesh);
      disposables.push(() => mesh.dispose());
      dressingMeshes++;
      instanceCount += dressing.length;
    }
    detailMeshesByTile.set(tileKey(tx, ty), meshes.slice(detailStartIndex));
  }
  drawCalls = wallMeshes + roofMeshes + flatMeshes + dressingMeshes;

  // --- Per-tile LOD shells (Row 13): far tiles render as merged
  // windowless shells — one thin-instance box per building for walls and
  // one for the roof cap (~14 tris/building vs ~42 detailed). Buffers are
  // built in the tile-builder worker (tile-streamer.mjs, main-thread
  // fallback); the detailed meshes stay visible until the shells are
  // ready, so a slow worker never blocks the first frame. Orbit mode
  // forces every tile to shell.
  const shellMaterial = new PBRMaterial('mv-shell', scene);
  shellMaterial.albedoColor = new Color3(1, 1, 1);
  shellMaterial.roughness = 0.92;
  shellMaterial.metallic = 0.01;
  shellMaterial.backFaceCulling = false;
  shellMaterial.freeze();
  disposables.push(() => shellMaterial.dispose());
  const hiddenBuildings = new Set();
  const lodTiles = tilesData.tiles
    .filter((t) => t.buildings.length)
    .map((t) => {
      const xs = t.buildings.map((b) => b.cx);
      const zs = t.buildings.map((b) => b.cz);
      return {
        id: tileKey(...t.tile), tile: t.tile,
        xMin: Math.min(...xs), xMax: Math.max(...xs),
        zMin: Math.min(...zs), zMax: Math.max(...zs),
        buildings: t.buildings,
      };
    });
  const lodManager = createTileLodManager({tiles: lodTiles, detailM: 800, shellM: 1000, maxSwapsPerFrame: 2});
  const streamer = createTileStreamer({
    // Direct new-Worker(new-URL(...)) so Vite emits the worker chunk
    // (a bare URL passed as workerUrl is never emitted and 404s).
    createWorker: () => new Worker(new URL('./tile-builder.worker.mjs', import.meta.url), {type: 'module'}),
  });
  disposables.push(() => streamer.dispose());
  let shellMeshes = 0;
  let shellsReadyFlag = false;
  let shellRebuildToken = 0;

  // Set thin-instance buffers that are already Float32Arrays (worker or
  // main-thread shell buffers) — setInstances() takes Matrix objects, so
  // shells need this direct path.
  function setInstanceBuffers(mesh, matrixBuf, colorBuf) {
    mesh.thinInstanceSetBuffer('matrix', matrixBuf, 16);
    if (colorBuf) mesh.thinInstanceSetBuffer('color', colorBuf, 4);
    mesh.refreshBoundingInfo();
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    return mesh;
  }

  // Build (or rebuild) every tile's shell buffers in the worker and apply
  // them to the shell meshes, creating the meshes on the first pass.
  // hideNear() re-runs this so hidden GLB footprints stay hidden in
  // shells too. Guarded by a token so overlapping rebuilds cannot apply
  // stale buffers.
  async function rebuildShells() {
    const token = ++shellRebuildToken;
    for (const t of lodTiles) {
      const buffers = await streamer.buildTile(t.id, t.buildings, {hidden: hiddenBuildings});
      if (token !== shellRebuildToken) return;
      let pair = shellMeshesByTile.get(t.id);
      if (!pair) {
        const wallMesh = buildTemplateMesh(scene, `mv-shell-walls-${t.id}`, boxGeo, shellMaterial);
        const roofMesh = buildTemplateMesh(scene, `mv-shell-roofs-${t.id}`, boxGeo, shellMaterial);
        wallMesh.metadata = {gameArt: true, layer: 'buildings', tile: t.tile, lod: 'shell', part: 'walls', surveyAuthority: false};
        roofMesh.metadata = {gameArt: true, layer: 'buildings', tile: t.tile, lod: 'shell', part: 'roofs', surveyAuthority: false};
        const level = lodManager.level(t.id);
        wallMesh.setEnabled(level === 'shell');
        roofMesh.setEnabled(level === 'shell');
        if (level === 'shell') {
          for (const m of detailMeshesByTile.get(t.id) || []) m.setEnabled(false);
        }
        meshes.push(wallMesh, roofMesh);
        disposables.push(() => { wallMesh.dispose(); roofMesh.dispose(); });
        shellMeshes += 2;
        pair = [wallMesh, roofMesh];
        shellMeshesByTile.set(t.id, pair);
      }
      setInstanceBuffers(pair[0], buffers.wallMatrices, buffers.wallColors);
      setInstanceBuffers(pair[1], buffers.roofMatrices, buffers.roofColors);
    }
    shellsReadyFlag = true;
  }
  const shellsReady = rebuildShells().catch(() => { /* shells are optional; detail stays visible */ });

  function setLodRadii(detailM, shellM) {
    lodManager.setRadii(detailM, shellM);
  }

  // Apply the LOD manager's bounded swaps: for each swapped tile, hide
  // the detailed meshes and show the shell meshes, or the reverse.
  // No-op until the shells exist. Returns the swap list for diagnostics.
  function updateLod(heroX, heroZ, {orbit = false} = {}) {
    if (!shellsReadyFlag) return {swaps: [], pending: true};
    const {swaps} = lodManager.update(heroX, heroZ, {orbit});
    for (const {id, level} of swaps) {
      const detail = detailMeshesByTile.get(id) || [];
      const shells = shellMeshesByTile.get(id) || [];
      const showDetail = level === 'detail';
      for (const m of detail) m.setEnabled(showDetail);
      for (const m of shells) m.setEnabled(!showDetail);
    }
    return {swaps, pending: false};
  }

  const metadata = Object.freeze({
    state: 'loaded',
    source: 'IGIO Building Footprints 2016-2020 + OGC 3D City Platform LOD1 (v57 pack)',
    buildingCount: 4429,
    archetypes: Object.fromEntries(Object.entries(tilesData.archetypes).map(([k, v]) => [k, v.count])),
    houseLike: tilesData.tiles.reduce((s, t) => s + t.buildings.filter((b) => b.roofH > 0).length, 0),
    tileCount: tilesData.tiles.length,
    wallMeshes,
    roofMeshes,
    flatCapMeshes: flatMeshes,
    dressingMeshes,
    shellMeshes: lodTiles.length * 2, // planned total once shellsReady resolves; live count in lodSnapshot()
    drawCalls,
    thinInstanceCount: instanceCount,
    surveyAuthority: false,
    elevationClaim: 'DEM_PROXY_NOT_CERTIFIED_LAG',
  });
  // Hide every thin instance of the buildings whose footprint centre falls
  // within radiusM of any of the given [x, z] points, by zero-scaling those
  // instances in place. Used by the geographic stage to keep the courthouse
  // GLB and the six CC0 external-town GLBs from doubling up with the MV
  // extrusion standing on the same footprint. Returns the counts hidden.
  function hideNear(points, radiusM = 6) {
    if (!Array.isArray(points) || !points.length) return {hiddenBuildings: 0, hiddenInstances: 0};
    const hidden = new Set();
    for (const [bi, [cx, cz]] of buildingCenters) {
      for (const [px, pz] of points) {
        if (Math.hypot(cx - px, cz - pz) <= radiusM) { hidden.add(bi); break; }
      }
    }
    if (!hidden.size) return {hiddenBuildings: 0, hiddenInstances: 0};
    for (const bi of hidden) hiddenBuildings.add(bi);
    let hiddenInstances = 0;
    const zero = Matrix.Zero();
    for (const entry of instanceRegistry) {
      let changed = false;
      for (let i = 0; i < entry.bis.length; i++) {
        if (hidden.has(entry.bis[i])) {
          entry.matrices[i] = zero;
          hiddenInstances++;
          changed = true;
        }
      }
      if (changed) {
        const buf = new Float32Array(entry.matrices.length * 16);
        entry.matrices.forEach((m, i) => m.copyToArray(buf, i * 16));
        entry.mesh.thinInstanceSetBuffer('matrix', buf, 16);
        entry.mesh.refreshBoundingInfo();
      }
    }
    // Shells were built from the same building records: rebuild them with
    // the updated hidden set so the GLB footprints stay hidden there too.
    if (shellsReadyFlag) rebuildShells().catch(() => {});
    return {hiddenBuildings: hidden.size, hiddenInstances};
  }
  return Object.freeze({
    meshes,
    metadata,
    hideNear,
    updateLod,
    setLodRadii,
    shellsReady,
    lodSnapshot() {
      return Object.freeze({
        ready: shellsReadyFlag,
        shellMeshes,
        detailDrawCalls: drawCalls,
        ...lodManager.snapshot(),
        streamer: streamer.snapshot(),
      });
    },
    dispose() { disposables.forEach((fn) => { try { fn(); } catch { /* already disposed */ } }); },
  });
}
