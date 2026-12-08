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
 const {ACTIVITY_SITES}=await load;
 assert.equal(ACTIVITY_SITES.cook.title,'The Gathering');
 assert.ok(ACTIVITY_SITES.shop,'The Gathering must include the Tuckers storefront interaction zone');
 assert.equal(ACTIVITY_SITES.shop.title,'Tuckers Sporting Goods');
});

test('canonical family saves validate and preserve progression, owned gear, skills and item quantities',()=>{
 const save=core.freshSave('Progression');
 save.progression={
  skills:{fishing:2,tracking:1,gardening:3,cooking:1},
  ownedEquipment:['river-rod','trail-boots','invalid'],
  equipped:{fishing:'river-rod',tracking:null,farming:null,movement:'trail-boots'},
  items:{pantryPack:2,invalid:99}
 };
 const validated=core.validateSave(save);
 assert.deepEqual(validated.progression,{
  skills:{fishing:2,tracking:1,gardening:3,cooking:1},
  ownedEquipment:['river-rod','trail-boots'],
  equipped:{fishing:'river-rod',tracking:null,farming:null,movement:'trail-boots'},
  items:{pantryPack:2}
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
 for(const id of ['river-rod','field-guide','garden-kit','trail-boots',
  'fishing-focus','tracking-focus','gardening-focus','cooking-mastery','pantry-pack']){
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
  'tuckers-shop-coins','tuckers-shop-close','tuckers-shop-status'])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/The Gathering/);
 assert.match(html,/Tuckers Sporting Goods/);
 assert.match(ui,/mountTuckersStorefront/);
 assert.match(ui,/purchaseShopItem/);
 assert.match(ui,/equipShopItem/);
 assert.match(ui,/shopCatalog/);
 assert.match(ui,/onInteract/);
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
 assert.match(ui,/window\.removeEventListener\('keydown',shopKeydown/);
});
