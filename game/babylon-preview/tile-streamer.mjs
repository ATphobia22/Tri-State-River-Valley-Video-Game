/**
 * Tile streamer (Row 36): builds per-tile shell buffers in the Web
 * Worker when one can be created, on the main thread otherwise
 * (file://, CSP, or a browser without module workers). Bounded work:
 * one tile per build call; the caller applies at most ~2-4 mesh
 * uploads per frame. Tracks build/dispose cycles so a leak shows up
 * as a count that never returns to baseline (see the perf test).
 *
 * Pure-ish: the only Babylon-adjacent part is the buffer shape, which
 * is defined by tile-buffers.mjs. The Worker constructor is injectable
 * for tests.
 */
import {buildShellBuffers} from './tile-buffers.mjs';

export function createTileStreamer({
  WorkerClass = globalThis.Worker,
  workerUrl = null,
  // Preferred: a factory that constructs the worker directly, e.g.
  // () => new Worker(new URL('./tile-builder.worker.mjs', import.meta.url),
  //                  {type: 'module'}). Vite only emits the worker chunk
  // for that direct new-Worker(new-URL(...)) pattern; passing a bare
  // URL through workerUrl leaves the file un-emitted (404 at runtime).
  createWorker = null,
  timeoutMs = 5000,
} = {}) {
  let worker = null;
  let workerFailed = false;
  let jobSeq = 0;
  let builds = 0;
  let workerBuilds = 0;
  let mainThreadBuilds = 0;
  let disposals = 0;
  const pending = new Map();

  function ensureWorker() {
    if (worker || workerFailed) return worker;
    if (typeof createWorker === 'function') {
      try {
        worker = createWorker();
      } catch {
        workerFailed = true;
        worker = null;
      }
    } else if (typeof WorkerClass === 'function' && workerUrl) {
      try {
        worker = new WorkerClass(workerUrl, {type: 'module'});
      } catch {
        workerFailed = true;
        worker = null;
      }
    }
    if (worker) {
      worker.addEventListener('message', (event) => {
        const {jobId} = event.data || {};
        const entry = pending.get(jobId);
        if (!entry) return;
        pending.delete(jobId);
        clearTimeout(entry.timer);
        if (event.data?.ok) {
          workerBuilds++;
          builds++;
          entry.resolve(Object.freeze({
            tileId: event.data.tileId, count: event.data.count,
            wallMatrices: event.data.wallMatrices, wallColors: event.data.wallColors,
            roofMatrices: event.data.roofMatrices, roofColors: event.data.roofColors,
            source: 'worker',
          }));
        } else {
          // A bad worker result falls back to the main thread (same as
          // a timeout) instead of failing the tile.
          buildMainThread(entry.tileId, entry.buildings, {hidden: entry.hidden}).then(entry.resolve, entry.reject);
        }
      });
      worker.addEventListener('error', () => {
        workerFailed = true;
        // A worker that cannot load (404, CSP) must not kill shell
        // building: pending jobs fall back to the main thread.
        for (const [, entry] of pending) {
          clearTimeout(entry.timer);
          buildMainThread(entry.tileId, entry.buildings, {hidden: entry.hidden}).then(entry.resolve, entry.reject);
        }
        pending.clear();
        try { worker?.terminate?.(); } catch {}
        worker = null;
      });
    }
    return worker;
  }

  function buildMainThread(tileId, buildings, {hidden} = {}) {
    mainThreadBuilds++;
    builds++;
    const buffers = buildShellBuffers(buildings, {hidden});
    return Promise.resolve(Object.freeze({...buffers, tileId, source: 'main-thread'}));
  }

  function buildTile(tileId, buildings, {hidden} = {}) {
    if (typeof tileId !== 'string' || !tileId || !Array.isArray(buildings)) {
      return Promise.reject(new TypeError('tileId and buildings array are required'));
    }
    const hiddenList = hidden instanceof Set ? [...hidden] : undefined;
    const w = ensureWorker();
    if (!w) return buildMainThread(tileId, buildings, {hidden});
    const jobId = ++jobSeq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(jobId);
        // One slow tile must not stall streaming: fall back to the main thread.
        buildMainThread(tileId, buildings, {hidden}).then(resolve, reject);
      }, timeoutMs);
      // Stored so a worker 'error' can fall the job back to the main thread.
      pending.set(jobId, {resolve, reject, timer, tileId, buildings, hidden});
      try {
        w.postMessage({jobId, tileId, buildings, hidden: hiddenList});
      } catch (error) {
        pending.delete(jobId);
        clearTimeout(timer);
        buildMainThread(tileId, buildings, {hidden}).then(resolve, reject);
      }
    });
  }

  function noteDisposed() { disposals++; }
  function dispose() {
    for (const [, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error('tile streamer disposed'));
    }
    pending.clear();
    try { worker?.terminate?.(); } catch {}
    worker = null;
  }
  function snapshot() {
    return Object.freeze({
      builds, workerBuilds, mainThreadBuilds, disposals,
      pending: pending.size, workerAvailable: !!worker && !workerFailed,
    });
  }
  return Object.freeze({buildTile, noteDisposed, dispose, snapshot});
}
