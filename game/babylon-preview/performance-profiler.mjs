/**
 * Opt-in, local-only Babylon.js runtime profiling.
 *
 * Samples Babylon's own instrumentation after completed frames. The GPU timer is
 * optional: browsers/drivers without a supported timer query report null rather
 * than substituting CPU time. Samples stay in a bounded in-memory ring buffer.
 */
const DEFAULT_SAMPLE_CAPACITY = 240;
const MAX_SAMPLE_CAPACITY = 4096;
const MAX_SAMPLE_INTERVAL_MS = 60_000;

function readCounter(counter, { allowZero = false, scale = 1 } = {}) {
  const value = counter?.current;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (allowZero ? value < 0 : value <= 0) return null;
  const scaled = value * scale;
  return Number.isFinite(scaled) ? scaled : null;
}

function summarize(values) {
  if (values.length === 0) {
    return Object.freeze({ sampleCount: 0, mean: null, min: null, max: null, p50: null, p95: null });
  }
  const ordered = values.slice().sort((a, b) => a - b);
  const percentile = (fraction) => ordered[Math.max(0, Math.ceil(fraction * ordered.length) - 1)];
  const sum = values.reduce((total, value) => total + value, 0);
  return Object.freeze({
    sampleCount: values.length,
    mean: sum / values.length,
    min: ordered[0],
    max: ordered[ordered.length - 1],
    p50: percentile(0.5),
    p95: percentile(0.95)
  });
}

function finiteCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function createBabylonPerformanceProfiler({
  engine,
  scene,
  EngineInstrumentationClass,
  SceneInstrumentationClass,
  now = () => globalThis.performance?.now?.() ?? Date.now(),
  sampleIntervalMs = 250,
  sampleCapacity = DEFAULT_SAMPLE_CAPACITY
} = {}) {
  if (!engine || !scene) throw new TypeError('Babylon engine and scene are required');
  if (typeof EngineInstrumentationClass !== 'function' || typeof SceneInstrumentationClass !== 'function') {
    throw new TypeError('Babylon instrumentation constructors are required');
  }
  if (typeof now !== 'function') throw new TypeError('monotonic clock callback is required');
  if (!Number.isFinite(sampleIntervalMs) || sampleIntervalMs < 0 || sampleIntervalMs > MAX_SAMPLE_INTERVAL_MS) {
    throw new RangeError('sample interval must be between 0 and 60000 milliseconds');
  }
  if (!Number.isSafeInteger(sampleCapacity) || sampleCapacity < 1 || sampleCapacity > MAX_SAMPLE_CAPACITY) {
    throw new RangeError('sample capacity must be an integer from 1 through 4096');
  }
  if (!scene.onAfterRenderObservable ||
      typeof scene.onAfterRenderObservable.add !== 'function' ||
      typeof scene.onAfterRenderObservable.remove !== 'function') {
    throw new TypeError('scene after-render observable is required');
  }

  const engineInstrumentation = new EngineInstrumentationClass(engine);
  let sceneInstrumentation = null;
  let observer = null;
  let disposed = false;
  let droppedSamples = 0;
  let lastSampleAt = Number.NEGATIVE_INFINITY;
  const samples = [];

  function disableCapture(instrumentation) {
    if (!instrumentation) return;
    for (const property of [
      'captureGPUFrameTime',
      'captureShaderCompilationTime',
      'captureFrameTime',
      'captureRenderTime',
      'captureActiveMeshesEvaluationTime',
      'capturePhysicsTime'
    ]) {
      try {
        if (property in instrumentation) instrumentation[property] = false;
      } catch {
        // Disposal remains mandatory even when a driver has already lost its context.
      }
    }
  }

  function disposeInstrumentation() {
    disableCapture(sceneInstrumentation);
    disableCapture(engineInstrumentation);
    try { sceneInstrumentation?.dispose(); } catch { /* best-effort teardown */ }
    try { engineInstrumentation.dispose(); } catch { /* best-effort teardown */ }
  }

  try {
    sceneInstrumentation = new SceneInstrumentationClass(scene);
    engineInstrumentation.captureGPUFrameTime = true;
    engineInstrumentation.captureShaderCompilationTime = true;
    sceneInstrumentation.captureFrameTime = true;
    sceneInstrumentation.captureRenderTime = true;
    sceneInstrumentation.captureActiveMeshesEvaluationTime = true;
    sceneInstrumentation.capturePhysicsTime = true;
  } catch (error) {
    disposeInstrumentation();
    throw error;
  }

  function recordFrame() {
    if (disposed) return;
    const capturedAtMs = now();
    if (!Number.isFinite(capturedAtMs)) return;
    if (capturedAtMs - lastSampleAt < sampleIntervalMs) return;
    lastSampleAt = capturedAtMs;

    const sample = Object.freeze({
      capturedAtMs,
      frameTimeMs: readCounter(sceneInstrumentation.frameTimeCounter),
      renderTimeMs: readCounter(sceneInstrumentation.renderTimeCounter),
      activeMeshesEvaluationMs: readCounter(sceneInstrumentation.activeMeshesEvaluationTimeCounter, { allowZero: true }),
      physicsMs: readCounter(sceneInstrumentation.physicsTimeCounter, { allowZero: true }),
      drawCalls: readCounter(sceneInstrumentation.drawCallsCounter, { allowZero: true }),
      // Babylon reports this counter in nanoseconds. It may be zero when the
      // browser has no usable disjoint timer query extension.
      gpuFrameTimeMs: readCounter(engineInstrumentation.gpuFrameTimeCounter, { scale: 1e-6 }),
      shaderCompilationMs: readCounter(engineInstrumentation.shaderCompilationTimeCounter, { allowZero: true })
    });

    if (samples.length === sampleCapacity) {
      samples.shift();
      droppedSamples += 1;
    }
    samples.push(sample);
  }

  observer = scene.onAfterRenderObservable.add(recordFrame);

  function snapshot() {
    const latest = samples.length > 0 ? samples[samples.length - 1] : null;
    const fields = [
      'frameTimeMs',
      'renderTimeMs',
      'activeMeshesEvaluationMs',
      'physicsMs',
      'drawCalls',
      'gpuFrameTimeMs',
      'shaderCompilationMs'
    ];
    const metrics = Object.create(null);
    for (const field of fields) {
      metrics[field] = summarize(samples
        .map((sample) => sample[field])
        .filter((value) => value !== null));
    }

    const frameMedian = metrics.frameTimeMs.p50;
    const activeMeshes = typeof scene.getActiveMeshes === 'function'
      ? finiteCount(scene.getActiveMeshes()?.length)
      : 0;

    return Object.freeze({
      state: disposed ? 'disposed' : 'recording',
      sampleCount: samples.length,
      droppedSamples,
      sampleCapacity,
      sampleIntervalMs,
      scene: Object.freeze({
        meshCount: finiteCount(scene.meshes?.length),
        activeMeshes,
        materialCount: finiteCount(scene.materials?.length),
        textureCount: finiteCount(scene.textures?.length),
        lightCount: finiteCount(scene.lights?.length)
      }),
      latest,
      metrics: Object.freeze(metrics),
      estimatedFps: frameMedian !== null && frameMedian > 0 ? 1000 / frameMedian : null
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { scene.onAfterRenderObservable.remove(observer); } catch { /* scene may already be disposed */ }
    observer = null;
    disposeInstrumentation();
    samples.length = 0;
  }

  return Object.freeze({
    snapshot,
    dispose,
    get engineInstrumentation() { return engineInstrumentation; },
    get sceneInstrumentation() { return sceneInstrumentation; }
  });
}
