const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const load=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/cinematic-lighting.mjs')));

test('Babylon cinematic lighting grades PBR scenes and tracks day/night state',async()=>{
 const core=await import('@babylonjs/core');
 const engine=new core.NullEngine();
 const scene=new core.Scene(engine);
 const sun=new core.DirectionalLight('test-sun',new core.Vector3(-.5,-1,-.35),scene);
 sun.position.set(50,90,35);
 const ambient=new core.HemisphericLight('test-ambient',new core.Vector3(0,1,0),scene);
 const originalFog=scene.fogMode;
 try{
  const {createCinematicLighting}=await load;
  const lighting=createCinematicLighting(scene,{sun,ambient});
  assert.equal(scene.fogMode,core.Scene.FOGMODE_NONE);
  assert.equal(scene.imageProcessingConfiguration.toneMappingEnabled,true);
  assert.equal(scene.imageProcessingConfiguration.toneMappingType,
   core.ImageProcessingConfiguration.TONEMAPPING_ACES);
  const afternoon=lighting.update(16);
  const night=lighting.update(21);
  assert.equal(afternoon.mode,'day');
  assert.equal(night.mode,'night');
  assert.ok(afternoon.sunIntensity>night.sunIntensity);
  assert.ok(afternoon.ambientIntensity>night.ambientIntensity);
  assert.ok(Number.isFinite(sun.direction.x)&&Number.isFinite(sun.direction.y)&&Number.isFinite(sun.direction.z));
  assert.equal(lighting.setQuality('cinematic').name,'cinematic');
  assert.equal(scene.imageProcessingConfiguration.vignetteEnabled,true);
  assert.equal(scene.fogMode,core.Scene.FOGMODE_EXP2);
  assert.equal(lighting.setQuality('not-a-profile').name,'medium');
  assert.equal(scene.fogMode,core.Scene.FOGMODE_NONE);
  const midnight=lighting.update(24);
  assert.equal(midnight.hour,0);
  assert.equal(lighting.update(0).hour,0);
  lighting.dispose();
  assert.equal(scene.fogMode,originalFog);
  assert.equal(scene.imageProcessingConfiguration.toneMappingEnabled,false);
 }finally{
  scene.dispose();
  engine.dispose();
 }
});

test('lighting requires real scene and light objects rather than silently accepting a partial rig',async()=>{
 const {createCinematicLighting}=await load;
 assert.throws(()=>createCinematicLighting(null),/scene, directional sun and hemispheric ambient light/);
});
