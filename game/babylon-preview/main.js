import {Scene} from '@babylonjs/core/scene.js';
import {ArcRotateCamera} from '@babylonjs/core/Cameras/arcRotateCamera.js';
import {Vector3} from '@babylonjs/core/Maths/math.vector.js';
import {Color4} from '@babylonjs/core/Maths/math.color.js';
import {HemisphericLight} from '@babylonjs/core/Lights/hemisphericLight.js';
import {DirectionalLight} from '@babylonjs/core/Lights/directionalLight.js';
import {CascadedShadowGenerator} from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator.js';
import {createProductionEngine, NoWebGLError} from './engine-bootstrap.mjs';
import {resolve, resolveRung, rungForPreset, PRESET_RUNGS} from './quality.mjs';
import {DEFAULT_BOOKMARKS, applyCameraBookmark, parseViewPermalink, resolveViewToken, serializeViewPermalink, ALL_LAYER_IDS} from './open-world-view.mjs';
import {enableAllDomainLayers, preferVisualRung, PRODUCTION_VISUAL_TARGET} from './visual-ambition.mjs';
import {installPlayable} from './playable.mjs';
import {loadVerifiedHero} from './verified-hero.mjs';
import {installLocalMedia} from './local-media.mjs';
import {createBabylonHud} from './hud.mjs';
import {createFrameSupervisor, createQualityGovernor} from './frame-supervisor.mjs';
import {EngineInstrumentation} from '@babylonjs/core/Instrumentation/engineInstrumentation.js';
import {SceneInstrumentation} from '@babylonjs/core/Instrumentation/sceneInstrumentation.js';
import {createBabylonPerformanceProfiler} from './performance-profiler.mjs';
import {createPhysicsRuntime} from './physics-runtime.mjs';
import {createHydrologyRuntimeBinding} from './hydrology-runtime.mjs';
import {createCinematicLighting} from './cinematic-lighting.mjs';
import {installEnvironmentCoordinator} from './environment-coordinator.mjs';
import {detectBrowserCapabilities,chooseComputeProfile} from './runtime-capabilities.mjs';
import {configureLocalDecoders} from './decoders.mjs';
import {rebuildProceduralTextures} from './procedural-textures.mjs';
import {createBlobShadows} from './blob-shadows.mjs';
import {createLoadingScreen} from './loading-screen.mjs';
import {shareMoment, captureCanvasBlob, shareSupport} from './share.mjs';
import {renderMapFallback} from './map-fallback.mjs';
import {FLAGS} from './flags.mjs';
import {gameBus} from './event-bus.mjs';
import {ABOUT_TOWN_NOTE, OSM_ATTRIBUTION} from './landmarks.mjs';
const canvas=document.getElementById('babylon-world');
const status=document.getElementById('status');
const quality=document.getElementById('quality');
const openWorldPermalink=parseViewPermalink(window.location.search);
if(openWorldPermalink.quality && [...quality.options].some(option=>option.value===openWorldPermalink.quality)) quality.value=openWorldPermalink.quality;
const controlPanel=document.getElementById('control-panel');
const panelToggle=document.getElementById('panel-toggle');
function setPanelCollapsed(collapsed){
 if(!controlPanel||!panelToggle)return;
 controlPanel.classList.toggle('collapsed',collapsed);
 panelToggle.setAttribute('aria-expanded',String(!collapsed));
 panelToggle.setAttribute('aria-label',collapsed?'Open adventure panel':'Close adventure panel');
}
const togglePanel=()=>setPanelCollapsed(!controlPanel?.classList.contains('collapsed'));
// Headless by default on every screen (2026-12-09): the game opens on the
// world, not on the settings drawer. The gear toggle re-opens it.
setPanelCollapsed(true);
panelToggle?.addEventListener('click',togglePanel);
const rendererPreference=new URLSearchParams(window.location.search).get('renderer');
// Loading screen (Row 35): determinate steps, fed by the world loader
// below; the "Play with low detail" button drops to the lowest rung.
const loadingScreen=createLoadingScreen({
  root:document.getElementById('loading-screen'),
  bar:document.getElementById('loading-bar'),
  label:document.getElementById('loading-label'),
  lowDetailButton:document.getElementById('loading-low-detail'),
  onLowDetail:()=>{ quality.value='low'; applyQualityByRung(9); },
});
loadingScreen.show('Starting the engine…');
let toastTimer=null;
function showToast(msg){
  const el=document.getElementById('game-toast');
  if(!el)return;
  el.textContent=msg;
  el.style.display='block';
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{el.style.display='none';},4000);
}
// Self-hosted decoders (Row 12) before any GLB loads: Draco, meshopt and
// KTX2 all resolve to local Vite assets, never a CDN.
configureLocalDecoders();
let engine, renderBackend, engineWarning=null;
try {
  ({engine, backend:renderBackend, warning:engineWarning}=await createProductionEngine(canvas,{
    // WebGL2 is primary; WebGPU is opt-in via ?renderer=webgpu (Row 33).
    preferWebGPU:rendererPreference==='webgpu',
  }));
} catch (error) {
  if (error instanceof NoWebGLError || error?.code === 'NO_WEBGL') {
    // Playable 2D map fallback (Row 33): same quests/shop/minigame
    // links as HTML inside this page — never a separate offline.html.
    loadingScreen.hide();
    canvas.style.display='none';
    const fallback=document.getElementById('map-fallback');
    fallback.hidden=false;
    const questsData=await fetch('./data/quests.json',{credentials:'same-origin',cache:'force-cache'})
      .then((r)=>r.json()).catch(()=>({quests:[]}));
    renderMapFallback(fallback,{
      quests:questsData.quests||[],
      shopUrl:'./babylon-preview.html?activity=shop',
      minigames:[
        {href:'./babylon-preview.html?activity=fish',label:'Fishing'},
        {href:'./babylon-preview.html?activity=cook',label:'Cooking'},
        {href:'./babylon-preview.html?activity=scout',label:'Scout training'},
      ],
      onQuest:(id)=>{ const q=(questsData.quests||[]).find((x)=>x.id===id); if(q) alert(q.title+' — '+q.direction); },
    });
    status.textContent='2D map mode — this device has no WebGL. The town, jobs and shop are all here.';
    throw error;
  }
  throw error;
}
const backendLabel=renderBackend==='webgpu'?'WebGPU':renderBackend==='webgl1'?'WebGL1 (low)':'WebGL2';
const scene=new Scene(engine);
scene.clearColor=new Color4(.49,.66,.71,1);
// Delayed texture loading (Row 15): textures stream in on demand
// instead of blocking the first frame.
scene.useDelayedTextureLoading=true;
const camera=new ArcRotateCamera('valley-camera',Math.PI/3,1.15,65,new Vector3(0,0,0),scene);
camera.attachControl(canvas,true);
const initialBookmark=openWorldPermalink.view?resolveViewToken(openWorldPermalink.view,DEFAULT_BOOKMARKS):null;
if(initialBookmark)applyCameraBookmark(camera,initialBookmark,{durationMs:0});
camera.lowerRadiusLimit=12;camera.upperRadiusLimit=140;
const ambient=new HemisphericLight('ambient',new Vector3(0,1,0),scene);
ambient.intensity=.75;
const sun=new DirectionalLight('sun',new Vector3(-.5,-1,-.35),scene);
sun.position=new Vector3(50,90,35);sun.intensity=2;
// Tamed CSM shadows (Row 16): 1 directional sun + hemisphere, no SSAO2.
// autoCalcDepthBounds is off; shadowMaxZ is tight on the town; the
// shadow map re-renders on a rung-driven cadence (0 = frozen).
let shadows=new CascadedShadowGenerator(1024,sun);
shadows.usePercentageCloserFiltering=true;
shadows.autoCalcDepthBounds=false;
shadows.shadowMaxZ=900;
shadows.numCascades=2;
const cinematicLighting=createCinematicLighting(scene,{sun,ambient});
const staticShadowCasters=new Set();
const physicsAbort=new AbortController();
let physicsRuntime=null,geographyInfo=null,worldPhysicsRegistered=false,activityPhysicsAttached=false;
let sharedActivities=null,playerPhysicsAttached=false,adventure=null;
let sceneHasRendered=false,playerPhysicsAttachAttempts=0,playerPhysicsAttachScheduled=false;
let geographicState='loading';
let geography=null,qa=null;
let currentRung=6;
let blobShadows=null;
function applyQualityByRung(rung){
 const p=resolveRung(rung);
 currentRung=rung;
 cinematicLighting.setQuality(p.preset);
 engine.setHardwareScalingLevel(p.hardwareScaling);
 if(p.shadowCascades===0){
  // Shadows off on the cheapest rungs: blob shadows carry the grounding.
  if(shadows){shadows.dispose();shadows=null;}
  blobShadows?.setEnabled(true);
 } else {
  if(!shadows){
   shadows=new CascadedShadowGenerator(p.shadowMap,sun);
   shadows.usePercentageCloserFiltering=true;
   shadows.autoCalcDepthBounds=false;
   shadows.shadowMaxZ=900;
  }
  if(shadows.getShadowMap()?.getSize().width!==p.shadowMap){
   shadows.dispose();
   shadows=new CascadedShadowGenerator(p.shadowMap,sun);
   shadows.usePercentageCloserFiltering=true;
   shadows.autoCalcDepthBounds=false;
   shadows.shadowMaxZ=900;
  }
  shadows.numCascades=p.shadowCascades;
  // shadowRefreshFrames: 1 = every frame, 0 = frozen. The map's
  // refreshRate re-renders shadows only every N frames.
  shadows.getShadowMap().refreshRate=p.shadowRefreshFrames===0?0:Math.max(1,p.shadowRefreshFrames);
  const shadowMap=shadows.getShadowMap();
  for(const caster of staticShadowCasters){
   const renderList=shadowMap?.renderList;
   if(!Array.isArray(renderList)||!renderList.includes(caster))shadows.addShadowCaster(caster,false);
  }
  blobShadows?.setEnabled(false);
 }
 const textureQuality=geography?.setTextureQuality?.(rung);
 if(qa&&textureQuality)qa.textureQuality=textureQuality;
 const terrainResolution=geography?.setTerrainResolution(p.terrainResolution);
 if(terrainResolution&&physicsRuntime?.enabled){physicsRuntime.replaceTerrain(geography?.terrain?.mesh);qa.physics=physicsRuntime.snapshot();}
 if(qa&&terrainResolution){qa.terrainResolution=terrainResolution;qa.meshCount=scene.meshes.length;qa.vegetation=geography?.vegetation?.metadata??qa.vegetation??null;}
 const terrainState=geography?.terrain?.metadata?.state||'loading';
 const waterTier=p.waterTier;
 if(geography?.terrain?.setWaterTier)void geography.terrain.setWaterTier(waterTier);
 if(geography?.buildings?.setLodRadii)geography.buildings.setLodRadii(p.lodDetailM,p.lodDetailM+200);
 if(qa){qa.qualityRung=rung;qa.qualityPreset=p.preset;qa.waterTier=waterTier;}
 status.textContent='Babylon.js '+backendLabel+' · '+p.preset+
  ' · terrain '+terrainState+' · relative game elevations · registered tiles: 0';
 gameBus.emit('quality-changed',{rung,preset:p.preset});
 return p;
}
function applyQuality(name){
 const rung=rungForPreset(name);
 return applyQualityByRung(rung);
}
canvas.addEventListener('pointerdown',()=>canvas.focus({preventScroll:true}));
quality.addEventListener('change',()=>{
  const rung=rungForPreset(quality.value);
  qualityGovernor.setRung(rung);
  applyQualityByRung(rung);
  canvas.focus({preventScroll:true});
});
// Initial rung from the GPU string (Row 19): a SwiftShader / weak-GPU
// device starts at the cheap end of the ladder instead of dropping
// through every rung on its first seconds in town.
const initialRung=preferVisualRung(engine.getGlInfo?.().renderer||'',{
  preset:quality.value || PRODUCTION_VISUAL_TARGET.preset,
  hardwareConcurrency:navigator.hardwareConcurrency,
  deviceMemory:navigator.deviceMemory,
});
const selectedInitialRung=engineWarning?10:initialRung;
if(engineWarning)status.textContent=backendLabel+' · '+engineWarning;
applyQualityByRung(selectedInitialRung);
const qualityGovernor=createQualityGovernor({
  initialRung:selectedInitialRung,
  onRungChange:(rung)=>{
    const steppedDown=rung>currentRung;
    applyQualityByRung(rung);
    if(steppedDown&&rung>=8)showToast('Detail lowered to keep the valley smooth.');
  },
});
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
   // Refresh after deterministic cleanup: render-loop snapshots can observe
   // temporary acceptance capsules while the probe is still executing.
   const finalPhysicsSnapshot=physicsRuntime.snapshot();
   qa.physics=finalPhysicsSnapshot;
   const playerAttached=playerPhysicsAttached&&qa.physicsCharacter==='havok-swept-capsule';
   qa.physicsControllerAudit=Object.freeze({
    activeControllers:finalPhysicsSnapshot.characterControllerCount,
    playerAttached,
    temporaryControllers:Math.max(0,finalPhysicsSnapshot.characterControllerCount-(playerAttached?1:0))
   });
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
  // Spawn the capsule on the terrain MESH support (not the bilinear
  // sampler): its bottom must start at mesh + keepDistance, never inside
  // the mesh, or the solver's penetration recovery launches it.
  const meshSupport=geography?.terrain?.meshSupportAtLocal?.(position.x,position.z);
  const sampledGround=Number.isFinite(meshSupport)?meshSupport
   :geography?.terrain?.heightAtLocal(position.x,position.z);
  const ground=Number.isFinite(sampledGround)?sampledGround:0;
  let character=null;
  try{
   character=physicsRuntime.createCharacterController({
    x:position.x,y:ground+1.5,z:position.z
   },{capsuleHeight:3,capsuleRadius:.8});
   if(character){
    const keep=Number.isFinite(character.keepDistance)?character.keepDistance:0.05;
    character.teleportTo({x:position.x,y:ground+keep+1.5,z:position.z});
   }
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
 const playerAttached=playerPhysicsAttached&&qa.physicsCharacter==='havok-swept-capsule';
 qa.physicsControllerAudit=Object.freeze({
  activeControllers:qa.physics.characterControllerCount,
  playerAttached,
  temporaryControllers:Math.max(0,qa.physics.characterControllerCount-(playerAttached?1:0))
 });
}
scene.onAfterRenderObservable.addOnce(()=>{
 sceneHasRendered=true;
 attachPhysicsRuntime();
});
void createPhysicsRuntime(scene,{signal:physicsAbort.signal}).then(runtime=>{
 physicsRuntime=runtime;if(qa)qa.physics=runtime.snapshot();attachPhysicsRuntime();
}).catch(error=>{
 if(qa)qa.physics={state:'fallback',enabled:false,backend:'deterministic-gameplay-collision',
  reason:String(error?.message||error)};
});
// The geographic stage (terrain + buildings + roads) loads as its own
// chunk after the first frame, so the initial bundle stays small
// (Row 19 bundle split); the loading screen reports its progress.
loadingScreen.mark('terrain','Loading the town — terrain…');
const {mountGeographicStage}=await import('./geo-stage.mjs');
const geographyProgress=(p)=>{
  const step=p.asset==='grid'||p.asset==='data'?'terrain':p.asset==='tiles'?'buildings':'roads';
  loadingScreen.mark(step,'Loading the town — '+step+' ('+p.done+'/'+p.total+')…');
};
geography=mountGeographicStage(scene,{getTerrainResolution:()=>resolve(quality.value).terrainResolution,onProgress:geographyProgress,lowDetail:loadingScreen.lowDetail});
const hydrologyRuntime=createHydrologyRuntimeBinding({
 getGeography:()=>geography,
 getActivities:()=>sharedActivities,
 onState:state=>{if(qa)qa.hydrology=state;}
});
window.valleyHydrology=Object.freeze({
 loadScenario:(scenario,localOrigin)=>hydrologyRuntime.loadScenario(scenario,localOrigin),
 scrub:timestamp=>hydrologyRuntime.scrub(timestamp),
 unload:()=>hydrologyRuntime.unload(),
 snapshot:()=>hydrologyRuntime.snapshot()
});
const layerControls=[...document.querySelectorAll('[data-world-layer]')];
const layerVisibility=new Map(ALL_LAYER_IDS.map(id=>[id,true]));
for(const control of layerControls)control.checked=true;
const layerStatus=document.getElementById('world-layer-status');
function applyWorldLayer(id,visible){
 if(!ALL_LAYER_IDS.includes(id))return false;
 layerVisibility.set(id,Boolean(visible));
 const control=layerControls.find(item=>item.dataset.worldLayer===id);
 if(control)control.checked=Boolean(visible);
 const result=geography?.setLayerVisible(id,Boolean(visible));
 if(result?.reason){layerStatus.textContent=id+': '+result.reason;return false;}
 if(qa)qa.worldLayers=Object.fromEntries(layerVisibility);
 if(layerStatus)layerStatus.textContent=id+' '+(visible?'shown':'hidden')+(result?' · '+result.count+' scene objects':' · waiting for world load');
 return true;
}
enableAllDomainLayers(geography,ALL_LAYER_IDS);
for(const control of layerControls){
 control.addEventListener('change',()=>applyWorldLayer(control.dataset.worldLayer,control.checked));
}
let activeViewToken=openWorldPermalink.view||null;
window.valleyOpenWorld=Object.freeze({
 bookmarks:DEFAULT_BOOKMARKS,
 setView(token,{durationMs=900}={}){
  const bookmark=resolveViewToken(token,DEFAULT_BOOKMARKS);
  if(!bookmark)return false;
  activeViewToken=token;
  return applyCameraBookmark(camera,bookmark,{durationMs});
 },
 setLayer:applyWorldLayer,
 get layers(){return Object.freeze(Object.fromEntries(layerVisibility));},
 permalink(){
  const enabled=[...layerVisibility].filter(([,visible])=>visible).map(([id])=>id);
  const query=serializeViewPermalink({view:activeViewToken,layers:enabled,quality:quality.value,hour:qa?.hour??null});
  const url=new URL(window.location.href);
  url.search=query;
  return url.toString();
 }
});

void geography.ready.then(info=>{
 geographyInfo=info;
 geographicState=info.state==='source-plotted'?'source-plotted':'unavailable';
 qa.terrainResolution=geography.setTerrainResolution(resolve(quality.value).terrainResolution);
 qa.geography=info;
 // The MV world (real DEM terrain + buildings + roads) loads on its own
 // promise inside the stage: a failure there resolves ready as
 // 'source-plotted' with terrainError set instead of rejecting. Say so
 // plainly on qa and the loading screen — never silently play without
 // the real town (Phase 3 fix for the tilesData naming bug).
 if(geography.terrainError){
  qa.terrainError=geography.terrainError;
  loadingScreen.fail('terrain','The real town could not load: '+geography.terrainError);
  showToast('The real town failed to load — playing with the overview map only.');
 }
 refreshWorldCollisionObstacles();
 qa.vegetation=geography.vegetation?.metadata??info.vegetation??null;
 enableAllDomainLayers(geography,ALL_LAYER_IDS);
 for(const [id,visible] of layerVisibility)geography.setLayerVisible(id,visible);
 qa.worldLayers=Object.fromEntries(layerVisibility);
 for(const mesh of geography.courthouse?.meshes||[])staticShadowCasters.add(mesh);
 qa.meshCount=scene.meshes.length;
 loadingScreen.mark('buildings','Town built — '+scene.meshes.length+' meshes…');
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
 loadingScreen.fail('terrain','The town could not load: '+String(error?.message||error));
 applyQuality(quality.value);
});
adventure=installPlayable({
 scene,engine,camera,qa,onDiscover:id=>sharedActivities?.onDiscover(id),
 onInteract:position=>sharedActivities?.onInteract(position)===true,
 getMovementSpeedMultiplier:()=>sharedActivities?.movementSpeedMultiplier?.()??1,
 getTerrainHeight:(x,z)=>geography?.terrain?.heightAtLocal(x,z),
 getMeshSupportHeight:(x,z)=>geography?.terrain?.meshSupportAtLocal?.(x,z),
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
loadingScreen.mark('hero','Loading the hero…');
const {installSharedActivities}=await import('./activities-ui.mjs');
sharedActivities=await installSharedActivities({scene,adventure,qa});
refreshWorldCollisionObstacles();
// Phase 2 gameplay systems: quests, dialogue, Scout, wildlife, day clock
// + weather, dailies, Harvest Fair, economy, saves, shop proximity,
// minigame handoff, onboarding, accessibility and the river outfit —
// wired end to end on the full game. A failure here must never take the
// world down with it, so it installs best-effort and reports on qa.
let gameplaySystems=null;
try{
 const {installGameplaySystems}=await import('./gameplay-systems.mjs');
 gameplaySystems=await installGameplaySystems({
  scene,adventure,geography,environmentCoordinator,
  getEnvironmentCoordinator:()=>environmentCoordinator,qa,sharedActivities,hud
 });
 qa.gameplaySystemsState='installed';
 loadingScreen.mark('ready');
}catch(error){
 qa.gameplaySystemsState='error';
 qa.gameplaySystemsError=String(error?.message||error);
 const adventureStatus=document.getElementById('adventure-status');
 if(adventureStatus)adventureStatus.textContent='Gameplay systems unavailable: '+qa.gameplaySystemsError;
}
const requestedActivity=new URLSearchParams(window.location.search).get('activity');
if(requestedActivity)qa.activityDeepLink=sharedActivities.enterActivity(requestedActivity);
if(physicsQaMode)qa.seedSaveSlot=(slot,save)=>sharedActivities.seedSaveSlot(slot,save);
if(physicsQaMode){
 qa.enterActivity=id=>{
  const result=sharedActivities.enterActivity(id);
  qa.activityDeepLink=result;
  return result;
 };
}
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
let lastFrameAt=performance.now();
const renderSupervisor=createFrameSupervisor({
 render:()=>scene.render(),
 onFrame:()=>{
  qa.frames++;
  qa.activeMeshes=scene.getActiveMeshes().length;
  // Triangle count is expensive to walk every frame; refresh it from the
  // first stable frame and every 30 frames after (perf probes read it,
  // PERF.md reports it). The mesh breakdown is a one-off at frame 60.
  if(qa.frames===3||qa.frames%30===0){
    // getActiveMeshes() returns a SmartArray (has .data/.length, no
    // Symbol.iterator) — a for...of over it throws and trips the frame
    // supervisor's backoff. Index over .data instead.
    let tris=0;
    const active=scene.getActiveMeshes();
    for(let i=0;i<active.length;i++){
      const m=active.data[i];
      try{ if(m&&m.getTotalIndices)tris+=m.getTotalIndices()/3; }catch{ /* mesh disposed mid-walk */ }
    }
    qa.triangles=Math.round(tris);
  }
  if(qa.frames===60){
    const counts=Object.create(null);
    const active=scene.getActiveMeshes();
    for(let i=0;i<active.length;i++){
      const m=active.data[i];
      const key=(m&&m.name||'unnamed').split(/[-_/]/)[0]||'unnamed';
      counts[key]=(counts[key]||0)+1;
    }
    qa.meshBreakdown=counts;
  }
  const nowMs=performance.now();
  const dtSeconds=Math.max(0.001,Math.min(0.5,(nowMs-lastFrameAt)/1000));
  lastFrameAt=nowMs;
  qualityGovernor.sample(dtSeconds);
  if(qa)qa.governor=qualityGovernor.snapshot;
  if(qa.frames===3)loadingScreen.mark('ready');
  if(qa.frames===5)loadingScreen.hide();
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
// --- Robustness wiring (Rows 34, 36, 38) ---------------------------------
// Blob shadows for the hero and Scout at night / on shadowless rungs.
blobShadows=createBlobShadows(scene);
qa.blobShadows=true;
// Context loss: never set doNotHandleContextLost. Babylon recreates
// URL textures itself; procedural textures are repainted from the
// registry; the quality rung and tile LOD state are re-applied.
engine.onContextLostObservable.add(()=>{
  const overlay=document.getElementById('graphics-restart-overlay');
  if(overlay)overlay.hidden=false;
  status.textContent='Graphics restarted — reloading…';
});
engine.onContextRestoredObservable.add(()=>{
  rebuildProceduralTextures();
  applyQualityByRung(currentRung);
  if(geography?.buildings?.updateLod){
    const pos=adventure?.snapshot?.().position||{x:30,z:0};
    geography.buildings.updateLod(pos.x,pos.z,{orbit:adventure?.snapshot?.().mode==='orbit'});
  }
  const overlay=document.getElementById('graphics-restart-overlay');
  if(overlay)overlay.hidden=true;
  status.textContent='Graphics restored — '+resolveRung(currentRung).preset;
});
// Low memory is a webglcontextlost on the canvas: drop to the lowest
// rung and shell every tile, then tell the player plainly (Row 38).
canvas.addEventListener('webglcontextlost',(event)=>{
  event.preventDefault();
  qualityGovernor.setRung(10);
  applyQualityByRung(10);
  if(geography?.buildings?.updateLod){
    const pos=adventure?.snapshot?.().position||{x:30,z:0};
    geography.buildings.updateLod(pos.x,pos.z,{orbit:true});
  }
  showToast('Low memory — reduced detail so the valley keeps running.');
},{passive:false});
// Visibility: pause the render loop + clock + audio while hidden; the
// gameplay systems pause the day clock themselves on the same event.
let renderPaused=false;
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    engine.stopRenderLoop();
    renderPaused=true;
  } else if(renderPaused){
    engine.runRenderLoop(()=>renderSupervisor.tick());
    renderPaused=false;
  }
});
// Settings dialog pauses the render loop while it is open (Row 20 race):
// the #quality select must not fight a shader-compiling render loop
// for the main thread. babylon-ui.js announces open/close.
let settingsPaused=false;
window.addEventListener('river-settings-open',(event)=>{
  if(event.detail?.open){
    engine.stopRenderLoop();
    settingsPaused=true;
  } else if(settingsPaused){
    engine.runRenderLoop(()=>renderSupervisor.tick());
    settingsPaused=false;
  }
});
// Tile LOD + water, on a 500 ms cadence (not every frame).
let lodTimer=0;
scene.onBeforeRenderObservable.add(()=>{
  const nowMs=performance.now();
  if(nowMs-lodTimer<500)return;
  lodTimer=nowMs;
  if(qa)qa.lodTicks=(qa.lodTicks||0)+1;
  if(!geography?.buildings?.updateLod||!adventure){
    if(qa)qa.lodBlocked={noUpdateLod:!geography?.buildings?.updateLod,noAdventure:!adventure,
      hasGeography:!!geography,hasBuildings:!!geography?.buildings,hasTerrain:!!geography?.terrain,
      terrainState:geography?.terrain?.metadata?.state||null,
      terrainError:geography?.terrainError||null};
    return;
  }
  const snap=adventure.snapshot();
  const pos=snap.position||{x:30,z:0};
  const result=geography.buildings.updateLod(pos.x,pos.z,{orbit:snap.mode==='orbit'});
  if(qa){qa.lod=geography.buildings.lodSnapshot?.()||null;qa.lodBlocked=null;}
  if(geography?.terrain?.updateWater)geography.terrain.updateWater(0.5);
  // Blob shadows track the hero + Scout; enabled at night or when the
  // rung has no shadow map. Night = cinematic lighting phase 'night'.
  const isNight=(qa.lighting?.phase==='night')||(qa.hour??16)>=21||(qa.hour??16)<5;
  if(blobShadows){
    blobShadows.setEnabled(isNight||!shadows);
    blobShadows.track('hero',{sizeM:2.2});
    const shadowGround=geography?.terrain?.meshSupportAtLocal?.(pos.x,pos.z)
     ??geography?.terrain?.heightAtLocal?.(pos.x,pos.z)??0;
    blobShadows.update('hero',pos.x,shadowGround+0.06,pos.z);
  }
});
// --- Share + Family (Row 32) ---------------------------------------------
const shareBtn=document.getElementById('share-button');
if(shareBtn&&FLAGS.shareEnabled){
  shareBtn.addEventListener('click',async()=>{
    // Hide the HUD, render one clean frame, capture the canvas in the
    // same task (Row 32: never preserveDrawingBuffer).
    try { hud.texture.rootContainer.isVisible=false; } catch {}
    scene.render();
    const blob=await captureCanvasBlob(canvas);
    try { hud.texture.rootContainer.isVisible=true; } catch {}
    const result=await shareMoment({canvas,blob,title:'River Valley — Mount Vernon',text:'A walk through Mount Vernon, Indiana — family coins, the Harvest Fair, and the Ohio River.',url:window.location.href});
    showToast(result==='shared'?'Shared!':result==='downloaded'?'Photo saved — share it from your files.':result==='cancelled'?'Share cancelled.':'Sharing is not available here — the photo was copied to your clipboard.');
  });
} else if(shareBtn){ shareBtn.style.display='none'; }
// Version in Settings (Row 22): the build emits public/version.json.
fetch('./version.json',{credentials:'same-origin',cache:'force-cache'})
  .then((r)=>r.ok?r.json():null)
  .then((v)=>{
    if(!v)return;
    const el=document.getElementById('settings-version');
    if(el)el.textContent='Version '+v.version+(v.gitSha?' · '+String(v.gitSha).slice(0,7):'')+(v.builtAt?' · built '+String(v.builtAt).slice(0,10):'');
    if(qa)qa.version=v;
  }).catch(()=>{});
// Family screen: shared goals + badge (Row 32) — visit all 8 landmarks
// as a family. The goals live on the HUD's family panel; the count comes
// from the adventure snapshot's discovered landmarks.
gameBus.on('quest-updated',(ev)=>{
  if(ev.type==='quest-complete'&&qa)qa.familyGoals={landmarksVisited:adventure?.snapshot?.().discovered?.length||0,landmarksTotal:8};
});
window.addEventListener('pagehide',()=>{panelToggle?.removeEventListener('click',togglePanel);heroAbort.abort();physicsAbort.abort();performanceProfiler?.dispose();physicsRuntime?.dispose();media?.dispose();void sharedActivities?.dispose();gameplaySystems?.dispose();hud.dispose();environmentCoordinator?.dispose();scene.onBeforeRenderObservable.remove(lightingObserver);geography.dispose();engine.stopRenderLoop();scene.dispose();engine.dispose();},{once:true});
