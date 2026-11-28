'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('Scout creates a fully 3D companion with named articulated parts',async()=>{
 const {NullEngine,Scene}=await import('@babylonjs/core');
 const {createScoutCompanion}=await import('../babylon-preview/scout-companion.mjs');
 const engine=new NullEngine(),scene=new Scene(engine);
 const scout=createScoutCompanion(scene);
 assert.ok(scout.root&&scout.root.getChildMeshes().length>=10);
 assert.equal(scout.root.metadata.kind,'scout-companion');
 scout.dispose();scene.dispose();engine.dispose();
});

test('Scout follows behind the player with bounded smoothing and animated gait',async()=>{
 const {NullEngine,Scene,Vector3}=await import('@babylonjs/core');
 const {createScoutCompanion}=await import('../babylon-preview/scout-companion.mjs');
 const engine=new NullEngine(),scene=new Scene(engine);
 const scout=createScoutCompanion(scene,{followDistance:3,followSpeed:12});
 scout.update(.1,new Vector3(0,0,0),0);
 const first=scout.root.position.clone();
 for(let i=0;i<30;i++)scout.update(1/30,new Vector3(0,0,-10),0);
 const moved=scout.root.position.clone();
 assert.ok(moved.z<first.z-1);
 assert.ok(Number.isFinite(moved.x+moved.y+moved.z));
 const tail=scout.parts.tail.rotation.z;
 scout.update(.2,new Vector3(0,0,-10),0,{moving:true});
 assert.notEqual(scout.parts.tail.rotation.z,tail);
 scout.dispose();scene.dispose();engine.dispose();
});

test('Scout handles turns, stops and disposal without NaN transforms',async()=>{
 const {NullEngine,Scene,Vector3}=await import('@babylonjs/core');
 const {createScoutCompanion}=await import('../babylon-preview/scout-companion.mjs');
 const engine=new NullEngine(),scene=new Scene(engine);
 const scout=createScoutCompanion(scene);
 scout.update(.016,new Vector3(8,0,4),Math.PI/2,{moving:true});
 scout.update(.5,new Vector3(8,0,4),Math.PI/2,{moving:false});
 assert.ok([scout.root.position.x,scout.root.position.y,scout.root.position.z].every(Number.isFinite));
 scout.dispose();assert.equal(scout.root.isDisposed(),true);
 scene.dispose();engine.dispose();
});
