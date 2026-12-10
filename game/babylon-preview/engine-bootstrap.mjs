/**
 * Engine bootstrap (Row 33): WebGL2 is the PRIMARY path. The canvas is
 * probed with a throwaway offscreen context BEFORE any engine is
 * created, so a weak device never pays for a failed WebGPU init and the
 * game canvas never gets a context with the wrong options.
 *
 * Order: probe webgl2 → (opt-in only) WebGPU → WebGL2 engine →
 * WebGL1 low tier with a warning → typed NO_WEBGL error the UI turns
 * into the playable 2D map fallback. WebGPU is opt-in because device-
 * loss restore is buggy in Babylon 9.32-era builds and this build
 * (9.37.2) carries the same restore path; WebGL2 restores cleanly.
 * Never assume WebGL2 on weak devices.
 *
 * WebGL2 performance (Babylon forum + docs, applied here):
 * - powerPreference: 'high-performance' for discrete GPU preference
 * - preserveDrawingBuffer: false (cheaper default)
 * - applyStaticMeshPerf() freezes world matrices / bounding sync on static art
 */
import {Engine} from '@babylonjs/core/Engines/engine.js';
import {WebGPUEngine} from '@babylonjs/core/Engines/webgpuEngine.js';

export class NoWebGLError extends Error {
  constructor(message = 'No WebGL context is available on this device') {
    super(message);
    this.name = 'NoWebGLError';
    this.code = 'NO_WEBGL';
  }
}

const WEBGL2_OPTIONS = Object.freeze({
  disableWebGL2Support: false,
  disableWebGL1Support: true,
  preserveDrawingBuffer: false,
  stencil: true,
  powerPreference: 'high-performance',
  adaptToDeviceRatio: true,
});

const WEBGL1_OPTIONS = Object.freeze({
  disableWebGL2Support: true,
  disableWebGL1Support: false,
  preserveDrawingBuffer: false,
  stencil: true,
  powerPreference: 'high-performance',
  adaptToDeviceRatio: true,
});

/**
 * Probe a context version on a throwaway canvas, without touching the
 * game canvas. Returns true when a context of that version is created.
 * `probeImpl` is injectable for tests (defaults to document.createElement).
 */
export function probeWebGL(version, probeImpl) {
  try {
    const create = probeImpl || ((tag) => document.createElement(tag));
    const canvas = create('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const ctx = canvas.getContext(version, {
      stencil: true,
      powerPreference: 'high-performance',
    });
    if (ctx) {
      const lose = ctx.getExtension?.('WEBGL_lose_context');
      try { lose?.loseContext?.(); } catch {}
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Apply Babylon static-mesh performance flags used by community WebGL2
 * scenes (freezeWorldMatrix, doNotSyncBoundingInfo, optional material.freeze).
 * Safe on NullEngine and missing APIs — no-ops when methods are absent.
 */
export function applyStaticMeshPerf(mesh, {freezeMaterial = false} = {}) {
  if (!mesh) return mesh;
  try {
    mesh.computeWorldMatrix?.(true);
    mesh.freezeWorldMatrix?.();
  } catch {}
  try {
    mesh.doNotSyncBoundingInfo = true;
  } catch {}
  try {
    mesh.isPickable = false;
  } catch {}
  if (freezeMaterial) {
    try {
      const materials = mesh.material
        ? [mesh.material]
        : (mesh.material == null && Array.isArray(mesh.subMeshes)
          ? []
          : []);
      if (mesh.material) mesh.material.freeze?.();
      if (Array.isArray(mesh.material)) {
        for (const mat of mesh.material) mat?.freeze?.();
      }
      void materials;
    } catch {}
  }
  return mesh;
}

/**
 * Prefer Intermediate performance priority on WebGL2 for large static
 * towns (Babylon ScenePerformancePriority). BackwardCompatible remains
 * available for debug. No-ops if the enum is missing.
 */
export function applyScenePerformancePriority(scene, mode = 'intermediate') {
  if (!scene) return false;
  try {
    const Priority = scene.getEngine?.()?.constructor?.ScenePerformancePriority
      || globalThis.BABYLON?.ScenePerformancePriority;
    // Prefer importing is not required; set numeric/string values Babylon accepts.
    // 0 = BackwardCompatible, 1 = Intermediate, 2 = Aggressive
    const map = {
      backwardCompatible: 0,
      intermediate: 1,
      aggressive: 2,
    };
    const value = map[mode] ?? 1;
    scene.performancePriority = value;
    return true;
  } catch {
    return false;
  }
}

export async function createProductionEngine(canvas, {
  preferWebGPU = false,
  webgpuOptions = {},
  webglOptions = {},
  WebGPUEngineClass = WebGPUEngine,
  EngineClass = Engine,
  probeImpl = null,
} = {}) {
  if (!canvas) throw new TypeError('a rendering canvas is required');
  if (typeof preferWebGPU !== 'boolean') throw new TypeError('preferWebGPU must be boolean');

  const webgl2Available = probeWebGL('webgl2', probeImpl);
  if (preferWebGPU && webgl2Available) {
    let supported = false;
    try { supported = await WebGPUEngineClass.IsSupportedAsync?.(); } catch { supported = false; }
    if (supported) {
      let candidate = null;
      try {
        candidate = new WebGPUEngineClass(canvas, {
          powerPreference: 'high-performance',
          ...webgpuOptions,
        });
        await candidate.initAsync();
        return Object.freeze({engine: candidate, backend: 'webgpu'});
      } catch {
        try { candidate?.dispose(); } catch {}
        // WebGPU init failed: fall through to the WebGL2 path.
      }
    }
  }
  if (webgl2Available) {
    const engine = new EngineClass(canvas, true, {
      ...WEBGL2_OPTIONS,
      ...webglOptions,
      disableWebGL1Support: true,
      preserveDrawingBuffer: false,
      powerPreference: webglOptions.powerPreference || 'high-performance',
    });
    if (engine.webGLVersion !== 2) {
      try { engine.dispose(); } catch {}
      throw new NoWebGLError('WebGL2 probe passed but the engine did not reach WebGL2');
    }
    return Object.freeze({engine, backend: 'webgl2'});
  }
  // WebGL1 low tier + warning: playable, lowest rung, no shadows.
  if (probeWebGL('webgl', probeImpl)) {
    const engine = new EngineClass(canvas, true, {
      ...WEBGL1_OPTIONS,
      ...webglOptions,
      disableWebGL1Support: false,
      preserveDrawingBuffer: false,
    });
    return Object.freeze({engine, backend: 'webgl1', warning: 'WebGL1 low tier: shadows off, lowest detail'});
  }
  throw new NoWebGLError();
}

export const PRODUCTION_RENDERER_POLICY = Object.freeze({
  preferredBackend: 'webgl2',
  fallbackBackend: 'webgl1',
  optionalWebGPU: true,
  webgl1Allowed: true,
  webgl1Tier: 'lowest-rung-only',
  sceneCreatedAfterBackendSelection: true,
  powerPreference: 'high-performance',
  decision: 'WebGL2 primary (device-loss restore is reliable); WebGPU opt-in via ?renderer=webgpu; WebGL1 lowest rung with a warning; neither -> 2D map fallback',
});
