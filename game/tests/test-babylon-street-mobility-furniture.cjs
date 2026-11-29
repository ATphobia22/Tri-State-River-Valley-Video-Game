'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/mobility-furniture.mjs')).href);
const signs=[
 {x:-12,y:1,z:0,yaw:0,roadName:'Main Street'},
 {x:18,y:1,z:0,yaw:0,roadName:'Main Street'},
 {x:0,y:1,z:20,yaw:Math.PI/2,roadName:'Fourth Street'}
];
function validate(batch){
 assert.equal(batch.positions.length%3,0);
 assert.equal(batch.indices.length%3,0);
 assert.ok(batch.positions.every(Number.isFinite));
 assert.ok(batch.indices.every(i=>Number.isSafeInteger(i)&&i>=0&&i<batch.positions.length/3));
}
function bounds(batch){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<batch.positions.length;i+=3)for(let a=0;a<3;a++){
  min[a]=Math.min(min[a],batch.positions[i+a]);max[a]=Math.max(max[a],batch.positions[i+a]);
 }
 return {min,max};
}
test('named downtown streets generate parking meters and unique accessible bus-stop shelters',async()=>{
 const {buildMobilityFurnitureGeometry}=await modulePromise;
 const result=buildMobilityFurnitureGeometry(signs,()=>1);
 assert.ok(result.metadata.parkingMeterCount>=4,result.metadata);
 assert.equal(result.metadata.busStopCount,2,result.metadata);
 assert.ok(result.batches.parkingMeters.positions.length>0);
 assert.ok(result.batches.busStops.positions.length>0);
 assert.equal(result.placements.busStops.length,result.metadata.busStopCount);
 assert.equal(result.metadata.dimensionsAreArtistic,true);
 assert.equal(result.metadata.surveyAuthority,false);
 for(const name of ['parkingMeters','busStops'])validate(result.batches[name]);
 const meters=bounds(result.batches.parkingMeters);
 assert.ok(meters.min[1]>=1 && meters.max[1]<3.5,meters);
 const shelter=bounds(result.batches.busStops);
 assert.ok(shelter.min[1]>=1 && shelter.max[1]<4.5,shelter);
});
test('missing road labels and invalid placements do not create public street furniture',async()=>{
 const {buildMobilityFurnitureGeometry}=await modulePromise;
 const result=buildMobilityFurnitureGeometry([
  {x:NaN,y:0,z:0,yaw:0,roadName:'Broken'},
  {x:0,y:0,z:0,yaw:0,roadName:''}
 ],()=>0);
 assert.equal(result.metadata.parkingMeterCount,0);
 assert.equal(result.metadata.busStopCount,0);
 assert.equal(result.placements.busStops.length,0);
});
test('mobility furniture is deterministic, bounded and respects its vertex budget',async()=>{
 const {buildMobilityFurnitureGeometry}=await modulePromise;
 const a=buildMobilityFurnitureGeometry(signs,()=>2,{maxGeneratedVertices:24000});
 const b=buildMobilityFurnitureGeometry(signs,()=>2,{maxGeneratedVertices:24000});
 assert.deepEqual(a.metadata,b.metadata);
 assert.deepEqual(a.batches.parkingMeters.positions,b.batches.parkingMeters.positions);
 assert.deepEqual(a.batches.busStops.indices,b.batches.busStops.indices);
 assert.ok(a.metadata.generatedVertices<=a.metadata.maxGeneratedVertices);
 const limited=buildMobilityFurnitureGeometry(signs,()=>0,{maxGeneratedVertices:100});
 assert.ok(limited.metadata.generatedVertices<=100);
 assert.equal(limited.metadata.budgetExhausted,true);
 for(const batch of Object.values(limited.batches))validate(batch);
});
test('Babylon stage mounts parking meters and bus shelters in the street-context layer',()=>{
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 assert.match(stage,/buildMobilityFurnitureGeometry/);
 assert.match(stage,/Mount-Vernon-3D-parking-meters/);
 assert.match(stage,/Mount-Vernon-3D-bus-shelters/);
 assert.match(stage,/parkingMeterMaterial\.dispose\(\)/);
 assert.match(stage,/busStopMaterial\.dispose\(\)/);
 assert.match(stage,/parkingMeterCount/);
 assert.match(stage,/busStopCount/);
});
