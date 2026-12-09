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
import {ROOF_SKINS} from './mv-data.mjs';
import {buildWallTemplateGeometry, buildGableTemplateGeometry, buildFlatCapTemplateGeometry} from './mv-geometry.mjs';

const WALL_PALETTE = [
  [0.78, 0.62, 0.52], [0.85, 0.78, 0.66], [0.66, 0.6, 0.55], [0.8, 0.79, 0.76],
  [0.74, 0.55, 0.47], [0.83, 0.76, 0.66], [0.72, 0.48, 0.42], [0.88, 0.82, 0.7],
  [0.58, 0.66, 0.58], [0.82, 0.68, 0.44],
];
const SQUARE = Object.freeze({x: 0.6, z: 0.7}); // courthouse square, repo frame
const NEAR_SQUARE_M = 600;

function makeFacadeAtlas(scene, variant) {
  const tex = new DynamicTexture(`mv-facade-atlas-${variant}`, {width: 512, height: 512}, scene, true);
  const ctx = tex.getContext();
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
  let instanceCount = 0;
  let drawCalls = 0;

  // --- materials (frozen after setup) ---
  const atlases = [makeFacadeAtlas(scene, 0), makeFacadeAtlas(scene, 1)];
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
  const roofMaterials = [
    new PBRMaterial('mv-roof-asphalt-shingle', scene),
    new PBRMaterial('mv-roof-standing-seam-metal', scene),
    new PBRMaterial('mv-roof-barrel-tile', scene),
  ];
  roofMaterials[0].albedoColor = new Color3(0.42, 0.4, 0.38);
  roofMaterials[0].bumpTexture = shingleBump;
  roofMaterials[0].roughness = 0.88;
  roofMaterials[0].metallic = 0.02;
  roofMaterials[1].albedoColor = new Color3(0.5, 0.54, 0.56);
  roofMaterials[1].roughness = 0.54;
  roofMaterials[1].metallic = 0.32;
  roofMaterials[2].albedoColor = new Color3(0.58, 0.4, 0.32);
  roofMaterials[2].roughness = 0.85;
  roofMaterials[2].metallic = 0.02;
  for (const m of roofMaterials) { m.backFaceCulling = false; m.freeze(); }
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
    roofMaterials.forEach((m) => m.dispose());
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

  const wallColour = (index) => {
    const pal = WALL_PALETTE[index % WALL_PALETTE.length];
    return [pal[0] + (1 - pal[0]) * 0.38, pal[1] + (1 - pal[1]) * 0.38, pal[2] + (1 - pal[2]) * 0.38, 1];
  };

  let wallMeshes = 0;
  let roofMeshes = 0;
  let flatMeshes = 0;
  let dressingMeshes = 0;
  for (const tile of tilesData.tiles) {
    const [tx, ty] = tile.tile;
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

      // Roofs, split by skin (gable) or flat cap + parapet.
      const gables = [[], [], []];
      const flats = [];
      for (const b of list) {
        if (b.roofH > 0 && b.roofSkin !== null) gables[b.roofSkin].push(b);
        else flats.push(b);
      }
      for (let skin = 0; skin < 3; skin++) {
        if (!gables[skin].length) continue;
        const roofMesh = buildTemplateMesh(scene, `mv-roofs-${tx}-${ty}-${archetype}-${ROOF_SKINS[skin]}`, gableGeo, roofMaterials[skin]);
        const mats = [];
        for (const b of gables[skin]) {
          const ridgeLen = Math.max(b.longM, b.shortM);
          const span = Math.min(b.longM, b.shortM);
          mats.push(composeMatrix(b.cx, b.yTop - 0.06, b.cz, -b.angle, ridgeLen + 0.48, b.roofH, span + 0.48));
        }
        setInstances(roofMesh, mats, null, instanceRegistry, gables[skin].map((b) => b.i));
        roofMesh.metadata = {gameArt: true, layer: 'buildings', tile: [tx, ty], archetype, roofSkin: ROOF_SKINS[skin], buildingCount: gables[skin].length, surveyAuthority: false};
        meshes.push(roofMesh);
        disposables.push(() => roofMesh.dispose());
        roofMeshes++;
        instanceCount += gables[skin].length;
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
    const dressing = [
      ['mv-chimneys', chimneys, chimneyBis, trimMaterial],
      ['mv-ridge-caps', ridges, ridgeBis, trimMaterial],
      ['mv-fascia', fascias, fasciaBis, trimMaterial],
      ['mv-awnings', awnings, awningBis, trimMaterial],
    ];
    for (const [name, list, bis, material] of dressing) {
      if (!list.length) continue;
      const mesh = buildTemplateMesh(scene, `${name}-${tx}-${ty}`, boxGeo, material);
      setInstances(mesh, list, null, instanceRegistry, bis);
      mesh.metadata = {gameArt: true, layer: 'buildings', tile: [tx, ty], detail: name, surveyAuthority: false};
      meshes.push(mesh);
      disposables.push(() => mesh.dispose());
      dressingMeshes++;
      instanceCount += list.length;
    }
  }
  drawCalls = wallMeshes + roofMeshes + flatMeshes + dressingMeshes;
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
    return {hiddenBuildings: hidden.size, hiddenInstances};
  }
  return Object.freeze({
    meshes,
    metadata,
    hideNear,
    dispose() { disposables.forEach((fn) => { try { fn(); } catch { /* already disposed */ } }); },
  });
}
