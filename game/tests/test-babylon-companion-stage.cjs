'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const companionPromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/companion-stage.mjs')).href);
test('Scout is a real animated 3D companion that follows the player and respects pet state',async()=>{
 const {NullEngine,Scene}=await import('@babylonjs/core');
 const {mountCompanionStage}=await companionPromise;
 const engine=new NullEngine({renderWidth:64,renderHeight:64,textureSize:64});
 const scene=new Scene(engine);
 const scout=mountCompanionStage(scene,{heightAtLocal:()=>.4});
 try{
  assert.equal(scout.metadata.state,'loaded');
  assert.equal(scout.metadata.animated,true);
  assert.ok(scout.metadata.meshCount>=12);
  assert.equal(scout.setEnabled(false),false);
  assert.equal(scout.update({x:10,z:0},1000,.4),null);
  assert.equal(scout.setEnabled(true),true);
  scout.update({x:10,z:0},1100,.4);
  const before={x:scout.root.position.x,z:scout.root.position.z};
  const state=scout.update({x:13,z:0},1200,.5);
  assert.ok(state.speed>0);
  assert.ok(scout.root.position.x!==before.x||scout.root.position.z!==before.z);
  assert.ok(Math.abs(scout.root.position.y-.5)<.01);
 }finally{scout.dispose();scene.dispose();engine.dispose();}
});
