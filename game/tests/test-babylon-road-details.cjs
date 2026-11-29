'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/road-details.mjs')).href);
const origin=[-87.8948209787,37.9318421575];
const lonAt=(meters)=>origin[0]+meters/(111320*Math.cos(origin[1]*Math.PI/180));
const latAt=(meters)=>origin[1]+meters/111320;
const localLine=(a,b)=>[[lonAt(a[0]),latAt(a[1])],[lonAt(b[0]),latAt(b[1])]];
const feature=(name,coordinates,type='Street')=>({type:'Feature',properties:{st_postyp:type,st_name:name},geometry:{type:'LineString',coordinates}});
const collection=(...features)=>({type:'FeatureCollection',features});
function validateBatch(batch){
 assert.equal(batch.positions.length%3,0);
 assert.equal(batch.indices.length%3,0);
 assert.ok(batch.positions.every(Number.isFinite));
 assert.ok(batch.indices.every(index=>Number.isSafeInteger(index)&&index>=0&&index<batch.positions.length/3));
}
function bounds(batch){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<batch.positions.length;i+=3)for(let axis=0;axis<3;axis++){
  min[axis]=Math.min(min[axis],batch.positions[i+axis]);
  max[axis]=Math.max(max[axis],batch.positions[i+axis]);
 }
 return {min,max};
}

test('downtown intersections generate deterministic zebra crossings, curb ramps and tactile warning pads',async()=>{
 const {buildRoadDetailsGeometry}=await modulePromise;
 const roads=collection(
  feature('Main',localLine([-120,0],[120,0])),
  feature('4th',localLine([0,-120],[0,120]))
 );
 const first=buildRoadDetailsGeometry(roads,origin,()=>2);
 const second=buildRoadDetailsGeometry(roads,origin,()=>2);
 assert.equal(first.metadata.intersectionCount,1,first.metadata);
 assert.equal(first.metadata.crosswalkCount,4,first.metadata);
 assert.equal(first.metadata.stripeCount,28,first.metadata);
 assert.equal(first.metadata.curbRampCount,8,first.metadata);
 assert.equal(first.metadata.tactilePadCount,8,first.metadata);
 assert.equal(first.metadata.tactileDotCount,120,first.metadata);
 assert.deepEqual(first.metadata,second.metadata);
 assert.deepEqual(first.batches.crosswalks.positions,second.batches.crosswalks.positions);
 assert.deepEqual(first.batches.tactile.indices,second.batches.tactile.indices);
 assert.equal(first.metadata.dimensionsAreArtistic,true);
 assert.equal(first.metadata.surveyAuthority,false);
});

test('parallel downtown streets receive bounded painted parking-stall geometry',async()=>{
 const {buildRoadDetailsGeometry}=await modulePromise;
 const roads=collection(feature('Main',localLine([-180,0],[180,0])));
 const result=buildRoadDetailsGeometry(roads,origin,()=>0,{maxParkingStalls:20});
 assert.ok(result.metadata.parkingStallCount>0,result.metadata);
 assert.ok(result.metadata.parkingStallCount<=20,result.metadata);
 assert.equal(result.metadata.parkingSegmentCount,1,result.metadata);
 assert.ok(result.batches.parking.positions.length>0);
 assert.equal(result.metadata.source,'Indiana-GIO-road-centerlines');
});

test('driveways and numbered routes do not receive crosswalk or parking art',async()=>{
 const {buildRoadDetailsGeometry}=await modulePromise;
 const roads=collection(
  feature('Private Drive',localLine([-180,0],[180,0]),'Drive'),
  feature('69',localLine([0,-180],[0,180]),'Road')
 );
 const result=buildRoadDetailsGeometry(roads,origin);
 assert.equal(result.metadata.intersectionCount,0,result.metadata);
 assert.equal(result.metadata.crosswalkCount,0,result.metadata);
 assert.equal(result.metadata.parkingStallCount,0,result.metadata);
});

test('all generated batches have finite vertices and valid triangle indices',async()=>{
 const {buildRoadDetailsGeometry}=await modulePromise;
 const roads=collection(
  feature('Main',localLine([-140,0],[140,0])),
  feature('4th',localLine([0,-140],[0,140])),
  feature('Water',localLine([-180,40],[180,40]))
 );
 const result=buildRoadDetailsGeometry(roads,origin,()=>4);
 for(const batch of Object.values(result.batches))validateBatch(batch);
 assert.ok(result.batches.crosswalks.positions.length>0);
 assert.ok(result.batches.parking.positions.length>0);
 assert.ok(result.batches.curbRamps.positions.length>0);
 assert.ok(result.batches.tactile.positions.length>0);
 assert.equal(result.intersections.length,2,result.intersections);
 assert.ok(result.intersections.every(item=>Number.isFinite(item.x)&&Number.isFinite(item.z)&&item.axes.length>=2));
 const ramp=bounds(result.batches.curbRamps);
 assert.ok(ramp.min[1]>=4.101 && ramp.max[1]<=4.156,ramp);
 const crossing=bounds(result.batches.crosswalks);
 assert.ok(crossing.min[1]>=4.112 && crossing.max[1]<=4.114,crossing);
});

test('intersection and generated-vertex budgets are enforced',async()=>{
 const {buildRoadDetailsGeometry}=await modulePromise;
 const roads=collection(
  feature('Main',localLine([-120,0],[120,0])),
  feature('4th',localLine([0,-120],[0,120]))
 );
 const limited=buildRoadDetailsGeometry(roads,origin,()=>0,{maxGeneratedVertices:100});
 assert.ok(limited.metadata.generatedVertices<=100,limited.metadata);
 assert.equal(limited.metadata.budgetExhausted,true,limited.metadata);
 for(const batch of Object.values(limited.batches))validateBatch(batch);
 assert.throws(()=>buildRoadDetailsGeometry(roads,origin,()=>0,{maxSegments:12001}),/budget/);
 assert.throws(()=>buildRoadDetailsGeometry(roads,origin,()=>0,{cellSize:2}),/budget/);
 assert.throws(()=>buildRoadDetailsGeometry(roads,origin,()=>0,{parkingStallLength:2}),/budget/);
});

test('road-detail meshes are mounted in the Babylon street-context layer with non-survey provenance',()=>{
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 assert.match(stage,/buildRoadDetailsGeometry/);
 assert.match(stage,/Mount-Vernon-3D-zebra-crosswalks/);
 assert.match(stage,/Mount-Vernon-3D-parallel-parking-stalls/);
 assert.match(stage,/Mount-Vernon-3D-curb-cut-ramps/);
 assert.match(stage,/Mount-Vernon-3D-tactile-warning-pads/);
 assert.match(stage,/roadDetails:roadDetailsMetadata/);
 assert.match(stage,/tactileMaterial\.dispose\(\)/);
 assert.match(stage,/ROAD_DETAILS_PROVENANCE/);
});

test('all road-detail triangles face upward so PBR lighting is correct from the street camera',async()=>{
 const {buildRoadDetailsGeometry}=await modulePromise;
 const roads=collection(
  feature('Main',localLine([-180,0],[180,0])),
  feature('4th',localLine([0,-180],[0,180]))
 );
 const result=buildRoadDetailsGeometry(roads,origin,()=>0);
 for(const [name,batch] of Object.entries(result.batches)){
  for(let i=0;i<batch.indices.length;i+=3){
   const ia=batch.indices[i]*3,ib=batch.indices[i+1]*3,ic=batch.indices[i+2]*3;
   const ax=batch.positions[ib]-batch.positions[ia],az=batch.positions[ib+2]-batch.positions[ia+2];
   const bx=batch.positions[ic]-batch.positions[ia],bz=batch.positions[ic+2]-batch.positions[ia+2];
   const normalY=az*bx-ax*bz;
   assert.ok(normalY>0,`${name} triangle ${i/3} has downward/degenerate winding: ${normalY}`);
  }
 }
});

test('spatial-hash cell-entry budget bounds long-segment indexing before allocating buckets',async()=>{
 const {buildRoadDetailsGeometry}=await modulePromise;
 const roads=collection(
  feature('Main',localLine([-120,0],[120,0])),
  feature('4th',localLine([0,-120],[0,120]))
 );
 const result=buildRoadDetailsGeometry(roads,origin,()=>0,{cellSize:8,maxGridCellEntries:50});
 assert.equal(result.metadata.gridBudgetExhausted,true,result.metadata);
 assert.equal(result.metadata.maxGridCellEntries,50,result.metadata);
 assert.ok(result.metadata.gridCellEntries<=50,result.metadata);
});
