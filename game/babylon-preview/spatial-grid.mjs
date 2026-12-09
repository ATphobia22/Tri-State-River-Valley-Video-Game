/**
 * Building colliders: rotated boxes from real footprints in a 40 m spatial
 * grid. Ported verbatim in behaviour from v57 addCollider/resolveCollision.
 * Only the hero's own grid cell is consulted per step — never all 4,429
 * buildings per frame.
 */
export const GRID_CELL_M = 40;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createColliderGrid(cellM = GRID_CELL_M) {
  const colliders = [];
  const grid = new Map();
  function addCollider(cx, cz, hw, hd, ang = 0) {
    const idx = colliders.length;
    colliders.push({x: cx, z: cz, hw, hd, cos: Math.cos(ang), sin: Math.sin(ang)});
    const rad = Math.hypot(hw, hd);
    const x0 = Math.floor((cx - rad) / cellM), x1 = Math.floor((cx + rad) / cellM);
    const z0 = Math.floor((cz - rad) / cellM), z1 = Math.floor((cz + rad) / cellM);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const k = gx + ':' + gz;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(idx);
      }
    }
    return idx;
  }
  /** Push a circle of radius r at (x,z) out of every nearby building.
   * Returns [x, z, hitStrength]. */
  function resolveCollision(x, z, r) {
    const list = grid.get(Math.floor(x / cellM) + ':' + Math.floor(z / cellM));
    if (!list) return [x, z, 0];
    let hit = 0;
    for (const li of list) {
      const c = colliders[li];
      const dx = x - c.x, dz = z - c.z;
      const lx = dx * c.cos + dz * c.sin, lz = -dx * c.sin + dz * c.cos;
      const qx = clamp(lx, -c.hw, c.hw), qz = clamp(lz, -c.hd, c.hd);
      const ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
      if (d2 > r * r) continue;
      let pushX, pushZ;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2), push = (r - d) / d;
        pushX = ex * push; pushZ = ez * push; hit = Math.max(hit, r - d);
      } else {
        const px = c.hw - Math.abs(lx) + r, pz = c.hd - Math.abs(lz) + r;
        if (px < pz) { pushX = lx >= 0 ? px : -px; pushZ = 0; hit = Math.max(hit, px); }
        else { pushX = 0; pushZ = lz >= 0 ? pz : -pz; hit = Math.max(hit, pz); }
      }
      x += pushX * c.cos - pushZ * c.sin;
      z += pushX * c.sin + pushZ * c.cos;
    }
    return [x, z, hit];
  }
  function nearbyCount(x, z) {
    return (grid.get(Math.floor(x / cellM) + ':' + Math.floor(z / cellM)) || []).length;
  }
  return Object.freeze({
    addCollider, resolveCollision, nearbyCount,
    get count() { return colliders.length; },
    get cellM() { return cellM; },
  });
}

/** Build a collider grid from MV building footprints (Phase 1 mv-data
 * decodeBuilding output: {centerX, centerZ, width, depth, yaw}). */
export function colliderGridFromBuildings(buildings) {
  const grid = createColliderGrid();
  for (const b of buildings || []) {
    if (!Number.isFinite(b.centerX) || !Number.isFinite(b.centerZ)) continue;
    const w = Number.isFinite(b.width) ? b.width : 0;
    const d = Number.isFinite(b.depth) ? b.depth : 0;
    if (w < 2 || d < 2) continue;
    grid.addCollider(b.centerX, b.centerZ, w / 2, d / 2, b.yaw || 0);
  }
  return grid;
}
