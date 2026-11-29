const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const api=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/terrain-atlas.mjs')).href);
test('atlas UV transform maps source UVs into a padded atlas rectangle',async()=>{
 const {mapUvsToAtlas}=await api;
 const uv=new Float32Array([0,0,1,0,1,1,0,1]);
 const actual=Array.from(mapUvsToAtlas(uv,{x:0.25,y:0.5,width:0.5,height:0.25,padding:0.02}));
 const expected=[0.27,0.52,0.73,0.52,0.73,0.73,0.27,0.73];
 actual.forEach((value,index)=>assert.ok(Math.abs(value-expected[index])<1e-6));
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

test('Babylon world stage exposes separate visibility controls for every loaded layer',()=>{
 const fs=require('node:fs');
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 const vegetation=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/vegetation-stage.mjs'),'utf8');
 assert.match(stage,/setLayerVisible\(layer,visible\)/);
 for(const layer of ['terrain','buildings','river','vegetation','courthouse','street-context','tiles'])
  assert.ok(stage.includes("layer==='"+layer+"'"));
 assert.match(vegetation,/get meshes\(\)/);
});
test('Babylon preview exposes accessible independent world-layer controls',()=>{
 const fs=require('node:fs');
 const html=fs.readFileSync(path.resolve(__dirname,'../babylon-preview.html'),'utf8');
 const main=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/main.js'),'utf8');
 for(const layer of ['terrain','buildings','courthouse','river','vegetation','street-context'])
  assert.ok(html.includes('data-world-layer="'+layer+'"'));
 assert.match(main,/geography\.setLayerVisible\(id,visible\)/);
 assert.match(main,/world-layer-status/);
});

test('regular terrain grids expose four finite row-major seam profiles',async()=>{
 const {terrainEdgeProfiles}=await api;
 const positions=new Float32Array([
  0,1,0, 1,2,0,
  0,3,1, 1,4,1
 ]);
 const edges=terrainEdgeProfiles(positions,2);
 assert.deepEqual(Array.from(edges.south),[1,2]);
 assert.deepEqual(Array.from(edges.north),[3,4]);
 assert.deepEqual(Array.from(edges.west),[1,3]);
 assert.deepEqual(Array.from(edges.east),[2,4]);
 assert.throws(()=>terrainEdgeProfiles(positions,3),/square grid/);
});
