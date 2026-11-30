const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
test('Babylon migration preview defaults to WebGL2 and selects WebGPU only by explicit opt-in before Scene construction', () => {
  const html = read('babylon-preview.html');
  const app = read('babylon-preview/main.js');
  const bootstrap = read('babylon-preview/engine-bootstrap.mjs');
  assert.match(html, /id="babylon-world"/);
  assert.match(html, /type="module"/);
  assert.match(app, /await createProductionEngine\(canvas/);
  assert.match(app, /from '@babylonjs\/core\/scene\.js'/);
  assert.doesNotMatch(app, /getContext\('webgl2'/);
  assert.ok(app.indexOf('await createProductionEngine(canvas') < app.indexOf('new Scene(engine)'));
  assert.match(bootstrap, /WebGPUEngineClass\.IsSupportedAsync/);
  assert.match(bootstrap, /disableWebGL1Support:\s*true/);
  assert.match(bootstrap, /engine\.webGLVersion!==2/);
  assert.match(app,/preferWebGPU:rendererPreference==='webgpu'/);
  assert.match(bootstrap,/preferWebGPU=false/);
  assert.match(bootstrap,/preferredBackend:'webgl2'/);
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
test('hosted and offline legacy output remains isolated during migration', () => {
  assert.doesNotMatch(read('index.html'),/babylon-preview\/main\.js/);
  assert.match(read('build_common.py'),/compile_source/);
});

test('scientific registration stays separate from licensed game-art tileset admission',()=>{
  const admission=read('babylon-preview/game-art-admission.mjs');
  const adapter=read('babylon-preview/official-geostream.mjs');
  assert.match(admission,/assessTilesetGameArt/);
  assert.match(adapter,/assessTilesetGameArt/);
  assert.doesNotMatch(adapter,/assertReview|humanApprovalId|surveyApproved/);
  assert.match(read('babylon-preview/georegistration.cjs'),/approved/);
});

test('Three.js production build, full gameplay tests and Pages root remain active until Babylon parity',()=>{
  const pkg=JSON.parse(read('package.json'));
  assert.match(pkg.scripts.build,/build_hosted\.py/);
  assert.match(pkg.scripts.build,/build_offline\.py/);
  assert.match(pkg.scripts.test,/tests\/test-\*\.cjs/);
  const pages=read('tools/build_pages.py');
  assert.match(pages,/game_root \/ "game\.html"/);
  assert.match(pages,/vendor/);
  assert.match(pages,/src/);
  const deploy=fs.readFileSync(path.resolve(root,'../.github/workflows/deploy-pages.yml'),'utf8');
  assert.match(deploy,/copytree\(src,Path\('_site\/babylon'\)/);
  assert.match(deploy,/BABYLON_SITE_DIR=_site\/babylon/);
});
