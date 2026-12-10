import {LEGACY_SHARED_SAVE_KEY,LEGACY_SHARED_SAVE_MIGRATION_KEY} from './save-storage.mjs';
import {validateReturn, returnSummary, DAILY_MINIGAME_CAP} from './minigame-handoff.mjs';

/**
 * Shared progression for Babylon WebGL2. This module deliberately delegates all
 * rewards, recipes, planting, hunting and fishing rules to the legacy game modules.
 * It does not reinterpret the original save's game-local position as WGS84.
 */
export const ACTIVITY_SITES=Object.freeze({
 fish:Object.freeze({x:-38,z:49,radius:20,title:'River Pier'}),
 hunt:Object.freeze({x:38,z:49,radius:16,title:'Oak Grove Wildlife'}),
 farm:Object.freeze({x:0,z:-50,radius:16,title:'Valley Farm'}),
 cook:Object.freeze({x:0,z:-90,radius:16,title:'The Gathering'}),
 scout:Object.freeze({x:64,z:-90,radius:18,title:"Scout's Trail"})
});
export const TUCKERS_SHOP_SITE=Object.freeze({
 x:14,z:-90,radius:8,title:'Tuckers Sporting Goods'
});
export const TUCKERS_SHOP_CATALOG=Object.freeze([
 Object.freeze({id:'river-rod',name:'River Pro Rod',category:'equipment',slot:'fishing',cost:220,
  description:'A balanced rod that widens the fish strike window.',effect:'Fishing timing +0.035'}),
 Object.freeze({id:'field-guide',name:'Posey County Field Guide',category:'equipment',slot:'tracking',cost:190,
  description:'A pocket guide for reading tracks and animal movement.',effect:'Tracking aim +0.035'}),
 Object.freeze({id:'garden-kit',name:'Family Garden Tool Kit',category:'equipment',slot:'farming',cost:200,
  description:'A sturdy hoe, watering can and seed tray.',effect:'Crop growth 20% faster'}),
 Object.freeze({id:'trail-boots',name:'River Trail Boots',category:'equipment',slot:'movement',cost:240,
  description:'Lightweight boots made for long days around the valley.',effect:'Movement speed +15%'}),
 Object.freeze({id:'fishing-focus',name:'Fishing Focus',category:'skill',skill:'fishing',cost:110,maxLevel:3,
  description:'Practice timing and reading the bite cue.',effect:'Fishing timing +0.025 per level'}),
 Object.freeze({id:'tracking-focus',name:'Wildlife Tracking',category:'skill',skill:'tracking',cost:120,maxLevel:3,
  description:'Learn to anticipate the movement of wildlife.',effect:'Tracking aim +0.020 per level'}),
 Object.freeze({id:'gardening-focus',name:'Growing Skills',category:'skill',skill:'gardening',cost:100,maxLevel:3,
  description:'Improve planting, soil care and harvest routines.',effect:'Crop growth 10% faster per level'}),
 Object.freeze({id:'cooking-mastery',name:'Gathering Cookery',category:'skill',skill:'cooking',cost:130,maxLevel:3,
  description:'Learn to turn pantry ingredients into better family meals.',effect:'Recipe coin rewards +5% per level'}),
 Object.freeze({id:'pantry-pack',name:'Family Pantry Pack',category:'item',cost:85,
  description:'A useful bundle of corn and fresh fish for Gathering recipes.',effect:'+2 corn and +1 fish ingredients'}),
 Object.freeze({id:'scout-whistle',name:'Scout Training Whistle',category:'equipment',slot:'scout',cost:180,
  description:'A clear signal that helps Scout respond to commands.',effect:'Scout command rewards +1 bond and +5 coins'}),
 Object.freeze({id:'scout-training',name:'Scout Partnership',category:'skill',skill:'scout',cost:100,maxLevel:3,
  description:'Build trust and improve Scout’s command training.',effect:'Scout command rewards +1 bond and +2 coins per level'})
]);
const WAYPOINT_QUESTS=Object.freeze({courthouse:'courthouse',pier:'riverfront',grove:'oak',farm:'farm',dock:'dock',trail:'trail'});
const validNumber=value=>typeof value==='number'&&Number.isFinite(value);
const finiteTime=value=>validNumber(value)&&value>=0;
const goodAim=value=>validNumber(value)&&value>=0&&value<=1;
function migrateLegacyFamilyProgress(core,raw){
 const source=raw&&typeof raw==='object'?raw:{};
 const inventory=source.inventory&&typeof source.inventory==='object'?source.inventory:{};
 const scout=source.scout&&typeof source.scout==='object'?source.scout:{};
 const count=value=>Number.isFinite(value)?Math.max(0,Math.min(9999,Math.floor(value))):0;
 const money=value=>Number.isFinite(value)?Math.max(0,Math.min(1000000,Math.floor(value))):0;
 const save=core.freshSave('Family Explorer');
 save.coins=money(inventory.coins);
 save.inventory.fish=count(inventory.fish);
 save.inventory.corn=count(inventory.corn);
 save.inventory.game=count(inventory.venison);
 save.inventory.meals=count(inventory.meals);
 save.scoutBond=count(scout.bond)>100?100:count(scout.bond);
 save.progression.skills.tracking=Math.max(0,Math.min(3,count(scout.trackingLevel||1)-1));
 save.progression.scout.commands={sit:count(scout.commands?.sit),stay:count(scout.commands?.stay),
  fetch:count(scout.commands?.fetch),track:count(scout.commands?.track)};
 save.progression.legacy={
  inventory,stats:source.stats,artifacts:source.artifacts,lore:source.lore,
  scout,party:source.party
 };
 return core.validateSave(save);
}
export function canUseActivity(id,position){
 const site=ACTIVITY_SITES[id];
 return !!site&&validNumber(position?.x)&&validNumber(position?.z)&&
  Math.hypot(position.x-site.x,position.z-site.z)<=site.radius;
}
export function createActivitySession({core,skills,world,storage=null,clock=Date.now,slot=0}={}){
 if(!core?.validateSave||!core?.farmAction||!core?.cookRecipe||
    !skills?.newFishingRound||!skills?.reel||!skills?.sampleWildlife||
    !world?.huntTargetAt)throw new TypeError('canonical game rules are required');
 if(!Number.isInteger(slot)||slot<0||slot>2)throw new RangeError('save slot must be 0, 1 or 2');
 const key='river-family-adventure-v1-slot-'+slot;
 let save=core.freshSave('Family Explorer'),loadedCanonical=false;
 try{
  const text=storage?.getItem(key);
  if(text){save=core.validateSave(JSON.parse(text));loadedCanonical=true;}
 }catch{/* Private browsing, denied storage or malformed saves: use memory only. */}
 if(slot===0){
  try{
   const legacyText=storage?.getItem(LEGACY_SHARED_SAVE_KEY);
   const migrationComplete=storage?.getItem(LEGACY_SHARED_SAVE_MIGRATION_KEY)==='1';
   if(legacyText&&!migrationComplete){
    let persisted=true;
    if(!loadedCanonical){
     save=migrateLegacyFamilyProgress(core,JSON.parse(legacyText));
     persisted=storage?.setItem(key,JSON.stringify(save))!==false;
    }
    // Mark only after a canonical slot exists or was durably accepted. Once
    // consumed, the legacy wallet can never be re-imported after slot loss.
    if(persisted)storage?.setItem(LEGACY_SHARED_SAVE_MIGRATION_KEY,'1');
   }
  }catch{/* A malformed or unavailable legacy save cannot block the canonical adventure. */}
 }
 let fishing=null,hunting=null;
 function persist(){
  try{storage?.setItem(key,JSON.stringify(save));return true;}
  catch{return false;}
 }
 function commit(next){
  save=core.validateSave(next);
  persist();
 }
 function discover(waypoint){
  const id=WAYPOINT_QUESTS[waypoint],stop=core.STOPS.find(s=>s.id===id);
  if(!stop)return {result:'invalid'};
  if(save.completed.includes(id))return {result:'already',id};
  const next=core.completeStop(save,id,stop.reward);
  commit(next);return {result:'completed',id,coins:stop.reward};
 }
 function castFish(kind,now=clock(),delayMs=1900){
  if(!['bluegill','channelCatfish','bass'].includes(kind)||!finiteTime(now)||
     !Number.isInteger(delayMs)||delayMs<250||delayMs>10000)return {result:'invalid'};
  if(fishing&&['waiting','fight'].includes(fishing.phase))return {result:'busy'};
  fishing=skills.newFishingRound(now+delayMs,kind);
  return {result:'cast',kind,biteAt:fishing.biteAt};
 }
 function reelFish(aim,now=clock()){
  if(!fishing)return {result:'no-round'};
  if(!goodAim(aim)||!finiteTime(now))return {result:'invalid'};
  const round=fishing,progress=save.progression;
  const tolerance=.145+progress.skills.fishing*.025+(progress.equipped.fishing==='river-rod'?.035:0);
  const outcome=skills.reel(round,now,aim,tolerance);
  fishing=outcome.round;
  if(outcome.result==='landed'){
   const won=core.landFish(save,round.kind);
   if(won.result==='caught')commit(won.save);
   fishing=null;
  }else if(['escaped','line-broke'].includes(outcome.result)){
   fishing=null;
  }
  return {result:outcome.result,kind:round.kind};
 }
 function farm(index,now=clock()){
  if(!finiteTime(now))return {result:'invalid'};
  const progress=save.progression;
  const reduction=progress.skills.gardening*.1+(progress.equipped.farming==='garden-kit'?.2:0);
  const growthMs=Math.round(8000*(1-Math.min(.65,reduction)));
  const outcome=core.farmAction(save,index,now,growthMs);
  if(['planted','harvested'].includes(outcome.result))commit(outcome.save);
  return {result:outcome.result,index};
 }
 function waterFarm(now=clock()){
  if(!finiteTime(now))return {result:'invalid'};
  const outcome=core.waterFarm(save,now);
  if(outcome.result==='watered')commit(outcome.save);
  return {result:outcome.result};
 }
 function cook(id){
  const coinMultiplier=1+save.progression.skills.cooking*.05;
  const outcome=core.cookRecipe(save,id,coinMultiplier);
  if(outcome.result==='cooked')commit(outcome.save);
  return {result:outcome.result,recipe:id};
 }
 function trackAnimal(kind,now=clock()){
  if(!Object.hasOwn(skills.SPECIES,kind)||!finiteTime(now))return {result:'invalid'};
  if(hunting&&now<=hunting.expiresAt)return {result:'busy'};
  const animals=skills.sampleWildlife(now,{x:0,z:0},{x:38,z:49});
  const baseTarget=Math.max(.08,Math.min(.92,.5+(animals[kind]?.x||0)/100));
  hunting={kind,target:baseTarget,baseTarget,startedAt:now,expiresAt:now+8000};
  return {result:'tracking',kind,expiresAt:hunting.expiresAt};
 }
 function shootAnimal(aim,now=clock()){
  if(!hunting)return {result:'no-round'};
  if(!goodAim(aim)||!finiteTime(now))return {result:'invalid'};
  const round=hunting;
  const target=world.huntTargetAt(round,now);
  const progress=save.progression;
  const tolerance=.125+progress.skills.tracking*.02+(progress.equipped.tracking==='field-guide'?.035:0);
  const outcome=core.huntShot(save,aim,target,now,round.expiresAt,tolerance);
  hunting=null;
  if(outcome.result==='hit')commit(outcome.save);
  return {result:outcome.result,kind:round.kind,target};
 }
 function setTime(hour){
  if(!validNumber(hour)||hour<0||hour>=24)return false;
  commit({...save,time:hour});return true;
 }
 function setEnvironment({season=save.season,weather=save.weather,region=save.countyRegion,cell=null}={}){
  if(!['spring','summer','autumn','winter'].includes(season)||
     !['clear','rain','mist'].includes(weather)||
     !(core.COUNTY_REGION_IDS||['mount-vernon']).includes(region))return {result:'invalid'};
  const next=core.validateSave(save);
  next.season=season;next.weather=weather;next.countyRegion=region;
  next.worldSimulation=core.recordEnvironment(next.worldSimulation,{season,weather,region,cell});
  commit(next);
  return {result:'updated',season,weather,region};
 }
 function visitRegion(id){
  const outcome=core.visitCountyRegion(save,id);
  if(outcome.result==='invalid')return outcome;
  const next=outcome.save;
  next.worldSimulation=core.recordEnvironment(next.worldSimulation,{
   season:next.season,weather:next.weather,region:id,cell:null
  });
  commit(next);return outcome;
 }
 function buildHomestead(){
  const outcome=core.buildHomestead(save);
  if(outcome.result==='built')commit(outcome.save);
  return {result:outcome.result,save:core.validateSave(outcome.save)};
 }
 function setPet(enabled){
  if(typeof enabled!=='boolean')return null;
  commit({...save,pet:enabled});return enabled;
 }
 function setMuted(enabled){
  if(typeof enabled!=='boolean')return null;
  commit({...save,muted:enabled});return enabled;
 }
 function setMode(mode){
  if(!['walk','drive'].includes(mode))return false;
  commit({...save,mode});return true;
 }
 function commandScout(command,now=clock()){
  if(!['follow','sit','stay','fetch','track'].includes(command)||!finiteTime(now))return {result:'invalid'};
  const next=core.validateSave(save);
  next.progression.scout.command=command;
  if(command!=='follow')next.progression.scout.commands[command]=
   Math.min(1000000,next.progression.scout.commands[command]+1);
  const rewardReady=now-next.scoutLastRewardAt>=10000;
  let coins=0,xp=0;
  if(rewardReady){
   const trained=next.progression.skills.scout;
   const whistle=next.progression.equipped.scout==='scout-whistle';
   next.scoutBond=Math.min(100,next.scoutBond+2+trained+(whistle?1:0));
   next.scoutLastRewardAt=Math.floor(now);
   coins=5+trained*2+(whistle?5:0);xp=10+trained*2;
   next.coins=Math.min(1000000,next.coins+coins);
   next.xp=Math.min(1000000,next.xp+xp);
   next.level=1+Math.floor(next.xp/100);
  }
  commit(next);
  return {result:'commanded',command,bond:save.scoutBond,coins,xp};
 }
 function shopCatalog(){
  const progress=save.progression;
  return TUCKERS_SHOP_CATALOG.map(item=>{
   const level=item.skill?progress.skills[item.skill]:0;
   const owned=item.category==='equipment'?progress.ownedEquipment.includes(item.id):
    item.category==='item'?false:level>0;
   return {...item,level,owned,equipped:item.slot?progress.equipped[item.slot]===item.id:false,
    price:item.skill?item.cost*(level+1):item.cost};
  });
 }
 function purchaseShopItem(id){
  const item=TUCKERS_SHOP_CATALOG.find(entry=>entry.id===id);
  if(!item)return {result:'invalid'};
  const progress=save.progression;
  const level=item.skill?progress.skills[item.skill]:0;
  if(item.category==='equipment'&&progress.ownedEquipment.includes(id))return {result:'owned',id};
  if(item.skill&&level>=item.maxLevel)return {result:'max-level',id,level};
  const cost=item.skill?item.cost*(level+1):item.cost;
  if(save.coins<cost)return {result:'needs-coins',id,cost,coins:save.coins};
  const next=core.validateSave(save);
  next.coins-=cost;
  if(item.category==='equipment'){
   next.progression.ownedEquipment.push(id);
   next.progression.equipped[item.slot]=id;
  }else if(item.category==='skill'){
   next.progression.skills[item.skill]=level+1;
  }else if(item.category==='item'){
   next.progression.items.pantryPack=Math.min(9999,next.progression.items.pantryPack+1);
   next.inventory.corn=Math.min(9999,next.inventory.corn+2);
   next.inventory.fish=Math.min(9999,next.inventory.fish+1);
  }
  commit(next);
  return {result:'purchased',id,cost,coins:save.coins,progression:core.validateSave(save).progression};
 }
 function equipShopItem(id){
  const item=TUCKERS_SHOP_CATALOG.find(entry=>entry.id===id&&entry.category==='equipment');
  if(!item)return {result:'invalid'};
  if(!save.progression.ownedEquipment.includes(id))return {result:'not-owned',id};
  if(save.progression.equipped[item.slot]===id)return {result:'equipped',id,slot:item.slot};
  const next=core.validateSave(save);
  next.progression.equipped[item.slot]=id;
  commit(next);
  return {result:'equipped',id,slot:item.slot};
 }
 function movementSpeedMultiplier(){
  return save.progression.equipped.movement==='trail-boots'?1.15:1;
 }
 /** Phase 2: award family coins (quest / daily / minigame return) into
  * the canonical session save. */
 function addCoins(coins,xp=0){
  if(!Number.isFinite(coins)||coins<=0)return {result:'invalid'};
  commit(core.gainReward(save,Math.floor(coins),Math.floor(xp)||0));
  return {result:'awarded',coins:Math.floor(coins),total:save.coins};
 }
 function snapshot(now=clock()){
  const timestamp=finiteTime(now)?now:0;
  return {
   save:core.validateSave(save),slot,
   fishing:fishing?{...fishing,cue:skills.fishCue(fishing,timestamp)}:null,
   hunting:hunting?{...hunting,target:world.huntTargetAt(hunting,timestamp)}:null
  };
 }
 function wildlife(now=clock(),position={x:0,z:0}){
  return skills.sampleWildlife(now,position,{x:ACTIVITY_SITES.hunt.x,z:ACTIVITY_SITES.hunt.z},hunting);
 }
 const MINIGAME_EARNINGS_KEY='river-family-minigame-earnings-v1';
 function loadMinigameEarnings(){
  try{return JSON.parse(storage?.getItem(MINIGAME_EARNINGS_KEY)||'{}')||{};}catch{return {};}
 }
 function saveMinigameEarnings(map){
  try{storage?.setItem(MINIGAME_EARNINGS_KEY,JSON.stringify(map));}catch{/* earnings are best-effort */}
 }
 /** Minigame handoff return (Phase 2): validate, cap at the daily
  * minigame cap, award coins, and report the result for the journal.
  * Hunting has no hub minigame, so no hunt return is accepted here. */
 function recordMinigameReturn(raw,dayKey){
  const key=typeof dayKey==='string'&&dayKey?dayKey:new Date().toISOString().slice(0,10);
  const earnings=loadMinigameEarnings();
  const earnedToday=Math.max(0,Math.floor(earnings[key]||0));
  const validated=validateReturn(raw,{earnedToday,cap:DAILY_MINIGAME_CAP});
  if(validated.result!=='ok')return {...validated,summary:returnSummary(validated)};
  if(validated.coinsEarned>0){
   commit(core.gainReward(save,validated.coinsEarned,0));
   earnings[key]=earnedToday+validated.coinsEarned;
   saveMinigameEarnings(earnings);
  }
  return {...validated,summary:returnSummary(validated),earnedToday:earnings[key]||earnedToday};
 }
 return Object.freeze({
  key,slot,discover,castFish,reelFish,farm,waterFarm,cook,trackAnimal,shootAnimal,
  setTime,setEnvironment,visitRegion,buildHomestead,setPet,setMuted,setMode,commandScout,
  shopCatalog,purchaseShopItem,equipShopItem,movementSpeedMultiplier,addCoins,
  snapshot,wildlife,canUse:canUseActivity,recipes:()=>core.RECIPES,
  species:()=>skills.SPECIES,recordMinigameReturn,minigameDailyCap:DAILY_MINIGAME_CAP
 });
}
