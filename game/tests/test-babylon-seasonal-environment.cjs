'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const vegetationPromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/vegetation-stage.mjs')).href);
test('vegetation palettes support spring summer autumn and winter without rebuilding instances',async()=>{
 const {mountVegetationStage}=await vegetationPromise;
 const {NullEngine,Scene}=await import('@babylonjs/core');
 const engine=new NullEngine({renderWidth:64,renderHeight:64,textureSize:64});
 const scene=new Scene(engine);
 const stage=mountVegetationStage(scene,{origin:[-87.895,37.932],heightAtLocal:()=>0,
  roadLines:[[[-30,0,0],[30,0,0]]],riverMeshes:[],buildingFeatures:[],maxTrees:8});
 try{
  assert.equal(stage.metadata.season,'summer');
  for(const season of ['spring','summer','autumn','winter']){
   assert.equal(stage.setSeason(season),true,season);
   assert.equal(stage.metadata.season,season);
  }
  assert.equal(stage.setSeason('monsoon'),false);
  assert.equal(stage.metadata.season,'winter');
  assert.equal(stage.metadata.drawCalls,6);
 }finally{stage.dispose();scene.dispose();engine.dispose();}
});
test('geographic stage listens for persisted environment changes and forwards them to foliage and rivers',()=>{
 const geo=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 const vegetation=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/vegetation-stage.mjs'),'utf8');
 const regional=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/regional-world.mjs'),'utf8');
 assert.match(geo,/river-valley-environment-change/);
 assert.match(geo,/vegetation\?\.setSeason/);
 assert.match(geo,/regional\.setEnvironment/);
 assert.match(geo,/removeEventListener\('river-valley-environment-change'/);
 assert.match(vegetation,/seasonPalette/);
 assert.match(regional,/waterSeasonPalette/);
});
