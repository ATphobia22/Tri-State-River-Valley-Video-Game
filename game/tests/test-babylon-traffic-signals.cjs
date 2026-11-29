'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/traffic-signals.mjs')).href);

test('intersections produce bounded 3D traffic-signal heads with three aspects',async()=>{
 const {NullEngine,Scene}=await import('@babylonjs/core');
 const {mountTrafficSignals}=await modulePromise;
 const engine=new NullEngine({renderWidth:64,renderHeight:64,textureSize:64});
 const scene=new Scene(engine);
 try{
  const stage=mountTrafficSignals(scene,[{x:0,z:0,axes:[{dx:1,dz:0,width:7.2},{dx:0,dz:1,width:7.2}]},
   {x:40,z:30,axes:[{dx:0,dz:1,width:8},{dx:1,dz:0,width:7}]}],()=>3);
  assert.equal(stage.metadata.intersectionCount,2);
  assert.equal(stage.metadata.signalHeadCount,4);
  assert.equal(stage.metadata.poleCount,4);
  assert.equal(stage.metadata.lensCount,12);
  assert.ok(stage.metadata.meshBatchCount<=9);
  assert.equal(stage.metadata.activeAspectPolicy,'opposed-red-green-static-game-art');
  assert.equal(stage.metadata.surveyAuthority,false);
  for(const mesh of stage.meshes){
   const positions=mesh.getVerticesData('position');
   assert.ok(positions?.length>0);
   assert.ok(positions.every(Number.isFinite));
  }
  stage.dispose();
 }finally{scene.dispose();engine.dispose();}
});

test('traffic signals are wired to road intersections and included in the street-context layer',()=>{
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 assert.match(stage,/mountTrafficSignals\(scene,roadDetails\.intersections/);
 assert.match(stage,/trafficSignalStage\.meshes/);
 assert.match(stage,/trafficSignals:trafficSignalStage\?\.metadata/);
 assert.match(stage,/trafficSignalStage\?\.dispose\(\)/);
});
