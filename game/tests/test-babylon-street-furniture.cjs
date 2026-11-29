'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/street-furniture.mjs')).href);
const origin=[-87.8948209787,37.9318421575];
const lonAt=(meters)=>origin[0]+meters/(111320*Math.cos(origin[1]*Math.PI/180));
const longLine=[[lonAt(-260),origin[1]],[lonAt(260),origin[1]]];
const feature=(properties,coordinates=longLine)=>({type:'Feature',properties,geometry:{type:'LineString',coordinates}});
const collection=(...features)=>({type:'FeatureCollection',features});
function validateBatch(batch) {
 assert.ok(batch.positions.length%3===0);
 assert.ok(batch.indices.length%3===0);
 assert.ok(batch.positions.every(Number.isFinite));
 assert.ok(batch.indices.every(index=>Number.isSafeInteger(index)&&index>=0&&index<batch.positions.length/3));
}
function bounds(batch) {
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<batch.positions.length;i+=3)for(let axis=0;axis<3;axis++) {
  min[axis]=Math.min(min[axis],batch.positions[i+axis]);
  max[axis]=Math.max(max[axis],batch.positions[i+axis]);
 }
 return {min,max};
}

test('named downtown roads produce deterministic 3D streetlights, hydrants and street signs',async()=>{
 const {buildStreetFurnitureGeometry}=await modulePromise;
 const roads=collection(feature({st_postyp:'Street',st_name:'Main Street'}));
 const a=buildStreetFurnitureGeometry(roads,origin,()=>2);
 const b=buildStreetFurnitureGeometry(roads,origin,()=>2);
 assert.ok(a.metadata.streetlightCount>=3,a.metadata);
 assert.ok(a.metadata.hydrantCount>=2,a.metadata);
 assert.equal(a.metadata.streetSignCount,1,a.metadata);
 assert.deepEqual(a.metadata,b.metadata);
 assert.deepEqual(a.batches.streetlights.positions,b.batches.streetlights.positions);
 assert.deepEqual(a.batches.hydrants.indices,b.batches.hydrants.indices);
 assert.equal(a.metadata.state,'generated');
 assert.equal(a.metadata.dimensionsAreArtistic,true);
 assert.equal(a.metadata.surveyAuthority,false);
});

test('street furniture geometry has finite vertices and valid triangle indices',async()=>{
 const {buildStreetFurnitureGeometry}=await modulePromise;
 const result=buildStreetFurnitureGeometry(collection(
  feature({st_postyp:'Street',st_name:'Main Street'}),
  feature({st_postyp:'Road',st_name:'Ridge Road'},[[origin[0],origin[1]-.001],[origin[0],origin[1]+.001]])
 ),origin,()=>4);
 for(const batch of Object.values(result.batches))validateBatch(batch);
 assert.ok(result.batches.streetlights.positions.length>0);
 assert.ok(result.batches.lampLenses.positions.length>0);
 assert.ok(result.batches.hydrants.positions.length>0);
 assert.ok(result.batches.streetSigns.positions.length>0);
 assert.ok(result.batches.signFrames.positions.length>0);
 const lampBounds=bounds(result.batches.streetlights);
 assert.ok(lampBounds.min[1]>=3.99, lampBounds);
 assert.ok(lampBounds.max[1]<11);
 const first=result.batches.streetlights,indices=first.indices.slice(0,3);
 const p=indices.map(index=>first.positions.slice(index*3,index*3+3));
 const e1=p[1].map((value,i)=>value-p[0][i]),e2=p[2].map((value,i)=>value-p[0][i]);
 const normal=[e1[1]*e2[2]-e1[2]*e2[1],e1[2]*e2[0]-e1[0]*e2[2],e1[0]*e2[1]-e1[1]*e2[0]];
 assert.ok(normal[0]>0, {normal,indices});
});

test('driveways do not receive sidewalk furniture and every placement stays near the clipped road corridor',async()=>{
 const {buildStreetFurnitureGeometry}=await modulePromise;
 const driveway=buildStreetFurnitureGeometry(collection(feature({st_postyp:'Drive',st_name:'Private Drive'})),origin);
 assert.equal(driveway.metadata.streetlightCount,0);
 assert.equal(driveway.metadata.hydrantCount,0);
 assert.equal(driveway.metadata.streetSignCount,0);
 const crossing=collection(feature({st_postyp:'Street',st_name:'Edge Street'},
  [[lonAt(-900),origin[1]],[lonAt(900),origin[1]]]));
 const clipped=buildStreetFurnitureGeometry(crossing,origin,()=>0,{radiusMeters:100});
 assert.ok(clipped.metadata.streetlightCount>0);
 const b=bounds(clipped.batches.streetlights);
 assert.ok(Math.max(Math.abs(b.min[0]),Math.abs(b.max[0]))<120,b);
 assert.ok(Math.max(Math.abs(b.min[2]),Math.abs(b.max[2]))<20,b);
});

test('street-furniture geometry budget is enforced and invalid options are rejected',async()=>{
 const {buildStreetFurnitureGeometry}=await modulePromise;
 const roads=collection(feature({st_postyp:'Street',st_name:'Main Street'}));
 const limited=buildStreetFurnitureGeometry(roads,origin,()=>0,{maxGeneratedVertices:100});
 assert.ok(limited.metadata.generatedVertices<=100);
 assert.equal(limited.metadata.budgetExhausted,true);
 for(const batch of Object.values(limited.batches))validateBatch(batch);
 assert.throws(()=>buildStreetFurnitureGeometry(roads,origin,()=>0,{maxStreetlights:201}),/budget/);
 assert.throws(()=>buildStreetFurnitureGeometry(roads,origin,()=>0,{streetlightSpacing:2}),/budget/);
});

test('Babylon geography stage mounts street furniture as part of the street-context world layer',()=>{
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 assert.match(stage,/buildStreetFurnitureGeometry/);
 assert.match(stage,/Mount-Vernon-3D-streetlights/);
 assert.match(stage,/Mount-Vernon-3D-streetlight-lenses/);
 assert.match(stage,/Mount-Vernon-3D-fire-hydrants/);
 assert.match(stage,/Mount-Vernon-3D-street-name-signs/);
 assert.match(stage,/Mount-Vernon-3D-street-sign-frames/);
 assert.match(stage,/streetFurniture:streetFurnitureMetadata/);
 assert.match(stage,/streetlightMaterial\.dispose\(\)/);
 assert.match(stage,/STREET_FURNITURE_PROVENANCE/);
});
