/**
 * 3D Tiles streaming LOD for the Babylon game (NASA AMMOS 3DTilesRendererJS).
 *
 * References (techniques applied; not copied code):
 * - Babylon docs: Loading 3D Tiles via 3d-tiles-renderer
 * - NASA-AMMOS 3DTilesRendererJS: errorTarget, LRUCache maxSize / maxBytesSize
 * - loaders.gl / Cesium: maximumScreenSpaceError, progressive coverage,
 *   skip intermediate LOD, request concurrency
 * - Forum: throttle tiles.update, avoid addAllToScene thrash, isolate LRU
 *
 * Game policy: fail-open optional packs; quality ladder drives SSE + cache.
 * No survey authority — fictional game-art packs only.
 */

/** Default SSE / cache when quality does not specify a detail radius. */
export const TILES_STREAMING_DEFAULTS = Object.freeze({
  /** Higher errorTarget → coarser tiles (better perf). AMMOS uses errorTarget. */
  errorTarget: 12,
  maxTiles: 70,
  maxBytesSize: 48 * 1024 * 1024,
  minTiles: 8,
  /** Soft concurrency hint for loaders that expose it. */
  maxConcurrentRequests: 6,
});

/**
 * Map quality lodDetailM (meters of building detail radius) to tileset SSE + cache.
 * High detail (large lodDetailM) → lower errorTarget (finer tiles) + larger cache.
 * Cheap mobile rungs → higher errorTarget + smaller cache.
 */
export function resolveTilesStreamingPolicy(lodDetailM = 800, overrides = {}) {
  const d = Number.isFinite(lodDetailM) ? Math.max(200, Math.min(3000, lodDetailM)) : 800;
  // Map 200..3000 → errorTarget 24..6 (lower is finer)
  const t = (d - 200) / (3000 - 200);
  const errorTarget = Math.round(24 - t * 18);
  // Map detail to tile count 24..160
  const maxTiles = Math.round(24 + t * 136);
  const maxBytesSize = Math.round((16 + t * 96) * 1024 * 1024);
  const maxConcurrentRequests = Math.max(2, Math.min(12, Math.round(3 + t * 9)));
  const policy = {
    lodDetailM: d,
    errorTarget: clampInt(overrides.errorTarget ?? errorTarget, 4, 32),
    maxTiles: clampInt(overrides.maxTiles ?? maxTiles, 8, 250),
    minTiles: clampInt(overrides.minTiles ?? Math.max(4, Math.round(maxTiles * 0.12)), 2, 40),
    maxBytesSize: clampInt(overrides.maxBytesSize ?? maxBytesSize, 8 * 1024 * 1024, 256 * 1024 * 1024),
    maxConcurrentRequests: clampInt(
      overrides.maxConcurrentRequests ?? maxConcurrentRequests, 1, 16,
    ),
    surveyAuthority: false,
    failOpen: true,
  };
  return Object.freeze(policy);
}

function clampInt(n, lo, hi) {
  const v = Number.isFinite(n) ? Math.round(n) : lo;
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Apply streaming LOD policy to a 3DTilesRendererJS instance + LRU cache.
 * Fail-open: missing APIs are skipped; never throws for optional fields.
 */
export function applyTilesStreamingPolicy(renderer, policy, {CacheClass} = {}) {
  if (!renderer || !policy) {
    return Object.freeze({applied: false, reason: 'missing-renderer-or-policy'});
  }
  const applied = [];
  try {
    if (Number.isFinite(policy.errorTarget) && 'errorTarget' in renderer) {
      renderer.errorTarget = policy.errorTarget;
      applied.push('errorTarget');
    }
  } catch { /* fail-open */ }
  try {
    if (Number.isFinite(policy.errorTarget) && 'errorThreshold' in renderer) {
      renderer.errorThreshold = policy.errorTarget * 0.5;
      applied.push('errorThreshold');
    }
  } catch { /* fail-open */ }

  let cache = renderer.lruCache || null;
  try {
    if (!cache && typeof CacheClass === 'function') {
      cache = new CacheClass();
      renderer.lruCache = cache;
      applied.push('lruCache-created');
    }
  } catch { /* fail-open */ }

  if (cache) {
    try {
      if (Number.isSafeInteger(policy.maxTiles)) {
        cache.maxSize = policy.maxTiles;
        applied.push('maxSize');
      }
    } catch { /* fail-open */ }
    try {
      if (Number.isSafeInteger(policy.minTiles)) {
        cache.minSize = policy.minTiles;
        applied.push('minSize');
      }
    } catch { /* fail-open */ }
    try {
      if (Number.isSafeInteger(policy.maxBytesSize) && 'maxBytesSize' in cache) {
        cache.maxBytesSize = policy.maxBytesSize;
        applied.push('maxBytesSize');
      }
    } catch { /* fail-open */ }
  }

  try {
    if (Number.isSafeInteger(policy.maxConcurrentRequests) && 'downloadQueue' in renderer) {
      const q = renderer.downloadQueue;
      if (q && typeof q === 'object' && 'maxJobs' in q) {
        q.maxJobs = policy.maxConcurrentRequests;
        applied.push('downloadQueue.maxJobs');
      }
    }
  } catch { /* fail-open */ }

  try {
    if (Number.isSafeInteger(policy.maxConcurrentRequests) && 'parseQueue' in renderer) {
      const q = renderer.parseQueue;
      if (q && typeof q === 'object' && 'maxJobs' in q) {
        q.maxJobs = Math.max(1, Math.min(4, policy.maxConcurrentRequests));
        applied.push('parseQueue.maxJobs');
      }
    }
  } catch { /* fail-open */ }

  return Object.freeze({
    applied: applied.length > 0,
    fields: Object.freeze(applied),
    policy,
  });
}

/**
 * Snapshot for QA / HUD: safe to call every N frames.
 */
export function snapshotTilesStreaming(renderer) {
  if (!renderer) return Object.freeze({state: 'absent'});
  const cache = renderer.lruCache;
  return Object.freeze({
    state: 'active',
    errorTarget: renderer.errorTarget ?? null,
    cachedTiles: cache?.itemSet?.size ?? cache?.cachedTiles ?? null,
    maxSize: cache?.maxSize ?? null,
    maxBytesSize: cache?.maxBytesSize ?? null,
    cachedBytes: cache?.cachedBytes ?? null,
  });
}

export const TILES_STREAMING_POLICY_META = Object.freeze({
  engine: '3d-tiles-renderer (NASA AMMOS) + Babylon.js',
  references: Object.freeze([
    'https://doc.babylonjs.com/features/featuresDeepDive/geospatial/loading3dTiles/',
    'https://github.com/NASA-AMMOS/3DTilesRendererJS',
    'loaders.gl screen-space error and LOD',
  ]),
  surveyAuthority: false,
});
