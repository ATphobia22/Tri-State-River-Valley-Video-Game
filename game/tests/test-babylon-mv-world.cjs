'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');

const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'babylon-preview', 'data');
const mv = import(pathToFileURL(path.join(root, 'babylon-preview', 'mv-data.mjs')).href);
// Pure geometry helpers live in mv-geometry.mjs (no Babylon, no ?url asset
// imports), so they can be imported directly by Node unit tests.
const geometryMod = import(pathToFileURL(path.join(root, 'babylon-preview', 'mv-geometry.mjs')).href);

function loadPack() {
  return {
    data: JSON.parse(fs.readFileSync(path.join(dataDir, 'mv-data.json'), 'utf8')),
    platform: JSON.parse(fs.readFileSync(path.join(dataDir, 'mv-platform.json'), 'utf8')),
    tiles: JSON.parse(fs.readFileSync(path.join(dataDir, 'mv-tiles.json'), 'utf8')),
    provenance: JSON.parse(fs.readFileSync(path.join(dataDir, 'mv-provenance.json'), 'utf8')),
    gridBytes: fs.readFileSync(path.join(dataDir, 'mv-grid.bin')),
  };
}

test('MV pack validates: 4,429 buildings, 719 roads, 3,693 platform matches', async () => {
  const {validateMvPack} = await mv;
  const {data, platform} = loadPack();
  const v = validateMvPack(data, platform);
  assert.equal(v.buildings, 4429);
  assert.equal(v.roads, 719);
  assert.equal(v.roadsValid, 719);
  assert.equal(v.roadsDistinct, 719);
  assert.equal(v.platformMatched, 3693);
  assert.equal(v.platformGameOnly, 736);
  assert.equal(v.pois, 44);
  // The 708-vs-719 roads discrepancy is resolved and recorded, not hidden.
  assert.match(v.roadsDiscrepancy, /stale prep count/);
  assert.equal(v.roadsMetaSays, 708);
});

test('DEM decodes and the courthouse datum cross-checks the 257 heightmap', async () => {
  const {decodeMvGrid, createGroundSampler} = await mv;
  const {data, gridBytes} = loadPack();
  const grid = decodeMvGrid(gridBytes, data.grid);
  const sampler = createGroundSampler(grid);
  // Courthouse ground 402.71 ft (257-grid cross-check gave 402.70 ft).
  assert.ok(Math.abs(sampler.courthouseFt - 402.71) < 0.05, sampler.courthouseFt);
  // Analytic ground height: ~0 at the square, ~pool level in the channel.
  assert.ok(Math.abs(sampler.groundY(0, 0)) < 0.5, sampler.groundY(0, 0));
  assert.ok(sampler.groundY(0, 900) < -15, sampler.groundY(0, 900));
  assert.ok(sampler.groundFt(0, 900) > 342 && sampler.groundFt(0, 900) < 346.5);
  // v57 vertical rule is ported and labelled an exaggeration.
  assert.equal(sampler.poolYFtToY, (342.54 - 342) * 0.62 + 0.05);
  assert.ok(sampler.poolY < -18 && sampler.poolY > -18.5);
});

test('mesh ground matches the tile triangulation and bounds the capsule support', async () => {
  const {decodeMvGrid, createGroundSampler, createMeshGroundSampler} = await mv;
  const {data, gridBytes} = loadPack();
  const grid = decodeMvGrid(gridBytes, data.grid);
  const sampler = createGroundSampler(grid);
  const mesh = createMeshGroundSampler(grid);
  // The tile meshes triangulate each DEM cell on the b-d diagonal; the
  // mesh height at the spawn (30, 0) is 0.193 m, above the bilinear
  // sampler's 0.121 m — the gap that floated the hero.
  assert.ok(Math.abs(mesh.meshY(30, 0) - 0.193) < 0.005, mesh.meshY(30, 0));
  assert.ok(Math.abs(sampler.groundY(30, 0) - 0.121) < 0.005, sampler.groundY(30, 0));
  // The capsule support (highest mesh under the 0.8 m footprint) is at or
  // above the centre mesh height and above the sampler at the spawn.
  assert.ok(mesh.meshSupportY(30, 0) >= mesh.meshY(30, 0));
  assert.ok(Math.abs(mesh.meshSupportY(30, 0) - 0.206) < 0.01, mesh.meshSupportY(30, 0));
  assert.ok(mesh.meshSupportY(30, 0) > sampler.groundY(30, 0));
  // The mesh/sampler gap stays small everywhere the hero can walk.
  for (const [x, z] of [[0, 0], [0, 19.5], [100, -100], [-200, 300], [-38, 49]]) {
    assert.ok(Math.abs(mesh.meshY(x, z) - sampler.groundY(x, z)) < 0.2,
      `mesh/sampler gap at (${x},${z}): ${mesh.meshY(x, z) - sampler.groundY(x, z)}`);
    assert.ok(mesh.meshSupportY(x, z) >= mesh.meshY(x, z) - 1e-9);
  }
});

test('platform values apply: matched buildings take platform height/ground', async () => {
  const {decodeBuilding} = await mv;
  const {data, platform} = loadPack();
  const matched = decodeBuilding(data.buildings[3], 3, platform.recs[3]);
  assert.equal(matched.platformId, 'B-740318');
  assert.equal(matched.matched, true);
  assert.equal(matched.authorityLabel, 'DERIVED');
  assert.ok(Math.abs(matched.heightRawM - 8.179 * 0.3048) < 0.01, matched.heightRawM);
  assert.equal(matched.heightM, 3.6); // 2.49 m raw height clamps to the 3.6 m minimum eave
  assert.ok(Math.abs(matched.groundFt - 424.262) < 0.01, matched.groundFt);
  const unmatched = decodeBuilding(data.buildings[0], 0, platform.recs[0]);
  assert.equal(unmatched.matched, false);
  assert.equal(unmatched.heightM, 4); // prep 400 cm, no platform record
  // Height clamp: a real storey of wall under every roof.
  const {data: d2} = loadPack();
  const heights = d2.buildings.map((raw, i) => decodeBuilding(raw, i, platform.recs[i]).heightM);
  assert.ok(heights.every((h) => h >= 3.6 && h <= 30));
});

test('archetype classification covers all 4,429 buildings with no empty archetype', async () => {
  const {decodeBuilding, footprintObb, classifyArchetype, isHouseLike, gableRoofHeight, groundClamp, ARCHETYPES} = await mv;
  const {data, platform, gridBytes} = loadPack();
  const {decodeMvGrid, createGroundSampler} = await mv;
  const sampler = createGroundSampler(decodeMvGrid(gridBytes, data.grid));
  const counts = {};
  let houses = 0;
  for (let i = 0; i < data.buildings.length; i++) {
    const b = decodeBuilding(data.buildings[i], i, platform.recs[i]);
    const obb = footprintObb(b.points);
    assert.ok(obb, 'building ' + i + ' has an OBB');
    assert.ok(b.points.length >= 3);
    const a = classifyArchetype(b, obb);
    assert.ok(ARCHETYPES.includes(a));
    counts[a] = (counts[a] || 0) + 1;
    if (isHouseLike(b, obb)) {
      houses++;
      const clampSamples = groundClamp(b, obb, sampler.groundY);
      const yTop = Math.max(clampSamples.gTop + b.heightM, clampSamples.gTop + 3.6);
      const roofH = gableRoofHeight(b, obb, yTop, clampSamples.gTop);
      assert.ok(roofH >= 1.3 && roofH <= 3.4, roofH);
    }
  }
  assert.equal(Object.values(counts).reduce((s, v) => s + v, 0), 4429);
  for (const a of ARCHETYPES) assert.ok(counts[a] > 0, a + ' is empty');
  assert.equal(houses, 3081);
});

test('roads decode at true OSM class widths; markings only for classes <= 2', async () => {
  const {decodeRoad, ROAD_WIDTHS_M, ROAD_CLASS_NAMES} = await mv;
  const {data} = loadPack();
  assert.deepEqual(ROAD_CLASS_NAMES.slice(0, 3), ['trunk', 'primary', 'tertiary']);
  assert.deepEqual(ROAD_WIDTHS_M, [11, 10, 8, 6.6, 6, 3.6, 3, 1.9, 2.3, 1.6]);
  for (const raw of data.roads) {
    const r = decodeRoad(raw);
    assert.equal(r.widthM, ROAD_WIDTHS_M[raw[0]]);
    assert.ok(r.points.length >= 2);
    assert.ok(r.points.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z)));
  }
  const service = data.roads.filter((r) => r[0] === 5);
  assert.equal(service.length, 406);
  assert.equal(decodeRoad(service[0]).widthM, 3.6);
});

test('activity sites port verbatim (pure functions only, no Three.js scene)', async () => {
  const {SITES, closestSite, approachSite, huntTargetAt, farmPick} = await mv;
  assert.deepEqual(Object.keys(SITES).sort(), ['cook', 'farm', 'fish', 'hunt']);
  assert.equal(SITES.fish.title, 'Ohio River Fishing Pier');
  assert.equal(closestSite({x: SITES.farm.x, z: SITES.farm.z}), 'farm');
  assert.equal(closestSite({x: 0, z: 0}), null);
  assert.deepEqual(approachSite('fish', 0, 34), {x: SITES.fish.x, z: SITES.fish.z + 34});
  assert.equal(approachSite('nope'), null);
  assert.equal(huntTargetAt(null, 0), 0.5);
  assert.ok(huntTargetAt({target: 0.5, baseTarget: 0.5, startedAt: 0}, 3000) > 0.08);
  assert.deepEqual(farmPick({farmPlots: [0, 5, 9999999999999]}, 100), {index: 1, action: 'harvest'});
  assert.deepEqual(farmPick({farmPlots: [0, 0]}, 100), {index: 0, action: 'plant'});
  assert.deepEqual(farmPick({farmPlots: [9999999999999]}, 100), {index: 0, action: 'growing'});
});

test('GIS build script regenerates per-tile data deterministically', async () => {
  const {tiles, provenance} = loadPack();
  assert.equal(tiles.tiles.length, 9);
  assert.equal(tiles.tiles.reduce((s, t) => s + t.buildingCount, 0), 4429);
  assert.equal(tiles.demTileIndex.length, 4);
  assert.equal(Object.keys(tiles.archetypes).length, 9);
  for (const arch of Object.values(tiles.archetypes)) {
    assert.ok(arch.templateRing.length >= 3);
    assert.ok(arch.templateRing.every(([x, z]) => Math.abs(x) <= 0.5 + 1e-6 && Math.abs(z) <= 0.5 + 1e-6));
  }
  // Provenance: sources, licences, discrepancies, checksums.
  assert.match(JSON.stringify(provenance.sources), /ODbL/);
  assert.match(provenance.licencesAndCredits.osm, /OpenStreetMap contributors/);
  assert.match(provenance.licencesAndCredits.usgs, /public domain/);
  assert.equal(provenance.counts.houseLike, 3081);
  assert.equal(provenance.vertical.elevationClaim, 'DEM_PROXY_NOT_CERTIFIED_LAG');
  const crypto = require('node:crypto');
  const gridSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(dataDir, 'mv-grid.bin'))).digest('hex');
  assert.equal(provenance.sources[0].demGridSha256, gridSha);
  // --check passes without writing.
  execFileSync('node', ['tools/build_mv_world_data.mjs', '--check'], {cwd: root, stdio: 'pipe'});
  // NAIP tiles exist at the documented sizes.
  for (const [tx, ty] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    assert.ok(fs.existsSync(path.join(dataDir, `naip-tile-${tx}-${ty}.jpg`)));
    assert.ok(fs.existsSync(path.join(dataDir, `naip-tile-${tx}-${ty}-low.jpg`)));
  }
});

test('terrain tint separates low green, high dry, steep soil and sandy channel margin', async () => {
  const {terrainTint} = await geometryMod;
  const low = terrainTint(350, 0.1);
  const high = terrainTint(480, 0.1);
  const steep = terrainTint(400, 0.9);
  assert.ok(low[1] > low[0] && low[1] > 0.45, 'low ground is richer green: ' + low);
  assert.ok(high[0] > low[0] && high[1] < 0.55, 'high ground is drier/warmer: ' + high);
  assert.ok(Math.abs(steep[0] - 0.45) < 0.1 && steep[1] < 0.42, 'steep faces are soil-toned: ' + steep);
  const sandy = terrainTint(346.6, 0.05);
  assert.ok(sandy[0] > 0.55, 'channel margin is sandy: ' + sandy);
});

test('ear-clip triangulation and wall templates are finite and watertight in index range', async () => {
  const {earClip, buildWallTemplateGeometry, buildFlatCapTemplateGeometry, buildGableTemplateGeometry} = await geometryMod;
  const lShape = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.1], [0.1, 0.1], [0.1, 0.5], [-0.5, 0.5]];
  const tris = earClip(lShape);
  assert.equal(tris.length, 4); // n-2 triangles for a 6-vertex ring
  assert.ok(tris.flat().every((i) => Number.isInteger(i) && i >= 0 && i < 6));
  // Triangle areas sum to the polygon area (shoelace).
  const area = (ring) => {
    let s = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) / 2;
  };
  const triArea = tris.reduce((s, [a, b, c]) => {
    const [ax, az] = lShape[a];
    const [bx, bz] = lShape[b];
    const [cx, cz] = lShape[c];
    return s + Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
  }, 0);
  assert.ok(Math.abs(triArea - area(lShape)) < 1e-9, triArea + ' vs ' + area(lShape));
  const wall = buildWallTemplateGeometry(lShape, 10);
  assert.ok(wall.positions.every(Number.isFinite));
  assert.ok(wall.indices.every((i) => Number.isInteger(i) && i >= 0 && i < wall.positions.length / 3));
  assert.ok(wall.uvs.every(Number.isFinite));
  const cap = buildFlatCapTemplateGeometry(lShape);
  assert.ok(cap.indices.every((i) => Number.isInteger(i) && i >= 0 && i < cap.positions.length / 3));
  const gable = buildGableTemplateGeometry();
  assert.ok(gable.positions.every(Number.isFinite));
  assert.ok(gable.indices.every((i) => Number.isInteger(i) && i >= 0 && i < gable.positions.length / 3));
});

test('road ribbons drape with 5 cross-section points, skirt drop and profile clamp', async () => {
  const {buildRibbonGeometry, smoothProfile} = await geometryMod;
  const groundY = (x, z) => Math.sin(x * 0.01) * 2 + Math.cos(z * 0.01);
  const line = [[0, 0], [20, 5], [40, -5], [60, 10]];
  const geo = buildRibbonGeometry(line, 6.6, groundY);
  assert.equal(geo.positions.length / 3, line.length * 5);
  assert.equal(geo.indices.length % 3, 0);
  assert.ok(geo.positions.every(Number.isFinite));
  // Skirt vertices sit 0.38 m below the lifted edge vertices.
  for (let i = 0; i < line.length; i++) {
    const edgeY = geo.positions[(i * 5 + 1) * 3 + 1];
    const skirtY = geo.positions[(i * 5) * 3 + 1];
    assert.ok(Math.abs((edgeY - skirtY) - 0.38) < 1e-9, edgeY - skirtY);
    const crownY = geo.positions[(i * 5 + 2) * 3 + 1];
    assert.ok(crownY > edgeY, 'crown sits above the edge');
  }
  const profile = smoothProfile(line, groundY);
  assert.ok(profile.every((y, i) => Math.abs(y - groundY(...line[i])) <= 0.3 + 1e-9));
  assert.deepEqual(buildRibbonGeometry([[0, 0]], 6, groundY), {positions: [], indices: [], uvs: []});
});

test('new MV modules ship no Three.js, no remote scripts and no flood state', () => {
  for (const name of ['mv-data.mjs', 'mv-geometry.mjs', 'mv-terrain.mjs', 'mv-buildings.mjs', 'mv-roads.mjs', 'mv-world.mjs']) {
    const source = fs.readFileSync(path.join(root, 'babylon-preview', name), 'utf8');
    assert.doesNotMatch(source, /THREE\./);
    assert.doesNotMatch(source, /from\s+['"][^'"]*three[^'"]*['"]/i);
    assert.doesNotMatch(source, /https?:\/\//);
    // No flood-state machinery: water is scenery only (the word "flood" may
    // still appear in the no-flood-state labels and the NOT_REGULATORY note).
    assert.doesNotMatch(source, /floodState|floodLevel|setFlood|floodDepth/i);
  }
  const world = fs.readFileSync(path.join(root, 'babylon-preview', 'mv-world.mjs'), 'utf8');
  assert.match(world, /No flood state exists anywhere/);
  const terrain = fs.readFileSync(path.join(root, 'babylon-preview', 'mv-terrain.mjs'), 'utf8');
  assert.match(terrain, /sceneryOnly: true/);
});


test('Babylon MV buildings mount every archetype with worker-safe thin-instance LOD', async () => {
  const {NullEngine, Scene} = await import('@babylonjs/core');
  const {mountMvBuildings} = await import('../babylon-preview/mv-buildings.mjs');
  const {tiles} = loadPack();
  const engine = new NullEngine({renderWidth: 64, renderHeight: 64, textureSize: 64, deterministicLockstep: true});
  const scene = new Scene(engine);
  const buildings = mountMvBuildings(scene, {tilesData: tiles});
  try {
    assert.equal(buildings.metadata.state, 'loaded');
    assert.equal(buildings.metadata.buildingCount, 4429);
    assert.equal(Object.values(buildings.metadata.archetypes).reduce((sum, count) => sum + count, 0), 4429);
    assert.equal(Object.keys(buildings.metadata.archetypes).length, 9);
    assert.ok(buildings.metadata.wallMeshes > 0);
    assert.ok(buildings.metadata.roofMeshes > 0);
    assert.ok(buildings.metadata.flatCapMeshes > 0);
    assert.ok(buildings.metadata.gableRoofMeshes > 0);
    assert.ok(buildings.metadata.lod && Number.isInteger(buildings.metadata.lod.detailTiles));
    assert.equal(buildings.metadata.roofSkins.asphaltShingle, 1919);
    assert.equal(buildings.metadata.roofSkins.standingSeamMetal, 779);
    assert.equal(buildings.metadata.roofSkins.barrelTile, 383);
    assert.equal(buildings.metadata.surveyAuthority, false);
    assert.ok(buildings.meshes.length >= buildings.metadata.wallMeshes + buildings.metadata.roofMeshes);
    buildings.setLodRadii(600, 800);
    for (let i = 0; i < 5; i++) buildings.updateLod(0, 0);
    assert.ok(buildings.lodSnapshot().shellTiles > 0);
    const hidden = buildings.hideNear([[0, 0]], 5);
    assert.ok(hidden.hiddenBuildings >= 0);
    assert.equal(buildings.lodSnapshot().hiddenBuildings, hidden.hiddenBuildings);
  } finally {
    buildings.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test('NAIP terrain textures use optional self-hosted KTX2, safe JPEG fallback, and quality-rung switching', () => {
  const source = fs.readFileSync(path.join(root, 'babylon-preview', 'mv-terrain.mjs'), 'utf8');
  const stage = fs.readFileSync(path.join(root, 'babylon-preview', 'geo-stage.mjs'), 'utf8');
  const encoder = fs.readFileSync(path.join(root, 'tools', 'build_ktx2_naip.py'), 'utf8');
  assert.match(source, /import\.meta\.glob\('\.\/data\/naip-tile-\*\.ktx2'/);
  assert.ok(source.includes("new Texture(jpegUrl, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE)"));
  assert.ok(source.includes("new Texture(\n        ktx2Url"));
  assert.ok(source.includes("record.source = 'ktx2-uastc'"));
  assert.ok(source.includes("if (!reservation.ok && tier === 'high')"));
  assert.ok(source.includes("record.material.albedoTexture = jpegTexture"));
  assert.ok(source.includes("setTextureQuality,"));
  assert.ok(stage.includes("terrain?.terrain?.setTextureQuality?.(level<=5?'high':'low')"));
  assert.ok(encoder.includes('"--t2"') && encoder.includes('"uastc"'));
  assert.ok(encoder.includes('"--zcmp", "18"'));
  assert.ok(encoder.includes('"--uastc_quality", "3"'));
  assert.ok(encoder.includes('"validate", dst'));
  assert.ok(encoder.includes('bytes.fromhex("AB4B5458203230BB0D0A1A0A")'));
  assert.ok(!encoder.includes('ETC1S'));
});
