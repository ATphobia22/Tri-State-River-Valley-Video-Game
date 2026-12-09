const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
test('Babylon opt-in entrypoint selects WebGPU or WebGL2 before constructing the scene', () => {
  const html = read('babylon-preview.html');
  const app = read('babylon-preview/main.js');
  const bootstrap = read('babylon-preview/engine-bootstrap.mjs');
  assert.match(html, /id="babylon-world"/);
  assert.match(html, /type="module"/);
  assert.match(app, /await createProductionEngine\(canvas/);
  assert.match(app, /from '@babylonjs\/core\/scene\.js'/);
  assert.doesNotMatch(app, /getContext\('webgl2'/);
  assert.ok(app.indexOf('await createProductionEngine(canvas') < app.indexOf('new Scene(engine)'));
  assert.match(bootstrap, /WebGPUEngineClass\.IsSupportedAsync\?\.\(\)/);
  assert.match(bootstrap, /disableWebGL1Support:\s*true/);
  assert.match(bootstrap, /NoWebGLError/);
  assert.match(bootstrap, /probeWebGL\('webgl2'/);
  assert.match(app, /preferWebGPU:rendererPreference==='webgpu'/);
});
test('quality presets have explicit bounded graphics costs', () => {
  const presets = require('../babylon-preview/quality.cjs');
  for (const key of ['low', 'medium', 'high', 'ultra', 'cinematic']) {
    const p = presets.resolve(key);
    assert.ok(p.scale >= .5 && p.scale <= 1.5);
    assert.ok(p.shadowMap >= 512 && p.shadowMap <= 4096);
    assert.ok(p.maxTiles >= 30 && p.maxTiles <= 250);
    assert.ok(p.terrainResolution >= 65 && p.terrainResolution <= 257);
  }
  assert.equal(presets.resolve('unrecognized').name, 'medium');
});
test('unregistered tiles never advertise surveyed terrain', () => {
  const geo = require('../babylon-preview/georegistration.cjs');
  assert.equal(geo.admit({status:'preview',epsg:4978,sha256:'a'.repeat(64)}).admitted,false);
  const accepted = geo.admit({status:'verified',epsg:4978,sha256:'a'.repeat(64),
    controlPoints:3, horizontalRMSE:1.5,verticalRMSE:1.8,approved:true});
  assert.equal(accepted.admitted,true);
  assert.equal(geo.admit({...accepted.manifest,approved:false}).admitted,false);
});
test('Babylon is the only game runtime and retired Three.js source cannot re-enter the release', () => {
  const builder=read('tools/build_pages.py');
  assert.match(builder,/dist-babylon/);
  assert.ok(builder.includes('Three.js runtime reference found'));
  assert.equal(fs.existsSync(path.join(root,'src')),false);
  assert.equal(fs.existsSync(path.join(root,'vendor','three.js')),false);
  assert.equal(fs.existsSync(path.join(root,'vendor','gltf-loader.js')),false);
  assert.equal(fs.existsSync(path.join(root,'index.html')),false);
});

test('scientific registration stays separate from licensed game-art tileset admission',()=>{
  const admission=read('babylon-preview/game-art-admission.mjs');
  const adapter=read('babylon-preview/official-geostream.mjs');
  assert.match(admission,/assessTilesetGameArt/);
  assert.match(adapter,/assessTilesetGameArt/);
  assert.doesNotMatch(adapter,/assertReview|humanApprovalId|surveyApproved/);
  assert.match(read('babylon-preview/georegistration.cjs'),/approved/);
});
