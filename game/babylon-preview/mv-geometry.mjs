/**
 * Pure MV world geometry helpers — no Babylon, no asset URLs, no DOM.
 * Importable from Node unit tests as well as from the Vite runtime modules.
 */
import {WATER_MASK_MAX_FT} from './mv-data.mjs';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Terrain tint: low ground richer green, high ground drier/warmer, steep faces soil-toned, channel margin sandy. */
export function terrainTint(ft, slope) {
  let r;
  let g;
  let b;
  if (ft < 355) {
    r = 0.32; g = 0.5; b = 0.22; // low ground, richer green
  } else if (ft < 420) {
    const t = (ft - 355) / 65;
    r = 0.32 + 0.14 * t; g = 0.5 + 0.02 * t; b = 0.22 + 0.07 * t;
  } else {
    const t = clamp((ft - 420) / 78, 0, 1);
    r = 0.46 + 0.12 * t; g = 0.52 - 0.05 * t; b = 0.29 + 0.03 * t; // high ground, drier/warmer
  }
  // Channel margin: sandy within a few feet above the water mask.
  if (ft < WATER_MASK_MAX_FT + 8) {
    const t = clamp((WATER_MASK_MAX_FT + 8 - ft) / 8, 0, 1) * 0.7;
    r += (0.72 - r) * t; g += (0.66 - g) * t; b += (0.48 - b) * t;
  }
  // Steep faces: soil-toned.
  const s = clamp((slope - 0.35) / 0.4, 0, 1) * 0.75;
  r += (0.45 - r) * s; g += (0.36 - g) * s; b += (0.26 - b) * s;
  return [r, g, b];
}

/** Ear-clip triangulation for a simple polygon in the XZ plane. Returns index triples into ring. */
export function earClip(ring) {
  const n = ring.length;
  if (n < 3) return [];
  if (n === 3) return [[0, 1, 2]];
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const ccw = area2 > 0;
  const ids = ring.map((_, i) => i);
  const tris = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const pointInTri = (p, a, b, c) => {
    const d1 = cross(p, a, b);
    const d2 = cross(p, b, c);
    const d3 = cross(p, c, a);
    const neg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9;
    const pos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
    return !(neg && pos);
  };
  let guard = 0;
  while (ids.length > 3 && guard++ < n * n) {
    let clipped = false;
    for (let k = 0; k < ids.length; k++) {
      const ip = ids[(k + ids.length - 1) % ids.length];
      const ic = ids[k];
      const inx = ids[(k + 1) % ids.length];
      const a = ring[ip];
      const b = ring[ic];
      const c = ring[inx];
      const cr = cross(a, b, c);
      const isEar = ccw ? cr > 1e-9 : cr < -1e-9;
      if (!isEar) continue;
      let blocked = false;
      for (const id of ids) {
        if (id === ip || id === ic || id === inx) continue;
        if (pointInTri(ring[id], a, b, c)) { blocked = true; break; }
      }
      if (blocked) continue;
      tris.push([ip, ic, inx]);
      ids.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (ids.length === 3) tris.push([ids[0], ids[1], ids[2]]);
  if (!tris.length) {
    for (let i = 1; i < n - 1; i++) tris.push([0, i + 1, i]);
  }
  return tris;
}

/**
 * Wall template geometry for a unit-OBB ring: plinth band (y 0..0.08, dark)
 * + wall band (y 0.08..1). UVs are world-scaled at the archetype reference
 * size: u advances 0.75 per 16 m of wall, v runs plinth 0..0.072 then wall
 * 0.072..1 (v57 atlas layout), so window size stays constant near the
 * reference size. Returns plain arrays (no Babylon dependency).
 */
export function buildWallTemplateGeometry(ring, refScaleM) {
  const positions = [];
  const indices = [];
  const uvs = [];
  const colors = [];
  const uPerM = 0.75 / 16;
  let u = 0;
  const pushQuad = (corners, uv, col) => {
    const base = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      positions.push(corners[i][0], corners[i][1], corners[i][2]);
      uvs.push(uv[i][0], uv[i][1]);
      // `col` is one RGB triple, or one per corner (baked AO gradient).
      const c = Array.isArray(col[0]) ? col[i] : col;
      colors.push(c[0], c[1], c[2], 1);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < ring.length; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % ring.length];
    const edgeM = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * refScaleM;
    if (edgeM < 0.05) continue;
    const u1 = u;
    const u2 = u + edgeM * uPerM;
    u = u2;
    pushQuad(
      [[p0[0], 0, p0[1]], [p1[0], 0, p1[1]], [p1[0], 0.08, p1[1]], [p0[0], 0.08, p0[1]]],
      [[u1, 0], [u2, 0], [u2, 0.072], [u1, 0.072]],
      [0.55, 0.5, 0.46],
    );
    pushQuad(
      [[p0[0], 0.08, p0[1]], [p1[0], 0.08, p1[1]], [p1[0], 1, p1[1]], [p0[0], 1, p0[1]]],
      [[u1, 0.072], [u2, 0.072], [u2, 1], [u1, 1]],
      // Baked AO (Row 16, no SSAO2): the wall base is 20% darker than the
      // eave, so the town reads grounded without a shadow-map pass.
      [[0.8, 0.8, 0.8], [0.8, 0.8, 0.8], [1, 1, 1], [1, 1, 1]],
    );
  }
  return {positions, indices, uvs, colors};
}

/** Gable roof template (unit footprint, ridge along X, y 0..1) with gable ends + soffit. */
export function buildGableTemplateGeometry() {
  const positions = [
    // north slope
    -0.5, 1, 0, 0.5, 1, 0, 0.5, 0, 0.5, -0.5, 0, 0.5,
    // south slope
    -0.5, 1, 0, -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 1, 0,
    // west gable end
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0,
    // east gable end
    0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0,
    // soffit strips under the outer slope (horizontal, y=0.005)
    -0.5, 0.005, 0.38, 0.5, 0.005, 0.38, 0.5, 0.005, 0.5, -0.5, 0.005, 0.5,
    -0.5, 0.005, -0.5, 0.5, 0.005, -0.5, 0.5, 0.005, -0.38, -0.5, 0.005, -0.38,
  ];
  const indices = [0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 14, 16, 17, 18, 19, 20, 18, 20, 21];
  const uvs = [];
  for (let i = 0; i < positions.length / 3; i++) uvs.push(0.5, 0.5);
  const colors = [];
  for (let i = 0; i < positions.length / 3; i++) colors.push(1, 1, 1, 1);
  return {positions, indices, uvs, colors};
}

/** Flat cap template: ear-clipped cap at y=0 + 0.5 m parapet band (metres, scaleY=1). */
export function buildFlatCapTemplateGeometry(ring) {
  const positions = [];
  const indices = [];
  const uvs = [];
  const colors = [];
  for (const [x, z] of ring) {
    positions.push(x, 0, z);
    uvs.push(x + 0.5, z + 0.5);
    colors.push(1, 1, 1, 1);
  }
  for (const [a, b, c] of earClip(ring)) indices.push(a, b, c);
  for (let i = 0; i < ring.length; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % ring.length];
    const base = positions.length / 3;
    positions.push(p0[0], 0, p0[1], p1[0], 0, p1[1], p1[0], 0.5, p1[1], p0[0], 0.5, p0[1]);
    for (let k = 0; k < 4; k++) { uvs.push(0.5, 0.5); colors.push(0.85, 0.85, 0.85, 1); }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return {positions, indices, uvs, colors};
}

/** Smoothed longitudinal profile: 5-point moving average, deviation clamped to ±0.30 m. */
export function smoothProfile(points, groundY) {
  const raw = points.map(([x, z]) => groundY(x, z));
  return raw.map((y, i) => {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(raw.length - 1, i + 2); k++) {
      sum += raw[k];
      count++;
    }
    const smooth = sum / count;
    return Math.min(smooth + 0.3, Math.max(smooth - 0.3, y));
  });
}

/**
 * Draped ribbon for one centreline. 5 cross-section points per vertex:
 * left skirt, left edge, crown centre, right edge, right skirt.
 * Returns plain arrays (no Babylon dependency).
 */
export function buildRibbonGeometry(points, widthM, groundY) {
  const positions = [];
  const indices = [];
  const uvs = [];
  if (points.length < 2) return {positions, indices, uvs};
  const profile = smoothProfile(points, groundY);
  const half = widthM / 2;
  const offsets = [-half - 0.6, -half, 0, half, half + 0.6];
  let distance = 0;
  const rows = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const [px, pz] = points[Math.max(0, i - 1)];
    const [nx, nz] = points[Math.min(points.length - 1, i + 1)];
    let dx = nx - px;
    let dz = nz - pz;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const perpX = -dz;
    const perpZ = dx;
    if (i > 0) distance += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
    const y = profile[i];
    const row = [];
    for (let k = 0; k < 5; k++) {
      const off = offsets[k];
      const yy = k === 0 || k === 4 ? y + 0.1 - 0.38 : k === 2 ? y + 0.1 + 0.02 : y + 0.1;
      row.push([x + perpX * off, yy, z + perpZ * off]);
      uvs.push((off + half + 0.6) / (widthM + 1.2), distance / 8);
    }
    rows.push(row);
  }
  for (let i = 0; i < rows.length; i++) {
    for (const [rx, ry, rz] of rows[i]) positions.push(rx, ry, rz);
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let k = 0; k < 4; k++) {
      const a = i * 5 + k;
      const b = a + 1;
      const c = a + 5;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return {positions, indices, uvs};
}

export function mergeGeometries(parts) {
  const positions = [];
  const indices = [];
  const uvs = [];
  for (const part of parts) {
    const offset = positions.length / 3;
    positions.push(...part.positions);
    uvs.push(...part.uvs);
    for (const idx of part.indices) indices.push(idx + offset);
  }
  return {positions, indices, uvs};
}

/** Unit box geometry (centred at origin, 1x1x1) transformed to (cx, y, cz) with yaw and scale. */
export function buildBoxGeometry(cx, y, cz, yaw, sx, sy, sz) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const corners = [
    [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5],
    [-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5],
  ];
  const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
  const positions = [];
  const indices = [];
  const uvs = [];
  for (const f of faces) {
    const base = positions.length / 3;
    for (const vi of f) {
      const [lx, ly, lz] = corners[vi];
      const wx = lx * sx;
      const wz = lz * sz;
      positions.push(cx + wx * c - wz * s, y + ly * sy, cz + wx * s + wz * c);
      uvs.push(0.5, 0.5);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return {positions, indices, uvs};
}
