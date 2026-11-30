const test = require('node:test');
const assert = require('node:assert/strict');

test('regional scene viewport observer updates renderer and camera after element resize', async () => {
  const { observeCanvasViewport } = await import('../valley-scene/src/viewport-resize.mjs');
  const listeners = new Map();
  let observerCallback;
  class FakeResizeObserver {
    constructor(callback) { observerCallback = callback; }
    observe(target) { this.target = target; }
    disconnect() { this.disconnected = true; }
  }
  const windowRef = {
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2,
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); },
    visualViewport: {
      width: 1280, height: 720, addEventListener(name, callback) { listeners.set('visual:' + name, callback); },
      removeEventListener(name) { listeners.delete('visual:' + name); }
    }
  };
  const canvas = { clientWidth: 640, clientHeight: 360 };
  const sizes = [], ratios = [];
  const renderer = { setSize(w,h,updateStyle) { sizes.push([w,h,updateStyle]); }, setPixelRatio(v) { ratios.push(v); } };
  const camera = { aspect: 0, updates: 0, updateProjectionMatrix() { this.updates++; } };
  const dispose = observeCanvasViewport({canvas,renderer,camera,windowRef,ResizeObserverClass:FakeResizeObserver,maxPixelRatio:1.75});
  assert.deepEqual(sizes.at(-1), [640,360,false]);
  assert.equal(camera.aspect, 640/360);
  canvas.clientWidth = 390; canvas.clientHeight = 844;
  observerCallback();
  assert.deepEqual(sizes.at(-1), [390,844,false]);
  assert.equal(camera.aspect, 390/844);
  assert.equal(ratios.at(-1), 1.75);
  windowRef.devicePixelRatio = 1;
  listeners.get('resize')();
  assert.equal(ratios.at(-1), 1);
  dispose();
  assert.equal(listeners.has('resize'), false);
});
