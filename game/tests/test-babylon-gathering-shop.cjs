'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const core=require('../babylon-preview/core.js');
const skills=require('../babylon-preview/gameplay-skills.js');
const world=require('../babylon-preview/world-rules.cjs');
const load=import('../babylon-preview/shared-activities.mjs');
const memory=()=>{
 const map=new Map();
 return {getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,String(value)),map};
};
async function setup(coins=0,storage=memory()){
 const seed=core.freshSave('Tuckers Family');
 seed.coins=coins;
 storage.setItem('river-family-adventure-v1-slot-0',JSON.stringify(seed));
 const {createActivitySession}=await load;
 return {session:createActivitySession({core,skills,world,storage,slot:0,clock:()=>1000}),storage};
}

test('cooking is presented as The Gathering and Tuckers Sporting Goods is an activity destination',async()=>{
 const {ACTIVITY_SITES,TUCKERS_SHOP_SITE}=await load;
 assert.equal(ACTIVITY_SITES.cook.title,'The Gathering');
 assert.equal(ACTIVITY_SITES.scout.title,"Scout's Trail");
 assert.equal(TUCKERS_SHOP_SITE.title,'Tuckers Sporting Goods');
 assert.ok(Math.hypot(TUCKERS_SHOP_SITE.x-ACTIVITY_SITES.cook.x,TUCKERS_SHOP_SITE.z-ACTIVITY_SITES.cook.z)<=ACTIVITY_SITES.cook.radius,'storefront must be inside The Gathering area');
});

test('canonical family saves validate and preserve progression, owned gear, skills and item quantities',()=>{
 const save=core.freshSave('Progression');
 save.progression={
  skills:{fishing:2,tracking:1,gardening:3,cooking:1,scout:0},
  ownedEquipment:['river-rod','trail-boots','invalid'],
  equipped:{fishing:'river-rod',tracking:null,farming:null,movement:'trail-boots',scout:null},
  items:{pantryPack:2,invalid:99}
 };
 const validated=core.validateSave(save);
 assert.deepEqual(validated.progression,{
  // scout is a canonical skill and equipment slot (core PROGRESSION_SKILLS);
  // the validator keeps a seeded 0 / null rather than dropping the slot.
  skills:{fishing:2,tracking:1,gardening:3,cooking:1,scout:0},
  ownedEquipment:['river-rod','trail-boots'],
  equipped:{fishing:'river-rod',tracking:null,farming:null,movement:'trail-boots',scout:null},
  items:{pantryPack:2},
  scout:{command:'follow',commands:{sit:0,stay:0,fetch:0,track:0}},
  legacy:{
   inventory:{venison:0,hides:0,fishFillet:0,crops:0,soy:0,pumpkin:0,tomato:0},
   stats:{deerTagged:0,fishCaught:0,dishesCooked:0,harvests:0,artifactsFound:0,scoutSessions:0,photos:0},
   artifacts:[],lore:[],
   scout:{trackingLevel:1,relicSense:1,commands:{sit:0,stay:0,fetch:0,track:0}},
   party:{activeHero:'river-explorer',unlocked:['river-explorer']}
  }
 });
});

test('Tuckers purchases spend shared family coins once and equipment auto-equips into its slot',async()=>{
 const {session,storage}=await setup(1000);
 const purchased=session.purchaseShopItem('river-rod');
 assert.equal(purchased.result,'purchased');
 assert.equal(purchased.cost,220);
 assert.equal(session.snapshot().save.coins,780);
 assert.deepEqual(session.snapshot().save.progression.ownedEquipment,['river-rod']);
 assert.equal(session.snapshot().save.progression.equipped.fishing,'river-rod');
 assert.equal(session.purchaseShopItem('river-rod').result,'owned');
 assert.equal(session.equipShopItem('not-real').result,'invalid');
 const reloaded=await load.then(({createActivitySession})=>createActivitySession({
  core,skills,world,storage,slot:0,clock:()=>2000
 }));
 assert.equal(reloaded.snapshot().save.coins,780);
 assert.equal(reloaded.snapshot().save.progression.equipped.fishing,'river-rod');
});

test('shop enforces insufficient funds, invalid identifiers and maximum skill levels',async()=>{
 const {session}=await setup(0);
 assert.equal(session.purchaseShopItem('trail-boots').result,'needs-coins');
 assert.equal(session.purchaseShopItem('not-a-product').result,'invalid');
 const seeded=core.freshSave('Skilled Family');
 seeded.coins=1000;
 seeded.progression.skills.fishing=3;
 const storage=memory();
 storage.setItem('river-family-adventure-v1-slot-0',JSON.stringify(seeded));
 const {createActivitySession}=await load;
 const skilled=createActivitySession({core,skills,world,storage,clock:()=>1000});
 assert.equal(skilled.purchaseShopItem('fishing-focus').result,'max-level');
});

test('equipment and skill purchases improve fishing, tracking, gardening and cooking outcomes',async()=>{
 const {session}=await setup(3000);
 for(const id of ['river-rod','field-guide','garden-kit','trail-boots','scout-whistle',
  'fishing-focus','tracking-focus','gardening-focus','cooking-mastery','scout-training','pantry-pack']){
  assert.equal(session.purchaseShopItem(id).result,'purchased',id);
 }
 assert.equal(session.movementSpeedMultiplier(),1.15);
 assert.equal(session.snapshot().save.inventory.corn,2);
 assert.equal(session.snapshot().save.inventory.fish,1);

 assert.equal(session.castFish('bass',1000,1000).result,'cast');
 assert.equal(session.reelFish(.5,2100).result,'hooked');
 const fishTarget=session.snapshot(2410).fishing.cue.target;
 assert.equal(session.reelFish(Math.min(.99,fishTarget+.17),2410).result,'good-reel');

 assert.equal(session.trackAnimal('deer',3000).result,'tracking');
 const animalTarget=session.snapshot(4000).hunting.target;
 assert.equal(session.shootAnimal(Math.min(.99,animalTarget+.17),4000).result,'hit');

 assert.equal(session.farm(0,5000).result,'planted');
 assert.equal(session.farm(0,11000).result,'harvested');

 const before=session.snapshot().save.coins;
 assert.equal(session.cook('cornSkillet').result,'cooked');
 assert.equal(session.snapshot().save.coins,before+37);
});

test('all minigames share the same slot-backed family wallet and progression after reload',async()=>{
 const storage=memory(),{session}=await setup(2000,storage);
 session.purchaseShopItem('trail-boots');
 session.purchaseShopItem('pantry-pack');
 session.discover('pier');
 const {createActivitySession}=await load;
 const next=createActivitySession({core,skills,world,storage,slot:0,clock:()=>3000});
 const save=next.snapshot().save;
 assert.equal(save.coins,2000-240-85+180);
 assert.equal(save.progression.equipped.movement,'trail-boots');
 assert.equal(save.progression.items.pantryPack,1);
 assert.equal(save.inventory.corn,2);
 assert.deepEqual(save.completed,['riverfront']);
});

test('The Gathering and Tuckers storefront have a real Babylon world model, UI shop and proximity interaction',()=>{
 const root=path.resolve(__dirname,'..');
 const html=fs.readFileSync(path.join(root,'babylon-preview.html'),'utf8');
 const ui=fs.readFileSync(path.join(root,'babylon-preview/activities-ui.mjs'),'utf8');
 const stage=fs.readFileSync(path.join(root,'babylon-preview/tuckers-storefront.mjs'),'utf8');
 const playable=fs.readFileSync(path.join(root,'babylon-preview/playable.mjs'),'utf8');
 const main=fs.readFileSync(path.join(root,'babylon-preview/main.js'),'utf8');
 for(const id of ['open-tuckers-shop','tuckers-shop-dialog','tuckers-shop-items',
  'tuckers-shop-coins','tuckers-shop-close','tuckers-shop-status','scout-follow','scout-sit','scout-stay','scout-fetch','scout-track'])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/The Gathering/);
 assert.match(html,/Tuckers Sporting Goods/);
 assert.match(ui,/mountTuckersStorefront/);
 assert.match(ui,/purchaseShopItem/);
 assert.match(ui,/equipShopItem/);
 assert.match(ui,/shopCatalog/);
 assert.match(ui,/onInteract/);
 assert.match(ui,/enterActivity/);
 assert.match(main,/requestedActivity/);
 assert.match(stage,/Tuckers Sporting Goods/);
 assert.match(stage,/MeshBuilder\.CreateBox/);
 assert.match(stage,/TUCKERS/);
 assert.match(playable,/onInteract\?\./);
 assert.match(playable,/getMovementSpeedMultiplier/);
 assert.match(main,/getMovementSpeedMultiplier/);
});

test('shop rendering and input bindings are disposed without leaking scene observers or listeners',()=>{
 const ui=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/activities-ui.mjs'),'utf8');
 assert.match(ui,/storefront\.dispose\(\)/);
 assert.match(ui,/shopOpenButton/);
 assert.match(ui,/shopDialog/);
 assert.match(ui,/scene\.onBeforeRenderObservable\.add/);
 assert.match(ui,/for\(const \[node,listener,event='click'\] of listeners\)node\.removeEventListener\(event,listener\)/);
});

test('legacy shared mini-game save migrates once into the canonical family wallet and retains Scout progress',async()=>{
 const storage=memory();
 const legacy={
  version:1,
  inventory:{coins:425,fish:2,corn:3,venison:1,meals:4,crops:5,fishFillet:2,soy:1},
  scout:{bond:14,trackingLevel:3,relicSense:2,commands:{sit:2,stay:1,fetch:4,track:3}},
  stats:{fishCaught:7,dishesCooked:5,harvests:3},
  artifacts:['river-stone'],lore:['Ohio River story'],
  party:{activeHero:'bill-tucker',unlocked:['river-explorer','bill-tucker','scout']}
 };
 storage.setItem('rv-family-progress-v1',JSON.stringify(legacy));
 const {createActivitySession}=await load;
 const migrated=createActivitySession({core,skills,world,storage,slot:0,clock:()=>1000});
 const save=migrated.snapshot().save;
 assert.equal(save.coins,425);
 assert.deepEqual(save.inventory,{corn:3,fish:2,game:1,meals:4});
 assert.equal(save.scoutBond,14);
 assert.equal(save.progression.skills.tracking,2);
 assert.equal(save.progression.legacy.inventory.crops,5);
 assert.equal(save.progression.legacy.inventory.fishFillet,2);
 assert.equal(save.progression.legacy.stats.dishesCooked,5);
 assert.deepEqual(save.progression.legacy.artifacts,['river-stone']);
 assert.equal(save.progression.legacy.scout.commands.fetch,4);
 assert.equal(save.progression.scout.commands.fetch,4);
 assert.equal(save.progression.legacy.party.activeHero,'bill-tucker');
 assert.ok(storage.getItem('river-family-adventure-v1-slot-0'),'migration writes canonical slot zero');
});

test('canonical slot data wins over a stale legacy mini-game save and is never double-credited',async()=>{
 const storage=memory(),seed=core.freshSave('Canonical Family');
 seed.coins=91;
 storage.setItem('river-family-adventure-v1-slot-0',JSON.stringify(seed));
 storage.setItem('rv-family-progress-v1',JSON.stringify({inventory:{coins:9000}}));
 const {createActivitySession}=await load;
 const session=createActivitySession({core,skills,world,storage,slot:0,clock:()=>1000});
 assert.equal(session.snapshot().save.coins,91);
});

test('activity hub and all former standalone minigame URLs enter the shared Babylon runtime',()=>{
 const root=path.resolve(__dirname,'../..');
 const hub=fs.readFileSync(path.join(root,'auto-3d-city-builder/index.html'),'utf8');
 const routes={
  fishing:'auto-3d-city-builder/minigames/mg-fish/index.html',
  gathering:'auto-3d-city-builder/minigames/mg-cook/index.html',
  scout:'auto-3d-city-builder/minigames/mg-scout/index.html'
 };
 for(const [activity,route] of Object.entries(routes)){
  assert.match(hub,new RegExp('babylon-preview\\.html\\?activity='+activity));
  const html=fs.readFileSync(path.join(root,route),'utf8');
  assert.match(html,new RegExp('activity='+activity));
  assert.match(html,/location\.replace/);
  assert.doesNotMatch(html,/<canvas id="c"/);
 }
 assert.ok(hub.includes('<strong>The Gathering</strong>'));
});

test('Scout command minigame persists commands and awards shared coins and bond on a bounded cooldown',async()=>{
 const {session,storage}=await setup(100);
 const first=session.commandScout('fetch',10000);
 assert.equal(first.result,'commanded');
 assert.equal(first.coins,5);
 assert.equal(first.xp,10);
 assert.equal(first.bond,2);
 assert.equal(session.snapshot().save.progression.scout.command,'fetch');
 assert.equal(session.snapshot().save.progression.scout.commands.fetch,1);
 assert.equal(session.snapshot().save.coins,105);
 const second=session.commandScout('sit',15000);
 assert.equal(second.result,'commanded');
 assert.equal(second.coins,0);
 assert.equal(second.bond,2);
 assert.equal(session.snapshot().save.progression.scout.commands.sit,1);
 const {createActivitySession}=await load;
 const reloaded=createActivitySession({core,skills,world,storage,slot:0,clock:()=>16000});
 assert.equal(reloaded.snapshot().save.progression.scout.command,'sit');
 assert.equal(reloaded.snapshot().save.scoutBond,2);
 assert.equal(reloaded.snapshot().save.coins,105);
});

test('Scout companion executes persisted follow sit stay fetch and track visual states',async()=>{
 const {NullEngine,Scene}=await import('@babylonjs/core');
 const {mountCompanionStage}=await import('../babylon-preview/companion-stage.mjs');
 const engine=new NullEngine(),scene=new Scene(engine),scout=mountCompanionStage(scene);
 try{
  scout.update({x:0,z:0},1000,0);
  assert.equal(scout.setCommand('sit',1100),true);
  assert.equal(scout.root.scaling.y,.82);
  assert.equal(scout.update({x:20,z:20},1200,0).command,'sit');
  assert.equal(scout.setCommand('stay',1300),true);
  assert.equal(scout.update({x:30,z:30},1400,0).command,'stay');
  assert.equal(scout.setCommand('fetch',1500),true);
  assert.equal(scout.update({x:30,z:30},1600,0).command,'fetch');
  assert.equal(scout.setCommand('track',1700),true);
  assert.equal(scout.update({x:30,z:30},1800,0).command,'track');
  assert.equal(scout.setCommand('follow',1900),true);
  assert.equal(scout.root.scaling.y,1);
 }finally{scout.dispose();scene.dispose();engine.dispose();}
});

test('Tuckers storefront creates Babylon geometry and blocks wall traversal while leaving its entrance open',async()=>{
 const {NullEngine,Scene}=await import('@babylonjs/core');
 const {mountTuckersStorefront}=await import('../babylon-preview/tuckers-storefront.mjs');
 const {createAdventure}=await import('../babylon-preview/gameplay.mjs');
 const engine=new NullEngine(),scene=new Scene(engine);
 const store=mountTuckersStorefront(scene);
 const adventure=createAdventure({storage:memory()});
 try{
  assert.equal(store.metadata.name,'Tuckers Sporting Goods');
  assert.ok(store.metadata.renderedMeshes>=30);
  assert.equal(store.metadata.collisionFootprints.length,5);
  adventure.addWorldObstacles(store.metadata.collisionFootprints);
  assert.equal(adventure.snapshot().worldObstacleCount,5);
  assert.equal(adventure.setPosition(7.5,-90,false),false,'side wall must block player traversal');
  assert.equal(adventure.setPosition(14,-83,false),true,'front doorway must remain walkable');
 }finally{store.dispose();scene.dispose();engine.dispose();}
});

test('Scout whistle and partnership skill improve real shared-wallet training rewards',async()=>{
 const {session}=await setup(1000);
 assert.equal(session.purchaseShopItem('scout-whistle').result,'purchased');
 assert.equal(session.purchaseShopItem('scout-training').result,'purchased');
 const reward=session.commandScout('track',10000);
 assert.equal(reward.result,'commanded');
 assert.equal(reward.bond,4);
 assert.equal(reward.coins,12);
 assert.equal(reward.xp,12);
 assert.equal(session.snapshot().save.progression.equipped.scout,'scout-whistle');
 assert.equal(session.snapshot().save.progression.skills.scout,1);
});

test('enterActivity deep-link supports shop and tuckers routes',()=>{
 const ui=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/activities-ui.mjs'),'utf8');
 assert.match(ui,/if\(id==='shop'\|\|id==='tuckers'\)/);
 assert.match(ui,/TUCKERS_SHOP_SITE\.x/);
 assert.match(ui,/openShop\(\);/);
});
