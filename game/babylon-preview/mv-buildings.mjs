/**
 * Full-town Mount Vernon building renderer.
 *
 * Nine footprint archetypes are instanced per spatial tile. Near tiles use
 * textured wall/cap templates; far tiles swap to two thin-instance shell
 * batches built in a module worker. A main-thread builder is the supported
 * fallback when workers are blocked. The quality governor changes only the
 * detail/shell radii; all 4,429 footprints remain represented.
 */
import {Mesh, MeshBuilder, PBRMaterial, Color3, VertexData} from '@babylonjs/core';
import {ARCHETYPES, ROOF_SKINS} from './mv-data.mjs';
import {
  buildWallTemplateGeometry,
  buildFlatCapTemplateGeometry,
  buildGableTemplateGeometry,
} from './mv-geometry.mjs';
import {
  buildShellBuffers,
  composeYawMatrix,
  createTileLodManager,
  wallColorFor,
  roofColorFor,
} from './tile-buffers.mjs';
import {createTileStreamer} from './tile-streamer.mjs';

const EMPTY_MATRIX = new Float32Array(16);
const EMPTY_COLOR = new Float32Array(4);

function setThinBuffers(mesh, matrices, colors) {
  const matrixBuffer = matrices.length ? matrices : EMPTY_MATRIX;
  const colorBuffer = colors.length ? colors : EMPTY_COLOR;
  mesh.thinInstanceSetBuffer('matrix', matrixBuffer, 16, false);
  mesh.thinInstanceSetBuffer('color', colorBuffer, 4, false);
  mesh.thinInstanceCount = matrices.length / 16;
  try { mesh.thinInstanceRefreshBoundingInfo(true); } catch {}
  mesh.setEnabled(mesh.thinInstanceCount > 0);
}

function createPbrMaterial(scene, name, roughness, metallic) {
  const material = new PBRMaterial(name, scene);
  material.albedoColor = new Color3(1, 1, 1);
  material.roughness = roughness;
  material.metallic = metallic;
  material.useVertexColors = true;
  material.useVertexAlpha = false;
  material.backFaceCulling = true;
  return material;
}

function createTemplateMesh(scene, name, geometry, material, detailTier) {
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
  mesh.metadata = {
    gameArt: true,
    layer: 'buildings',
    detailTier,
    surveyAuthority: false,
  };
  return mesh;
}

function createShellMesh(scene, name, material) {
  const mesh = MeshBuilder.CreateBox(name, {size: 1}, scene);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.metadata = {
    gameArt: true,
    layer: 'buildings',
    detailTier: 'LOD2-windowless-shell',
    surveyAuthority: false,
  };
  mesh.setEnabled(false);
  return mesh;
}

function createInstanceBuffers(records, kind) {
  const matrices = new Float32Array(records.length * 16);
  const colors = new Float32Array(records.length * 4);
  for (let i = 0; i < records.length; i++) {
    const building = records[i];
    const offset = i * 16;
    const color = kind === 'wall' ? wallColorFor(building.colourIndex ?? 0) : roofColorFor(building);
    if (kind === 'wall') {
      const height = Math.max(3.6, (building.yTop ?? 3.6) - (building.yBase ?? 0));
      composeYawMatrix(
        matrices, offset,
        Math.max(1.5, building.longM || 1), height, Math.max(1.5, building.shortM || 1),
        -(building.angle || 0),
        building.cx, building.yBase ?? 0, building.cz,
      );
    } else {
      const roofHeight = building.roofH > 0 ? building.roofH : 0.5;
      composeYawMatrix(
        matrices, offset,
        Math.max(1.5, (building.longM || 1) + 0.48), roofHeight,
        Math.max(1.5, (building.shortM || 1) + 0.48),
        -(building.angle || 0),
        building.cx, building.yTop ?? 0, building.cz,
      );
    }
    colors.set(color, i * 4);
  }
  return {matrices, colors};
}

function buildTileDetail(scene, tile, archetypeDefs, wallMaterial, roofMaterial, meshes) {
  const groups = new Map();
  for (const building of tile.buildings) {
    if (!groups.has(building.archetype)) groups.set(building.archetype, {walls: [], flatRoofs: [], gableRoofs: []});
    const group = groups.get(building.archetype);
    group.walls.push(building);
    if (building.roofH > 0) group.gableRoofs.push(building);
    else group.flatRoofs.push(building);
  }

  const rendered = [];
  for (const archetype of ARCHETYPES) {
    const group = groups.get(archetype);
    if (!group) continue;
    const definition = archetypeDefs[archetype];
    const ring = Array.isArray(definition?.templateRing) ? definition.templateRing : [
      [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5],
    ];
    const referenceScale = Number.isFinite(definition?.refLongM) ? definition.refLongM : 16;
    const wallMesh = createTemplateMesh(
      scene,
      'mv-buildings-' + tile.id + '-' + archetype,
      buildWallTemplateGeometry(ring, referenceScale),
      wallMaterial,
      'LOD1-archetype-wall',
    );
    rendered.push({mesh: wallMesh, kind: 'wall', records: group.walls});
    meshes.push(wallMesh);

    if (group.flatRoofs.length) {
      const roofMesh = createTemplateMesh(
        scene,
        'mv-roofs-' + tile.id + '-' + archetype + '-flat',
        buildFlatCapTemplateGeometry(ring),
        roofMaterial,
        'LOD1-flat-roof-cap',
      );
      rendered.push({mesh: roofMesh, kind: 'roof', roofShape: 'flat', records: group.flatRoofs});
      meshes.push(roofMesh);
    }
    if (group.gableRoofs.length) {
      const roofMesh = createTemplateMesh(
        scene,
        'mv-roofs-' + tile.id + '-' + archetype + '-gable',
        buildGableTemplateGeometry(),
        roofMaterial,
        'LOD1-pitched-roof',
      );
      rendered.push({mesh: roofMesh, kind: 'roof', roofShape: 'gable', records: group.gableRoofs});
      meshes.push(roofMesh);
    }
  }
  return rendered;
}

function rebuildDetailBuffers(tileState, hidden) {
  for (const group of tileState.detailGroups) {
    const records = group.records.filter((building) => !hidden.has(building.i));
    const buffers = createInstanceBuffers(records, group.kind);
    setThinBuffers(group.mesh, buffers.matrices, buffers.colors);
  }
}

function setTileLevel(tileState, level) {
  const showShell = level === 'shell' && tileState.shellReady;
  for (const group of tileState.detailGroups) group.mesh.setEnabled(!showShell && group.mesh.thinInstanceCount > 0);
  tileState.shellWall.setEnabled(showShell && tileState.shellWall.thinInstanceCount > 0);
  tileState.shellRoof.setEnabled(showShell && tileState.shellRoof.thinInstanceCount > 0);
}

function applyShellBuffers(tileState, buffers) {
  setThinBuffers(tileState.shellWall, buffers.wallMatrices, buffers.wallColors);
  setThinBuffers(tileState.shellRoof, buffers.roofMatrices, buffers.roofColors);
  tileState.shellReady = true;
}

export function mountMvBuildings(scene, pack) {
  if (!scene || !pack?.tilesData || !Array.isArray(pack.tilesData.tiles)) {
    throw new TypeError('scene and validated MV tile pack are required');
  }
  const tilesData = pack.tilesData;
  const tileMeshes = [];
  const meshes = [];
  const hidden = new Set();
  const wallMaterial = createPbrMaterial(scene, 'mv-buildings-archetype-wall-pbr', 0.92, 0);
  const roofMaterial = createPbrMaterial(scene, 'mv-roofs-archetype-skin-pbr', 0.78, 0.04);
  const shellWallMaterial = createPbrMaterial(scene, 'mv-buildings-far-shell-wall-pbr', 0.96, 0);
  const shellRoofMaterial = createPbrMaterial(scene, 'mv-roofs-far-shell-roof-pbr', 0.84, 0.02);
  const streamer = createTileStreamer({
    createWorker: () => new Worker(new URL('./tile-builder.worker.mjs', import.meta.url), {type: 'module'}),
    timeoutMs: 5000,
  });

  const archetypeCounts = Object.fromEntries(ARCHETYPES.map((name) => [name, 0]));
  const roofSkins = {asphaltShingle: 0, standingSeamMetal: 0, barrelTile: 0};
  let houseLike = 0;
  let flatRoof = 0;
  let disposed = false;
  let buildGeneration = 0;

  for (const sourceTile of tilesData.tiles) {
    const id = 'tile-' + sourceTile.tile[0] + '-' + sourceTile.tile[1];
    const tile = {
      id,
      xMin: sourceTile.bounds.xMin,
      xMax: sourceTile.bounds.xMax,
      zMin: sourceTile.bounds.zMin,
      zMax: sourceTile.bounds.zMax,
      buildings: sourceTile.buildings,
    };
    for (const building of tile.buildings) {
      archetypeCounts[building.archetype] = (archetypeCounts[building.archetype] || 0) + 1;
      if (building.roofH > 0) houseLike++;
      else flatRoof++;
      if (building.roofSkin === 0) roofSkins.asphaltShingle++;
      else if (building.roofSkin === 1) roofSkins.standingSeamMetal++;
      else if (building.roofSkin === 2) roofSkins.barrelTile++;
    }

    const detailGroups = buildTileDetail(
      scene, tile, tilesData.archetypes, wallMaterial, roofMaterial, meshes,
    );
    const shellWall = createShellMesh(scene, 'mv-buildings-shell-' + id, shellWallMaterial);
    const shellRoof = createShellMesh(scene, 'mv-roofs-shell-' + id, shellRoofMaterial);
    meshes.push(shellWall, shellRoof);
    const tileState = {
      ...tile,
      detailGroups,
      shellWall,
      shellRoof,
      shellReady: false,
      buildRevision: 0,
    };
    tileMeshes.push(tileState);
  }

  const lodManager = createTileLodManager({
    tiles: tileMeshes,
    detailM: 800,
    shellM: 1000,
    maxSwapsPerFrame: 2,
  });

  function buildShell(tileState) {
    const revision = ++tileState.buildRevision;
    const generation = buildGeneration;
    return streamer.buildTile(tileState.id, tileState.buildings, {hidden}).then((buffers) => {
      if (disposed || generation !== buildGeneration || revision !== tileState.buildRevision) return;
      applyShellBuffers(tileState, buffers);
      setTileLevel(tileState, lodManager.level(tileState.id));
    }).catch(() => {
      // A shell build failure keeps the detail tile visible. The world remains playable.
      tileState.shellReady = false;
      setTileLevel(tileState, 'detail');
    });
  }

  for (const tile of tileMeshes) void buildShell(tile);

  function hideNear(points, radiusM = 5) {
    if (!Array.isArray(points)) return Object.freeze({hiddenBuildings: hidden.size, hiddenInstances: hidden.size});
    const validPoints = points.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    const radius = Number.isFinite(radiusM) ? Math.max(0, Math.min(100, radiusM)) : 5;
    const before = hidden.size;
    for (const tile of tileMeshes) {
      for (const building of tile.buildings) {
        if (hidden.has(building.i)) continue;
        if (validPoints.some((point) => Math.hypot(building.cx - point[0], building.cz - point[1]) <= radius)) {
          hidden.add(building.i);
        }
      }
    }
    if (hidden.size !== before) {
      buildGeneration++;
      for (const tile of tileMeshes) {
        rebuildDetailBuffers(tile, hidden);
        void buildShell(tile);
      }
    }
    return Object.freeze({
      hiddenBuildings: hidden.size,
      hiddenInstances: hidden.size,
      remainingBuildings: tilesData.tiles.reduce((count, tile) => count + tile.buildings.filter((b) => !hidden.has(b.i)).length, 0),
    });
  }

  function setLodRadii(detailM, shellM) {
    const detail = Number.isFinite(detailM) ? Math.max(100, Math.min(3000, detailM)) : 800;
    const shell = Number.isFinite(shellM) ? Math.max(detail + 50, Math.min(3200, shellM)) : detail + 200;
    lodManager.setRadii(detail, shell);
    return Object.freeze({detailM: detail, shellM: shell});
  }

  function updateLod(heroX, heroZ, {orbit = false} = {}) {
    if (!Number.isFinite(heroX) || !Number.isFinite(heroZ)) return Object.freeze({swaps: [], pending: 0});
    const result = lodManager.update(heroX, heroZ, {orbit});
    for (const swap of result.swaps) {
      const tile = tileMeshes.find((item) => item.id === swap.tile);
      if (tile) setTileLevel(tile, swap.level);
    }
    return result;
  }

  function lodSnapshot() {
    return Object.freeze({...lodManager.snapshot(), streamer: streamer.snapshot(), hiddenBuildings: hidden.size});
  }

  const wallMeshes = tileMeshes.reduce((count, tile) => count + tile.detailGroups.filter((group) => group.kind === 'wall').length, 0);
  const roofMeshes = tileMeshes.reduce((count, tile) => count + tile.detailGroups.filter((group) => group.kind === 'roof').length, 0);
  const flatCapMeshes = tileMeshes.reduce((count, tile) => count + tile.detailGroups.filter((group) => group.roofShape === 'flat').length, 0);
  const gableRoofMeshes = tileMeshes.reduce((count, tile) => count + tile.detailGroups.filter((group) => group.roofShape === 'gable').length, 0);
  const buildingCount = tileMeshes.reduce((count, tile) => count + tile.buildings.length, 0);
  const metadata = Object.freeze({
    state: 'loaded',
    buildingCount,
    tileCount: tileMeshes.length,
    wallMeshes,
    roofMeshes,
    flatCapMeshes,
    gableRoofMeshes,
    shellMeshes: tileMeshes.length * 2,
    drawCalls: wallMeshes + roofMeshes + tileMeshes.length * 2,
    archetypes: Object.freeze(archetypeCounts),
    roofSkins: Object.freeze({...roofSkins}),
    roofSkinNames: ROOF_SKINS,
    houseLike,
    flatRoof,
    surveyAuthority: false,
    lod: lodSnapshot(),
    source: 'IGIO Building Footprints of Indiana 2016-2020 + OGC 3D City Platform Mount Vernon LOD1',
    note: '4,429 real-data footprints, archetype thin instances, PBR roof skins and distance-swapped worker-built shells; derived heights are non-regulatory.',
  });

  return Object.freeze({
    meshes,
    metadata,
    hideNear,
    setLodRadii,
    updateLod,
    lodSnapshot,
    dispose() {
      if (disposed) return;
      disposed = true;
      buildGeneration++;
      streamer.dispose();
      for (const mesh of meshes) {
        try { mesh.dispose(false, false); } catch {}
      }
      wallMaterial.dispose();
      roofMaterial.dispose();
      shellWallMaterial.dispose();
      shellRoofMaterial.dispose();
    },
  });
}
