/**
 * Pure tile-buffer math for the building LOD shells (Rows 13 + 36).
 *
 * No Babylon, no DOM — importable from Node unit tests and from the
 * Web-Worker tile builder. The matrix math is byte-identical to
 * Babylon's Matrix.Compose(scale, RotationYawPitchRoll(yaw,0,0),
 * translation): for a yaw-only quaternion q=(0,sin(y/2),0,cos(y/2)),
 * ComposeToRef writes (column-major)
 *   [cos*sx, 0, -sin*sx, 0,  0, sy, 0, 0,  sin*sz, 0, cos*sz, 0,  tx, ty, tz, 1]
 * — verified against @babylonjs/core 9.37.2 source (see the unit test,
 * which compares against the real Matrix.Compose in the browser probe).
 *
 * A shell is two thin-instance meshes per tile (Row 13: far tiles swap
 * to a merged, windowless shell — here a unit-box wall + a flat roof
 * cap, ~14 triangles per building instead of ~42, one material, two
 * draw calls per tile). Per-instance colours carry the wall palette and
 * the roof-skin colour, so the shell reads as the same town from afar.
 */
export const WALL_PALETTE = Object.freeze([
  [0.78, 0.62, 0.52], [0.85, 0.78, 0.66], [0.66, 0.6, 0.55], [0.8, 0.79, 0.76],
  [0.74, 0.55, 0.47], [0.83, 0.76, 0.66], [0.72, 0.48, 0.42], [0.88, 0.82, 0.7],
  [0.58, 0.66, 0.58], [0.82, 0.68, 0.44],
]);

/** Roof-skin albedo colours (same values as the PBR roof materials). */
export const ROOF_SKIN_COLORS = Object.freeze([
  [0.42, 0.4, 0.38], // asphalt shingle
  [0.5, 0.54, 0.56], // standing-seam metal
  [0.58, 0.4, 0.32], // barrel tile
]);
export const FLAT_ROOF_COLOR = Object.freeze([0.34, 0.36, 0.33]);

export function wallColorFor(index) {
  const pal = WALL_PALETTE[index % WALL_PALETTE.length];
  return [pal[0] + (1 - pal[0]) * 0.38, pal[1] + (1 - pal[1]) * 0.38, pal[2] + (1 - pal[2]) * 0.38, 1];
}

export function roofColorFor(building) {
  if (building.roofH > 0 && building.roofSkin !== null && building.roofSkin !== undefined) {
    const c = ROOF_SKIN_COLORS[building.roofSkin] || ROOF_SKIN_COLORS[0];
    return [c[0], c[1], c[2], 1];
  }
  return [...FLAT_ROOF_COLOR, 1];
}

/** Write a yaw-only Compose matrix into `out` at `offset` (16 floats). */
export function composeYawMatrix(out, offset, sx, sy, sz, yaw, tx, ty, tz) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  out[offset] = c * sx; out[offset + 1] = 0; out[offset + 2] = -s * sx; out[offset + 3] = 0;
  out[offset + 4] = 0; out[offset + 5] = sy; out[offset + 6] = 0; out[offset + 7] = 0;
  out[offset + 8] = s * sz; out[offset + 9] = 0; out[offset + 10] = c * sz; out[offset + 11] = 0;
  out[offset + 12] = tx; out[offset + 13] = ty; out[offset + 14] = tz; out[offset + 15] = 1;
  return out;
}

/**
 * Build the shell instance buffers for one tile's buildings.
 * `buildings` are the tile records (cx, cz, yBase, yTop, angle, longM,
 * shortM, roofH, roofSkin, colourIndex). Returns Float32Arrays sized
 * for the unit-box template (centred at origin, 1x1x1): wall boxes are
 * scaled to the OBB and centred on the wall height; roof caps sit on
 * yTop. Heights are clamped to the same 3.6 m minimum eave as the
 * detailed walls.
 */
export function buildShellBuffers(buildings, {hidden} = {}) {
  const list = Array.isArray(buildings) ? buildings : [];
  const hiddenSet = hidden instanceof Set ? hidden : null;
  const n = list.length;
  const wallMatrices = new Float32Array(n * 16);
  const wallColors = new Float32Array(n * 4);
  const roofMatrices = new Float32Array(n * 16);
  const roofColors = new Float32Array(n * 4);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const b = list[i];
    if (!b || !Number.isFinite(b.cx) || !Number.isFinite(b.cz)) continue;
    // Hidden buildings (GLB footprints, via hideNear) occupy no slot —
    // invisible in shells exactly as in the detailed meshes.
    if (hiddenSet?.has(b.i)) continue;
    const h = Math.max(0.5, (b.yTop ?? 3.6) - (b.yBase ?? 0));
    const yaw = -(b.angle || 0);
    composeYawMatrix(wallMatrices, count * 16, b.longM || 1, h, b.shortM || 1, yaw, b.cx, (b.yBase ?? 0) + h / 2, b.cz);
    wallColors.set(wallColorFor(b.colourIndex ?? 0), count * 4);
    const ridge = Math.max(b.longM || 1, b.shortM || 1);
    const span = Math.min(b.longM || 1, b.shortM || 1);
    const capH = b.roofH > 0 ? 0.4 : 0.3;
    composeYawMatrix(roofMatrices, count * 16, ridge + 0.48, capH, span + 0.48, yaw, b.cx, (b.yTop ?? 3.6) + capH / 2 - 0.05, b.cz);
    roofColors.set(roofColorFor(b), count * 4);
    count++;
  }
  return Object.freeze({
    count,
    wallMatrices: wallMatrices.subarray(0, count * 16),
    wallColors: wallColors.subarray(0, count * 4),
    roofMatrices: roofMatrices.subarray(0, count * 16),
    roofColors: roofColors.subarray(0, count * 4),
  });
}

/**
 * Tile LOD manager (Row 13 + Row 36 hysteresis). Tiles are 'detail'
 * within detailM of the hero and 'shell' beyond shellM; between the two
 * radii a tile keeps its current level (load ring > unload ring, so
 * pacing a tile boundary does not thrash). Orbit mode forces every tile
 * to 'shell'. At most `maxSwapsPerFrame` tiles change level per update
 * (bounded mesh uploads/frame); the rest queue for the next frame.
 * Pure — the caller applies the returned swaps to real meshes.
 */
export function createTileLodManager({
  tiles = [], detailM = 800, shellM = 1000, maxSwapsPerFrame = 2,
} = {}) {
  if (!Array.isArray(tiles)) throw new TypeError('tiles array required');
  if (!(shellM > detailM)) throw new RangeError('shell radius must exceed detail radius (hysteresis)');
  const state = new Map(tiles.map((t) => [t.id, 'detail']));
  let swapsApplied = 0;
  let cycles = 0;
  // Distance from a point to a tile's building bounding box (0 inside).
  // Tiles are ~3 km wide, so centre distance would shell a tile whose
  // eastern buildings stand 100 m from the hero — bbox distance is the
  // honest measure. Tiles without a bbox fall back to their centre.
  let detailRadius = detailM;
  let shellRadius = shellM;
  function distanceToTile(t, heroX, heroZ) {
    if (Number.isFinite(t.xMin) && Number.isFinite(t.xMax) && Number.isFinite(t.zMin) && Number.isFinite(t.zMax)) {
      const dx = Math.max(t.xMin - heroX, 0, heroX - t.xMax);
      const dz = Math.max(t.zMin - heroZ, 0, heroZ - t.zMax);
      return Math.hypot(dx, dz);
    }
    return Math.hypot((t.cx ?? 0) - heroX, (t.cz ?? 0) - heroZ);
  }
  // Quality rung changes move the radii (lodDetailM in quality.mjs).
  function setRadii(detail, shell) {
    if (!(shell > detail)) throw new RangeError('shell radius must exceed detail radius (hysteresis)');
    detailRadius = detail;
    shellRadius = shell;
  }
  function update(heroX, heroZ, {orbit = false} = {}) {
    const desired = new Map();
    for (const t of tiles) {
      const d = distanceToTile(t, heroX, heroZ);
      let next;
      if (orbit) next = 'shell';
      else if (d <= detailRadius) next = 'detail';
      else if (d >= shellRadius) next = 'shell';
      else next = state.get(t.id) || 'detail';
      desired.set(t.id, next);
    }
    const swaps = [];
    for (const t of tiles) {
      if (swaps.length >= maxSwapsPerFrame) break;
      const want = desired.get(t.id);
      if (want !== state.get(t.id)) {
        state.set(t.id, want);
        swaps.push(Object.freeze({tile: t.id, level: want}));
        swapsApplied++;
      }
    }
    cycles++;
    return Object.freeze({swaps, pending: tiles.filter((t) => desired.get(t.id) !== state.get(t.id)).length});
  }
  function level(tileId) { return state.get(tileId) || 'detail'; }
  function snapshot() {
    return Object.freeze({
      levels: Object.fromEntries(state),
      swapsApplied, cycles,
      detailTiles: [...state.values()].filter((v) => v === 'detail').length,
      shellTiles: [...state.values()].filter((v) => v === 'shell').length,
    });
  }
  return Object.freeze({update, level, snapshot, setRadii});
}
