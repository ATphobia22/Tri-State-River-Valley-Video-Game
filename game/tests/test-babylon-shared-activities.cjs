'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const C=require('../babylon-preview/core.js');
const Skills=require('../babylon-preview/gameplay-skills.js');
const World=require('../babylon-preview/world-rules.cjs');
const load=import('../babylon-preview/shared-activities.mjs');

const memory=()=>{
 const map=new Map();
 return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),map};
};
function setup(storage=memory(),clock=()=>1000){
 return load.then(({createActivitySession})=>({session:createActivitySession({core:C,skills:Skills,world:World,storage,clock}),storage}));
}

test('Babylon reads the original three-slot save schema and never rewrites legacy player coordinates',async()=>{
 const storage=memory(),old=C.gainReward(C.freshSave('Existing'),300,0);
 old.position={x:15,z:777};old.completed=['courthouse'];
 storage.setItem('river-family-adventure-v1-slot-0',JSON.stringify(old));
 const {session}=await setup(storage);
 assert.equal(session.snapshot().save.coins,300);
 assert.deepEqual(session.snapshot().save.position,{x:15,z:777});
 assert.equal(session.farm(0,1000).result,'planted');
 const persisted=JSON.parse(storage.getItem('river-family-adventure-v1-slot-0'));
 assert.deepEqual(persisted.position,{x:15,z:777});
 assert.equal(persisted.farmPlots[0],9000);
});

test('game waypoint discovery grants real original mission rewards at most once',async()=>{
 const {session}=await setup();
 assert.equal(session.discover('pier').result,'completed');
 assert.equal(session.snapshot().save.coins,C.STOPS.find(s=>s.id==='riverfront').reward);
 assert.deepEqual(session.snapshot().save.completed,['riverfront']);
 assert.equal(session.discover('pier').result,'already');
 assert.equal(session.snapshot().save.completed.length,1);
 assert.equal(session.discover('unknown').result,'invalid');
});

test('fishing is the original bite/hook/tension minigame and awards only after landing',async()=>{
 const {session}=await setup();
 assert.equal(session.castFish('bass',1000,1000).result,'cast');
 assert.equal(session.reelFish(.5,1800).result,'early');
 assert.equal(session.snapshot().save.inventory.fish,0);
 assert.equal(session.reelFish(.5,2100).result,'hooked');
 for(let i=1;i<=3;i++){
  const now=2100+i*310,aim=session.snapshot(now).fishing.cue.target;
  assert.equal(session.reelFish(aim,now).result,i===3?'landed':'good-reel');
 }
 assert.equal(session.snapshot().save.inventory.fish,1);
 assert.equal(session.reelFish(.5,4000).result,'no-round');
 assert.equal(session.snapshot().save.inventory.fish,1);
});

test('farming, watering and six kitchen recipes reuse the original rules and pantry',async()=>{
 const {session}=await setup();
 session.discover('farm');
 const plot=session.farm(0,1000);assert.equal(plot.result,'planted');
 assert.equal(session.farm(0,1001).result,'growing');
 assert.equal(session.waterFarm(2000).result,'watered');
 assert.equal(session.farm(0,3499).result,'growing');
 assert.equal(session.farm(0,3501).result,'harvested');
 assert.equal(session.snapshot().save.inventory.corn,1);
 assert.equal(session.cook('cornSkillet').result,'ingredients');
 assert.equal(Object.keys(session.recipes()).length,6);
 session.farm(0,5000);session.farm(0,13000);
 assert.equal(session.cook('cornSkillet').result,'cooked');
 assert.equal(session.snapshot().save.inventory.corn,0);
 assert.equal(session.snapshot().save.inventory.meals,1);
});

test('hunting uses original moving animal target and never double-grants virtual game',async()=>{
 const {session}=await setup();
 assert.equal(session.trackAnimal('turkey',1000).result,'tracking');
 const target=session.snapshot(2000).hunting.target;
 assert.equal(session.shootAnimal(target,2000).result,'hit');
 assert.equal(session.snapshot().save.inventory.game,1);
 assert.equal(session.shootAnimal(target,2100).result,'no-round');
 assert.equal(session.snapshot().save.inventory.game,1);
 assert.equal(session.trackAnimal('unknown',2200).result,'invalid');
});

test('wildlife shares the deterministic original 3-species movement and site actions are proximity gated',async()=>{
 const {session}=await setup();
 assert.deepEqual(session.wildlife(4200,{x:0,z:49}),session.wildlife(4200,{x:0,z:49}));
 assert.equal(Object.keys(session.wildlife(4200,{x:0,z:49})).length,3);
 assert.equal(session.canUse('fish',{x:0,z:49}),false);
 assert.equal(session.canUse('fish',{x:-38,z:49}),true);
 // The Gathering moved to (0,-90) in the 2.0.0 town layout; (0,-50) is now
 // the Valley Farm, so cook must be gated there and farm must open there.
 assert.equal(session.canUse('cook',{x:0,z:-90}),true);
 assert.equal(session.canUse('cook',{x:0,z:-50}),false);
 assert.equal(session.canUse('farm',{x:0,z:-50}),true);
 assert.equal(session.canUse('hunt',{x:0,z:49}),false);
});

test('unavailable, denied or invalid browser storage never blocks Babylon gameplay',async()=>{
 const storage={getItem(){throw Error('SecurityError');},setItem(){throw Error('QuotaExceeded');}};
 const {session}=await setup(storage);
 assert.equal(session.discover('grove').result,'completed');
 assert.equal(session.snapshot().save.coins,160);
 assert.equal(session.trackAnimal('deer',1000).result,'tracking');
});

test('Babylon entrypoint and GUI mount the shared activities alongside the actual playable hero',()=>{
 const root=path.join(__dirname,'..');
 const entry=fs.readFileSync(path.join(root,'babylon-preview/main.js'),'utf8');
 const html=fs.readFileSync(path.join(root,'babylon-preview.html'),'utf8');
 assert.match(entry,/installSharedActivities/);
 assert.match(html,/id="fishing-cast"/);
 assert.match(html,/id="fishing-reel"/);
 assert.match(html,/id="farm-plot"/);
 assert.match(html,/id="cook-recipe"/);
 assert.match(html,/id="hunting-track"/);
 assert.match(html,/id="hunting-shoot"/);
});

test('river pier interaction zone includes the tested slow-renderer approach distance',async()=>{
 const {ACTIVITY_SITES,canUseActivity}=await load;
 assert.equal(ACTIVITY_SITES.fish.radius,20);
 assert.equal(canUseActivity('fish',{x:-18.44,z:49}),true);
 assert.equal(canUseActivity('fish',{x:-60,z:49}),false);
 assert.equal(canUseActivity('fish',{x:-38,z:70}),false);
});


test('legacy family wallet migrates once, preserves full currency, and never reimports after slot loss',async()=>{
 const storage=memory();
 storage.setItem('rv-family-progress-v1',JSON.stringify({
  version:3,inventory:{coins:45000,fish:2,corn:3,venison:1,meals:4},
  scout:{bond:8,trackingLevel:2,commands:{fetch:3}}
 }));
 const {session}=await setup(storage);
 const migrated=session.snapshot().save;
 assert.equal(migrated.coins,45000);
 assert.equal(migrated.inventory.fish,2);
 assert.equal(migrated.inventory.corn,3);
 assert.equal(migrated.inventory.game,1);
 assert.equal(migrated.inventory.meals,4);
 assert.equal(storage.getItem('rv-family-progress-v1-migrated'),'1');
 assert.ok(storage.getItem('river-family-adventure-v1-slot-0'));
 storage.map.delete('river-family-adventure-v1-slot-0');
 const reopened=await setup(storage);
 assert.equal(reopened.session.snapshot().save.coins,0);
 assert.equal(reopened.session.snapshot().save.inventory.fish,0);
 assert.equal(storage.getItem('rv-family-progress-v1-migrated'),'1');
});

test('an existing canonical family slot stays authoritative when legacy data remains',async()=>{
 const storage=memory();
 storage.setItem('rv-family-progress-v1',JSON.stringify({inventory:{coins:45000,fish:9}}));
 const canonical=C.gainReward(C.freshSave('Canonical family'),620,0);
 storage.setItem('river-family-adventure-v1-slot-0',JSON.stringify(canonical));
 const {session}=await setup(storage);
 assert.equal(session.snapshot().save.coins,620);
 assert.equal(session.snapshot().save.inventory.fish,0);
 assert.equal(storage.getItem('rv-family-progress-v1-migrated'),'1');
});


test('Tuckers catalog purchases, minigame upgrades and Scout bonuses persist in the shared family slot',async()=>{
 const storage=memory();
 const startingSave=C.gainReward(C.freshSave('Family shop acceptance'),3000,0);
 storage.setItem('river-family-adventure-v1-slot-0',JSON.stringify(startingSave));
 const {session}=await setup(storage,()=>10000);
 const catalog=session.shopCatalog();
 assert.equal(catalog.length,11);
 for(const item of catalog){
  assert.equal(session.purchaseShopItem(item.id).result,'purchased',item.id);
 }
 let saved=session.snapshot().save;
 assert.equal(saved.coins,1325);
 assert.deepEqual(saved.progression.skills,
  {fishing:1,tracking:1,gardening:1,cooking:1,scout:1});
 assert.deepEqual(saved.progression.ownedEquipment.sort(),
  ['river-rod','field-guide','garden-kit','trail-boots','scout-whistle'].sort());
 assert.equal(saved.progression.equipped.fishing,'river-rod');
 assert.equal(saved.progression.equipped.tracking,'field-guide');
 assert.equal(saved.progression.equipped.farming,'garden-kit');
 assert.equal(saved.progression.equipped.movement,'trail-boots');
 assert.equal(saved.progression.equipped.scout,'scout-whistle');
 assert.equal(saved.progression.items.pantryPack,1);
 assert.equal(saved.inventory.corn,2);
 assert.equal(saved.inventory.fish,1);
 assert.equal(session.movementSpeedMultiplier(),1.15);

 const scout=session.commandScout('fetch',10000);
 assert.deepEqual({result:scout.result,bond:scout.bond,coins:scout.coins,xp:scout.xp},
  {result:'commanded',bond:4,coins:12,xp:12});
 assert.equal(session.snapshot().save.coins,1337);

 assert.equal(session.purchaseShopItem('fishing-focus').result,'purchased');
 assert.equal(session.shopCatalog().find(item=>item.id==='fishing-focus').level,2);
 assert.equal(session.purchaseShopItem('fishing-focus').result,'purchased');
 assert.equal(session.purchaseShopItem('fishing-focus').result,'max-level');
 assert.equal(session.snapshot().save.progression.skills.fishing,3);
 assert.equal(session.purchaseShopItem('river-rod').result,'owned');

 const reopened=await setup(storage,()=>20000);
 saved=reopened.session.snapshot().save;
 assert.equal(saved.coins,787);
 assert.equal(saved.progression.skills.fishing,3);
 assert.equal(saved.progression.skills.scout,1);
 assert.equal(saved.progression.equipped.movement,'trail-boots');
 assert.equal(saved.progression.items.pantryPack,1);
 assert.equal(saved.scoutBond,4);
 assert.equal(saved.progression.scout.command,'fetch');
 assert.equal(saved.progression.scout.commands.fetch,1);
 assert.equal(reopened.session.movementSpeedMultiplier(),1.15);
});
