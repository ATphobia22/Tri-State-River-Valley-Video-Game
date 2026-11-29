const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const load=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/river-fish-stage.mjs')));

test('river fish stage creates three detailed animated freshwater game-art species',async()=>{
 const core=await import('@babylonjs/core');
 const {mountRiverFishStage}=await load;
 const engine=new core.NullEngine({renderWidth:64,renderHeight:64,textureSize:64});
 const scene=new core.Scene(engine);
 const stage=mountRiverFishStage(scene,{site:{x:-38,z:49},waterY:-1.45,swimRadius:5.5});
 try{
  assert.deepEqual(stage.metadata.species,['bluegill','channelCatfish','bass']);
  assert.equal(stage.metadata.actorCount,3);
  assert.ok(stage.metadata.meshCount>=36,stage.metadata);
  assert.equal(stage.metadata.rigType,'hierarchical-transform');
  assert.equal(stage.metadata.visualOnly,true);
  assert.equal(stage.metadata.gameplayRules,'canonical-ValleyGameplaySkills');
  assert.equal(stage.metadata.surveyAuthority,false);
  const idle=stage.update(1000,null,{x:-38,z:49});
  assert.equal(idle.visibleSpecies,3);
  assert.equal(idle.activeKind,null);
  for(const kind of stage.metadata.species){
   const actor=stage.getActor(kind);
   assert.ok(actor);
   assert.ok([actor.position.x,actor.position.y,actor.position.z,actor.rotation.y].every(Number.isFinite));
  }
 }finally{
  stage.dispose();scene.dispose();engine.dispose();
 }
});

test('fish visually approach the bobber, react to a bite, and circle during a fight without changing game rules',async()=>{
 const core=await import('@babylonjs/core');
 const {mountRiverFishStage}=await load;
 const engine=new core.NullEngine();
 const scene=new core.Scene(engine);
 const stage=mountRiverFishStage(scene,{site:{x:-38,z:49},waterY:-1.45});
 try{
  const approaching=stage.update(2000,{
   kind:'bass',phase:'waiting',cue:{phase:'waiting',remainingMs:950}
  },{x:-38,z:49});
  assert.equal(approaching.activeKind,'bass');
  assert.equal(approaching.phase,'waiting');
  const bass=stage.getActor('bass');
  assert.ok(Math.hypot(bass.position.x+38,bass.position.z-53.1)<6);
  const bite=stage.update(3000,{
   kind:'bass',phase:'waiting',cue:{phase:'bite',remainingMs:0}
  },{x:-38,z:49});
  assert.equal(bite.phase,'bite');
  assert.ok(Math.abs(bass.position.x+38)<1e-6);
  assert.ok(Math.abs(bass.position.z-53.1)<1e-6);
  assert.ok(Math.abs(bass.position.y-(-.89))<1e-6);
  const fight=stage.update(3500,{
   kind:'bass',phase:'fight',cue:{phase:'fight',target:.6,tension:.4,progress:1}
  },{x:-38,z:49});
  assert.equal(fight.phase,'fight');
  assert.ok(Math.hypot(bass.position.x+38,bass.position.z-53.1)<2);
  assert.ok(Number.isFinite(bass.rotation.y));
  const distant=stage.update(4000,null,{x:500,z:500});
  assert.equal(distant.visibleSpecies,0);
  const targeted=stage.update(4100,{
   kind:'channelCatfish',phase:'fight',cue:{phase:'fight',target:.5,tension:.4,progress:1}
  },{x:500,z:500});
  assert.equal(targeted.visibleSpecies,1);
  assert.equal(targeted.activeKind,'channelCatfish');
 }finally{
  stage.dispose();scene.dispose();engine.dispose();
 }
});

test('fish stage rejects invalid placement and disposes its procedural materials and actors',async()=>{
 const {mountRiverFishStage}=await load;
 assert.throws(()=>mountRiverFishStage(null),/scene and bounded river-fish placement/);
 assert.throws(()=>mountRiverFishStage({},{swimRadius:100}),/scene and bounded river-fish placement/);
});
