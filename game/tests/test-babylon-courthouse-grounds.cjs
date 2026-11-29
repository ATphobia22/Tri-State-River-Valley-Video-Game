'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const load=import(pathToFileURL(path.join(root,'babylon-preview','courthouse-grounds-contract.mjs')));

test('courthouse grounds plan is deterministic, bounded and terrain-aware',async()=>{
 const {buildCourthouseGroundsPlan,COURTHOUSE_GROUNDS_SPEC}=await load;
 const heightAtLocal=(x,z)=>.001*x+.002*z;
 const first=buildCourthouseGroundsPlan({heightAtLocal});
 const second=buildCourthouseGroundsPlan({heightAtLocal});
 assert.deepEqual(first,second);
 assert.equal(first.pavers.length,72);
 assert.equal(first.steps.length,4);
 assert.equal(first.lamps.length,4);
 assert.equal(first.benches.length,2);
 assert.equal(first.planters.length,2);
 assert.equal(first.flagpole.height,6);
 assert.equal(first.fallbackHeightSamples,0);
 assert.equal(first.surveyAuthority,false);
 for(const paver of first.pavers){
  assert.ok(paver.x>=-11&&paver.x<=11,paver);
  assert.ok(paver.z>=20&&paver.z<=30,paver);
  assert.ok(Number.isFinite(paver.y),paver);
 }
 for(let index=1;index<first.steps.length;index++)
  assert.ok(first.steps[index].y>first.steps[index-1].y,first.steps);
 assert.ok(first.landing.y>first.steps.at(-1).y);
 assert.ok(first.ramp.rotationX>0&&first.ramp.rotationX<Math.PI/4);
 assert.equal(COURTHOUSE_GROUNDS_SPEC.plaza.columns*COURTHOUSE_GROUNDS_SPEC.plaza.rows,72);
});

test('courthouse grounds uses bounded relative-height fallback without inventing survey authority',async()=>{
 const {buildCourthouseGroundsPlan}=await load;
 const plan=buildCourthouseGroundsPlan({heightAtLocal:()=>NaN});
 assert.equal(plan.fallbackHeightSamples,plan.pavers.length+plan.steps.length+1+1+
  plan.lamps.length+plan.benches.length+plan.planters.length+1);
 assert.ok(plan.pavers.every(item=>item.y===.08));
 assert.equal(plan.surveyAuthority,false);
});

test('Babylon courthouse grounds uses licensed PBR maps and instanced plaza details',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','courthouse-grounds.mjs'),'utf8');
 const geo=fs.readFileSync(path.join(root,'babylon-preview','geo-stage.mjs'),'utf8');
 assert.match(source,/Asphalt033_1K-JPG_Color/);
 assert.match(source,/Concrete049_1K-JPG_NormalGL/);
 assert.match(source,/Bricks097_1K-JPG_Color/);
 assert.match(source,/Wood099_1K-JPG_NormalGL/);
 assert.match(source,/thinInstanceSetBuffer/);
 assert.match(source,/courthouse-portico-accessible-ramp/);
 assert.match(source,/courthouse-square-lamp-poles/);
 assert.match(source,/courthouse-us-flag-stripe/);
 assert.match(source,/surveyAuthority:false/);
 assert.doesNotMatch(source,/https?:\/\//);
 assert.match(geo,/mountCourthouseGrounds/);
 assert.match(geo,/courthouseGrounds\?\.dispose/);
});
