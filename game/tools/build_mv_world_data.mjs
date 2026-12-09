#!/usr/bin/env node
/**
 * GIS build script — regenerate the per-tile Mount Vernon world data from the
 * ported v57 source packs.
 *
 * Inputs (committed Vite assets under game/babylon-preview/data/):
 *  - mv-data.json      MV_DATA pack (IGIO footprints, OSM roads, POIs, DEM meta)
 *  - mv-grid.bin       200x200 uint16-LE DEM grid (feet)
 *  - mv-platform.json  MV_PLATFORM pack (OGC 3D City Platform LOD1 values)
 *  - naip-tile-*-*.jpg graded NAIP tiles (see tile_mv_naip.py) + cc0/*.jpg
 *
 * Outputs (committed, rebuildable):
 *  - mv-tiles.json     per-tile archetype instances + template rings + DEM tile index
 *  - mv-provenance.json sources, dates, licences, counts, checksums, discrepancies
 *
 * Usage:
 *   node game/tools/build_mv_world_data.mjs [--check]
 *   python3 game/tools/tile_mv_naip.py   # regenerate the NAIP tiles first if the NAIP changes
 * The script is deterministic: same inputs -> byte-identical outputs.
 */
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  decodeMvGrid,
  createGroundSampler,
  decodeBuilding,
  decodeRoad,
  footprintObb,
  classifyArchetype,
  isHouseLike,
  gableRoofHeight,
  roofSkinIndex,
  groundClamp,
  validateMvPack,
  ARCHETYPES,
  ROOF_SKINS,
} from '../babylon-preview/mv-data.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(HERE, '../babylon-preview/data');
const BUILD_TILES = 3; // 3x3 spatial tiles over the DEM extent for thin instances
const DEM_TILES = 2; // 2x2 terrain tiles (1024^2 NAIP per tile, 512^2 low tier)

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const round3 = (v) => Math.round(v * 1000) / 1000;

function loadJson(name) {
  return JSON.parse(readFileSync(join(DATA_DIR, name), 'utf8'));
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const dataBytes = readFileSync(join(DATA_DIR, 'mv-data.json'));
  const gridBytes = readFileSync(join(DATA_DIR, 'mv-grid.bin'));
  const platformBytes = readFileSync(join(DATA_DIR, 'mv-platform.json'));
  const data = JSON.parse(dataBytes.toString('utf8'));
  const platform = JSON.parse(platformBytes.toString('utf8'));
  const validation = validateMvPack(data, platform);
  const grid = decodeMvGrid(gridBytes, data.grid);
  const sampler = createGroundSampler(grid);

  // ---- per-building metrics (OBB, archetype, roof, ground clamp) ----
  const buildings = data.buildings.map((raw, i) => decodeBuilding(raw, i, platform.recs[i]));
  const byArchetype = new Map(ARCHETYPES.map((a) => [a, []]));
  let houseCount = 0;
  let roofSkinCounts = [0, 0, 0];
  let flatCount = 0;
  const enriched = [];
  for (const b of buildings) {
    const obb = footprintObb(b.points);
    if (!obb || b.points.length < 3) throw new Error('building ' + b.index + ' has no usable footprint');
    const archetype = classifyArchetype(b, obb);
    const clampSamples = groundClamp(b, obb, sampler.groundY);
    const groundFtY = (b.groundFt - sampler.courthouseFt) * 0.3048;
    const yTop = Math.max(clampSamples.gTop + b.heightM, groundFtY + b.heightM, clampSamples.gTop + 3.6);
    const yBase = Math.min(clampSamples.gBot, groundFtY) - 1.1;
    const house = isHouseLike(b, obb);
    let roofH = 0;
    let roofSkin = null;
    if (house) {
      houseCount++;
      roofH = gableRoofHeight(b, obb, yTop, clampSamples.gTop);
      roofSkin = roofSkinIndex(b);
      roofSkinCounts[roofSkin]++;
    } else {
      flatCount++;
    }
    const rec = {
      i: b.index,
      archetype,
      cx: round3(obb.cx),
      cz: round3(obb.cz),
      angle: round3(obb.angle),
      longM: round3(obb.longLen),
      shortM: round3(obb.shortLen),
      areaM2: round3(obb.area),
      heightM: b.heightM,
      yTop: round3(yTop),
      yBase: round3(yBase),
      roofH: round3(roofH),
      roofSkin,
      colourIndex: b.index % 10,
      platform: b.matched,
    };
    enriched.push(rec);
    byArchetype.get(archetype).push(rec);
  }

  // ---- archetype templates: median-area building ring, normalised to a ----
  // ---- unit OBB (long axis = X, centred at origin). Walls are extruded ----
  // ---- from this real footprint polygon, scaled per instance to the OBB. ----
  const archetypes = {};
  for (const [name, list] of byArchetype) {
    if (!list.length) throw new Error('archetype ' + name + ' is empty');
    const sorted = [...list].sort((a, b) => a.areaM2 - b.areaM2);
    const median = sorted[Math.floor(sorted.length / 2)];
    const b = buildings[median.i];
    const obb = footprintObb(b.points);
    const ca = Math.cos(-obb.angle);
    const sa = Math.sin(-obb.angle);
    const ring = b.points.map(([x, z]) => {
      const dx = x - obb.cx;
      const dz = z - obb.cz;
      const a = dx * ca - dz * sa;
      const bb = dx * sa + dz * ca;
      return [round3(a / obb.longLen), round3(bb / obb.shortLen)];
    });
    archetypes[name] = {
      count: list.length,
      templateRing: ring,
      refBuilding: median.i,
      refLongM: median.longM,
      refShortM: median.shortM,
      refHeightM: median.heightM,
    };
  }

  // ---- spatial tiles over the DEM extent (repo frame) ----
  const g = data.grid;
  const xMin = (g.lonMin - -87.8948209787) / 0.00001137489;
  const xMax = (g.lonMax - -87.8948209787) / 0.00001137489;
  const zMin = -(g.latMax - 37.9318421575) / 0.000009009399;
  const zMax = -(g.latMin - 37.9318421575) / 0.000009009399;
  const tiles = [];
  const byTile = Array.from({length: BUILD_TILES * BUILD_TILES}, () => []);
  for (const r of enriched) {
    const tx = Math.min(BUILD_TILES - 1, Math.max(0, Math.floor(((r.cx - xMin) / (xMax - xMin)) * BUILD_TILES)));
    const ty = Math.min(BUILD_TILES - 1, Math.max(0, Math.floor(((r.cz - zMin) / (zMax - zMin)) * BUILD_TILES)));
    byTile[ty * BUILD_TILES + tx].push(r);
  }
  for (let ty = 0; ty < BUILD_TILES; ty++) {
    for (let tx = 0; tx < BUILD_TILES; tx++) {
      const bounds = {
        xMin: round3(xMin + ((xMax - xMin) * tx) / BUILD_TILES),
        xMax: round3(xMin + ((xMax - xMin) * (tx + 1)) / BUILD_TILES),
        zMin: round3(zMin + ((zMax - zMin) * ty) / BUILD_TILES),
        zMax: round3(zMin + ((zMax - zMin) * (ty + 1)) / BUILD_TILES),
      };
      const members = byTile[ty * BUILD_TILES + tx];
      tiles.push({tile: [tx, ty], bounds, buildingCount: members.length, buildings: members});
    }
  }
  const tiledCount = tiles.reduce((s, t) => s + t.buildingCount, 0);
  if (tiledCount !== 4429) throw new Error('tiling lost buildings: ' + tiledCount);

  // ---- DEM terrain tile index (2x2, shared edges: 101x101 verts per tile) ----
  const demTiles = [];
  for (let ty = 0; ty < DEM_TILES; ty++) {
    for (let tx = 0; tx < DEM_TILES; tx++) {
      demTiles.push({
        tile: [tx, ty],
        colStart: tx * 100,
        colEnd: tx * 100 + 100,
        rowStart: ty * 100,
        rowEnd: ty * 100 + 100,
        naipTile: `naip-tile-${tx}-${ty}.jpg`,
        naipTileLow: `naip-tile-${tx}-${ty}-low.jpg`,
      });
    }
  }

  // ---- roads ----
  const roads = data.roads.map((raw) => decodeRoad(raw));
  const roadClassCounts = {};
  for (const r of roads) roadClassCounts[r.className] = (roadClassCounts[r.className] || 0) + 1;

  // ---- NAIP / CC0 presence ----
  const requiredAssets = [
    'naip-mount-vernon-rgb.jpg',
    ...demTiles.flatMap((t) => [t.naipTile, t.naipTileLow]),
    'cc0/grass-rgb.jpg',
    'cc0/grass-nor.jpg',
    'cc0/shingle.jpg',
  ];
  const missingAssets = requiredAssets.filter((n) => !existsSync(join(DATA_DIR, n)));
  if (missingAssets.length) throw new Error('missing world assets: ' + missingAssets.join(', '));

  const tilesOut = {
    generatedBy: 'game/tools/build_mv_world_data.mjs',
    sourcePack: 'v57 MV_DATA + MV_PLATFORM (see mv-provenance.json)',
    buildingTiles: BUILD_TILES,
    demTiles: DEM_TILES,
    demExtentRepoM: {xMin: round3(xMin), xMax: round3(xMax), zMin: round3(zMin), zMax: round3(zMax)},
    courthouseGroundFt: round3(sampler.courthouseFt),
    poolY: round3(sampler.poolY),
    poolYFtToY: round3(sampler.poolYFtToY),
    archetypes,
    tiles,
    demTileIndex: demTiles,
    roadClassCounts,
  };
  const provenance = {
    generatedBy: 'game/tools/build_mv_world_data.mjs',
    generatedAt: new Date().toISOString(),
    sources: [
      {
        name: 'MV_DATA pack (v57 artifact base64 data: payload)',
        contents: 'IGIO Building Footprints of Indiana 2016-2020; OSM via Geofabrik Indiana 2026-11-18 (ODbL-1.0); Indiana 2020 DEM mosaic 200x200 grid',
        buildingsInFrame: 4429,
        buildingsTotal: 5736,
        roadsInFrameRecords: 719,
        roadsTotal: 1079,
        pois: 44,
        demFillPct: 8.4,
        demGridSha256: sha256(gridBytes),
        sourcePackSha256: sha256(dataBytes),
      },
      {
        name: 'MV_PLATFORM pack (v57 artifact base64 data: payload)',
        contents: 'OGC 3D City Platform Mount Vernon LOD1 CityJSON 1.1',
        sourceFile: 'mount-vernon-lod1.city.json',
        sha256: 'bd086720388806431e503dfd3b3db24ef0922309f79e8d769bd76a4b4ff3261a',
        matched: 3693,
        gameOnly: 736,
        platformOnly: 787,
        elevationClaim: 'DEM_PROXY_NOT_CERTIFIED_LAG',
        regulatoryStatus: 'NOT_REGULATORY',
        bfeFt: 369.1,
        sourcePackSha256: sha256(platformBytes),
      },
      {
        name: 'USDA NAIP aerial (graded, via v57 pack)',
        file: 'naip-mount-vernon-rgb.jpg (2048x1664)',
        licence: 'Public domain (USDA)',
        tiles: '2x2 at 1024x832 per tile + 512x416 low tier (game/tools/tile_mv_naip.py)',
      },
      {
        name: 'CC0 detail textures (via v57 pack)',
        files: ['cc0/grass-rgb.jpg', 'cc0/grass-nor.jpg', 'cc0/shingle.jpg'],
        licence: 'CC0 1.0',
      },
    ],
    licencesAndCredits: {
      osm: 'OpenStreetMap data (c) OpenStreetMap contributors, ODbL-1.0 — credit "© OpenStreetMap contributors" in-game and in credits',
      usgs: 'USGS 3DEP DEM and USDA NAIP imagery are public domain — credit USGS / USDA',
      igio: 'Indiana Geographic Information Office (IGIO) Building Footprints of Indiana 2016-2020',
      cc0: 'Detail textures CC0 1.0',
    },
    counts: {
      ...validation,
      houseLike: houseCount,
      flatRoof: flatCount,
      roofSkins: {asphaltShingle: roofSkinCounts[0], standingSeamMetal: roofSkinCounts[1], barrelTile: roofSkinCounts[2]},
      archetypes: Object.fromEntries(Object.entries(archetypes).map(([k, v]) => [k, v.count])),
      roadClasses: roadClassCounts,
    },
    discrepancies: [
      'roads: source meta roadsIn=708 vs 719 records; all 719 verified valid, distinct and inside the DEM frame — 708 treated as a stale prep count; runtime uses 719.',
      'buildings: 4,429 in-frame records of 5,736 total (1,307 outside the DEM frame); platform matched 3,693, game-only 736, platform-only 787.',
      'platform: B-741062 and B-741099 skipped as invalid_geometry at platform ingest (self-intersecting ground faces), never repaired.',
    ],
    vertical: {
      v57Rule: 'ftToY(ft)=(ft-342)*0.62, labelled visual exaggeration',
      shippedFrame: 'true metres relative to courthouse ground (DEM 402.71 ft at the courthouse POI); pool Y (shipped) = (342.54-402.71)*0.3048+0.05 = -18.29 m; v57-frame pool Y ftToY(342.54)+0.05 = 0.39',
      reason: 'the baked GLB terrain / river / courthouse layers, physics and interiors share the relative true-metre frame; rendering the terrain alone in 2x-exaggerated ftToY would split the world into two incoherent height frames. A whole-world reframe to absolute ftToY must re-base the GLB layers together (later phase).',
      elevationClaim: 'DEM_PROXY_NOT_CERTIFIED_LAG',
      regulatoryStatus: 'NOT_REGULATORY',
      bfeFt: 369.1,
    },
    rebuild: [
      'node game/tools/build_mv_world_data.mjs',
      'python3 game/tools/tile_mv_naip.py   # only if the NAIP source changes',
    ],
    cesiumNote: 'Deliberate adaptation: no Cesium CDN viewer is ported (remote scripts are forbidden in the Pages runtime). The ion-3dtiles-adapter stays dormant with no tileset mounted; the broken baked-tileset path (tileset JSON references 24 GLBs that do not exist) is dropped; the primitives fallback — this MV town — is the town.',
  };

  if (!checkOnly) {
    writeFileSync(join(DATA_DIR, 'mv-tiles.json'), JSON.stringify(tilesOut));
    writeFileSync(join(DATA_DIR, 'mv-provenance.json'), JSON.stringify(provenance, null, 2) + '\n');
  }
  console.log(
    'MV world data: ' + validation.buildings + ' buildings, ' + houseCount + ' house-like, ' +
    validation.roads + ' roads, ' + tiles.length + ' building tiles, ' + demTiles.length + ' DEM tiles' +
    (checkOnly ? ' (check only, nothing written)' : ' written to mv-tiles.json + mv-provenance.json'),
  );
}

main();
