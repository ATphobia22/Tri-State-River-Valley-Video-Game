const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const core=import('@babylonjs/core');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/vegetation-stage.mjs')).href);
const origin=[-87.8948209787,37.9318421575];
const R=6371008.8,RAD=Math.PI/180;
function wgs84(x,z){
 const latitude=origin[1]*RAD;
 return [origin[0]+x/(R*Math.cos(latitude))/RAD,origin[1]-z/R/RAD];
}
const roadLines=[[[-140,0,0],[140,0,0]]];
const flatGround=(x,z)=>Math.abs(x)<=200&&Math.abs(z)<=200?0:null;

test('roadside vegetation is deterministic, bounded and terrain-sampled',async()=>{
 const {buildVegetationPlan}=await modulePromise;
 const options={origin,roadLines,heightAtLocal:flatGround,maxTrees:100};
 const a=buildVegetationPlan(options),b=buildVegetationPlan(options);
 assert.deepEqual(a.placements,b.placements);
 assert.ok(a.counts.roadside>0,a.counts);
 assert.equal(a.counts.total,a.placements.length);
 assert.ok(a.counts.total<=100);
 assert.ok(a.placements.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)));
 assert.ok(a.placements.every(p=>Math.hypot(p.x,p.z)<=720));
 assert.equal(a.surveyAuthority,false);
 assert.match(a.detailTier,/LOD4/);
});

test('roadside trees avoid mapped building footprints',async()=>{
 const {buildVegetationPlan}=await modulePromise;
 const ring=[[-60,-60],[60,-60],[60,60],[-60,60],[-60,-60]].map(([x,z])=>wgs84(x,z));
 const buildingFeatures=[{geometry:{type:'Polygon',coordinates:[ring]}}];
 const plan=buildVegetationPlan({origin,roadLines,buildingFeatures,heightAtLocal:flatGround,maxTrees:100});
 assert.ok(plan.counts.roadside>0,plan.counts);
 for(const p of plan.placements){
  assert.ok(!(p.x>-60&&p.x<60&&p.z>-60&&p.z<60),p);
 }
});

test('terrain sampler excludes roadside candidates outside the available DEM',async()=>{
 const {buildVegetationPlan}=await modulePromise;
 const heightAtLocal=(x,z)=>Math.abs(x)<=35&&Math.abs(z)<=20?4:null;
 const plan=buildVegetationPlan({origin,roadLines,heightAtLocal,maxTrees:100});
 assert.ok(plan.counts.total>0,plan.counts);
 assert.ok(plan.placements.every(p=>Math.abs(p.x)<=35&&Math.abs(p.z)<=20),plan.placements);
 assert.ok(plan.placements.every(p=>p.y===4));
});

test('river mesh boundary edges create riparian trees outside the water polygon',async()=>{
 const [{buildVegetationPlan},{Matrix}]=await Promise.all([modulePromise,core]);
 const positions=new Float32Array([-30,0,-30,30,0,-30,30,0,30,-30,0,30]);
 const indices=new Uint16Array([0,1,2,0,2,3]);
 const riverMesh={
  getVerticesData:()=>positions,getIndices:()=>indices,
  computeWorldMatrix:()=>Matrix.Identity()
 };
 const plan=buildVegetationPlan({origin,riverMeshes:[riverMesh],heightAtLocal:()=>0,maxTrees:100});
 assert.ok(plan.counts.riparian>0,plan.counts);
 assert.ok(plan.placements.every(p=>Math.hypot(p.x,p.z)>30),plan.placements);
 assert.equal(plan.counts.roadside,0);
});

test('Babylon vegetation stage builds six instanced PBR meshes and adapts density',async()=>{
 const [{mountVegetationStage},{NullEngine,Scene}]=await Promise.all([modulePromise,core]);
 const engine=new NullEngine(),scene=new Scene(engine);
 const stage=mountVegetationStage(scene,{origin,roadLines,heightAtLocal:flatGround,maxTrees:100,density:1});
 try{
  const full=stage.metadata;
  assert.equal(full.state,'loaded');
  assert.ok(full.treeCount>0,full);
  assert.equal(full.drawCalls,6);
  assert.equal(scene.meshes.length,6);
  const reduced=stage.setDensity(.25);
  assert.ok(reduced<full.treeCount);
  assert.equal(stage.metadata.density,.25);
  assert.equal(stage.metadata.visibleTreeCount,reduced);
  assert.equal(stage.metadata.surveyAuthority,false);
 }finally{
  stage.dispose();scene.dispose();engine.dispose();
 }
});

test('geographic stage mounts, reports and disposes the Babylon vegetation stage',()=>{
 const fs=require('node:fs');
 const geo=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 const regional=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/regional-world.mjs'),'utf8');
 const browser=fs.readFileSync(path.resolve(__dirname,'browser_babylon_webgl2.py'),'utf8');
 assert.match(geo,/mountVegetationStage/);
 assert.match(geo,/riverMeshes:regional\.riverMeshList/);
 assert.match(geo,/buildingFeatures:buildings\.features/);
 assert.match(geo,/vegetation\?\.setDensity/);
 assert.match(geo,/vegetation\?\.dispose/);
 assert.match(regional,/get riverMeshList\(\)\{return riverMeshes\.slice\(\);?\}/);
 assert.match(browser,/roadsideTreeCount/);
 assert.match(geo,/maxTrees:120/);
 assert.match(fs.readFileSync(path.resolve(__dirname,'../babylon-preview/vegetation-stage.mjs'),'utf8'),/segments:8/);
});
