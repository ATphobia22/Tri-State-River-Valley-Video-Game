const test=require('node:test');
const assert=require('node:assert/strict');
test('closed convex footprint becomes bounded artistic mesh',async()=>{
 const {buildingMasses}=await import('../babylon-preview/building-masses.mjs');
 const ring=[[0,0],[.0001,0],[.0001,.0001],[0,.0001],[0,0]];
 const feature={geometry:{type:'Polygon',coordinates:[ring]}};
 const collection={features:[feature,feature]};
 const [mass]=buildingMasses(collection,[0,0],{limit:1});
 assert.equal(buildingMasses(collection,[0,0],{limit:1}).length,1);
 assert.equal(mass.positions.length,60);
 assert.equal(mass.indices.length,30);
 assert.ok(mass.indices.every(i=>i>=0&&i<mass.positions.length/3));
 assert.equal(mass.provenance,'artistic-estimated-height');
 assert.equal(buildingMasses(collection,[1,1]).length,0);
 assert.equal(buildingMasses({features:[{geometry:{type:'Polygon',coordinates:[ring,ring]}}]},[0,0]).length,0);
});

test('explicit gable and metal roof tags produce bounded pitched roof geometry',async()=>{
 const {buildingMasses}=await import('../babylon-preview/building-masses.mjs');
 const ring=[[0,0],[.0002,0],[.0002,.0001],[0,.0001],[0,0]];
 const feature={geometry:{type:'Polygon',coordinates:[ring]},properties:{'roof:shape':'gabled','roof:material':'standing seam metal'}};
 const [mass]=buildingMasses({features:[feature]},[0,0]);
 assert.equal(mass.roof.style,'gable');
 assert.equal(mass.roof.material,'metal');
 assert.ok(mass.roof.rise>.5);
 assert.ok(mass.roof.positions.length>=18);
 assert.ok(mass.roof.indices.length>=6);
 assert.ok(mass.roof.indices.every(index=>index>=0&&index<mass.roof.positions.length/3));
 const roofHeights=mass.roof.positions.filter((_,index)=>index%3===1);
 assert.ok(Math.max(...roofHeights)>mass.height+.5);
 assert.equal(mass.roof.provenance,'artistic-roof-form-from-footprint');
});

test('flat and parapet roofs add bounded roof caps, parapets and HVAC details',async()=>{
 const {buildingMasses}=await import('../babylon-preview/building-masses.mjs');
 const ring=[[0,0],[.0002,0],[.0002,.0001],[0,.0001],[0,0]];
 const make=shape=>buildingMasses({features:[{geometry:{type:'Polygon',coordinates:[ring]},properties:{'roof:shape':shape}}]},[0,0])[0];
 const flat=make('flat'),parapet=make('parapet');
 assert.equal(flat.roof.style,'flat');assert.equal(flat.roof.material,'membrane');
 assert.equal(parapet.roof.style,'parapet');
 assert.ok(flat.roof.details.boxCount>=2);
 assert.ok(parapet.roof.details.boxCount>flat.roof.details.boxCount);
 assert.equal(parapet.roof.features.parapetCopingSegments,4);
 for(const mass of [flat,parapet]){
  assert.ok(mass.roof.positions.length>=12);
  assert.ok(mass.roof.indices.every(index=>index>=0&&index<mass.roof.positions.length/3));
  assert.ok(mass.roof.details.indices.every(index=>index>=0&&index<mass.roof.details.positions.length/3));
 }
});

test('untagged roof variation is deterministic and stays within the local material palette',async()=>{
 const {buildingMasses}=await import('../babylon-preview/building-masses.mjs');
 const ring=[[0,0],[.0002,0],[.0002,.0001],[0,.0001],[0,0]];
 const collection={features:[{geometry:{type:'Polygon',coordinates:[ring]}}]};
 const first=buildingMasses(collection,[0,0])[0],second=buildingMasses(collection,[0,0])[0];
 assert.equal(first.roof.style,second.roof.style);
 assert.equal(first.roof.material,second.roof.material);
 assert.deepEqual(first.roof.positions,second.roof.positions);
 assert.ok(['flat','parapet','gable','hip','shed'].includes(first.roof.style));
 assert.ok(['asphalt-shingle','slate','metal','clay-tile','membrane'].includes(first.roof.material));
});

test('Babylon geographic stage mounts MV thin-instance roofs into the existing buildings visibility layer',()=>{
 const fs=require('node:fs');
 const stage=fs.readFileSync(require('node:path').resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 const buildings=fs.readFileSync(require('node:path').resolve(__dirname,'../babylon-preview/mv-buildings.mjs'),'utf8');
 assert.match(buildings,/mv-roofs-/);
 assert.match(buildings,/ROOF_SKINS/);
 assert.match(stage,/mvBuildings/);
 assert.match(stage,/mvRoofSkins/);
 assert.match(stage,/roofDetailMaterial\.dispose\(\)/);
 assert.match(stage,/LOD4/);
});
