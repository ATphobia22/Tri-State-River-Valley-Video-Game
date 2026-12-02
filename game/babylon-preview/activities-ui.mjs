/** Babylon WebGL2 presentation over the game's canonical, unit-tested rules. */
import './core.js';
import './gameplay-skills.js';
import {huntTargetAt} from './world-rules.mjs';
import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder.js';
import {PBRMaterial} from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import {Color3} from '@babylonjs/core/Maths/math.color.js';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode.js';
import {ACTIVITY_SITES,createActivitySession} from './shared-activities.mjs';
import {mountWildlifeStage} from './wildlife-stage.mjs';
import {mountRiverFishStage} from './river-fish-stage.mjs';
import {mountCompanionStage} from './companion-stage.mjs';
import {openSaveStorage} from './save-storage.mjs';

const PALETTE=Object.freeze({
 fish:'#478d9e',hunt:'#9a784c',farm:'#8b9e50',cook:'#b87b55'
});
const REGION_STAGES=Object.freeze({
 'mount-vernon':Object.freeze({x:30,z:0,title:'Mount Vernon'}),
 'new-harmony':Object.freeze({x:-360,z:260,title:'New Harmony'}),
 griffin:Object.freeze({x:360,z:-260,title:'Griffin'}),
 poseyville:Object.freeze({x:-360,z:-300,title:'Poseyville'}),
 cynthiana:Object.freeze({x:360,z:300,title:'Cynthiana'})
});
export async function installSharedActivities({scene,adventure,qa}){
 const core=globalThis.ValleyCore,skills=globalThis.ValleyGameplaySkills,world={huntTargetAt};
 const saveStorage=await openSaveStorage({onStatus:status=>{qa.saveStorage={backend:status.backend,error:status.error||null};}});
 qa.saveStorage=saveStorage.snapshot();
 let activeSlot=0;
 let session=createActivitySession({core,skills,world,storage:saveStorage,slot:activeSlot});
 const find=id=>document.getElementById(id);
 const nodes=[],materials=[],listeners=[],plots=[];
 const wildlife=mountWildlifeStage(scene,{baseX:ACTIVITY_SITES.hunt.x,baseZ:ACTIVITY_SITES.hunt.z});
 const fishLife=mountRiverFishStage(scene,{site:ACTIVITY_SITES.fish,waterY:-1.45,swimRadius:5.5});
 const companion=mountCompanionStage(scene);
 // The playable adapter owns an older procedural Scout; use only this detailed companion rig.
 adventure.scout?.root?.setEnabled(false);
 function material(name,hex){
  const mat=new PBRMaterial(name,scene);
  mat.albedoColor=Color3.FromHexString(hex);mat.metallic=0;mat.roughness=.9;
  materials.push(mat);return mat;
 }
 function tracked(node){nodes.push(node);return node;}
 // Activity stations and props are original game art; gameplay rewards remain canonical.
 for(const [id,site] of Object.entries(ACTIVITY_SITES)){
  const ring=tracked(MeshBuilder.CreateTorus('activity-station-'+id,{diameter:5,thickness:.18,tessellation:20},scene));
  ring.position.set(site.x,.16,site.z);
  ring.material=material('station-'+id,PALETTE[id]);
  const mast=tracked(MeshBuilder.CreateCylinder('activity-beacon-'+id,{height:2,diameter:.25,tessellation:10},scene));
  mast.position.set(site.x,1,site.z);mast.material=ring.material;
 }
 const earth=material('farm-soil','#5b4330'),crop=material('harvest-corn','#8bb651');
 for(let i=0;i<9;i++){
  const x=ACTIVITY_SITES.farm.x+(i%3-1)*2.2,z=ACTIVITY_SITES.farm.z+(Math.floor(i/3)-1)*2.2;
  const soil=tracked(MeshBuilder.CreateBox('farm-plot-earth-'+i,{width:1.6,height:.16,depth:1.6},scene));
  soil.position.set(x,.09,z);soil.material=earth;
  const stem=tracked(MeshBuilder.CreateCylinder('farm-plot-crop-'+i,{height:1,diameterTop:.08,diameterBottom:.27,tessellation:6},scene));
  stem.position.set(x,.65,z);stem.material=crop;plots.push(stem);
 }
 const bobber=tracked(MeshBuilder.CreateSphere('fishing-bobber',{diameter:.35,segments:10},scene));
 bobber.position.set(ACTIVITY_SITES.fish.x,.5,ACTIVITY_SITES.fish.z+4);
 bobber.material=material('fishing-bobber-red','#d65a48');
 const homeRoot=new TransformNode('oak-grove-family-homestead',scene);
 homeRoot.position.set(12,0,-58);homeRoot.setEnabled(false);
 const homeWall=material('homestead-warm-board-siding','#b78d63');
 const homeRoof=material('homestead-weathered-shingle-roof','#4b3430');
 const homeTrim=material('homestead-painted-trim','#eee1c7');
 const homeGlass=material('homestead-window-glass','#6d9eae');
 function homeBox(name,width,height,depth,position,mat,rotationZ=0){
  const mesh=tracked(MeshBuilder.CreateBox(name,{width,height,depth},scene));
  mesh.parent=homeRoot;mesh.position.set(...position);mesh.rotation.z=rotationZ;mesh.material=mat;return mesh;
 }
 homeBox('homestead-main-house',8,4,6,[0,2,0],homeWall);
 homeBox('homestead-front-porch',3.2,.3,2.0,[0,.35,4],homeTrim);
 homeBox('homestead-front-door',1.15,2.4,.14,[0,1.2,3.08],homeTrim);
 for(const x of [-2.25,2.25])homeBox('homestead-front-window',1.25,1.2,.14,[x,2.55,3.08],homeGlass);
 homeBox('homestead-roof-left',4.8,.28,6.5,[-2.05,4.1,0],homeRoof,Math.PI/7);
 homeBox('homestead-roof-right',4.8,.28,6.5,[2.05,4.1,0],homeRoof,-Math.PI/7);
 homeBox('homestead-chimney',.7,1.5,.7,[2.65,5.15,-1.2],homeTrim);
 for(const x of [-1.2,1.2])homeBox('homestead-porch-post',.16,2.6,.16,[x,1.65,4.65],homeTrim);
 let physicsRuntime=null,bobberAggregate=null;
 const recipes=find('cook-recipe');
 for(const [id,recipe] of Object.entries(session.recipes())){
  const option=document.createElement('option');option.value=id;option.textContent=recipe.title;recipes?.append(option);
 }
 const updateOutcome=result=>{const output=find('activity-result');if(output)output.textContent=result;const progression=find('world-progression-status');if(progression)progression.textContent=result;};
 function onClick(id,site,handler){
  const node=find(id);if(!node)throw new Error('missing Babylon activity control: '+id);
  const listener=()=>{
   if(!session.canUse(site,adventure.snapshot().position)){
    updateOutcome('Walk to the '+ACTIVITY_SITES[site].title+' marker first.');
    return;
   }
   try{const outcome=handler();updateOutcome(id+': '+outcome.result);}
   catch(error){updateOutcome('Activity unavailable: '+String(error?.message||error));}
   updateUI();
  };
  node.addEventListener('click',listener);
  listeners.push([node,listener,'click']);
 }
 onClick('fishing-cast','fish',()=>{
  const result=session.castFish(find('fish-kind').value);
  if(result.result==='cast'&&bobberAggregate)
   physicsRuntime.setLinearVelocity('fishing-bobber',{x:0,y:2.2,z:3.5});
  return result;
 });
 onClick('fishing-reel','fish',()=>session.reelFish(Number(find('activity-aim').value)/100));
 onClick('hunting-track','hunt',()=>session.trackAnimal(find('hunt-kind').value));
 onClick('hunting-shoot','hunt',()=>session.shootAnimal(Number(find('activity-aim').value)/100));
 onClick('farm-action','farm',()=>session.farm(Number(find('farm-plot').value)));
 onClick('farm-water','farm',()=>session.waterFarm());
 onClick('cook-action','cook',()=>session.cook(find('cook-recipe').value));
 function onControl(id,event,handler){
  const node=find(id);if(!node)return;
  const listener=()=>{try{handler(node);}catch(error){updateOutcome('Unavailable: '+String(error?.message||error));}updateUI();};
  node.addEventListener(event,listener);listeners.push([node,listener,event]);
 }
 function emitEnvironment(){
  const save=session.snapshot().save;
  const environment={season:save.season,weather:save.weather,region:save.countyRegion,time:save.time};
  qa.worldTime=save.time;qa.environment=environment;
  window.dispatchEvent(new CustomEvent('river-valley-environment-change',{detail:environment}));
 }
 onControl('save-slot','change',node=>{
  const next=Number(node.value);if(!Number.isInteger(next)||next<0||next>2)return;
  if(!adventure.setSaveSlot(next))return;
  activeSlot=next;
  session=createActivitySession({core,skills,world,storage:saveStorage,slot:activeSlot});
  for(const waypoint of adventure.snapshot().discovered)session.discover(waypoint);
  const save=session.snapshot().save;
  const regionControl=find('county-region');if(regionControl)regionControl.value=save.countyRegion;
  adventure.setTime(save.time);emitEnvironment();
  updateOutcome('Loaded save slot '+(activeSlot+1)+'.');
 });
 const applyEnvironment=()=>{
  const result=session.setEnvironment({season:find('world-season')?.value,weather:find('world-weather')?.value});
  if(result.result==='updated'){emitEnvironment();updateOutcome('World environment: '+result.season+', '+result.weather+'.');}
  else updateOutcome('Invalid world environment selection.');
 };
 onControl('world-season','change',applyEnvironment);
 onControl('world-weather','change',applyEnvironment);
 const applyWorldTime=node=>{
  const hour=Number(node.value);
  const sessionAccepted=session.setTime(hour);
  if(!sessionAccepted){
   qa.worldTimeControl={requested:hour,sessionAccepted:false,gameAccepted:false};
   updateOutcome('World time was rejected by the canonical save rules.');
   return;
  }
  const gameAccepted=adventure.setTime(hour);
  qa.worldTimeControl={requested:hour,sessionAccepted:true,gameAccepted,
   sessionTime:session.snapshot().save.time,gameTime:adventure.snapshot().hour};
  if(!gameAccepted)throw new Error('The live game clock rejected the canonical world time.');
  qa.hour=hour;qa.worldTime=hour;
  emitEnvironment();
  updateOutcome('World time set to '+hour.toFixed(2)+'.');
 };
 onControl('world-time','input',applyWorldTime);
 onControl('world-time','change',applyWorldTime);
 onControl('region-travel','click',()=>{
  const id=find('county-region')?.value,stage=REGION_STAGES[id];
  if(!stage){updateOutcome('Choose a valid Posey County region.');return;}
  const moved=adventure.setPositionNearestWalkable(stage.x,stage.z,true,48);
  if(!moved){updateOutcome('No collision-free regional landing area is available.');return;}
  const position=adventure.snapshot().position;
  const offsetMeters=Math.hypot(position.x-stage.x,position.z-stage.z);
  const result=session.visitRegion(id);
  if(result.result==='invalid')throw new Error('The canonical save rules rejected region '+id+'.');
  qa.regionTravel={state:'arrived',region:id,target:{x:stage.x,z:stage.z},
   position:{x:position.x,z:position.z},offsetMeters,collisionSafe:true};
  emitEnvironment();
  updateOutcome(stage.title+': '+result.result+(result.result==='discovered'?' · +35 coins · +45 XP':''));
 });
 onControl('homestead-build','click',()=>{
  const result=session.buildHomestead();
  homeRoot.setEnabled(result.result==='built'||result.save.homestead);
  updateOutcome(result.result==='built'?'Oak Grove family homestead built · −250 coins.':
   result.result==='needs-coins'?'Homestead requires 250 coins.':'Your homestead is already built.');
 });
 onControl('pet-toggle','click',()=>{
  const enabled=!session.snapshot().save.pet;session.setPet(enabled);
  updateOutcome(enabled?'Scout companion enabled.':'Scout companion resting.');
 });
 function setPhysicsRuntime(runtime){
  if(!runtime?.enabled)return false;
  physicsRuntime=runtime;
  const site=ACTIVITY_SITES.fish;
  runtime.addStaticBox('fishing-water-surface',{x:site.x,y:.1,z:site.z+4,
   width:14,height:.2,depth:14,friction:.12,restitution:.02});
  bobber.position.set(site.x,.9,site.z+4);
  bobberAggregate=runtime.addDynamicSphere('fishing-bobber',bobber,{
   mass:.18,friction:.22,restitution:.08,linearDamping:.48,angularDamping:.72
  });
  qa.activitiesPhysics={state:bobberAggregate?'havok':'fallback',
   engine:'Havok Physics V2',bobberDynamic:Boolean(bobberAggregate),
   staticWaterCollider:true};
  return Boolean(bobberAggregate);
 }
 const controls={fish:['fishing-cast','fishing-reel'],hunt:['hunting-track','hunting-shoot'],
  farm:['farm-action','farm-water'],cook:['cook-action']};
 function updateUI(){
  const pos=adventure.snapshot().position,now=Date.now(),s=session.snapshot(now);
  const inventory=s.save.inventory;
  const economy=find('game-economy');
  if(economy)economy.textContent='Coins '+s.save.coins+' · XP '+s.save.xp+' · Level '+s.save.level+
   ' · Fish '+inventory.fish+' · Corn '+inventory.corn+' · Game '+inventory.game+
   ' · Meals '+inventory.meals+' · Quests '+s.save.completed.length+'/'+core.STOPS.length;
  for(const [id,buttons] of Object.entries(controls))
   for(const button of buttons){const node=find(button);if(node)node.disabled=!session.canUse(id,pos);}
  const cue=find('activity-cue');
  if(cue)cue.textContent=s.fishing
   ?'Fishing '+s.fishing.cue.phase+' · target '+Math.round(s.fishing.cue.target*100)+'% · progress '+s.fishing.progress+'/3'
   :s.hunting
    ?'Tracking '+s.hunting.kind+' · aim '+Math.round(s.hunting.target*100)+'% · '+Math.max(0,Math.ceil((s.hunting.expiresAt-now)/1000))+' seconds'
    :'Use the aim slider for the original bite/reel and moving wildlife challenges.';
  const bobberState=bobberAggregate?physicsRuntime.getBodyState('fishing-bobber'):null;
  const fishArt=fishLife.update(now,s.fishing,pos);
  qa.worldTime=s.save.time;
  qa.environment={season:s.save.season,weather:s.save.weather,region:s.save.countyRegion,time:s.save.time};
  qa.activities={rules:'canonical-ValleyCore',wildlifeSpecies:3,fishSpecies:fishLife.metadata.species.length,
   fishArt:{...fishLife.metadata,...fishArt},recipes:Object.keys(session.recipes()).length,
   wildlifeArt:wildlife.metadata,companion:companion.metadata,companionEnabled:Boolean(s.save.pet),
   quests:s.save.completed.length,questTotal:core.STOPS.length,
   inventory:{...inventory},coins:s.save.coins,xp:s.save.xp,saveSlot:activeSlot,season:s.save.season,weather:s.save.weather,
   region:s.save.countyRegion,time:s.save.time,homestead:s.save.homestead,pet:s.save.pet,
   mode:s.save.mode,worldEvents:s.save.worldSimulation?.events?.length||0,
   physics:{state:bobberAggregate?'havok':'kinematic-fallback',engine:bobberAggregate?'Havok Physics V2':'deterministic fallback',
    bobberDynamic:Boolean(bobberAggregate),bobber:bobberState}};
  const slotControl=find('save-slot');if(slotControl)slotControl.value=String(activeSlot);
  const seasonControl=find('world-season');if(seasonControl)seasonControl.value=s.save.season;
  const weatherControl=find('world-weather');if(weatherControl)weatherControl.value=s.save.weather;
  const timeControl=find('world-time');if(timeControl)timeControl.value=String(s.save.time);
  const homesteadButton=find('homestead-build');if(homesteadButton)homesteadButton.textContent=s.save.homestead?'Homestead built':'Build homestead · 250 coins';
  const petButton=find('pet-toggle');if(petButton)petButton.textContent=s.save.pet?'Scout: on':'Scout: off';
  homeRoot.setEnabled(Boolean(s.save.homestead));
  for(let i=0;i<plots.length;i++){
   const due=s.save.farmPlots[i],age=due?Math.max(.1,Math.min(1,1-(due-now)/8000)):0;
   plots[i].setEnabled(!!due);
   plots[i].scaling.y=Math.max(.12,age);
  }
 }
 function seedSaveSlot(slot,value){
  if(!Number.isInteger(slot)||slot<0||slot>2)return false;
  try{
   const validated=core.validateSave(value);
   saveStorage.setItem('river-family-adventure-v1-slot-'+slot,JSON.stringify(validated));
   if(slot===activeSlot){
    session=createActivitySession({core,skills,world,storage:saveStorage,slot:activeSlot});
    adventure.setTime(validated.time);emitEnvironment();updateUI();
   }
   return true;
  }catch{return false;}
 }
 function onDiscover(waypoint){
  const result=session.discover(waypoint);
  if(result.result==='completed')updateOutcome('Quest completed: '+result.id+' · '+result.coins+' coins.');
  updateUI();return result;
 }
 let lastUpdate=0;
 const observer=scene.onBeforeRenderObservable.add(()=>{
  const now=performance.now();
  if(now-lastUpdate<100)return;
  lastUpdate=now;
  const position=adventure.snapshot().position,animals=session.wildlife(Date.now(),position);
  wildlife.update(animals,now,position);
  companion.setEnabled(Boolean(session.snapshot().save.pet));
  companion.update(position,now,Number.isFinite(qa.playerGroundY)?qa.playerGroundY:0);
  if(!bobberAggregate)bobber.position.y=.45+Math.sin(now*.004)*.13;
  updateUI();
 });
 const initialSave=session.snapshot().save;
 const initialRegionControl=find('county-region');if(initialRegionControl)initialRegionControl.value=initialSave.countyRegion;
 adventure.setTime(initialSave.time);
 emitEnvironment();
 updateUI();
 return Object.freeze({
  onDiscover,session,setPhysicsRuntime,seedSaveSlot,
  async dispose(){
   scene.onBeforeRenderObservable.remove(observer);
   wildlife.dispose();fishLife.dispose();companion.dispose();homeRoot.dispose(true,false);
   for(const [node,listener,event='click'] of listeners)node.removeEventListener(event,listener);
   for(const node of nodes)node.dispose();
   for(const mat of materials)mat.dispose();
   await saveStorage.close();
  }
 });
}
