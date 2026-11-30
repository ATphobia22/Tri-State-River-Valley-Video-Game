const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const load=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/jump-controller.mjs')).href);
test('jump has a fixed-step rise, apex, descent and grounded landing',async()=>{
 const {createJumpController}=await load,jump=createJumpController();
 assert.deepEqual(jump.snapshot(),{state:'grounded',height:0,velocity:0,grounded:true});
 assert.equal(jump.requestJump(),true);
 assert.equal(jump.requestJump(),false,'airborne player cannot double-jump');
 let peak=0;
 for(let i=0;i<120;i++){const state=jump.step(1/60);peak=Math.max(peak,state.height);}
 assert.ok(peak>1.3&&peak<1.6,'jump apex is approximately 1.44 m');
 assert.deepEqual(jump.snapshot(),{state:'grounded',height:0,velocity:0,grounded:true});
});
test('fixed-step integration is frame-partition independent',async()=>{
 const {createJumpController}=await load;
 const a=createJumpController(),b=createJumpController();
 a.requestJump();b.requestJump();a.step(.1);
 for(let i=0;i<6;i++)b.step(1/60);
 assert.ok(Math.abs(a.snapshot().height-b.snapshot().height)<1e-9);
 assert.ok(Math.abs(a.snapshot().velocity-b.snapshot().velocity)<1e-9);
});
test('invalid frame deltas do not poison jump state and collision can force landing',async()=>{
 const {createJumpController}=await load,jump=createJumpController();
 jump.requestJump();const before=jump.snapshot();
 jump.step(NaN);jump.step(-1);jump.step(Infinity);
 assert.deepEqual(jump.snapshot(),before);
 assert.equal(jump.land().grounded,true);
 assert.deepEqual(jump.snapshot(),{state:'grounded',height:0,velocity:0,grounded:true});
});
test('invalid jump tuning is rejected instead of producing NaN motion',async()=>{
 const {createJumpController}=await load;
 assert.throws(()=>createJumpController({gravity:0}),/configuration/);
 assert.throws(()=>createJumpController({initialVelocity:-1}),/configuration/);
});
