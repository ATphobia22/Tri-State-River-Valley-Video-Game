/**
 * AssetContainer loading with per-asset failure isolation (Rows 12 + 35).
 *
 * LoadAssetContainerAsync loads a GLB *without* adding it to the scene,
 * so shop/minigame/external-town containers can be preloaded in the
 * background, added with addAllToScene() only on entry, and disposed
 * on exit — the clean load/unload cycle. Every load gets its own
 * try/catch + timeout + 1 retry, then a fallback (procedural box
 * archetype for a failed GLB; the link stays visible but marked
 * "unavailable offline — tap to retry" for a failed minigame bundle).
 * Never one Promise.all rejection killing the scene: callers get a
 * per-asset status map.
 *
 * The hero keeps its SHA-verified ImportMeshAsync path
 * (verified-hero.mjs) and is NOT routed through here.
 */
import {LoadAssetContainerAsync} from '@babylonjs/core/Loading/sceneLoader.js';

export function createAssetStatus() {
  const map = new Map();
  function set(id, state) {
    map.set(id, Object.freeze({id, ...state}));
    return map.get(id);
  }
  function get(id) { return map.get(id) || null; }
  function all() { return [...map.values()]; }
  function summary() {
    const values = [...map.values()];
    return Object.freeze({
      total: values.length,
      loaded: values.filter((v) => v.state === 'loaded').length,
      failed: values.filter((v) => v.state === 'failed').length,
      loading: values.filter((v) => v.state === 'loading').length,
    });
  }
  return Object.freeze({set, get, all, summary});
}

/**
 * Load one GLB into an AssetContainer. `loadContainer` is injectable
 * (LoadAssetContainerAsync by default) so tests can stub it. The
 * module-level API takes the full URL as the source, so a blob URL (no
 * extension) still loads with the .glb plugin hint. (The deprecated
 * SceneLoader static took rootUrl + filename + scene; passing a leading
 * null shifted every argument and handed the scene slot a string, which
 * is why every external GLB failed to load.)
 */
export async function loadAssetContainer({
  scene, url, id, status = null, timeoutMs = 20000, retries = 1,
  loadContainer = (u, s) => {
    // Extension from the filename segment only: a blob URL's origin
    // (e.g. 127.0.0.1) contains dots but has no file extension.
    const file = u.split('/').pop().split(/[?#]/)[0];
    const ext = file.includes('.') ? '.' + file.split('.').pop() : '.glb';
    return LoadAssetContainerAsync(u, s, {pluginExtension: ext});
  },
  onProgress = null,
} = {}) {
  if (!scene || typeof url !== 'string' || !url || typeof id !== 'string' || !id) {
    throw new TypeError('scene, url and id are required');
  }
  const report = status || createAssetStatus();
  report.set(id, {state: 'loading', url, attempts: 0});
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    report.set(id, {state: 'loading', url, attempts: attempt + 1});
    try {
      const container = await Promise.race([
        loadContainer(url, scene, onProgress),
        new Promise((_, reject) => setTimeout(() => reject(new Error('asset load timeout after ' + timeoutMs + ' ms: ' + id)), timeoutMs)),
      ]);
      if (!container || typeof container.addAllToScene !== 'function') {
        throw new Error('asset container has no addAllToScene: ' + id);
      }
      report.set(id, {state: 'loaded', url, attempts: attempt + 1});
      return Object.freeze({
        id, url, container,
        addToScene() { container.addAllToScene(); return container; },
        dispose() { try { container.dispose(); } catch {} report.set(id, {state: 'disposed', url, attempts: attempt + 1}); },
      });
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
    }
  }
  report.set(id, {state: 'failed', url, attempts: retries + 1, error: String(lastError?.message || lastError)});
  return null;
}

/**
 * Load many containers with Promise.allSettled — one failure never
 * kills the rest. Returns {loaded: Map(id -> handle), failed: [...]}.
 */
export async function loadAssetContainers(entries, options = {}) {
  const report = options.status || createAssetStatus();
  const results = await Promise.allSettled(
    (entries || []).map((entry) => loadAssetContainer({...options, ...entry, status: report})),
  );
  const loaded = new Map();
  const failed = [];
  results.forEach((result, i) => {
    const id = entries[i]?.id || ('asset-' + i);
    if (result.status === 'fulfilled' && result.value) loaded.set(id, result.value);
    else failed.push({id, error: result.status === 'rejected' ? String(result.reason?.message || result.reason) : 'load returned null'});
  });
  return Object.freeze({loaded, failed, status: report});
}
