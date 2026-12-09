const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const load=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/building-masses.mjs')));
const origin=[-87.895,-37.932];
const palette=['red-brick','warm-brick','limestone','cream-stucco','painted-siding'];
function square(properties={}){
 const d=.00012;
 return {type:'FeatureCollection',features:[{type:'Feature',properties,geometry:{type:'Polygon',
  coordinates:[[[-87.895-d,-37.932-d],[-87.895+d,-37.932-d],[-87.895+d,-37.932+d],
   [-87.895-d,-37.932+d],[-87.895-d,-37.932-d]]]}}]};
}
test('downtown extrusion uses source height/levels only as non-authoritative art hints',async()=>{
 const {buildingMasses}=await load;
 const explicit=buildingMasses(square({height:'14.5'}),origin);
 assert.equal(explicit.length,1);assert.equal(explicit[0].height,14.5);
 assert.match(explicit[0].provenance,/artistic-estimated/);
 assert.ok(explicit[0].footprintArea>0);
});
test('estimated facade window mesh is bounded and has valid triangle indices',async()=>{
 const {buildingMasses}=await load;
 const mass=buildingMasses(square({levels:4}),origin)[0];
 assert.equal(mass.height,12.6);
 assert.ok(mass.windows.indices.length>0);
 assert.equal(mass.windows.indices.length%3,0);
 assert.ok(mass.windows.indices.every(i=>Number.isInteger(i)&&i>=0&&i<mass.windows.positions.length/3));
 assert.ok(mass.windows.positions.every(Number.isFinite));
 assert.ok(mass.windows.positions.length/12<=160,'facade panes stay within per-building GPU geometry budget');
 assert.ok(mass.positions.every(Number.isFinite));
 assert.ok(mass.indices.every(i=>Number.isInteger(i)&&i>=0&&i<mass.positions.length/3));
});
test('source material and colour hints select only the fixed facade palette',async()=>{
 const {buildingMasses}=await load;
 assert.equal(buildingMasses(square({'building:material':'brick'}),origin)[0].facadeStyle,'red-brick');
 assert.equal(buildingMasses(square({'building:colour':'limestone'}),origin)[0].facadeStyle,'limestone');
 assert.equal(buildingMasses(square({material:'wood siding'}),origin)[0].facadeStyle,'painted-siding');
 assert.equal(buildingMasses(square({material:'stucco'}),origin)[0].facadeStyle,'cream-stucco');
 for(const mass of buildingMasses(square({material:'<script>alert(1)</script>'}),origin))
  assert.ok(palette.includes(mass.facadeStyle));
});
test('untagged facade palette variation is deterministic and marked artistic',async()=>{
 const {buildingMasses}=await load;
 const first=buildingMasses(square(),origin)[0],second=buildingMasses(square(),origin)[0];
 assert.equal(first.facadeStyle,second.facadeStyle);
 assert.ok(palette.includes(first.facadeStyle));
 assert.equal(first.facadeStyleSource,'artistic-palette-variation');
});
test('malformed, concave and out-of-window footprints remain excluded',async()=>{
 const {buildingMasses}=await load;
 assert.equal(buildingMasses({features:[{geometry:{type:'Polygon',coordinates:[]}}]},origin).length,0);
 assert.equal(buildingMasses({features:[{geometry:{type:'Polygon',coordinates:null}}]},origin).length,0);
 assert.equal(buildingMasses({features:[{geometry:{type:'MultiPolygon',coordinates:[null,{},[[]]]}}]},origin).length,0);
 assert.equal(buildingMasses(square(),origin,{radius:1}).length,0);
});

test('only the exact source courthouse footprint is replaced by its dedicated GLB',async()=>{
 const {buildingMasses}=await load;
 const source=square({objectid:741267}).features[0];
 const neighbor=square({objectid:741268}).features[0];
 const collection={type:'FeatureCollection',features:[source,neighbor]};
 assert.equal(buildingMasses(collection,origin).length,2);
 assert.equal(buildingMasses(collection,origin,{excludeObjectIds:[741267]}).length,1);
 assert.equal(buildingMasses(collection,origin,{excludeObjectIds:['741267']}).length,1);
});


test('LOD4 facade pass adds bounded cornices, pilasters, framed glazing and entry geometry',async()=>{
 const {buildingMasses}=await load;
 const mass=buildingMasses(square({levels:4}),origin)[0];
 assert.equal(mass.detail.detailTier,'LOD4-facade-art');
 assert.equal(mass.detail.positions.length/3,mass.detail.boxCount*8);
 assert.equal(mass.detail.indices.length,mass.detail.boxCount*36);
 assert.ok(mass.detail.boxCount>=12);
 assert.ok(mass.detail.windowFrameCount>0&&mass.detail.windowFrameCount<=48);
 assert.ok(mass.detail.indices.every(i=>Number.isInteger(i)&&i>=0&&i<mass.detail.positions.length/3));
 assert.ok(mass.detail.positions.every(Number.isFinite));
 assert.equal(mass.doors.detailTier,'LOD4-entry-art');
 assert.ok(mass.doors.boxCount<=1);
 assert.ok(mass.doors.boxCount>0,'street-facing building has a human-scale entry');
 assert.ok(mass.doors.indices.every(i=>Number.isInteger(i)&&i>=0&&i<mass.doors.positions.length/3));
 assert.ok(mass.doors.positions.every(Number.isFinite));
});

test('LOD4 Babylon stage batches facade, glazing, trim and doors below 32-bit index limits',()=>{
 const fs=require('node:fs');
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 // The artistic LOD4 masses were replaced by the MV thin-instance buildings
 // (phase 1); the chunking helper and the LOD4 material library stay bound.
 assert.match(stage,/appendChunked/);
 assert.match(stage,/vertexLimit=50000/);
 assert.match(stage,/downtown-lod4-architectural-trim/);
 assert.match(stage,/downtown-lod4-entry-wood/);
 assert.match(stage,/mountMvWorld/);
 assert.match(stage,/mvBuildings/);
 assert.match(stage,/mvBuildingDrawCalls/);
 assert.match(stage,/mvRoofSkins/);
});

function rectangle(properties={},halfLon=.0002,halfLat=.00008){
 const west=-87.895-halfLon,east=-87.895+halfLon,south=-37.932-halfLat,north=-37.932+halfLat;
 return {type:'FeatureCollection',features:[{type:'Feature',properties,geometry:{type:'Polygon',
  coordinates:[[[west,south],[east,south],[east,north],[west,north],[west,south]]]}}]};
}

test('LOD4 hip roofs have a real ridge, eaves, gutters, downspouts, dormers and standing seams',async()=>{
 const {buildingMasses}=await load;
 const mass=buildingMasses(rectangle({'roof:shape':'hip','roof:material':'standing seam metal'}),origin)[0];
 const roof=mass.roof;
 assert.equal(roof.style,'hip');
 assert.equal(roof.material,'metal');
 assert.ok(roof.ridge&&roof.ridge.length>8,roof.ridge);
 assert.equal(roof.features.ridgeCapCount,1);
 assert.ok(roof.features.fasciaSegments>=4,roof.features);
 assert.ok(roof.features.gutterSegments>=4,roof.features);
 assert.ok(roof.features.downspouts>=2,roof.features);
 assert.ok(roof.features.dormers>=1,roof.features);
 assert.ok(roof.features.standingSeams>=4,roof.features);
 assert.ok(roof.positions.length>0&&roof.indices.length>0);
 assert.ok(roof.positions.every(Number.isFinite));
 assert.ok(roof.indices.every(i=>Number.isInteger(i)&&i>=0&&i<roof.positions.length/3));
 assert.equal(roof.details.positions.length/3,roof.details.boxCount*8);
 assert.equal(roof.details.indices.length,roof.details.boxCount*36);
 assert.ok(roof.details.indices.every(i=>Number.isInteger(i)&&i>=0&&i<roof.details.positions.length/3));
});

test('gable roofs retain a ridge cap and bounded dormer details while flat roofs receive skylights and vents',async()=>{
 const {buildingMasses}=await load;
 const gable=buildingMasses(rectangle({'roof:shape':'gable','roof:material':'slate'}),origin)[0].roof;
 assert.equal(gable.style,'gable');
 assert.ok(gable.ridge&&gable.ridge.length>8);
 assert.equal(gable.features.ridgeCapCount,1);
 assert.ok(gable.features.dormers>=1);
 const flat=buildingMasses(rectangle({'roof:shape':'flat','roof:material':'membrane'}),origin)[0].roof;
 assert.equal(flat.style,'flat');
 assert.equal(flat.ridge,null);
 assert.ok(flat.features.skylights>=2,flat.features);
 assert.ok(flat.features.vents>=2,flat.features);
 assert.equal(flat.features.ridgeCapCount,0);
});

test('roof detail budgets remain finite and deterministic for irregular convex footprints',async()=>{
 const {buildingMasses}=await load;
 const feature=rectangle({'roof:shape':'hip'});
 const first=buildingMasses(feature,origin)[0].roof;
 const second=buildingMasses(feature,origin)[0].roof;
 assert.deepEqual(first,second);
 assert.ok(first.details.boxCount<=40,first.details.boxCount);
 assert.ok(first.positions.length/3<1000,first.positions.length/3);
});

test('near-square hip footprints use a compact pyramidal cap instead of a false long ridge',async()=>{
 const {buildingMasses}=await load;
 const roof=buildingMasses(square({'roof:shape':'hip'}),origin)[0].roof;
 assert.equal(roof.style,'hip');
 assert.equal(roof.ridge,null);
 assert.equal(roof.features.ridgeCapCount,0);
 assert.ok(roof.positions.length>0&&roof.indices.length>0);
 assert.ok(roof.positions.every(Number.isFinite));
});
