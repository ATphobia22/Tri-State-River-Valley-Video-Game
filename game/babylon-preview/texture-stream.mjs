/**
 * Texture residency + streaming budget (Rows 15 + 38). Pure module.
 *
 * Residency is estimated as w x h x 4 bytes x 1.33 (mipmaps). The tracker
 * refuses tiles over budget (caller keeps the low-res placeholder) and
 * evicts far tiles first (LRU). The NAIP aerial tiles are 1024x832
 * (~4.5 MB each resident); the whole-town low-res placeholder is one
 * 512x416 image (~1.1 MB). Numbers are estimates, not GPU queries —
 * the browser does not expose real VRAM usage.
 */
export const MIP_FACTOR = 1.33;
export const BYTES_PER_PIXEL = 4;

export function textureBytes(width, height) {
  const w = Math.max(0, Math.floor(width));
  const h = Math.max(0, Math.floor(height));
  return Math.round(w * h * BYTES_PER_PIXEL * MIP_FACTOR);
}

export function createTextureBudget({maxBytes = 80 * 1024 * 1024} = {}) {
  if (!Number.isFinite(maxBytes) || maxBytes < 1024) throw new RangeError('invalid texture budget');
  const resident = new Map(); // key -> {bytes, lastUsed}
  let used = 0;
  let refused = 0;
  let evicted = 0;
  function register(key, width, height, {now = Date.now()} = {}) {
    if (typeof key !== 'string' || !key) throw new TypeError('texture key required');
    const bytes = textureBytes(width, height);
    const existing = resident.get(key);
    if (existing) {
      existing.lastUsed = now;
      return Object.freeze({ok: true, bytes: existing.bytes, reused: true, used});
    }
    if (used + bytes > maxBytes) {
      refused++;
      return Object.freeze({ok: false, bytes, refused: true, used});
    }
    resident.set(key, {bytes, lastUsed: now});
    used += bytes;
    return Object.freeze({ok: true, bytes, reused: false, used});
  }
  function touch(key, {now = Date.now()} = {}) {
    const entry = resident.get(key);
    if (entry) entry.lastUsed = now;
    return !!entry;
  }
  /** Evict least-recently-used entries until `bytesNeeded` fits. */
  function evictFor(bytesNeeded) {
    const freed = [];
    const ordered = [...resident.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    let need = bytesNeeded - (maxBytes - used);
    for (const [key, entry] of ordered) {
      if (need <= 0) break;
      resident.delete(key);
      used -= entry.bytes;
      need -= entry.bytes;
      evicted++;
      freed.push(key);
    }
    return Object.freeze({freed, used, enough: used + bytesNeeded <= maxBytes});
  }
  function release(key) {
    const entry = resident.get(key);
    if (!entry) return false;
    resident.delete(key);
    used -= entry.bytes;
    return true;
  }
  function snapshot() {
    return Object.freeze({
      used, maxBytes, refused, evicted,
      entries: resident.size,
      usedMB: Math.round((used / (1024 * 1024)) * 10) / 10,
    });
  }
  return Object.freeze({register, touch, evictFor, release, snapshot});
}

/**
 * Distance-ring load order for terrain tiles (Row 15): current tile
 * first, then neighbours, then far — with a per-frame budget. Pure:
 * given tile centres and the hero position, returns the ring order.
 */
export function ringOrder(tiles, heroX, heroZ) {
  return [...tiles]
    .map((t) => ({...t, dist: Math.hypot(t.cx - heroX, t.cz - heroZ)}))
    .sort((a, b) => a.dist - b.dist)
    .map((t) => t.id);
}

/** Split a queue into per-frame batches of at most `budget` items. */
export function batched(queue, budget) {
  const per = Math.max(1, Math.floor(budget) || 1);
  const out = [];
  for (let i = 0; i < queue.length; i += per) out.push(queue.slice(i, i + per));
  return out;
}
