import {Scene} from '@babylonjs/core/scene.js';
import {ArcRotateCamera} from '@babylonjs/core/Cameras/arcRotateCamera.js';
import {Vector3} from '@babylonjs/core/Maths/math.vector.js';
import {Color4} from '@babylonjs/core/Maths/math.color.js';
import {HemisphericLight} from '@babylonjs/core/Lights/hemisphericLight.js';
import {DirectionalLight} from '@babylonjs/core/Lights/directionalLight.js';
import {ShadowGenerator} from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import {createProductionEngine} from './engine-bootstrap.mjs';
import {resolve} from './quality.mjs';
import {installPlayable} from './playable.mjs';
import {loadVerifiedHero} from './verified-hero.mjs';
import {installLocalMedia} from './local-media.mjs';
import {installSharedActivities} from './activities-ui.mjs';
import {createBabylonHud} from './hud.mjs';
import {createFrameSupervisor} from './frame-supervisor.mjs';
import {EngineInstrumentation} from '@babylonjs/core/Instrumentation/engineInstrumentation.js';
import {SceneInstrumentation} from '@babylonjs/core/Instrumentation/sceneInstrumentation.js';
import {createBabylonPerformanceProfiler} from './performance-profiler.mjs';
import {mountGeographicStage} from './geo-stage.mjs';
import {createPhysicsRuntime} from './physics-runtime.mjs';
import {createCinematicLighting} from './cinematic-lighting.mjs';
import {installEnvironmentCoordinator} from './environment-coordinator.mjs';
import {installGameplaySystems} from './gameplay-systems.mjs';
import {detectBrowserCapabilities,chooseComputeProfile} from './runtime-capabilities.mjs';
const canvas=document.getElementById('babylon-world');
const status=document.getElementById('status');
const quality=document.getElementById('quality');
const controlPanel=document.getElementById('control-panel');
const panelToggle=document.getElementById('panel-toggle');
function setPanelCollapsed(collapsed){
 if(!controlPanel||!panelToggle)return;
 controlPanel.classList.toggle('collapsed',collapsed);
 panelToggle.setAttribute('aria-expanded',String(!collapsed));
 panelToggle.textContent=collapsed?'Show adventure panel':'Hide adventure panel';
}
const togglePanel=()=>setPanelCollapsed(!controlPanel?.classList.contains('collapsed'));
if(window.matchMedia?.('(max-width: 600px)').matches)setPanelCollapsed(true);
panelToggle?.addEventListener('click',togglePanel);
const rendererPreference=new URLSearchParams(window.location.search).get('renderer');
const {engine,backend:renderBackend}=await createProductionEngine(canvas,{
 preferWebGPU:rendererPreference!=='webgl2'
});
const backendLabel=renderBackend==='webgpu'?'WebGPU':'WebGL2';
const scene=new Scene(engine);
scene.clearColor=new Color4(.49,.66,.71,1);
const camera=new ArcRotateCamera('valley-camera',Math.PI/3,1.15,65,new Vector3(0,0,0),scene);
camera.attachControl(canvas,true);
camera.lowerRadiusLimit=12;camera.upperRadiusLimit=140;
const ambient=new HemisphericLight('ambient',new Vector3(0,1,0),scene);
ambient.intensity=.75;
const sun=new DirectionalLight('sun',new Vector3(-.5,-1,-.35),scene);
sun.position=new Vector3(50,90,35);sun.intensity=2;
let shadows=new ShadowGenerator(1024,sun);
shadows.usePercentageCloserFiltering=true;
const cinematicLighting=createCinematicLighting(scene,{sun,ambient});
const staticShadowCasters=new Set();
const physicsAbort=new AbortController();
let physicsRuntime=null,geographyInfo=null,worldPhysicsRegistered=false,activityPhysicsAttached=false;
let sharedActivities=null,playerPhysicsAttached=false,adventure=null;
let sceneHasRendered=false,playerPhysicsAttachAttempts=0,playerPhysicsAttachScheduled=false;
let geographicState='loading';
let geography=null,qa=null;
function applyQuality(name){
 const p=resolve(name);
 cinematicLighting.setQuality(p.name);
 engine.setHardwareScalingLevel(p.hardwareScaling);
 if(shadows.getShadowMap()?.getSize().width!==p.shadowMap){
  shadows.dispose();
  shadows=new ShadowGenerator(p.shadowMap,sun);
  shadows.usePercentageCloserFiltering=true;
 }
 const shadowMap=shadows.getShadowMap();
 for(const caster of staticShadowCasters){
  const renderList=shadowMap?.renderList;
  if(!Array.isArray(renderList)||!renderList.includes(caster))shadows.addShadowCaster(caster,false);
 }
 const terrainResolution=geography?.setTerrainResolution(p.terrainResolution);
 if(terrainResolution&&physicsRuntime?.enabled){physicsRuntime.replaceTerrain(geography?.terrain?.mesh);qa.physics=physicsRuntime.snapshot();}
 if(qa&&terrainResolution){qa.terrainResolution=terrainResolution;qa.meshCount=scene.meshes.length;qa.vegetation=geography?.vegetation?.metadata??qa.vegetation??null;}
 const terrainState=geography?.terrain?.metadata?.state||'loading';
 status.textContent='Babylon.js '+backendLabel+' · '+p.name+
  ' · terrain '+terrainState+' · relative game elevations · registered tiles: 0';
 return p;
}
canvas.addEventListener('pointerdown',()=>canvas.focus({preventScroll:true}));
quality.addEventListener('change',()=>{applyQuality(quality.value);canvas.focus({preventScroll:true});});
applyQuality(quality.value);
const browserCapabilities=detectBrowserCapabilities({
 webgl2:renderBackend==='webgl2',
 webAssembly:typeof WebAssembly!=='undefined',
 worker:typeof Worker!=='undefined',
 sharedArrayBuffer:typeof SharedArrayBuffer!=='undefined',
 crossOriginIsolated:globalThis.crossOriginIsolated===true,
 hardwareConcurrency:navigator.hardwareConcurrency
});
qa={frames:0,meshCount:scene.meshes.length,activeMeshes:0,renderState:'healthy',renderFaults:0,heroState:'loading',
 rendererBackend:renderBackend,
 browserCapabilities,computePolicy:chooseComputeProfile(browserCapabilities),
 physics:{state:'loading',enabled:false,backend:'Havok Physics V2'}};
function refreshWorldCollisionObstacles(){
 const assets=geographyInfo?.externalTownAssets?.assets||[];
 const storefront=sharedActivities?.worldObstacles?.()||[];
 qa.worldCollisionObstacleCount=adventure.setWorldObstacles([...assets,...storefront]);
}
const profileEnabled=new URLSearchParams(window.location.search).get('profile')==='1';
const performanceProfiler=profileEnabled?createBabylonPerformanceProfiler({
 engine,scene,EngineInstrumentationClass:EngineInstrumentation,SceneInstrumentationClass:SceneInstrumentation
}):null;
qa.performanceProfiling=Object.freeze({enabled:profileEnabled,state:profileEnabled?'recording':'disabled',sampleIntervalMs:profileEnabled?250:null,localOnly:true});
qa.capturePerformance=()=>performanceProfiler?.snapshot()??Object.freeze({state:'disabled'});
const physicsQaMode=new URLSearchParams(location.search).get('qa')==='physics';
if(physicsQaMode){
 qa.runPhysicsAcceptance=async()=>{
  if(!physicsRuntime?.enabled)return Object.freeze({state:'fallback',reason:physicsRuntime?.snapshot?.().reason||'Havok is not initialized'});
  const x=-700,z=-700,y=0,ids=[
   'qa-acceptance-floor','qa-acceptance-ramp','qa-acceptance-step','qa-acceptance-wall'
  ];
  let slopeController=null,stepController=null,wallController=null,controlController=null;
  const finitePosition=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
  const afterFrame=()=>new Promise(resolve=>scene.onAfterRenderObservable.addOnce(()=>resolve()));
  try{
   const floor=physicsRuntime.addStaticBox(ids[0],{x,y:y-.1,z,width:40,height:.2,depth:40});
   const angle=20*Math.PI/180;
   const ramp=physicsRuntime.addStaticBox(ids[1],{
    x,y:y+4*Math.sin(angle)+.125*Math.cos(angle),z:z-10,
    width:8,height:.25,depth:4,roll:angle
   });
   const step=physicsRuntime.addStaticBox(ids[2],{
    x:x-3.5,y:y+.14,z,width:.5,height:.28,depth:4
   });
   const wall=physicsRuntime.addStaticBox(ids[3],{
    x:x+2.5,y:y+2.5,z:z+10,width:.2,height:5,depth:6
   });
   if(!floor||!ramp||!step||!wall)throw Error('QA collision geometry could not be created');
   await afterFrame();await afterFrame();
   slopeController=physicsRuntime.createCharacterController({
    x:x-3,y:y+Math.sin(angle)+.25*Math.cos(angle)+1.5,z:z-10
   },{capsuleHeight:3,capsuleRadius:.8});
   await afterFrame();
   const slopeStart=slopeController?.getPosition();
   slopeController?.moveBy({x:6,y:6*Math.sin(angle),z:0});
   await afterFrame();
   const slopeEnd=slopeController?.getPosition();
   const slopePassed=finitePosition(slopeStart)&&finitePosition(slopeEnd)&&
    slopeEnd.x>slopeStart.x+5&&slopeEnd.y>slopeStart.y+1.7;
   slopeController.dispose();slopeController=null;
   stepController=physicsRuntime.createCharacterController({x:x-5,y:y+1.5,z},{capsuleHeight:3,capsuleRadius:.8});
   await afterFrame();
   stepController?.moveBy({x:3,y:0,z:0});
   await afterFrame();
   const stepEnd=stepController?.getPosition();
   const stepPassed=finitePosition(stepEnd)&&stepEnd.x>x-2.5;
   stepController.dispose();stepController=null;
   wallController=physicsRuntime.createCharacterController({x,y:y+1.5,z:z+10},{capsuleHeight:3,capsuleRadius:.8});
   await afterFrame();
   const wallStart=wallController?.getPosition();
   wallController?.moveBy({x:4,y:0,z:0});
   await afterFrame();
   const wallEnd=wallController?.getPosition();
   const wallBlocked=finitePosition(wallStart)&&finitePosition(wallEnd)&&
    Math.abs(wallEnd.x-wallStart.x)<.15;
   wallController?.moveBy({x:0,y:0,z:2});
   await afterFrame();
   const slideEnd=wallController?.getPosition();
   const wallSlide=finitePosition(slideEnd)&&slideEnd.z>z+11.5&&Math.abs(slideEnd.x-wallEnd.x)<.2;
   const recoveryStart=slideEnd;
   wallController?.moveBy({x:-1.5,y:0,z:0});
   await afterFrame();
   const recoveryEnd=wallController?.getPosition();
   const recovery=finitePosition(recoveryStart)&&finitePosition(recoveryEnd)&&
    recoveryEnd.x<recoveryStart.x-.75;
   physicsRuntime.removeBody(ids[3]);
   controlController=physicsRuntime.createCharacterController({x,y:y+1.5,z:z+10},{capsuleHeight:3,capsuleRadius:.8});
   await afterFrame();
   const controlStart=controlController?.getPosition();
   controlController?.moveBy({x:4,y:0,z:0});
   await afterFrame();
   const controlEnd=controlController?.getPosition();
   const clearLane=finitePosition(controlStart)&&finitePosition(controlEnd)&&controlEnd.x>controlStart.x+3.5;
   return Object.freeze({
    state:'completed',backend:physicsRuntime.snapshot().backend,
    slope:{passed:slopePassed,start:slopeStart,end:slopeEnd,maxSlopeDegrees:38},
    curbStep:{passed:stepPassed,heightMeters:.28,stepAssistMeters:.32,position:stepEnd},
    tallWall:{passed:wallBlocked,start:wallStart,position:wallEnd},
    wallSlide:{passed:wallSlide,position:slideEnd},
    collisionRecovery:{passed:recovery,start:recoveryStart,end:recoveryEnd},
    clearLane:{passed:clearLane,start:controlStart,end:controlEnd},
    allPassed:slopePassed&&stepPassed&&wallBlocked&&wallSlide&&recovery&&clearLane
   });
  }catch(error){
   return Object.freeze({state:'error',reason:String(error?.message||error)});
  }finally{
   slopeController?.dispose();stepController?.dispose();wallController?.dispose();controlController?.dispose();
   for(const id of ids)physicsRuntime.removeBody(id);
  }
 };
}
function attachPhysicsRuntime(){
 if(!physicsRuntime?.enabled)return;
 if(geographyInfo&&!worldPhysicsRegistered){
  physicsRuntime.registerWorld({terrainMesh:geography?.terrain?.mesh,
   buildings:geographyInfo.externalTownAssets?.assets||[],
   heightAtLocal:(x,z)=>geography?.terrain?.heightAtLocal(x,z)??0});
  worldPhysicsRegistered=true;
 }
 if(geographyInfo && adventure && !playerPhysicsAttached && sceneHasRendered &&
    !playerPhysicsAttachScheduled && playerPhysicsAttachAttempts<3){
  playerPhysicsAttachAttempts++;
  const position=adventure.snapshot().position;
  const sampledGround=geography?.terrain?.heightAtLocal(position.x,position.z);
  const ground=Number.isFinite(sampledGround)?sampledGround:0;
  let character=null;
  try{
   character=physicsRuntime.createCharacterController({
    x:position.x,y:ground+1.5,z:position.z
   },{capsuleHeight:3,capsuleRadius:.8});
   if(character && adventure.attachPhysicsController(character)){
    playerPhysicsAttached=true;
    qa.physicsCharacter='havok-swept-capsule';
    qa.physicsAttachState='attached';
   }else{
    character?.dispose();
    qa.physicsCharacter='deterministic-fallback';
    qa.physicsAttachState='controller-unavailable';
   }
  }catch(error){
   character?.dispose();
   qa.physicsCharacter='deterministic-fallback';
   qa.physicsAttachState='error';
   qa.physicsAttachError=String(error?.message||error);
  }
  if(!playerPhysicsAttached && playerPhysicsAttachAttempts<3 && !playerPhysicsAttachScheduled){
   playerPhysicsAttachScheduled=true;
   scene.onAfterRenderObservable.addOnce(()=>{
    playerPhysicsAttachScheduled=false;
    attachPhysicsRuntime();
   });
  }
 }
 if(sharedActivities&&!activityPhysicsAttached){
  sharedActivities.setPhysicsRuntime(physicsRuntime);
  activityPhysicsAttached=true;
 }
 qa.physics=physicsRuntime.snapshot();
}
scene.onAfterRenderObservable.addOnce(()=>{
 sceneHasRendered=true;
 attachPhysicsRuntime();
});
void createPhysicsRuntime(scene,{signal:physicsAbort.signal}).then(runtime=>{
 physicsRuntime=runtime;qa.physics=runtime.snapshot();attachPhysicsRuntime();
}).catch(error=>{
 qa.physics={state:'fallback',enabled:false,backend:'deterministic-gameplay-collision',
  reason:String(error?.message||error)};
});
geography=mountGeographicStage(scene,{getTerrainResolution:()=>resolve(quality.value).terrainResolution});
const layerControls=[...document.querySelectorAll('[data-world-layer]')];
const layerVisibility=new Map(layerControls.map(control=>[control.dataset.worldLayer,true]));
const layerStatus=document.getElementById('world-layer-status');
function applyWorldLayer(id,visible){
 layerVisibility.set(id,visible);
 const result=geography?.setLayerVisible(id,visible);
 if(result?.reason){layerStatus.textContent=id+': '+result.reason;return;}
 if(qa)qa.worldLayers=Object.fromEntries(layerVisibility);
 layerStatus.textContent=id+' '+(visible?'shown':'hidden')+(result?' · '+result.count+' scene objects':' · waiting for world load');
}
for(const control of layerControls){
 control.addEventListener('change',()=>applyWorldLayer(control.dataset.worldLayer,control.checked));
}

void geography.ready.then(info=>{
 geographyInfo=info;
 geographicState=info.state==='source-plotted'?'source-plotted':'unavailable';
 qa.terrainResolution=geography.setTerrainResolution(resolve(quality.value).terrainResolution);
 qa.geography=info;
 refreshWorldCollisionObstacles();
 qa.vegetation=geography.vegetation?.metadata??info.vegetation??null;
 for(const [id,visible] of layerVisibility)geography.setLayerVisible(id,visible);
 qa.worldLayers=Object.fromEntries(layerVisibility);
 for(const mesh of geography.courthouse?.meshes||[])staticShadowCasters.add(mesh);
 qa.meshCount=scene.meshes.length;
 applyQuality(quality.value);
 if(!environmentCoordinator){
  environmentCoordinator=installEnvironmentCoordinator({
   scene,lighting:cinematicLighting,vegetation:geography.vegetation||null,applyQuality,qa
  });
  qa.environmentCoordinator=environmentCoordinator.snapshot;
 }
 attachPhysicsRuntime();
}).catch(error=>{
 geographicState='unavailable';
 qa.geography={state:'unavailable',error:String(error?.message||error)};
 qa.vegetation=null;
 applyQuality(quality.value);
});
adventure=installPlayable({
 scene,engine,camera,qa,onDiscover:id=>sharedActivities?.onDiscover(id),
 onInteract:position=>sharedActivities?.onInteract(position)===true,
 getMovementSpeedMultiplier:()=>sharedActivities?.movementSpeedMultiplier?.()??1,
 getTerrainHeight:(x,z)=>geography?.terrain?.heightAtLocal(x,z),
 getInteriorManager:()=>geography?.interiorManager
});
const hud=createBabylonHud(scene,qa);
qa.gui={state:'ready',package:'@babylonjs/gui',hud:'fullscreen-2d',pointerTransparent:true};
qa.lighting=cinematicLighting.snapshot;
let environmentCoordinator=null;
const lightingObserver=scene.onBeforeRenderObservable.add(()=>{
 qa.lighting=cinematicLighting.update(qa.hour??16);
 hud.update(qa);
});
sharedActivities=await installSharedActivities({scene,adventure,qa});
refreshWorldCollisionObstacles();
// Phase 2 gameplay systems: quests, dialogue, Scout, wildlife, day clock
// + weather, dailies, Harvest Fair, economy, saves, shop proximity,
// minigame handoff, onboarding, accessibility and the river outfit —
// wired end to end on the full game. A failure here must never take the
// world down with it, so it installs best-effort and reports on qa.
let gameplaySystems=null;
try{
 gameplaySystems=await installGameplaySystems({
  scene,adventure,geography,environmentCoordinator,
  getEnvironmentCoordinator:()=>environmentCoordinator,qa,sharedActivities,hud
 });
 qa.gameplaySystemsState='installed';
}catch(error){
 qa.gameplaySystemsState='error';
 qa.gameplaySystemsError=String(error?.message||error);
 const adventureStatus=document.getElementById('adventure-status');
 if(adventureStatus)adventureStatus.textContent='Gameplay systems unavailable: '+qa.gameplaySystemsError;
}
const requestedActivity=new URLSearchParams(window.location.search).get('activity');
if(requestedActivity)qa.activityDeepLink=sharedActivities.enterActivity(requestedActivity);
if(physicsQaMode)qa.seedSaveSlot=(slot,save)=>sharedActivities.seedSaveSlot(slot,save);
attachPhysicsRuntime();
for(const id of adventure.snapshot().discovered)sharedActivities.onDiscover(id);
const media=installLocalMedia();
const heroAbort=new AbortController();
const heroStatus=document.getElementById('hero-status');
void loadVerifiedHero({scene,qa,signal:heroAbort.signal}).then(controller=>{
 if(heroAbort.signal.aborted){controller.dispose();return;}
 adventure.attachHeroVisual(controller);
 qa.meshCount=scene.meshes.length;
 if(heroStatus)heroStatus.textContent='Verified River Explorer: 27 bones, 13 clips, PBR materials';
}).catch(error=>{
 if(heroAbort.signal.aborted)return;
 qa.heroState='fallback';qa.heroError=String(error?.message||error);
 if(heroStatus)heroStatus.textContent='River Explorer fallback active: '+qa.heroError;
});
qa.meshCount=scene.meshes.length;
window.__RIVER_BABYLON_QA__=qa;
const renderSupervisor=createFrameSupervisor({
 render:()=>scene.render(),
 onFrame:()=>{
  qa.frames++;
  qa.activeMeshes=scene.getActiveMeshes().length;
 },
 onError:({message,failureCount,retryFrames})=>{
  qa.renderState='degraded';
  qa.renderFaults++;
  qa.lastRenderError=message;
  status.textContent=backendLabel+' render fault ('+failureCount+') · retry in '+retryFrames+' frames · '+message;
 },
 onRecovered:()=>{
  qa.renderState='healthy';
  qa.lastRenderError=null;
  applyQuality(quality.value);
 }
});
engine.runRenderLoop(()=>renderSupervisor.tick());
window.addEventListener('resize',()=>engine.resize());
window.addEventListener('pagehide',()=>{panelToggle?.removeEventListener('click',togglePanel);heroAbort.abort();physicsAbort.abort();performanceProfiler?.dispose();physicsRuntime?.dispose();media?.dispose();void sharedActivities?.dispose();gameplaySystems?.dispose();hud.dispose();environmentCoordinator?.dispose();scene.onBeforeRenderObservable.remove(lightingObserver);geography.dispose();engine.stopRenderLoop();scene.dispose();engine.dispose();},{once:true});
