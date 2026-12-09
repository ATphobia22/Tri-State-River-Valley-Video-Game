'use strict';
/* Engine bootstrap tests — Phase 3 policy (Row 33): WebGL2 is primary.
 * The canvas is probed with a throwaway offscreen context BEFORE any
 * engine is created; WebGPU is opt-in; WebGL1 is a low tier with a
 * warning; neither WebGL version throws a typed NoWebGLError that the
 * UI turns into the playable 2D map fallback. */
const test = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

const moduleUrl = pathToFileURL(path.resolve(__dirname, '../babylon-preview/engine-bootstrap.mjs')).href;

// Probe stub: the "device" supports webgl2 (and webgl) unless told otherwise.
const probeWebGL2 = (version) => version === 'webgl2' || version === 'webgl';
const probeWebGL1Only = (version) => version === 'webgl';
const probeNone = () => false;
const probeImplFor = (fn) => () => ({
  getContext: (version) => (fn(version) ? {getExtension: () => null} : null),
});

test('default production renderer is WebGL2 (WebGPU is opt-in, never probed by default)', async () => {
  const {createProductionEngine} = await import(moduleUrl);
  const events = [];
  class WebGPU {
    static async IsSupportedAsync() { events.push('webgpu-probed'); return true; }
    constructor() { events.push('webgpu-create'); }
    async initAsync() { events.push('webgpu-init'); }
    dispose() { events.push('webgpu-dispose'); }
  }
  class WebGL {
    constructor() { events.push('webgl2-create'); this.webGLVersion = 2; }
    dispose() { events.push('webgl2-dispose'); }
  }
  const result = await createProductionEngine({}, {
    WebGPUEngineClass: WebGPU, EngineClass: WebGL, probeImpl: probeImplFor(probeWebGL2),
  });
  assert.equal(result.backend, 'webgl2');
  assert.ok(result.engine instanceof WebGL);
  assert.deepEqual(events, ['webgl2-create'], 'WebGPU is never even probed by default');
});

test('opt-in WebGPU initializes when supported, WebGL2 otherwise', async () => {
  const {createProductionEngine, PRODUCTION_RENDERER_POLICY} = await import(moduleUrl);
  const events = [];
  class WebGPU {
    static async IsSupportedAsync() { return true; }
    constructor() { events.push('webgpu-create'); }
    async initAsync() { events.push('webgpu-init'); }
    dispose() {}
  }
  class WebGL {
    constructor() { events.push('webgl2-create'); this.webGLVersion = 2; }
    dispose() {}
  }
  const result = await createProductionEngine({}, {
    preferWebGPU: true, WebGPUEngineClass: WebGPU, EngineClass: WebGL, probeImpl: probeImplFor(probeWebGL2),
  });
  assert.equal(result.backend, 'webgpu');
  assert.deepEqual(events, ['webgpu-create', 'webgpu-init']);
  assert.equal(PRODUCTION_RENDERER_POLICY.preferredBackend, 'webgl2');
  assert.equal(PRODUCTION_RENDERER_POLICY.fallbackBackend, 'webgl1');
  assert.equal(PRODUCTION_RENDERER_POLICY.optionalWebGPU, true);
  assert.equal(PRODUCTION_RENDERER_POLICY.webgl1Allowed, true);
  // Unsupported WebGPU falls back to WebGL2.
  class NoWebGPU {
    static async IsSupportedAsync() { return false; }
    constructor() { events.push('webgpu-create-unexpected'); }
  }
  const fallback = await createProductionEngine({}, {
    preferWebGPU: true, WebGPUEngineClass: NoWebGPU, EngineClass: WebGL, probeImpl: probeImplFor(probeWebGL2),
  });
  assert.equal(fallback.backend, 'webgl2');
  assert.ok(!events.includes('webgpu-create-unexpected'), 'unsupported WebGPU is never constructed');
});

test('failed WebGPU initialization disposes the partial engine before WebGL2 fallback', async () => {
  const {createProductionEngine} = await import(moduleUrl);
  const events = [];
  class WebGPU {
    static async IsSupportedAsync() { return true; }
    constructor() { events.push('webgpu-create'); }
    async initAsync() { events.push('webgpu-init'); throw new Error('adapter lost'); }
    dispose() { events.push('webgpu-dispose'); }
  }
  class WebGL {
    constructor() { events.push('webgl-create'); this.webGLVersion = 2; }
    dispose() {}
  }
  const result = await createProductionEngine({}, {
    preferWebGPU: true, WebGPUEngineClass: WebGPU, EngineClass: WebGL, probeImpl: probeImplFor(probeWebGL2),
  });
  assert.equal(result.backend, 'webgl2');
  assert.deepEqual(events, ['webgpu-create', 'webgpu-init', 'webgpu-dispose', 'webgl-create']);
});

test('WebGL1-only device gets the low tier with a warning, not a silent rejection', async () => {
  const {createProductionEngine} = await import(moduleUrl);
  class WebGPU {
    static async IsSupportedAsync() { return false; }
  }
  class WebGL {
    constructor(canvas, antialias, options) {
      this.webGLVersion = 1;
      this.options = options;
    }
    dispose() {}
  }
  const result = await createProductionEngine({}, {
    WebGPUEngineClass: WebGPU, EngineClass: WebGL, probeImpl: probeImplFor(probeWebGL1Only),
  });
  assert.equal(result.backend, 'webgl1');
  assert.match(result.warning, /WebGL1 low tier/);
  assert.equal(result.engine.options.disableWebGL1Support, false);
});

test('no WebGL at all throws the typed NoWebGLError for the 2D map fallback', async () => {
  const {createProductionEngine, NoWebGLError} = await import(moduleUrl);
  class WebGPU {
    static async IsSupportedAsync() { return false; }
  }
  class WebGL {
    constructor() { this.webGLVersion = 1; }
    dispose() {}
  }
  await assert.rejects(
    () => createProductionEngine({}, {WebGPUEngineClass: WebGPU, EngineClass: WebGL, probeImpl: probeImplFor(probeNone)}),
    (error) => error instanceof NoWebGLError && error.code === 'NO_WEBGL',
  );
});

test('production entrypoint probes and awaits backend selection before constructing a Scene', () => {
  const fs = require('node:fs');
  const root = path.resolve(__dirname, '..');
  const app = fs.readFileSync(path.join(root, 'babylon-preview/main.js'), 'utf8');
  const bootstrap = fs.readFileSync(path.join(root, 'babylon-preview/engine-bootstrap.mjs'), 'utf8');
  assert.ok(app.indexOf('await createProductionEngine(canvas') >= 0);
  assert.ok(app.indexOf('await createProductionEngine(canvas') < app.indexOf('new Scene(engine)'));
  assert.match(bootstrap, /probeWebGL\('webgl2'/);
  assert.match(bootstrap, /WebGPUEngineClass\.IsSupportedAsync\?\.\(\)/);
  assert.match(bootstrap, /candidate\.initAsync\(\)/);
  assert.match(bootstrap, /candidate\?\.dispose\(\)/);
  assert.match(bootstrap, /disableWebGL1Support:\s*true/);
  assert.match(bootstrap, /preferWebGPU = false/);
  assert.match(app, /preferWebGPU:rendererPreference==='webgpu'/);
  assert.match(app, /NoWebGLError/);
  assert.doesNotMatch(app, /getContext\('webgl2'\)/);
});
