const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const api=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/terrain-atlas.mjs')).href);
test('atlas UV transform maps source UVs into a padded atlas rectangle',async()=>{
 const {mapUvsToAtlas}=await api;
 const uv=new Float32Array([0,0,1,0,1,1,0,1]);
 assert.deepEqual(Array.from(mapUvsToAtlas(uv,{x:0.25,y:0.5,width:0.5,height:0.25,padding:0.02})),
  [0.26,0.51,0.74,0.51,0.74,0.74,0.26,0.74]);
});
test('atlas UV transform rejects invalid rectangles and out-of-range source UVs',async()=>{
 const {mapUvsToAtlas}=await api;
 assert.throws(()=>mapUvsToAtlas([0,0],{x:.9,y:0,width:.2,height:1}),/atlas rectangle/);
 assert.throws(()=>mapUvsToAtlas([0,1.1],{x:0,y:0,width:1,height:1}),/source UV/);
 assert.throws(()=>mapUvsToAtlas([0,0,1],{x:0,y:0,width:1,height:1}),/pairs/);
});
test('terrain edge comparison reports max, RMS and tolerance without hiding cracks',async()=>{
 const {measureTerrainSeam}=await api;
 const report=measureTerrainSeam([0,1,2,3],[0,.9,2.2,3],{toleranceMeters:.15});
 assert.equal(report.sampleCount,4);assert.ok(Math.abs(report.maxGapMeters-.2)<1e-9);
 assert.ok(Math.abs(report.rmsGapMeters-Math.sqrt(.05/4))<1e-9);
 assert.equal(report.withinTolerance,false);
});
test('terrain edge reconciliation averages corresponding samples and validates resolution',async()=>{
 const {reconcileTerrainEdges}=await api;
 assert.deepEqual(Array.from(reconcileTerrainEdges([0,2,4],[2,4,6])),[1,3,5]);
 assert.throws(()=>reconcileTerrainEdges([0,1],[0,1,2]),/matching/);
});
test('independent world layer state can toggle and restore known layers',async()=>{
 const {createLayerVisibility}=await api;
 const layers=createLayerVisibility(['terrain','buildings','river','vegetation']);
 assert.deepEqual(layers.snapshot(),{terrain:true,buildings:true,river:true,vegetation:true});
 layers.set('river',false);layers.set('buildings',false);
 assert.equal(layers.isVisible('river'),false);assert.equal(layers.isVisible('terrain'),true);
 assert.throws(()=>layers.set('courthouse',false),/unknown layer/);
 layers.setAll(false);layers.set('river',true);
 assert.deepEqual(layers.snapshot(),{terrain:false,buildings:false,river:true,vegetation:false});
});
