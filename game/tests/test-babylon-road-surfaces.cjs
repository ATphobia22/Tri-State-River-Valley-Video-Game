'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/road-surfaces.mjs')).href);
const origin=[-87.8948209787,37.9318421575];
const line=[[origin[0]-.00005,origin[1]],[origin[0]+.00005,origin[1]]];
const collection=(properties,coordinates=line)=>({features:[{type:'Feature',properties,geometry:{type:'LineString',coordinates}}]});
function firstRoadWidth(result){
 const p=result.road.chunks[0].positions;
 return Math.hypot(p[0]-p[3],p[2]-p[5]);
}
function validateBatch(batch){
 for(const chunk of batch.chunks){
  assert.equal(chunk.positions.length%3,0);
  assert.equal(chunk.uvs.length,(chunk.positions.length/3)*2);
  assert.ok(chunk.positions.every(Number.isFinite));
  assert.ok(chunk.uvs.every(Number.isFinite));
  assert.ok(chunk.indices.every(index=>Number.isSafeInteger(index)&&index>=0&&index<chunk.positions.length/3));
 }
}

test('road classes generate deterministic artistic carriageway widths',async()=>{
 const {buildRoadSurfaceGeometry}=await modulePromise;
 const street=buildRoadSurfaceGeometry(collection({st_postyp:'Street',st_name:'Main'}),origin);
 const localRoad=buildRoadSurfaceGeometry(collection({st_postyp:'Road',st_name:'Country Club'}),origin);
 const route=buildRoadSurfaceGeometry(collection({st_postyp:null,st_name:'69'}),origin);
 const drive=buildRoadSurfaceGeometry(collection({st_postyp:'Drive',st_name:'Tanglewood'}),origin);
 assert.ok(Math.abs(firstRoadWidth(street)-7.2)<.02);
 assert.ok(Math.abs(firstRoadWidth(localRoad)-7.8)<.02);
 assert.ok(Math.abs(firstRoadWidth(route)-8.6)<.02);
 assert.ok(Math.abs(firstRoadWidth(drive)-4.2)<.02);
 assert.equal(street.metadata.widthsAreArtistic,true);
 assert.equal(street.metadata.surveyAuthority,false);
});

test('street corridors create asphalt, two sidewalks, curb tops and curb faces',async()=>{
 const {buildRoadSurfaceGeometry}=await modulePromise;
 const result=buildRoadSurfaceGeometry(collection({st_postyp:'Street',st_name:'Main'}),origin);
 assert.equal(result.metadata.featureCount,1);
 assert.equal(result.metadata.pathCount,1);
 assert.equal(result.metadata.roadSegments,1);
 assert.equal(result.metadata.sidewalkSegments,2);
 assert.equal(result.metadata.curbSegments,2);
 assert.equal(result.road.quadCount,1);
 assert.equal(result.sidewalk.quadCount,2);
 assert.equal(result.curb.quadCount,4);
 assert.equal(result.markings.quadCount,0);
 for(const batch of Object.values(result).filter(value=>value&&Array.isArray(value.chunks)))validateBatch(batch);
});

test('road surfaces sample the relative terrain at every band height',async()=>{
 const {buildRoadSurfaceGeometry}=await modulePromise;
 const result=buildRoadSurfaceGeometry(collection({st_postyp:'Street'}),origin,()=>3);
 assert.ok(Math.abs(result.road.chunks[0].positions[1]-3.085)<1e-6);
 assert.ok(Math.abs(result.sidewalk.chunks[0].positions[1]-3.155)<1e-6);
 assert.ok(Math.abs(result.curb.chunks[0].positions[1]-3.205)<1e-6);
 assert.equal(result.metadata.terrainDraped,true);
 const flatFallback=buildRoadSurfaceGeometry(collection({st_postyp:'Street'}),origin,()=>0,{terrainDraped:false});
 assert.equal(flatFallback.metadata.terrainDraped,false);
});

test('numbered state routes receive bounded dashed lane markings',async()=>{
 const {buildRoadSurfaceGeometry}=await modulePromise;
 const longLine=[[origin[0]-.0007,origin[1]],[origin[0]+.0007,origin[1]]];
 const result=buildRoadSurfaceGeometry(collection({st_postyp:null,st_name:'69'},longLine),origin);
 assert.ok(result.markings.quadCount>0);
 assert.ok(result.markings.quadCount<20);
 assert.ok(result.metadata.generatedVertices<=90000);
});

test('driveways omit sidewalks and route geometry is clipped to the local game radius',async()=>{
 const {buildRoadSurfaceGeometry}=await modulePromise;
 const driveway=buildRoadSurfaceGeometry(collection({st_postyp:'Drive'}),origin);
 assert.equal(driveway.sidewalk.quadCount,0);
 assert.equal(driveway.curb.quadCount,0);
 const crossing=[[origin[0]-.02,origin[1]],[origin[0]+.02,origin[1]]];
 const clipped=buildRoadSurfaceGeometry(collection({st_postyp:'Street'},crossing),origin,()=>0,{radiusMeters:100});
 assert.equal(clipped.metadata.centerlineVertices,2);
 const xs=[];
 for(const chunk of clipped.road.chunks)for(let i=0;i<chunk.positions.length;i+=3)xs.push(chunk.positions[i]);
 assert.ok(Math.max(...xs)<110);
 assert.ok(Math.min(...xs)>-110);
});

test('geometry budgets cap output and malformed budgets are rejected',async()=>{
 const {buildRoadSurfaceGeometry}=await modulePromise;
 const roads={features:Array.from({length:8},(_,i)=>({
  properties:{st_postyp:'Street',st_name:String(i)},
  geometry:{type:'LineString',coordinates:[[origin[0],origin[1]+i*.00001],[origin[0]+.0001,origin[1]+i*.00001]]}
 }))};
 const limited=buildRoadSurfaceGeometry(roads,origin,()=>0,{maxGeneratedVertices:100});
 assert.ok(limited.metadata.generatedVertices<=100);
 assert.equal(limited.metadata.budgetExhausted,true);
 for(const batch of [limited.road,limited.sidewalk,limited.curb,limited.markings])validateBatch(batch);
 assert.throws(()=>buildRoadSurfaceGeometry(roads,origin,()=>0,{maxCenterlineVertices:50001}),/budget/);
 assert.throws(()=>buildRoadSurfaceGeometry(roads,origin,0),/budget/);
});

test('Babylon geography stage mounts MV draped road ribbons at true OSM class widths instead of GeoJSON corridors',()=>{
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 const world=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/mv-world.mjs'),'utf8');
 const roads=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/mv-roads.mjs'),'utf8');
 assert.match(stage,/mountMvWorld/);
 assert.match(world,/mountMvRoads/);
 assert.match(roads,/buildRibbonGeometry/);
 assert.match(roads,/ROAD_WIDTHS_M/);
 assert.match(roads,/makeAsphaltTexture/);
 assert.match(roads,/mv-roads-class-/);
 assert.match(roads,/mv-sidewalks-downtown/);
 assert.match(roads,/mv-road-asphalt-marked/);
 assert.match(stage,/roadSurfaces:roadSurfaceMetadata/);
 assert.doesNotMatch(stage,/buildRoadSurfaceGeometry/);
 assert.doesNotMatch(stage,/Mount-Vernon-3D-asphalt-road/);
 assert.doesNotMatch(stage,/addLines\('Mount-Vernon-street-centerline-context'/);
});
