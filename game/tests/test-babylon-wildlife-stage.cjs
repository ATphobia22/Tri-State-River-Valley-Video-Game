'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {NullEngine,Scene,PBRMaterial}=require('@babylonjs/core');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const stageModule=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/wildlife-stage.mjs')).href);

test('Babylon wildlife creates detailed PBR deer, turkey and rabbit transform rigs',async()=>{
 const {mountWildlifeStage}=await stageModule;
 const engine=new NullEngine(),scene=new Scene(engine),stage=mountWildlifeStage(scene);
 try{
  const info=stage.metadata;
  assert.deepEqual(info.species,['deer','turkey','rabbit']);
  assert.equal(info.actorCount,3);
  assert.ok(info.meshCount>=65,info);
  assert.equal(info.rigType,'hierarchical-transform');
  assert.equal(info.animated,true);
  assert.equal(info.pbrMaterials,12);
  assert.equal(info.surveyAuthority,false);
  for(const kind of info.species){
   const root=stage.getActor(kind);
   assert.ok(root,kind);
   assert.equal(root.metadata.gameArt,true);
   assert.equal(root.metadata.rigType,'hierarchical-transform');
   assert.ok(root.getChildMeshes(false).length>10,kind);
  }
  assert.ok(scene.meshes.every(mesh=>mesh.material instanceof PBRMaterial));
 }finally{
  stage.dispose();scene.dispose();engine.dispose();
 }
});

test('wildlife animation follows the canonical deterministic deer, turkey and rabbit state',async()=>{
 const {mountWildlifeStage}=await stageModule;
 const engine=new NullEngine(),scene=new Scene(engine),stage=mountWildlifeStage(scene,{baseHeight:.3});
 try{
  const states={
   deer:{x:12,z:-4,height:0,bob:.1,rotationY:.7,gait:.25,headDip:-.18,tailSwish:.32,visible:true},
   turkey:{x:-20,z:9,height:0,bob:.02,rotationY:-.3,gait:-.14,headDip:.12,visible:true},
   rabbit:{x:30,z:-8,height:.6,bob:.45,rotationY:1.1,gait:.3,headDip:.08,earFlick:.2,visible:true}
  };
  assert.equal(stage.update(states,1400),3);
  assert.equal(stage.updates,1);
  const deer=stage.getActor('deer'),turkey=stage.getActor('turkey'),rabbit=stage.getActor('rabbit');
  assert.deepEqual([deer.position.x,deer.position.y,deer.position.z],[12,.4,-4]);
  assert.equal(deer.rotation.y,.7);
  assert.equal(scene.getTransformNodeByName('deer-head-pivot').rotation.x,-.18);
  assert.equal(scene.getTransformNodeByName('deer-tail-pivot').rotation.x,.32);
  assert.deepEqual([turkey.position.x,turkey.position.y,turkey.position.z],[-20,.32,9]);
  assert.equal(scene.getTransformNodeByName('turkey-head-pivot').rotation.x,.12);
  assert.deepEqual([rabbit.position.x,rabbit.position.y,rabbit.position.z],[30,1.35,-8]);
  assert.equal(scene.getTransformNodeByName('rabbit-head-pivot').rotation.x,.08);
  assert.equal(rabbit.rotation.y,1.1);
  stage.update({deer:{visible:false}},1500);
  assert.equal(deer.isEnabled(),false);
  assert.equal(turkey.isEnabled(),false);
 }finally{
  stage.dispose();scene.dispose();engine.dispose();
 }
});

test('wildlife disposal releases all animal meshes and shared PBR materials exactly once',async()=>{
 const {mountWildlifeStage}=await stageModule;
 const engine=new NullEngine(),scene=new Scene(engine),stage=mountWildlifeStage(scene);
 assert.ok(scene.meshes.length>0);
 stage.dispose();
 assert.equal(scene.meshes.length,0);
 assert.equal(stage.update({},100),0);
 assert.equal(stage.getActor('deer'),null);
 scene.dispose();engine.dispose();
});

test('Babylon activity integration updates articulated wildlife without changing canonical gameplay rules',()=>{
 const fs=require('node:fs');
 const activities=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/activities-ui.mjs'),'utf8');
 assert.match(activities,/mountWildlifeStage/);
 assert.match(activities,/wildlife\.update\(animals,now\)/);
 assert.match(activities,/wildlife\.dispose\(\)/);
 assert.match(activities,/wildlifeArt:wildlife\.metadata/);
 assert.doesNotMatch(activities,/CreateCapsule\('wildlife-body/);
});
