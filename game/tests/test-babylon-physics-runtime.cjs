'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const runtimePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/physics-runtime.mjs')).href);

test('Havok Physics V2 dependency is exactly pinned with MIT package and SIMD fallback',async()=>{
 const pkg=require('../package.json');
 const lock=require('../package-lock.json');
 const {supportsWasmSimd,HAVOK_RUNTIME_POLICY}=await runtimePromise;
 assert.equal(pkg.dependencies['@babylonjs/havok'],'1.3.14');
 assert.equal(lock.packages['node_modules/@babylonjs/havok'].version,'1.3.14');
 assert.equal(lock.packages['node_modules/@babylonjs/havok'].license,'MIT');
 assert.equal(HAVOK_RUNTIME_POLICY.license,'MIT');
 assert.equal(HAVOK_RUNTIME_POLICY.simdRequired,true);
 assert.equal(HAVOK_RUNTIME_POLICY.iosMinimumForWasmSimd,'16.4');
 assert.match(HAVOK_RUNTIME_POLICY.wasmLoading,/Vite/);
 assert.match(HAVOK_RUNTIME_POLICY.staticColliderPerf,/freezeWorldMatrix/);
 assert.equal(supportsWasmSimd({validate:()=>false}),false);
 assert.equal(supportsWasmSimd({validate:()=>true}),true);
 assert.equal(typeof supportsWasmSimd(),'boolean');
 assert.match(HAVOK_RUNTIME_POLICY.wasmLoading,/Vite/);


});

test('buoyancy impulse is deterministic, bounded, and based on submerged volume',async()=>{
 const {computeBuoyancyImpulse}=await runtimePromise;
 const half=computeBuoyancyImpulse({
  mass:.18,radius:.175,volumeM3:.00045,waterSurfaceY:0,centerY:0,
  deltaSeconds:.016
 });
 assert.equal(half.submergedFraction,.5);
 assert.ok(half.impulseY>0&&half.impulseY<.1,half);
 const dry=computeBuoyancyImpulse({
  mass:.18,radius:.175,volumeM3:.00045,waterSurfaceY:0,centerY:1,
  deltaSeconds:.016
 });
 assert.equal(dry.submergedFraction,0);
 assert.equal(dry.impulseY,0);
 const capped=computeBuoyancyImpulse({
  mass:.18,radius:.175,volumeM3:1,waterSurfaceY:1,centerY:0,
  deltaSeconds:1,maxBuoyancyMultiplier:2
 });
 assert.ok(capped.deltaSeconds<=.05);
 assert.ok(capped.impulseY<=.18*9.81*.05*2);
 assert.throws(()=>computeBuoyancyImpulse({
  mass:0,radius:.175,volumeM3:.00045,waterSurfaceY:0,centerY:0,deltaSeconds:.016
 }),/invalid buoyancy inputs/);
});

test('Havok creates real static and dynamic bodies and reports bounded world colliders',async t=>{
 const {NullEngine,Scene,MeshBuilder,FreeCamera,Vector3}=await import('@babylonjs/core');
 const {createPhysicsRuntime}=await runtimePromise;
 const engine=new NullEngine({renderWidth:64,renderHeight:64,textureSize:64});
 const scene=new Scene(engine);
 new FreeCamera('test-cam',new Vector3(0,5,-10),scene);
 const runtime=await createPhysicsRuntime(scene,{maxBuildingColliders:8});
 if(!runtime.enabled){
  t.skip(runtime.snapshot().reason||'WebAssembly SIMD unavailable');
  scene.dispose();engine.dispose();return;
 }
 try{
  const ground=runtime.addStaticBox('test-ground',{x:0,y:0,z:0,width:12,height:.2,depth:12});
  assert.ok(ground,'static ground aggregate is created');
  const ball=MeshBuilder.CreateSphere('test-dynamic-ball',{diameter:.5,segments:12},scene);
  ball.position.set(0,3,0);
  const dynamic=runtime.addDynamicSphere('test-dynamic-ball',ball,{
   mass:1,friction:.4,restitution:.05,buoyancyRadius:.25,buoyancyVolumeM3:.001
  });
  assert.ok(dynamic,'dynamic sphere aggregate is created');
  const buoyancy=runtime.applyBuoyancy('test-dynamic-ball',3,.016);
  assert.ok(buoyancy?.applied&&buoyancy.impulseY>0,buoyancy);
  assert.equal(runtime.setLinearVelocity('test-dynamic-ball',{x:0,y:2,z:0}),true);
  assert.ok(runtime.getBodyState('test-dynamic-ball').velocity.y>1.9);
  const world=runtime.registerWorld({
   terrainMesh:null,
   buildings:[{slug:'test-store',centerX:4,centerZ:5,width:8,depth:6,scale:1,
    dimensionsMeters:[8,7,6],yaw:.1}],
   heightAtLocal:()=>0
  });
  assert.equal(world.buildingColliderCount,1,world);
  assert.ok(world.staticColliderCount>=2,world);
  assert.equal(world.dynamicBodyCount,1,world);
  for(let i=0;i<30;i++)scene.render();
  const state=runtime.getBodyState('test-dynamic-ball');
  assert.ok(Number.isFinite(state.position.y)&&Number.isFinite(state.velocity.y),state);
  assert.ok(runtime.addStaticBox('test-step-obstacle',{x:-3.5,y:.14,z:0,width:.5,height:.28,depth:2}));
  scene.render();
  scene.deltaTime=16.666;
  const character=runtime.createCharacterController({x:-5,y:1.7,z:0},{capsuleHeight:3,capsuleRadius:.8});
  assert.ok(character,'Babylon Physics V2 creates a capsule character controller');
  const initial=character.getPosition();
  assert.ok(Number.isFinite(initial.x)&&Number.isFinite(initial.y)&&Number.isFinite(initial.z),initial);
  const capsule=runtime.snapshot().characterCapsule;
  assert.equal(capsule.height,3);
  assert.equal(capsule.radius,.8);
  assert.equal(capsule.maxSlopeDegrees,38);
  assert.equal(capsule.stepHeightMeters,.32);
  const steppedCharacter=character.moveBy({x:3,y:0,z:0});
  assert.ok(steppedCharacter && steppedCharacter.x>-2.7,
   {steppedCharacter,expected:'capsule clears the 0.28 m game-art curb step'});
  const reset=character.teleportTo({x:0,y:1.7,z:0});
  assert.ok(reset && Math.abs(reset.x)<.05,reset);
  const wall=runtime.addStaticBox('test-character-wall',{x:2.5,y:2.5,z:0,width:.2,height:5,depth:6});
  assert.ok(wall,'static wall aggregate is created');
  scene.render();
  scene.deltaTime=16.666;
  let movedCharacter;for(let i=0;i<10;i++)movedCharacter=character.moveBy({x:.4,y:0,z:0});
  assert.ok(movedCharacter && movedCharacter.x>1 && movedCharacter.x<2.1,
   {movedCharacter,expected:'capsule stops before wall near x=1.6'});
  let slidCharacter;for(let i=0;i<5;i++)slidCharacter=character.moveBy({x:0,y:0,z:.4});
  assert.ok(slidCharacter && slidCharacter.z>1,
   {slidCharacter,expected:'capsule continues sliding parallel to wall'});
  const teleported=character.teleportTo({x:4,y:1.7,z:0});
  assert.ok(teleported && Math.abs(teleported.x-4)<.05,teleported);
  assert.equal(runtime.snapshot().characterControllerCount,1);
  character.dispose();
  assert.equal(runtime.snapshot().characterControllerCount,0);
  assert.equal(runtime.snapshot().backend,'Havok Physics V2');
 }finally{
  runtime.dispose();
  scene.dispose();
  engine.dispose();
 }
});

test('Havok runtime uses local npm WASM and does not add a CDN or runtime network request',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/physics-runtime.mjs'),'utf8');
 const vite=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/vite.config.mjs'),'utf8');
 const engine=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/engine-bootstrap.mjs'),'utf8');
 const main=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/main.js'),'utf8');
 const playable=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/playable.mjs'),'utf8');
 const browser=fs.readFileSync(path.resolve(__dirname,'browser_babylon_webgl2.py'),'utf8');
 const probeStart=main.indexOf('qa.runPhysicsAcceptance');
 const probeEnd=main.indexOf('function attachPhysicsRuntime',probeStart);
 const probe=main.slice(probeStart,probeEnd);
 assert.ok(source.includes("from '@babylonjs/havok'"));
 assert.ok(source.includes("await import('@babylonjs/havok/lib/esm/HavokPhysics.wasm?url')"));
 assert.ok(source.includes("locateFile: (file) => file.endsWith('.wasm') ? wasmUrl : file"));
 assert.ok(source.includes("typeof window === 'undefined'"));
 assert.ok(source.includes('new HavokPlugin(true, havok)'));
 assert.ok(source.includes('const havok = await HavokPhysics(havokConfig)'));

 assert.ok(source.includes('applyStaticMeshPerf'));
 assert.ok(source.includes('PhysicsShapeType.MESH'));
 assert.ok(source.includes('maxBuildingColliders'));
 assert.ok(source.includes('PhysicsCharacterController'));
 assert.ok(source.includes('moveWithCollisions'));
 assert.ok(source.includes('moveBy'));
 assert.ok(source.includes('setPosition(vector(target))'));
 assert.ok(source.includes('stepHeight = 0.32'));
 assert.ok(source.includes('maxSlopeCosine = Math.cos(38 * Math.PI / 180)'));
 assert.ok(!source.includes('cdn.babylonjs.com')&&!source.includes('https://'));
 assert.ok(vite.includes('assetsInclude'));
 assert.ok(vite.includes("exclude: ['@babylonjs/havok']")||vite.includes('exclude: ["@babylonjs/havok"]'));
 assert.ok(vite.includes("target: 'esnext'")||vite.includes('target: "esnext"'));
 assert.ok(engine.includes("powerPreference: 'high-performance'"));
 assert.ok(engine.includes('applyStaticMeshPerf'));
 assert.ok(engine.includes('freezeWorldMatrix'));
 assert.ok(main.includes('let sharedActivities=null,playerPhysicsAttached=false,adventure=null;'));
 assert.ok(main.includes('if(geographyInfo && adventure && !playerPhysicsAttached && sceneHasRendered'));
 assert.ok(main.includes('const meshSupport=geography?.terrain?.meshSupportAtLocal?.(position.x,position.z);') &&
  main.includes('const sampledGround=Number.isFinite(meshSupport)?meshSupport') &&
  main.includes(':geography?.terrain?.heightAtLocal(position.x,position.z);') &&
  main.includes('const ground=Number.isFinite(sampledGround)?sampledGround:0;'),
  'the live player capsule must spawn on a finite sampled height, with a safe fallback outside the terrain grid');
 assert.match(main,/if\(geographyInfo && adventure && !playerPhysicsAttached && sceneHasRendered &&\s*!playerPhysicsAttachScheduled/);
 assert.match(main,/scene\.onAfterRenderObservable\.addOnce\(\(\)=>\{\s*sceneHasRendered=true;\s*attachPhysicsRuntime\(\);\s*\}\)/);
 assert.match(main,/playerPhysicsAttachAttempts<3/);
 assert.match(probe,/const x=-700,z=-700,y=0/);
 assert.doesNotMatch(probe,/physicsRuntime\.registerWorld/,
  'the QA-only collision fixture must not tear down and rebuild the live world collider set');
 const attachStart=main.indexOf('function attachPhysicsRuntime()');
 const attachRegister=main.indexOf('physicsRuntime.registerWorld',attachStart);
 const attachController=main.indexOf('physicsRuntime.createCharacterController',attachStart);
 assert.ok(attachStart>=0&&attachRegister>attachStart&&attachController>attachRegister,
  'world colliders must be registered before the live Havok player capsule is created');
 assert.ok(browser.indexOf("g?.state==='source-plotted'")<browser.indexOf('qa.runPhysicsAcceptance().then'),
  'source-plotted geography must be ready before the isolated Havok probe');
 assert.ok(browser.indexOf('player_capsule_preflight_failure')<browser.indexOf('qa.runPhysicsAcceptance().then'),
  'desktop/mobile acceptance must attach the live player capsule before the isolated Havok probe');
 assert.match(browser,/qa\.runPhysicsAcceptance\(\)\.then/);
 assert.ok(browser.includes("qa?.physicsAttachState==='attached'"),
  'post-probe acceptance must confirm the actual player controller remains attached');
 assert.ok(browser.includes('qa?.physics?.characterControllerCount===1'),
  'after temporary QA controllers are disposed, exactly one live player controller must remain');
 assert.ok(browser.includes('qa?.physicsControllerAudit?.activeControllers===1'));
 assert.ok(browser.includes("qa?.physicsControllerAudit?.playerAttached===true"));
 assert.match(browser,/page\.wait_for_function\([\s\S]*timeout=45000/);
 const cleanupStart=probe.indexOf('}finally{');
 const cleanupControllers=probe.indexOf('slopeController?.dispose()',cleanupStart);
 const cleanupSnapshot=probe.indexOf('qa.physics=finalPhysicsSnapshot',cleanupControllers);
 const cleanupAudit=probe.indexOf('qa.physicsControllerAudit=Object.freeze({',cleanupControllers);
 assert.ok(cleanupStart>=0&&cleanupControllers>cleanupStart&&cleanupSnapshot>cleanupControllers&&cleanupAudit>cleanupSnapshot,
  'physics QA must refresh the live controller audit after disposing temporary acceptance capsules');

 assert.doesNotMatch(browser,/import asyncio/);
 assert.ok(playable.includes('performance.now()-lastPositionSave>=1500'),
  'physics movement must persist position at a bounded cadence, not every render frame');
 assert.ok(playable.includes('const finalPosition=game.snapshot().position;')&&
  playable.includes('lastPersistedPosition')&&playable.includes('game.setPosition(finalPosition.x,finalPosition.z,true)'),
  'pagehide must flush unsaved player movement without overwriting a newer external save');
 assert.ok(playable.includes('Math.hypot(finalPosition.x-lastPersistedPosition.x,finalPosition.z-lastPersistedPosition.z)>.01'));
});

test('physics movement updates transient position without writing localStorage every frame',async()=>{
 const {createAdventure}=await import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/gameplay.mjs')).href);
 let writes=0;
 const storage={getItem:()=>null,setItem:()=>{writes++;}};
 const game=createAdventure({storage});
 assert.equal(game.setPosition(1,1,false),true);
 assert.equal(writes,0,'frame movement must not serialize localStorage');
 assert.equal(game.setPosition(2,2),true);
 assert.equal(writes,1,'portal and explicit position changes remain persisted');
});

test('Havok exposes bounded rotated static collision shapes and explicit body removal',async t=>{
 const {NullEngine,Scene}=await import('@babylonjs/core');
 const {createPhysicsRuntime}=await runtimePromise;
 const engine=new NullEngine({renderWidth:64,renderHeight:64,textureSize:64});
 const scene=new Scene(engine);
 const runtime=await createPhysicsRuntime(scene);
 if(!runtime.enabled){t.skip(runtime.snapshot().reason||'WebAssembly SIMD unavailable');scene.dispose();engine.dispose();return;}
 try{
  const ramp=runtime.addStaticBox('test-rotated-ramp',{x:0,y:1,z:0,width:8,height:.25,depth:4,roll:Math.PI/9});
  assert.ok(ramp,'rotated static box is a real collision aggregate');
  assert.equal(runtime.removeBody('test-rotated-ramp'),true);
  assert.equal(runtime.removeBody('test-rotated-ramp'),false);
  assert.equal(runtime.addStaticBox('invalid-rotation',{roll:Infinity}),null);
 }finally{runtime.dispose();scene.dispose();engine.dispose();}
});
