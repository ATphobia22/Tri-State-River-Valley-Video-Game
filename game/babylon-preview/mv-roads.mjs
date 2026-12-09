/**
 * MV roads + town dressing as draped ribbons on the one DEM sampler.
 *
 * Roads: real OSM centrelines at TRUE class widths (ROAD_W: trunk 11 m down
 * to steps 1.6 m), smoothed longitudinal profile (±0.30 m deviation clamp),
 * 5 cross-section points incl. shoulder skirts dropped 0.38 m, 0.10 m lift +
 * crown, procedural asphalt (edge lines + centre dashes only for classes
 * <= 2, i.e. trunk / primary / tertiary — the v57 alley fix).
 * Sidewalks + curbs near downtown (trunk-residential only, within 600 m of
 * the square); dirt paths (courthouse square loop, riverbank trail through
 * the riverfront POIs); lawns / driveways as DEM-draped grids beside
 * house-like buildings near the square; courthouse square dressing
 * (planters / benches ring).
 * No dedicated courthouse mesh is invented here: v57 has none (ordinary
 * footprint + POI + dressing) and the preview's courthouse-grounds /
 * interior modules are kept as-is.
 */
import {Mesh, VertexData, PBRMaterial, Color3, DynamicTexture, Texture} from '@babylonjs/core';
import {ROAD_WIDTHS_M, ROAD_CLASS_NAMES, decodeRoad, mvToRepo} from './mv-data.mjs';
import {buildRibbonGeometry, mergeGeometries, buildBoxGeometry} from './mv-geometry.mjs';

const SQUARE = Object.freeze({x: 0.6, z: 0.7});
const NEAR_SQUARE_M = 600;
const PROFILE_CLAMP_M = 0.3;
const LIFT_M = 0.1;
const SKIRT_DROP_M = 0.38;


function makeAsphaltTexture(scene, marked) {
  const tex = new DynamicTexture(`mv-asphalt-${marked ? 'marked' : 'plain'}`, {width: 256, height: 256}, scene, true);
  const ctx = tex.getContext();
  ctx.fillStyle = '#33363a';
  ctx.fillRect(0, 0, 256, 256);
  let seed = marked ? 4242 : 9174;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 2600; i++) {
    const v = 40 + Math.floor(rand() * 40);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  if (marked) {
    // Edge lines + centre dashes only for classes <= 2 (trunk/primary/tertiary).
    ctx.fillStyle = '#d8d2c0';
    ctx.fillRect(10, 0, 5, 256);
    ctx.fillRect(241, 0, 5, 256);
    ctx.fillRect(125, 0, 6, 128); // one 8 m tile = 4 m dash + 4 m gap
  }
  tex.update();
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

function mountMergedMesh(scene, name, geometry, material, layer, extra = {}) {
  if (!geometry.positions.length) return null;
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = geometry.positions;
  data.indices = geometry.indices;
  data.uvs = geometry.uvs;
  data.normals = [];
  VertexData.ComputeNormals(data.positions, data.indices, data.normals);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  mesh.metadata = {gameArt: true, layer, surveyAuthority: false, ...extra};
  mesh.freezeWorldMatrix();
  return mesh;
}

export function mountMvRoads(scene, pack) {
  if (!scene || !pack?.sampler || !pack?.data) throw new TypeError('scene and loaded MV pack are required');
  const {sampler, data, tilesData} = pack;
  const groundY = sampler.groundY;
  const meshes = [];
  const disposables = [];
  const nearSquare = ([x, z]) => Math.hypot(x - SQUARE.x, z - SQUARE.z) < NEAR_SQUARE_M;

  const markedTex = makeAsphaltTexture(scene, true);
  const plainTex = makeAsphaltTexture(scene, false);
  const asphaltMarked = new PBRMaterial('mv-road-asphalt-marked', scene);
  asphaltMarked.albedoTexture = markedTex;
  asphaltMarked.albedoColor = new Color3(1, 1, 1);
  asphaltMarked.roughness = 0.94;
  asphaltMarked.metallic = 0;
  asphaltMarked.backFaceCulling = false;
  const asphaltPlain = new PBRMaterial('mv-road-asphalt-plain', scene);
  asphaltPlain.albedoTexture = plainTex;
  asphaltPlain.albedoColor = new Color3(1, 1, 1);
  asphaltPlain.roughness = 0.94;
  asphaltPlain.metallic = 0;
  asphaltPlain.backFaceCulling = false;
  const concrete = new PBRMaterial('mv-sidewalk-concrete', scene);
  concrete.albedoColor = new Color3(0.82, 0.81, 0.78);
  concrete.roughness = 0.88;
  concrete.metallic = 0;
  concrete.backFaceCulling = false;
  const curbMat = new PBRMaterial('mv-curb-concrete', scene);
  curbMat.albedoColor = new Color3(0.72, 0.71, 0.68);
  curbMat.roughness = 0.84;
  curbMat.metallic = 0;
  curbMat.backFaceCulling = false;
  const dirtMat = new PBRMaterial('mv-dirt-path', scene);
  dirtMat.albedoColor = new Color3(0.5, 0.4, 0.28);
  dirtMat.roughness = 1;
  dirtMat.metallic = 0;
  dirtMat.backFaceCulling = false;
  const lawnMat = new PBRMaterial('mv-lawn', scene);
  lawnMat.albedoColor = new Color3(0.32, 0.48, 0.22);
  lawnMat.roughness = 1;
  lawnMat.metallic = 0;
  lawnMat.backFaceCulling = false;
  const driveMat = new PBRMaterial('mv-driveway', scene);
  driveMat.albedoColor = new Color3(0.55, 0.55, 0.53);
  driveMat.roughness = 0.95;
  driveMat.metallic = 0;
  driveMat.backFaceCulling = false;
  const planterMat = new PBRMaterial('mv-planter', scene);
  planterMat.albedoColor = new Color3(0.55, 0.32, 0.22);
  planterMat.roughness = 0.9;
  planterMat.metallic = 0;
  planterMat.backFaceCulling = false;
  const benchMat = new PBRMaterial('mv-bench-wood', scene);
  benchMat.albedoColor = new Color3(0.45, 0.32, 0.2);
  benchMat.roughness = 0.85;
  benchMat.metallic = 0;
  benchMat.backFaceCulling = false;
  for (const m of [asphaltMarked, asphaltPlain, concrete, curbMat, dirtMat, lawnMat, driveMat, planterMat, benchMat]) m.freeze();
  disposables.push(() => {
    for (const m of [asphaltMarked, asphaltPlain, concrete, curbMat, dirtMat, lawnMat, driveMat, planterMat, benchMat]) m.dispose();
    markedTex.dispose();
    plainTex.dispose();
  });

  // --- roads, one merged mesh per OSM class, at true class widths ---
  const roadsByClass = new Map();
  for (const raw of data.roads) {
    const decoded = decodeRoad(raw);
    if (!roadsByClass.has(decoded.classIndex)) roadsByClass.set(decoded.classIndex, []);
    roadsByClass.get(decoded.classIndex).push(decoded.points);
  }
  let roadCount = 0;
  const sidewalkParts = [];
  const curbParts = [];
  for (const [cls, lines] of [...roadsByClass.entries()].sort((a, b) => a[0] - b[0])) {
    const width = ROAD_WIDTHS_M[cls] ?? 6;
    const parts = [];
    for (const line of lines) {
      if (line.length < 2) continue;
      parts.push(buildRibbonGeometry(line, width, groundY));
      roadCount++;
      // Sidewalks + curbs near downtown, trunk-residential only (classes 0..3).
      if (cls <= 3 && line.some(nearSquare)) {
        const half = width / 2;
        for (const side of [-1, 1]) {
          const offsetLine = line.map(([x, z], i) => {
            const [px, pz] = line[Math.max(0, i - 1)];
            const [nx, nz] = line[Math.min(line.length - 1, i + 1)];
            let dx = nx - px;
            let dz = nz - pz;
            const len = Math.hypot(dx, dz) || 1;
            dx /= len; dz /= len;
            return [x + -dz * side * (half + 0.9), z + dx * side * (half + 0.9)];
          });
          sidewalkParts.push(buildRibbonGeometry(offsetLine, 1.8, (x, z) => groundY(x, z) + 0.04));
          const curbLine = line.map(([x, z], i) => {
            const [px, pz] = line[Math.max(0, i - 1)];
            const [nx, nz] = line[Math.min(line.length - 1, i + 1)];
            let dx = nx - px;
            let dz = nz - pz;
            const len = Math.hypot(dx, dz) || 1;
            dx /= len; dz /= len;
            return [x + -dz * side * (half + 0.15), z + dx * side * (half + 0.15)];
          });
          curbParts.push(buildRibbonGeometry(curbLine, 0.3, (x, z) => groundY(x, z) + 0.06));
        }
      }
    }
    const mesh = mountMergedMesh(scene, `mv-roads-class-${cls}-${ROAD_CLASS_NAMES[cls]}`, mergeGeometries(parts),
      cls <= 2 ? asphaltMarked : asphaltPlain, 'street-context',
      {roadClass: ROAD_CLASS_NAMES[cls], widthM: width, roadCount: lines.length});
    if (mesh) {
      meshes.push(mesh);
      disposables.push(() => mesh.dispose());
    }
  }
  const sidewalkMesh = mountMergedMesh(scene, 'mv-sidewalks-downtown', mergeGeometries(sidewalkParts), concrete, 'street-context', {detail: 'downtown sidewalks'});
  if (sidewalkMesh) { meshes.push(sidewalkMesh); disposables.push(() => sidewalkMesh.dispose()); }
  const curbMesh = mountMergedMesh(scene, 'mv-curbs-downtown', mergeGeometries(curbParts), curbMat, 'street-context', {detail: 'downtown curbs'});
  if (curbMesh) { meshes.push(curbMesh); disposables.push(() => curbMesh.dispose()); }

  // --- dirt paths: courthouse square loop + riverbank trail (riverfront POIs) ---
  const squareLoop = [];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    squareLoop.push([SQUARE.x + Math.cos(a) * 45, SQUARE.z + Math.sin(a) * 45]);
  }
  squareLoop.push(squareLoop[0]);
  const riverPois = (data.pois || [])
    .filter((p) => ['River Front and Water Street', 'Rain Garden', 'Ohio River Facts', 'The Mount Vernon Azalea Trails', 'The Flood of 1937'].includes(p.t))
    .map((p) => mvToRepo(p.x, p.z))
    .sort((a, b) => a[0] - b[0]);
  const pathParts = [buildRibbonGeometry(squareLoop, 2.5, groundY)];
  if (riverPois.length >= 2) pathParts.push(buildRibbonGeometry(riverPois, 2.0, groundY));
  const pathMesh = mountMergedMesh(scene, 'mv-dirt-paths', mergeGeometries(pathParts), dirtMat, 'street-context',
    {detail: 'square loop + riverbank trail'});
  if (pathMesh) { meshes.push(pathMesh); disposables.push(() => pathMesh.dispose()); }

  // --- lawns / driveways beside house-like buildings near the square (cap 400) ---
  const lawnParts = [];
  const driveParts = [];
  const houses = [];
  for (const tile of tilesData.tiles) {
    for (const b of tile.buildings) {
      if (b.roofH > 0 && Math.hypot(b.cx - SQUARE.x, b.cz - SQUARE.z) < NEAR_SQUARE_M) houses.push(b);
    }
  }
  houses.sort((a, b) => a.i - b.i);
  for (const b of houses.slice(0, 400)) {
    const ca = Math.cos(b.angle);
    const sa = Math.sin(b.angle);
    // Short-axis direction (perpendicular to the ridge).
    const sx = -sa;
    const sz = ca;
    const lawnCx = b.cx + sx * (b.shortM / 2 + 4);
    const lawnCz = b.cz + sz * (b.shortM / 2 + 4);
    lawnParts.push(buildRibbonGeometry(
      [[lawnCx - ca * (b.longM / 2), lawnCz - sa * (b.longM / 2)], [lawnCx + ca * (b.longM / 2), lawnCz + sa * (b.longM / 2)]],
      8, (x, z) => groundY(x, z) + 0.02,
    ));
    const driveCx = b.cx + ca * (b.longM / 2 + 3);
    const driveCz = b.cz + sa * (b.longM / 2 + 3);
    driveParts.push(buildRibbonGeometry(
      [[driveCx - ca * 3, driveCz - sa * 3], [driveCx + ca * 3, driveCz + sa * 3]],
      3, (x, z) => groundY(x, z) + 0.02,
    ));
  }
  const lawnMesh = mountMergedMesh(scene, 'mv-lawns', mergeGeometries(lawnParts), lawnMat, 'street-context', {detail: 'lawns near square', count: lawnParts.length});
  if (lawnMesh) { meshes.push(lawnMesh); disposables.push(() => lawnMesh.dispose()); }
  const driveMesh = mountMergedMesh(scene, 'mv-driveways', mergeGeometries(driveParts), driveMat, 'street-context', {detail: 'driveways near square', count: driveParts.length});
  if (driveMesh) { meshes.push(driveMesh); disposables.push(() => driveMesh.dispose()); }

  // --- courthouse square dressing: planters / benches ring ---
  const planterParts = [];
  const benchParts = [];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const px = SQUARE.x + Math.cos(a) * 18;
    const pz = SQUARE.z + Math.sin(a) * 18;
    planterParts.push(buildBoxGeometry(px, groundY(px, pz) + 0.28, pz, a, 1.2, 0.55, 1.2));
    const b = a + Math.PI / 8;
    const bx = SQUARE.x + Math.cos(b) * 14;
    const bz = SQUARE.z + Math.sin(b) * 14;
    benchParts.push(buildBoxGeometry(bx, groundY(bx, bz) + 0.23, bz, b + Math.PI / 2, 1.8, 0.45, 0.6));
  }
  const planterMesh = mountMergedMesh(scene, 'mv-square-planters', mergeGeometries(planterParts), planterMat, 'street-context', {detail: 'courthouse square planters'});
  if (planterMesh) { meshes.push(planterMesh); disposables.push(() => planterMesh.dispose()); }
  const benchMesh = mountMergedMesh(scene, 'mv-square-benches', mergeGeometries(benchParts), benchMat, 'street-context', {detail: 'courthouse square benches'});
  if (benchMesh) { meshes.push(benchMesh); disposables.push(() => benchMesh.dispose()); }

  const metadata = Object.freeze({
    state: 'loaded',
    source: 'OpenStreetMap via Geofabrik Indiana 2026-11-18 (ODbL) + MV POIs',
    roadCount,
    roadClasses: Object.fromEntries([...roadsByClass.entries()].map(([c, l]) => [ROAD_CLASS_NAMES[c], l.length])),
    sidewalkSegments: sidewalkParts.length,
    curbSegments: curbParts.length,
    lawnCount: lawnParts.length,
    drivewayCount: driveParts.length,
    credit: '© OpenStreetMap contributors (ODbL-1.0)',
    surveyAuthority: false,
  });
  return Object.freeze({
    meshes,
    metadata,
    dispose() { disposables.forEach((fn) => { try { fn(); } catch { /* already disposed */ } }); },
  });
}
