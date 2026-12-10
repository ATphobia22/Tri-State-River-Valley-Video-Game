'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const core=require('../babylon-preview/core.js');
const skills=require('../babylon-preview/gameplay-skills.js');
const world=require('../babylon-preview/world-rules.cjs');
const sessionPromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/shared-activities.mjs')).href);
function memoryStorage(){const values=new Map();return {
 getItem:key=>values.has(key)?values.get(key):null,
 setItem:(key,value)=>values.set(key,String(value)),
 removeItem:key=>values.delete(key),
 dump:()=>Object.fromEntries(values)
};}
const make=(storage,slot=0)=>sessionPromise.then(({createActivitySession})=>
 createActivitySession({core,skills,world,storage,slot,clock:()=>1000}));
test('Babylon exposes all six canonical ValleyCore quest destinations',async()=>{
 const session=await make(memoryStorage());
 for(const waypoint of ['courthouse','pier','farm','grove','dock','trail']){
  const result=session.discover(waypoint);
  assert.equal(result.result,'completed',waypoint);
 }
 const save=session.snapshot().save;
 assert.equal(save.completed.length,6);
 assert.deepEqual(new Set(save.completed),new Set(core.STOPS.map(stop=>stop.id)));
 assert.equal(save.coins,core.STOPS.reduce((sum,stop)=>sum+stop.reward,0));
});
test('three Babylon save slots remain isolated and reopen with their own progress',async()=>{
 const storage=memoryStorage();
 const slot0=await make(storage,0),slot1=await make(storage,1),slot2=await make(storage,2);
 assert.equal(slot0.setTime(8),true);
 assert.equal(slot1.setTime(19),true);
 assert.equal(slot2.setTime(22),true);
 slot0.discover('courthouse');
 slot1.discover('dock');
 slot2.discover('trail');
 assert.deepEqual(Object.keys(storage.dump()).sort(),[
  'river-family-adventure-v1-slot-0','river-family-adventure-v1-slot-1','river-family-adventure-v1-slot-2'
 ]);
 const reopened0=await make(storage,0),reopened1=await make(storage,1),reopened2=await make(storage,2);
 assert.equal(reopened0.snapshot().save.time,8);
 assert.equal(reopened1.snapshot().save.time,19);
 assert.equal(reopened2.snapshot().save.time,22);
 assert.deepEqual(reopened0.snapshot().save.completed,['courthouse']);
 assert.deepEqual(reopened1.snapshot().save.completed,['dock']);
 assert.deepEqual(reopened2.snapshot().save.completed,['trail']);
});
test('season, weather, region visits, homestead and companion state persist through canonical core rules',async()=>{
 const storage=memoryStorage();
 const seeded=core.freshSave('Family Explorer');seeded.coins=500;
 storage.setItem('river-family-adventure-v1-slot-1',JSON.stringify(seeded));
 const session=await make(storage,1);
 assert.deepEqual(session.setEnvironment({season:'autumn',weather:'rain'}),{
  result:'updated',season:'autumn',weather:'rain',region:'mount-vernon'
 });
 const region=session.visitRegion('new-harmony');
 assert.equal(region.result,'discovered');
 const house=session.buildHomestead();
 assert.equal(house.result,'built');
 assert.equal(session.setPet(false),false);
 assert.equal(session.setMuted(true),true);
 assert.equal(session.setTime(21),true);
 const save=session.snapshot().save;
 assert.equal(save.season,'autumn');
 assert.equal(save.weather,'rain');
 assert.equal(save.countyRegion,'new-harmony');
 assert.ok(save.countyVisited.includes('new-harmony'));
 assert.equal(save.homestead,true);
 assert.equal(save.pet,false);
 assert.equal(save.muted,true);
 assert.equal(save.time,21);
 assert.equal(save.worldSimulation.events.at(-1).region,'new-harmony');
 const reopened=await make(storage,1);
 assert.equal(reopened.snapshot().save.homestead,true);
 assert.equal(reopened.snapshot().save.season,'autumn');
 assert.equal(reopened.snapshot().save.worldSimulation.events.length,2);
});
test('environment and save APIs reject malformed state without corrupting progress',async()=>{
 const session=await make(memoryStorage());
 assert.equal(session.setTime(24),false);
 assert.equal(session.setTime(NaN),false);
 assert.equal(session.setEnvironment({season:'monsoon',weather:'snow'}).result,'invalid');
 assert.equal(session.visitRegion('not-a-posey-region').result,'invalid');
 assert.equal(session.setMode('fly'),false);
 assert.equal(session.snapshot().save.season,'summer');
 assert.equal(session.snapshot().save.weather,'clear');
});

test('Babylon playable map exposes six canonical landmark quests with walkable game-art placements',async()=>{
 const {STOPS,createAdventure,isGamePositionWalkable}=await import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/gameplay.mjs')).href);
 assert.deepEqual(STOPS.map(stop=>stop.id),['courthouse','pier','grove','farm','dock','trail']);
 const adventure=createAdventure();
 for(const stop of STOPS){
  assert.equal(isGamePositionWalkable(stop.x,stop.z),true,stop);
  assert.equal(adventure.setPosition(stop.x,stop.z),true,stop);
  assert.equal(adventure.discover(stop.id).ok,true,stop);
 }
 assert.equal(adventure.snapshot().discovered.length,6);
 assert.equal(adventure.snapshot().total,6);
});

test('Babylon save-slot parity preserves courthouse transitions, save slots and delayed Havok capsule readiness',async()=>{
 const fs=require('node:fs'),root=path.resolve(__dirname,'../babylon-preview');
 const playable=fs.readFileSync(path.join(root,'playable.mjs'),'utf8');
 const {createAdventure}=await import(pathToFileURL(path.join(root,'gameplay.mjs')).href);
 const adventure=createAdventure();
 assert.equal(typeof adventure.setInteriorPosition,'function');
 assert.equal(typeof adventure.setSaveSlot,'function');
 assert.equal(typeof adventure.setWorldObstacles,'function');
 assert.match(playable,/const setPortalPosition=transition\.action==='enter'\?game\.setInteriorPosition:game\.setPosition/);
 assert.match(playable,/if\(currentPhysics && Number\.isFinite\(currentPhysics\.y\)\)/);
 assert.match(playable,/first Havok step can publish the capsule position one frame after creation/);
 assert.doesNotMatch(playable,/const moved=physicsCharacterController\.getPosition\(\);\s*if\(!moved\)\{physicsCharacterController\.dispose\(\)/);
});;

test('Babylon UI wires save-slot, season, weather, regional travel and homestead controls',()=>{
 const html=fs.readFileSync(path.resolve(__dirname,'../babylon-preview.html'),'utf8');
 const ui=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/activities-ui.mjs'),'utf8');
 const geo=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 for(const id of ['save-slot','world-season','world-weather','world-time','county-region',
  'region-travel','homestead-build','pet-toggle'])assert.match(html,new RegExp('id="'+id+'"'));
 for(const api of ['setEnvironment','visitRegion','buildHomestead','setPet','setTime'])
  assert.match(ui,new RegExp('session\\.'+api));
 assert.match(ui,/saveSlot:activeSlot/);
 assert.match(ui,/river-valley-environment-change/);
 assert.match(geo,/addEventListener\('river-valley-environment-change',environmentListener\)/);
 assert.match(geo,/removeEventListener\('river-valley-environment-change',environmentListener\)/);
});

test('saved Scout state drives an animated Babylon companion in the live activity loop',()=>{
 const ui=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/activities-ui.mjs'),'utf8');
 const companion=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/companion-stage.mjs'),'utf8');
 assert.match(ui,/mountCompanionStage/);
 assert.match(ui,/mountRiverFishStage/);
 assert.match(ui,/fishLife\.update\(now,s\.fishing,pos\)/);
 assert.match(ui,/fishLife\.dispose\(\)/);
 assert.match(ui,/adventure\.scout\?\.root\?\.setEnabled\(false\)/,
  'the legacy playable dog must be hidden when the richer companion stage is mounted');
 assert.match(ui,/companion\.setEnabled\(Boolean\(session\.snapshot\(\)\.save\.pet\)\)/);
 assert.match(ui,/companion\.update\(position/);
 assert.match(ui,/companion\.dispose\(\)/);
 assert.match(companion,/scout-wagging-tail/);
 assert.match(companion,/scout-leg/);
 assert.match(companion,/root\.dispose\(true,false\)/);
});

test('Babylon player position and discovered landmarks are isolated per selected save slot',async()=>{
 const {createAdventure}=await import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/gameplay.mjs')).href);
 const storage=memoryStorage(),adventure=createAdventure({storage});
 assert.equal(adventure.setPosition(0,19.5),true);
 adventure.discover('courthouse');
 assert.equal(adventure.setPosition(80,80),true);
 assert.equal(adventure.setSaveSlot(1),true);
 assert.deepEqual(adventure.snapshot().position,{x:30,z:0});
 assert.deepEqual(adventure.snapshot().discovered,[]);
 assert.equal(adventure.setPosition(-120,120),true);
 adventure.discover('dock');
 assert.equal(adventure.setPosition(-100,100),true);
 assert.equal(adventure.setSaveSlot(0),true);
 assert.deepEqual(adventure.snapshot().position,{x:80,z:80});
 assert.deepEqual(adventure.snapshot().discovered,['courthouse']);
 assert.equal(adventure.setSaveSlot(1),true);
 assert.deepEqual(adventure.snapshot().position,{x:-100,z:100});
 assert.deepEqual(adventure.snapshot().discovered,['dock']);
});

test('Babylon playable adapter exposes slot-aware position and world-time controls',()=>{
 const playable=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/playable.mjs'),'utf8');
 assert.match(playable,/function setTime\(hour\)/);
 assert.match(playable,/function setPosition\(x,z,persist=true\)/);
 assert.match(playable,/function setSaveSlot\(slot\)/);
 assert.match(playable,/setSaveSlot,scout/);
 assert.match(playable,/physicsCharacterController\?\.teleportTo/);
});

test('QA save seeding is routed through IndexedDB and only exposed in explicit physics QA mode',()=>{
 const ui=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/activities-ui.mjs'),'utf8');
 const main=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/main.js'),'utf8');
 assert.match(ui,/function seedSaveSlot\(slot,value\)/);
 assert.match(ui,/saveStorage\.setItem\('river-family-adventure-v1-slot-'\+slot/);
 assert.match(ui,/core\.validateSave\(value\)/);
 assert.match(main,/if\(physicsQaMode\)\{\s*qa\.seedSaveSlot=\(slot,save\)=>sharedActivities\.seedSaveSlot\(slot,save\);\s*qa\.enterActivity=id=>\{\s*const result=sharedActivities\.enterActivity\(id\);\s*qa\.activityDeepLink=result;/);
 assert.match(main,/qa\.seedSaveSlot/);
 assert.match(main,/qa\.enterActivity/);
});


test('regional travel resolves obstructed landing points to a nearby collision-free position',async()=>{
 const {createAdventure,isGamePositionWalkable}=await import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/gameplay.mjs')).href);
 const adventure=createAdventure();
 const obstacle={centerX:-360,centerZ:260,width:24,depth:24,yaw:0};
 adventure.setWorldObstacles([obstacle]);
 assert.equal(adventure.setPositionNearestWalkable(-360,260,true,48),true);
 const position=adventure.snapshot().position;
 assert.ok(Math.hypot(position.x+360,position.z-260)<=48);
 assert.ok(Math.hypot(position.x+360,position.z-260)>0);
 assert.equal(isGamePositionWalkable(position.x,position.z,[obstacle]),true);
});
