'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

const moduleUrl=pathToFileURL(path.resolve(__dirname,'../babylon-preview/engine-bootstrap.mjs')).href;

test('explicit WebGPU opt-in initializes before Scene construction',async()=>{
 const {createProductionEngine}=await import(moduleUrl);
 const events=[];
 class WebGPU {
  static IsSupportedAsync=Promise.resolve(true);
  constructor(canvas,options){events.push(['webgpu-create',canvas,options]);}
  async initAsync(){events.push(['webgpu-init']);}
  dispose(){events.push(['webgpu-dispose']);}
 }
 class WebGL {
  constructor(){events.push(['webgl-create']);this.webGLVersion=2;}
  dispose(){events.push(['webgl-dispose']);}
 }
 const canvas={};
 const result=await createProductionEngine(canvas,{preferWebGPU:true,WebGPUEngineClass:WebGPU,EngineClass:WebGL});
 assert.equal(result.backend,'webgpu');
 assert.ok(result.engine instanceof WebGPU);
 assert.deepEqual(events.map(e=>e[0]),['webgpu-create','webgpu-init']);
});

test('WebGPU opt-in selects WebGL2 when WebGPU is unsupported',async()=>{
 const {createProductionEngine,PRODUCTION_RENDERER_POLICY}=await import(moduleUrl);
 const events=[];
 class WebGPU {static IsSupportedAsync=Promise.resolve(false);constructor(){events.push('webgpu-create');}}
 class WebGL {constructor(){events.push('webgl2-create');this.webGLVersion=2;}dispose(){}}
 const result=await createProductionEngine({}, {preferWebGPU:true,WebGPUEngineClass:WebGPU,EngineClass:WebGL});
 assert.equal(result.backend,'webgl2');
 assert.deepEqual(events,['webgl2-create']);
 assert.equal(PRODUCTION_RENDERER_POLICY.preferredBackend,'webgl2');
 assert.equal(PRODUCTION_RENDERER_POLICY.fallbackBackend,'webgl2');
 assert.equal(PRODUCTION_RENDERER_POLICY.optionalWebGPU,true);
 assert.equal(PRODUCTION_RENDERER_POLICY.webgl1Allowed,false);
});


test('default production selects WebGL2 without constructing WebGPU',async()=>{
 const {createProductionEngine,PRODUCTION_RENDERER_POLICY}=await import(moduleUrl);
 const events=[];
 class WebGPU {static IsSupportedAsync=Promise.resolve(true);constructor(){events.push('webgpu-create');}}
 class WebGL {constructor(){events.push('webgl2-create');this.webGLVersion=2;}dispose(){}}
 const result=await createProductionEngine({}, {WebGPUEngineClass:WebGPU,EngineClass:WebGL});
 assert.equal(result.backend,'webgl2');
 assert.deepEqual(events,['webgl2-create']);
 assert.equal(PRODUCTION_RENDERER_POLICY.preferredBackend,'webgl2');
 assert.equal(PRODUCTION_RENDERER_POLICY.fallbackBackend,'webgl2');
 assert.equal(PRODUCTION_RENDERER_POLICY.optionalWebGPU,true);
});

test('explicit WebGL2 override skips WebGPU initialization',async()=>{
 const {createProductionEngine}=await import(moduleUrl);
 const events=[];
 class WebGPU {static IsSupportedAsync=Promise.resolve(true);constructor(){events.push('webgpu-create');}}
 class WebGL {constructor(canvas,antialias,options){events.push(['webgl2-create',canvas,antialias,options]);this.webGLVersion=2;}dispose(){}}
 const canvas={};
 const result=await createProductionEngine(canvas,{preferWebGPU:false,WebGPUEngineClass:WebGPU,EngineClass:WebGL});
 assert.equal(result.backend,'webgl2');
 assert.deepEqual(events.map(e=>Array.isArray(e)?e[0]:e),['webgl2-create']);
 assert.equal(events[0][3].disableWebGL1Support,true);
});

test('failed WebGPU initialization disposes the partial engine before WebGL2 fallback',async()=>{
 const {createProductionEngine}=await import(moduleUrl);
 const events=[];
 class WebGPU {
  static IsSupportedAsync=Promise.resolve(true);
  constructor(){events.push('webgpu-create');}
  async initAsync(){events.push('webgpu-init');throw new Error('adapter lost');}
  dispose(){events.push('webgpu-dispose');}
 }
 class WebGL {constructor(){events.push('webgl-create');this.webGLVersion=2;}dispose(){}}
 const result=await createProductionEngine({}, {preferWebGPU:true,WebGPUEngineClass:WebGPU,EngineClass:WebGL});
 assert.equal(result.backend,'webgl2');
 assert.deepEqual(events,['webgpu-create','webgpu-init','webgpu-dispose','webgl-create']);
});

test('WebGL1-only fallback is disposed and rejected instead of silently degrading',async()=>{
 const {createProductionEngine}=await import(moduleUrl);
 let disposed=false;
 class WebGPU {static IsSupportedAsync=Promise.resolve(false);}
 class WebGL {constructor(){this.webGLVersion=1;}dispose(){disposed=true;}}
 await assert.rejects(()=>createProductionEngine({}, {WebGPUEngineClass:WebGPU,EngineClass:WebGL}),/WebGL2 is required/);
 assert.equal(disposed,true);
});

test('production entrypoint awaits backend selection before constructing a Scene',()=>{
 const fs=require('node:fs');
 const root=path.resolve(__dirname,'..');
 const app=fs.readFileSync(path.join(root,'babylon-preview/main.js'),'utf8');
 const bootstrap=fs.readFileSync(path.join(root,'babylon-preview/engine-bootstrap.mjs'),'utf8');
 assert.ok(app.indexOf('await createProductionEngine(canvas')>=0);
 assert.ok(app.indexOf('await createProductionEngine(canvas')<app.indexOf('new Scene(engine)'));
 assert.match(bootstrap,/WebGPUEngineClass\.IsSupportedAsync/);
 assert.match(bootstrap,/candidate\.initAsync\(\)/);
 assert.match(bootstrap,/candidate\?\.dispose\(\)/);
 assert.match(bootstrap,/disableWebGL1Support:true/);
 assert.doesNotMatch(app,/getContext\('webgl2'/);
 assert.match(app,/preferWebGPU:rendererPreference==='webgpu'/);
 assert.match(bootstrap,/preferWebGPU=false/);
});
