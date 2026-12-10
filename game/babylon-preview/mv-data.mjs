/**
 * Mount Vernon real-data pack as Vite assets (v57 source of truth, ported).
 *
 * Source: the v57 playable artifact's baked packs (decoded from its base64
 * data: payloads, never the 11.9 MB inert Babylon comment blob and never the
 * duplicated MV_DATA copy):
 *  - MV_DATA: IGIO Building Footprints of Indiana 2016-2020 (4,429 in-frame
 *    of 5,736), OSM via Geofabrik Indiana 2026-11-18 (ODbL), Indiana 2020 DEM
 *    mosaic resampled to a 200x200 grid (feet, 8.4% inpainted cells).
 *  - MV_PLATFORM: OGC 3D City Platform Mount Vernon LOD1 CityJSON 1.1
 *    (mount-vernon-lod1.city.json, SHA-256 bd086720...3261a): 3,693 of 4,429
 *    footprints matched; 736 game-only, 787 platform-only.
 *
 * Coordinate frames (all conversions live here, nowhere else):
 *  - v57 local metres: lon = -87.8950 + x*DEG_PER_M_LON,
 *    lat = 37.9325 - (z-430)*DEG_PER_M_LAT (z grows south, z=430 is origin lat).
 *  - Repo (Babylon) local metres: origin = the courthouse anchor
 *    [-87.8948209787, 37.9318421575] (landmark-anchors-receipt.json), x east,
 *    z = -(north) in metres. Courthouse POI (16.3, 503.7) in v57 local maps
 *    to repo (0.6, 0.7) — the two frames agree to <1 m at the square.
 *
 * Vertical (adapted, see PROVENANCE): the v57 rule POOL_FT=342 with
 * ftToY(ft) = (ft-342)*0.62 is ported verbatim below and labelled a visual
 * exaggeration, exactly as v57 labels it. The shipped Pages geometry uses
 * true metres relative to the courthouse ground (Y = (ft-courthouseFt)*0.3048)
 * because the baked GLB terrain / river / courthouse layers, physics and
 * interiors all share that one relative frame; rendering the terrain alone
 * in 2x-exaggerated ftToY while the GLB layers stay true-metre would split
 * the world into two incoherent height frames. A whole-world reframe to
 * absolute ftToY must re-base the GLB layers together and is deferred to a
 * later phase. The v57 pool reference ftToY(342.54)+0.05 is recorded in the
 * provenance file next to its shipped-frame equivalent.
 *
 * Elevation claims: DEM_PROXY_NOT_CERTIFIED_LAG, NOT_REGULATORY. Nothing
 * here is a survey, an elevation certificate, or a flood determination.
 * BFE 369.1 ft is the FEMA FIS value used by the platform's derived
 * depth_below_bfe_ft run (derived-bfe-369.1-v1).
 */

// v57 anchor and degree scales (WGS84 at 37.9325 N).
export const MV_ORIGIN = Object.freeze({lon: -87.895, lat: 37.9325, zOffsetM: 430});
export const DEG_PER_M_LON = 0.00001137489;
export const DEG_PER_M_LAT = 0.000009009399;
export const FT_TO_M = 0.3048;
export const POOL_FT = 342;
export const BFE_FT = 369.1;
export const WATER_MASK_MAX_FT = 346.5;
export const WATER_POOL_FT = 342.54;
export const ROAD_WIDTHS_M = Object.freeze([11, 10, 8, 6.6, 6, 3.6, 3, 1.9, 2.3, 1.6]);
export const ROAD_CLASS_NAMES = Object.freeze([
  'trunk', 'primary', 'tertiary', 'residential', 'unclassified',
  'service', 'track', 'footway', 'cycleway', 'steps',
]);
// Repo frame anchor: courthouse centre, landmark-anchors-receipt.json.
export const COURTHOUSE_LONLAT = Object.freeze([-87.8948209787, 37.9318421575]);
export const COURTHOUSE_POI_V57 = Object.freeze({x: 16.3, z: 503.7});
export const AUTHORITY_CLASSES = Object.freeze(['OBSERVED', 'NDHM', 'DERIVED']);
export const ELEVATION_CLAIM = 'DEM_PROXY_NOT_CERTIFIED_LAG';
export const REGULATORY_STATUS = 'NOT_REGULATORY';

/** v57 vertical rule, labelled visual exaggeration — do not present as true elevation. */
export function ftToY(ft) {
  return (ft - POOL_FT) * 0.62;
}
export const FT_TO_Y_LABEL = 'visual exaggeration (v57 rule: ftToY(ft)=(ft-342)*0.62)';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** v57 local (x east, z south of origin lat) -> WGS84 lon/lat. */
export function mvLocalToLonLat(x, z) {
  return [
    MV_ORIGIN.lon + x * DEG_PER_M_LON,
    MV_ORIGIN.lat - (z - MV_ORIGIN.zOffsetM) * DEG_PER_M_LAT,
  ];
}

/** WGS84 lon/lat -> repo local metres (x east, z = -north from courthouse anchor). */
export function lonLatToRepo(lon, lat) {
  return [
    (lon - COURTHOUSE_LONLAT[0]) / DEG_PER_M_LON,
    -(lat - COURTHOUSE_LONLAT[1]) / DEG_PER_M_LAT,
  ];
}

/** v57 local metres -> repo local metres. Courthouse POI maps to ~(0.6, 0.7). */
export function mvToRepo(x, z) {
  const [lon, lat] = mvLocalToLonLat(x, z);
  return lonLatToRepo(lon, lat);
}

/** Decode the 200x200 uint16-LE DEM grid (feet = minFt + sample*stepFt). */
export function decodeMvGrid(bytes, gridMeta) {
  if (!gridMeta || gridMeta.cols !== 200 || gridMeta.rows !== 200) {
    throw new Error('MV DEM grid must be 200x200');
  }
  let view;
  if (bytes instanceof ArrayBuffer) view = new Uint8Array(bytes);
  else if (ArrayBuffer.isView(bytes)) view = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  else throw new TypeError('DEM grid bytes required');
  if (view.byteLength !== 200 * 200 * 2) throw new Error('MV DEM grid byte length mismatch');
  const samples = new Uint16Array(200 * 200);
  for (let i = 0; i < samples.length; i++) samples[i] = view[i * 2] | (view[i * 2 + 1] << 8);
  return Object.freeze({samples, cols: 200, rows: 200, meta: gridMeta});
}

/**
 * Bilinear DEM elevation in feet at repo local (x, z). Clamps to the grid
 * edge exactly like v57's demFt (never returns null inside the world).
 */
export function demFtAt(grid, x, z) {
  const g = grid.meta;
  const [lon, lat] = lonLatToRepoInverse(x, z);
  const u = ((lon - g.lonMin) / (g.lonMax - g.lonMin)) * (g.cols - 1);
  const v = ((g.latMax - lat) / (g.latMax - g.latMin)) * (g.rows - 1);
  const uc = clamp(u, 0, g.cols - 1.001);
  const vc = clamp(v, 0, g.rows - 1.001);
  const x0 = Math.floor(uc);
  const y0 = Math.floor(vc);
  const fx = uc - x0;
  const fy = vc - y0;
  const at = (r, c) => grid.samples[r * g.cols + c];
  const south = at(y0, x0) * (1 - fx) + at(y0, x0 + 1) * fx;
  const north = at(y0 + 1, x0) * (1 - fx) + at(y0 + 1, x0 + 1) * fx;
  return g.minFt + (south * (1 - fy) + north * fy) * g.stepFt;
}

function lonLatToRepoInverse(x, z) {
  // Inverse of lonLatToRepo: repo local -> WGS84.
  return [
    COURTHOUSE_LONLAT[0] + x * DEG_PER_M_LON,
    COURTHOUSE_LONLAT[1] - z * DEG_PER_M_LAT,
  ];
}

/**
 * Analytic ground-height sampler for ALL actor placement (never physics).
 * Returns {groundFt, groundY} with Y in shipped true metres relative to the
 * courthouse ground datum. The datum is the DEM elevation at the courthouse
 * POI (402.71 ft, cross-checked against the 257-heightmap at 402.70 ft).
 */
export function createGroundSampler(grid) {
  const [cx, cz] = mvToRepo(COURTHOUSE_POI_V57.x, COURTHOUSE_POI_V57.z);
  const courthouseFt = demFtAt(grid, cx, cz);
  const groundFt = (x, z) => demFtAt(grid, x, z);
  const groundY = (x, z) => (demFtAt(grid, x, z) - courthouseFt) * FT_TO_M;
  return Object.freeze({
    groundFt,
    groundY,
    courthouseFt,
    courthouseRepo: Object.freeze([cx, cz]),
    /** v57-frame pool Y (labelled exaggeration) next to the shipped-frame pool Y. */
    poolYFtToY: ftToY(WATER_POOL_FT) + 0.05,
    poolY: (WATER_POOL_FT - courthouseFt) * FT_TO_M + 0.05,
    waterMaskMaxFt: WATER_MASK_MAX_FT,
  });
}

/**
 * Mesh-height sampler matching the MV terrain tile meshes exactly, for the
 * hero / capsule ground. The tiles triangulate each DEM cell on the b-d
 * diagonal (u+v<=1 is the (a,b,d) triangle, else (b,d,e)), while the
 * bilinear sampler smooths over the same cell — so the mesh and the
 * sampler differ by up to ~0.13 m on steep cells. The Havok capsule rests
 * on the MESH, so the hero's ground must be the mesh height, not the
 * bilinear sampler, or the hero visibly floats above (or sinks into) the
 * terrain the player sees. meshSupportY is the highest mesh height under
 * a capsule of `radius` centred at (x, z): the support the capsule
 * actually rests on. The mesh is one plane per ~46 m cell, so the max
 * over the small disk is on its rim (sampled) or at a grid vertex inside
 * it (checked explicitly).
 */
export function createMeshGroundSampler(grid) {
  const g = grid.meta;
  const [cx, cz] = mvToRepo(COURTHOUSE_POI_V57.x, COURTHOUSE_POI_V57.z);
  const courthouseFt = demFtAt(grid, cx, cz);
  const toY = (ft) => (ft - courthouseFt) * FT_TO_M;
  const ftAtCell = (r, c) => g.minFt + grid.samples[r * g.cols + c] * g.stepFt;
  const gridPointRepo = (r, c) => {
    const lon = g.lonMin + (c / (g.cols - 1)) * (g.lonMax - g.lonMin);
    const lat = g.latMax - (r / (g.rows - 1)) * (g.latMax - g.latMin);
    return [
      (lon - COURTHOUSE_LONLAT[0]) / DEG_PER_M_LON,
      -(lat - COURTHOUSE_LONLAT[1]) / DEG_PER_M_LAT,
    ];
  };
  // Triangle-interpolated mesh height at repo local (x, z).
  const meshY = (x, z) => {
    const [lon, lat] = lonLatToRepoInverse(x, z);
    const u = ((lon - g.lonMin) / (g.lonMax - g.lonMin)) * (g.cols - 1);
    const v = ((g.latMax - lat) / (g.latMax - g.latMin)) * (g.rows - 1);
    const uc = clamp(u, 0, g.cols - 1.001);
    const vc = clamp(v, 0, g.rows - 1.001);
    const x0 = Math.floor(uc);
    const y0 = Math.floor(vc);
    const fx = uc - x0;
    const fy = vc - y0;
    const Ha = toY(ftAtCell(y0, x0));
    const Hb = toY(ftAtCell(y0, x0 + 1));
    const Hd = toY(ftAtCell(y0 + 1, x0));
    const He = toY(ftAtCell(y0 + 1, x0 + 1));
    if (fx + fy <= 1) return Ha + (Hb - Ha) * fx + (Hd - Ha) * fy;
    return He + (Hb - He) * (1 - fy) + (Hd - He) * (1 - fx);
  };
  const meshSupportY = (x, z, radius = 0.8) => {
    let best = meshY(x, z);
    const ring = 16;
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2;
      best = Math.max(best, meshY(x + Math.cos(a) * radius, z + Math.sin(a) * radius));
    }
    // A grid vertex inside the disk can be higher than the rim.
    const [lon, lat] = lonLatToRepoInverse(x, z);
    const u = ((lon - g.lonMin) / (g.lonMax - g.lonMin)) * (g.cols - 1);
    const v = ((g.latMax - lat) / (g.latMax - g.latMin)) * (g.rows - 1);
    const x0 = Math.floor(clamp(u, 0, g.cols - 1.001));
    const y0 = Math.floor(clamp(v, 0, g.rows - 1.001));
    for (const [r, c] of [[y0, x0], [y0, x0 + 1], [y0 + 1, x0], [y0 + 1, x0 + 1]]) {
      const [vx, vz] = gridPointRepo(r, c);
      if (Math.hypot(vx - x, vz - z) <= radius) best = Math.max(best, toY(ftAtCell(r, c)));
    }
    return best;
  };
  return Object.freeze({meshY, meshSupportY, courthouseFt});
}

/** Decode one MV building record into repo-frame geometry + resolved values. */
export function decodeBuilding(raw, index, platformRec) {
  const ox = raw[0] * 0.25;
  const oz = raw[1] * 0.25;
  const ringRaw = raw[5] || [];
  let pts = [];
  for (let k = 0; k + 1 < ringRaw.length; k += 2) {
    pts.push([ox + ringRaw[k] * 0.25, oz + ringRaw[k + 1] * 0.25]);
  }
  pts = pts.filter((p, i) => {
    const prev = pts[(i + pts.length - 1) % pts.length];
    return i === 0 || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.05;
  });
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 0.05) {
    pts.pop();
  }
  // Clockwise in XZ so wall quads face outward and cap tris face up (v57 rule).
  let signed = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    signed += a[0] * b[1] - b[0] * a[1];
  }
  if (signed > 0) pts.reverse();
  const repoPts = pts.map(([x, z]) => mvToRepo(x, z));
  const rec = platformRec || null;
  const groundFt = rec ? rec[2] : raw[4] / 10;
  const heightRawM = rec ? rec[1] * FT_TO_M : raw[2] / 100;
  // v57 clamp: a real storey of wall under every roof.
  const heightM = clamp(heightRawM, 3.6, 30);
  return Object.freeze({
    index,
    pointsV57: pts,
    points: repoPts,
    heightRawM,
    heightM,
    groundFt,
    authority: rec ? 2 : raw[3],
    authorityLabel: AUTHORITY_CLASSES[rec ? 2 : raw[3]] || 'DERIVED',
    platformId: rec ? rec[0] : null,
    heightSource: rec ? ['OVERTURE_NEAREST_20M', 'DEFAULT_RURAL_MEDIAN'][rec[5]] || 'PLATFORM' : 'PREP',
    roofFt: rec ? rec[3] : null,
    depthBelowBfeFt: rec ? rec[4] : null,
    matched: Boolean(rec),
  });
}

/** Minimum-area OBB over a footprint's own edges (v57 rule, one yaw per building). */
export function footprintObb(points) {
  let best = null;
  for (let ei = 0; ei < points.length; ei++) {
    const e0 = points[ei];
    const e1 = points[(ei + 1) % points.length];
    const edx = e1[0] - e0[0];
    const edz = e1[1] - e0[1];
    if (edx * edx + edz * edz < 0.04) continue;
    const ea = Math.atan2(edz, edx);
    const ca = Math.cos(ea);
    const sa = Math.sin(ea);
    let mnA = Infinity;
    let mxA = -Infinity;
    let mnB = Infinity;
    let mxB = -Infinity;
    for (const p of points) {
      const pa = p[0] * ca + p[1] * sa;
      const pb = -p[0] * sa + p[1] * ca;
      if (pa < mnA) mnA = pa;
      if (pa > mxA) mxA = pa;
      if (pb < mnB) mnB = pb;
      if (pb > mxB) mxB = pb;
    }
    const area = (mxA - mnA) * (mxB - mnB);
    if (!best || area < best.area) best = {area, ang: ea, mnA, mxA, mnB, mxB};
  }
  if (!best) return null;
  const ca = Math.cos(best.ang);
  const sa = Math.sin(best.ang);
  const longLen = Math.max(1.5, best.mxA - best.mnA);
  const shortLen = Math.max(1.5, best.mxB - best.mnB);
  const midA = (best.mnA + best.mxA) / 2;
  const midB = (best.mnB + best.mxB) / 2;
  const cx = midA * ca - midB * sa;
  const cz = midA * sa + midB * ca;
  let signedArea2 = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    signedArea2 += a[0] * b[1] - b[0] * a[1];
  }
  const area = Math.abs(signedArea2) / 2;
  return Object.freeze({
    cx,
    cz,
    angle: best.ang,
    longLen,
    shortLen,
    width: longLen,
    depth: shortLen,
    obbArea: longLen * shortLen,
    area,
    rectRatio: area / Math.max(1, longLen * shortLen),
    aspect: Math.max(longLen, shortLen) / Math.min(longLen, shortLen),
  });
}

export const ARCHETYPES = Object.freeze([
  'rect-small', 'rect-med', 'rect-large', 'long-bar', 'bar-large',
  'l-shape', 'stepped', 'complex', 'civic',
]);

/**
 * Footprint archetypes by ring shape, OBB aspect, area and height.
 * ~8-20 archetypes: 9 here. Buildings taller than 18 m are civic regardless
 * of ring shape (downtown blocks / towers read as civic massing).
 */
export function classifyArchetype(building, obb) {
  if (!obb) return 'complex';
  const n = building.points.length;
  const {aspect, obbArea, rectRatio} = obb;
  if (building.heightM > 18) return 'civic';
  if (n === 4 && aspect <= 1.6 && obbArea <= 150) return 'rect-small';
  if (n === 4 && aspect <= 1.6 && obbArea <= 700) return 'rect-med';
  if (n === 4 && aspect <= 1.6) return 'rect-large';
  if (n === 4 && aspect > 1.6 && obbArea <= 700) return 'long-bar';
  if (n === 4) return 'bar-large';
  if ((n === 5 || n === 6) && rectRatio > 0.7) return 'l-shape';
  if (n === 5 || n === 6) return 'stepped';
  return 'complex';
}

function hash01(n) {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Pitched-gable eligibility, v57 rule (ridge along the OBB long axis). */
export function isHouseLike(building, obb) {
  if (!obb) return false;
  const {longLen, shortLen, obbArea, rectRatio} = obb;
  return (
    building.heightM <= 10.5 &&
    obbArea <= 700 &&
    Math.min(longLen, shortLen) >= 4.5 &&
    Math.max(longLen, shortLen) <= 45 &&
    Math.max(longLen, shortLen) <= Math.min(longLen, shortLen) * 4.2 &&
    rectRatio > 0.8
  );
}

/** Gable roof height, v57 rule: ridge along OBB long axis, 0.24 m overhang. */
export function gableRoofHeight(building, obb, yTop, gTop) {
  const span = Math.min(obb.longLen, obb.shortLen);
  const rh = hash01(building.index + 11);
  return clamp(Math.min(span * (0.3 + rh * 0.12), (yTop - gTop) * 0.8), 1.3, 3.4);
}

/** Roof skin by deterministic hash (v57): 0 asphalt, 1 metal, 2 barrel tile. */
export function roofSkinIndex(building) {
  const rh = hash01(building.index + 101);
  return rh < 0.6 ? 0 : rh < 0.87 ? 1 : 2;
}
export const ROOF_SKINS = Object.freeze(['asphalt-shingle', 'standing-seam-metal', 'barrel-tile']);

/**
 * Ground clamp (v57 rule): sample every footprint vertex, long-edge
 * midpoints, the OBB corners and the centre from the one DEM sampler.
 * Returns {gTop, gBot} in shipped-frame Y (true metres, courthouse datum).
 */
export function groundClamp(building, obb, groundY) {
  let gTop = -Infinity;
  let gBot = Infinity;
  const sample = (x, z) => {
    const y = groundY(x, z);
    if (y > gTop) gTop = y;
    if (y < gBot) gBot = y;
  };
  const pts = building.points;
  pts.forEach((p, i) => {
    sample(p[0], p[1]);
    const pn = pts[(i + 1) % pts.length];
    if (Math.hypot(pn[0] - p[0], pn[1] - p[1]) > 12) {
      sample((p[0] + pn[0]) / 2, (p[1] + pn[1]) / 2);
    }
  });
  if (obb) {
    const ca = Math.cos(obb.angle);
    const sa = Math.sin(obb.angle);
    const hw = obb.longLen / 2;
    const hd = obb.shortLen / 2;
    for (const [a, b] of [[0, 0], [hw, hd], [hw, -hd], [-hw, hd], [-hw, -hd]]) {
      sample(obb.cx + a * ca - b * sa, obb.cz + a * sa + b * ca);
    }
  }
  return {gTop, gBot};
}

/** Decode one MV road record into repo-frame centreline metres. */
export function decodeRoad(raw) {
  const lineRaw = raw[1] || [];
  const pts = [];
  for (let k = 0; k + 1 < lineRaw.length; k += 2) {
    pts.push(mvToRepo(lineRaw[k] * 0.5, lineRaw[k + 1] * 0.5));
  }
  return Object.freeze({
    classIndex: raw[0],
    className: ROAD_CLASS_NAMES[raw[0]] || 'unclassified',
    widthM: ROAD_WIDTHS_M[raw[0]] ?? 6,
    points: pts,
  });
}

/** Validate a loaded pack; records the 708-vs-719 roads discrepancy. */
export function validateMvPack(data, platform) {
  const buildings = Array.isArray(data?.buildings) ? data.buildings : [];
  const roads = Array.isArray(data?.roads) ? data.roads : [];
  const recs = Array.isArray(platform?.recs) ? platform.recs : [];
  if (buildings.length !== 4429) throw new Error('MV buildings must number 4429, got ' + buildings.length);
  if (roads.length !== 719) throw new Error('MV roads must number 719, got ' + roads.length);
  if (recs.length !== 4429) throw new Error('MV platform records must number 4429, got ' + recs.length);
  const matched = recs.filter(Boolean).length;
  if (matched !== 3693) throw new Error('MV platform matched records must number 3693, got ' + matched);
  const validRoads = roads.filter((r) => Array.isArray(r?.[1]) && r[1].length >= 4).length;
  const distinctRoads = new Set(roads.map((r) => JSON.stringify(r[1]))).size;
  return Object.freeze({
    buildings: buildings.length,
    roads: roads.length,
    roadsValid: validRoads,
    roadsDistinct: distinctRoads,
    roadsMetaSays: data.meta?.roadsIn ?? null,
    // Resolution: all 719 records are valid, distinct and inside the DEM
    // frame, so meta.roadsIn=708 is a stale prep count. The runtime uses 719.
    roadsDiscrepancy: 'meta roadsIn=708 vs 719 records; all 719 verified valid/distinct/in-frame; 708 treated as stale prep count',
    pois: Array.isArray(data.pois) ? data.pois.length : 0,
    platformMatched: matched,
    platformGameOnly: 4429 - matched,
  });
}

// ---------------------------------------------------------------------------
// Activity sites, ported verbatim (pure data + pure functions only) from
// rv-open-world.js. sceneWorld (the Three.js scene builder) is deliberately
// NOT ported. Coordinates are converted v57 -> repo frame at load.
// ---------------------------------------------------------------------------
const SITES_V57 = Object.freeze({
  hunt: {x: -900, z: 1200, title: 'Wildflower Wildlife Trail', label: 'Woodland Hunt', kind: 'trail'},
  fish: {x: 150, z: 905, title: 'Ohio River Fishing Pier', label: 'River Fishing', kind: 'river'},
  farm: {x: -1260, z: -1400, title: 'Valley Family Farm', label: 'Crop Field', kind: 'field'},
  cook: {x: 40, z: 700, title: 'Oak Grove Camp Kitchen', label: 'Country Kitchen', kind: 'kitchen'},
});

export const SITES = Object.freeze(
  Object.fromEntries(
    Object.entries(SITES_V57).map(([id, s]) => {
      const [x, z] = mvToRepo(s.x, s.z);
      return [id, Object.freeze({...s, x, z, v57: Object.freeze({x: s.x, z: s.z})})];
    }),
  ),
);

export function closestSite(p, radius = 130) {
  let match = null;
  let d = Infinity;
  for (const [id, s] of Object.entries(SITES)) {
    const ds = Math.hypot(p.x - s.x, p.z - s.z);
    if (ds < radius && ds < d) {
      d = ds;
      match = id;
    }
  }
  return match;
}

export function approachSite(id, yaw = 0, distance = 34) {
  const site = SITES[id];
  if (!site) return null;
  const a = Number.isFinite(yaw) ? yaw : 0;
  const dist = Number.isFinite(distance) ? Math.max(0, Math.min(distance, 100)) : 34;
  return {x: site.x + Math.sin(a) * dist, z: site.z + Math.cos(a) * dist};
}

export function huntTargetAt(round, now) {
  if (!round || !Number.isFinite(round.target)) return 0.5;
  if (!Number.isFinite(round.baseTarget) || !Number.isFinite(round.startedAt) || !Number.isFinite(now)) {
    return round.target;
  }
  const seconds = Math.max(0, Math.min(12, (now - round.startedAt) / 1000));
  const x = round.baseTarget + Math.sin(seconds * 1.35) * 0.075;
  return Math.max(0.08, Math.min(0.92, x));
}

export function farmPick(save, now) {
  const a = save.farmPlots || [];
  const ready = a.findIndex((t) => t > 0 && t <= now);
  if (ready >= 0) return {index: ready, action: 'harvest'};
  const empty = a.findIndex((t) => t === 0);
  if (empty >= 0) return {index: empty, action: 'plant'};
  return {index: 0, action: 'growing'};
}
