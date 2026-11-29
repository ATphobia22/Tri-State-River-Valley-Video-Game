'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/street-furniture.mjs')).href);
const origin=[-87.8948209787,37.9318421575];
const lonAt=(meters)=>origin[0]+meters/(111320*Math.cos(origin[1]*Math.PI/180));
const line=[ [lonAt(-260),origin[1]],[lonAt(260),origin[1]] ];
const feature=(properties,coordinates=line)=>({type:'Feature',properties,geometry:{type:'LineString',coordinates}});
const collection=(...features)=>({type:'FeatureCollection',features});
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
test('named downtown corridors generate bounded parking meters and accessible bus shelters',async()=>{
 const {buildStreetFurnitureGeometry}=await modulePromise;
 const result=buildStreetFurnitureGeometry(collection(feature({st_postyp:'Street',st_name:'Main Street'})),origin,()=>1);
 assert.ok(result.metadata.parkingMeterCount>=3,result.metadata);
 assert.equal(result.metadata.busStopCount,1,result.metadata);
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
test('private drives never receive public parking meters or bus stops',async()=>{
 const {buildStreetFurnitureGeometry}=await modulePromise;
 const result=buildStreetFurnitureGeometry(collection(feature({st_postyp:'Drive',st_name:'Private Drive'})),origin);
 assert.equal(result.metadata.parkingMeterCount,0);
 assert.equal(result.metadata.busStopCount,0);
 assert.equal(result.placements.busStops.length,0);
});
test('parking meter and bus shelter placement and mesh generation remain deterministic and budgeted',async()=>{
 const {buildStreetFurnitureGeometry}=await modulePromise;
 const roads=collection(feature({st_postyp:'Street',st_name:'Main Street'}));
 const a=buildStreetFurnitureGeometry(roads,origin,()=>2,{maxGeneratedVertices:24000});
 const b=buildStreetFurnitureGeometry(roads,origin,()=>2,{maxGeneratedVertices:24000});
 assert.deepEqual(a.metadata,b.metadata);
 assert.deepEqual(a.batches.parkingMeters.positions,b.batches.parkingMeters.positions);
 assert.deepEqual(a.batches.busStops.indices,b.batches.busStops.indices);
 assert.ok(a.metadata.generatedVertices<=a.metadata.maxGeneratedVertices);
 assert.ok(a.metadata.meshBatchCount>=7);
 const limited=buildStreetFurnitureGeometry(roads,origin,()=>0,{maxGeneratedVertices:100});
 assert.ok(limited.metadata.generatedVertices<=100);
 assert.equal(limited.metadata.budgetExhausted,true);
 for(const batch of Object.values(limited.batches))validate(batch);
});
test('Babylon stage mounts the parking meter and bus shelter batches in the street-context layer',()=>{
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 assert.match(stage,/Mount-Vernon-3D-parking-meters/);
 assert.match(stage,/Mount-Vernon-3D-bus-shelters/);
 assert.match(stage,/parkingMeterMaterial\.dispose\(\)/);
 assert.match(stage,/busStopMaterial\.dispose\(\)/);
 assert.match(stage,/parkingMeterCount/);
 assert.match(stage,/busStopCount/);
});
