/**
 * Web-Worker tile builder (Row 36). Runs the pure shell-buffer math
 * (tile-buffers.mjs) off the main thread: the main thread posts one
 * tile's building records and gets transferable Float32Arrays back.
 * The worker never touches Babylon, the DOM, or the network.
 */
import {buildShellBuffers} from './tile-buffers.mjs';

self.addEventListener('message', (event) => {
  const {tileId, buildings, jobId, hidden} = event.data || {};
  if (typeof tileId !== 'string' || !Array.isArray(buildings)) {
    self.postMessage({jobId, tileId, ok: false, error: 'tileId and buildings array are required'});
    return;
  }
  try {
    const buffers = buildShellBuffers(buildings, {hidden: Array.isArray(hidden) ? new Set(hidden) : undefined});
    self.postMessage({
      jobId, tileId, ok: true, count: buffers.count,
      wallMatrices: buffers.wallMatrices, wallColors: buffers.wallColors,
      roofMatrices: buffers.roofMatrices, roofColors: buffers.roofColors,
    }, [
      buffers.wallMatrices.buffer, buffers.wallColors.buffer,
      buffers.roofMatrices.buffer, buffers.roofColors.buffer,
    ]);
  } catch (error) {
    self.postMessage({jobId, tileId, ok: false, error: String(error?.message || error)});
  }
});
