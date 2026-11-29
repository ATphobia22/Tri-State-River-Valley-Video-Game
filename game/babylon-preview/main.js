import {
 Engine, Scene, ArcRotateCamera, Vector3, Color4, HemisphericLight,
 DirectionalLight, ShadowGenerator
} from '@babylonjs/core';
import {resolve} from './quality.mjs';
import {installPlayable} from './playable.mjs';
import {loadVerifiedHero} from './verified-hero.mjs';
import {installLocalMedia} from './local-media.mjs';
import {installSharedActivities} from './activities-ui.mjs';
import {createFrameSupervisor} from './frame-supervisor.mjs';
import {mountGeographicStage} from './geo-stage.mjs';
import {createPhysicsRuntime} from './physics-runtime.mjs';
import {createCinematicLighting} from './cinematic-lighting.mjs';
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
 panelToggle.textContent=collapsed?'Show controls':'Hide controls';
}
const togglePanel=()=>setPanelCollapsed(!controlPanel?.classList.contains('collapsed'));
if(window.matchMedia?.('(max-width: 600px)').matches)setPanelCollapsed(true);
panelToggle?.addEventListener('click',togglePanel);
const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});
if(!gl) {
 status.textContent='WebGL2 unavailable — this preview does not silently downgrade to WebGL1.';
 throw new Error('WebGL2 required');
}
const engine=new Engine(canvas,true,{disableWebGL2Support:false,disableWebGL1Support:true,preserveDrawingBuffer:false,stencil:true});
if(engine.webGLVersion!==2)throw new Error('WebGL2 context required');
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
 status.textContent='Babylon.js WebGL'+engine.webGLVersion+' · '+p.name+
  ' · terrain '+terrainState+' · relative game elevations · registered tiles: 0';
 return p;
}
canvas.addEventListener('pointerdown',()=>canvas.focus({preventScroll:true}));
quality.addEventListener('change',()=>{applyQuality(quality.value);canvas.focus({preventScroll:true});});
applyQuality(quality.value);
const browserCapabilities=detectBrowserCapabilities({
 webgl2:engine.webGLVersion===2,
 webAssembly:typeof WebAssembly!=='undefined',
 worker:typeof Worker!=='undefined',
 sharedArrayBuffer:typeof SharedArrayBuffer!=='undefined',
 crossOriginIsolated:globalThis.crossOriginIsolated===true,
 hardwareConcurrency:navigator.hardwareConcurrency
});
qa={frames:0,meshCount:scene.meshes.length,activeMeshes:0,renderState:'healthy',renderFaults:0,heroState:'loading',
 browserCapabilities,computePolicy:chooseComputeProfile(browserCapabilities),
 physics:{state:'loading',enabled:false,backend:'Havok Physics V2'}};
function attachPhysicsRuntime(){
 if(!physicsRuntime?.enabled)return;
 if(geographyInfo&&!worldPhysicsRegistered){
  physicsRuntime.registerWorld({terrainMesh:geography?.terrain?.mesh,
   buildings:geographyInfo.externalTownAssets?.assets||[],
   heightAtLocal:(x,z)=>geography?.terrain?.heightAtLocal(x,z)??0});
  worldPhysicsRegistered=true;
 }
 if(geographyInfo && adventure && !playerPhysicsAttached){
  const position=adventure.snapshot().position;
  const ground=geography?.terrain?.heightAtLocal(position.x,position.z)??0;
  const character=physicsRuntime.createCharacterController({
   x:position.x,y:ground+1.5,z:position.z
  },{capsuleHeight:3,capsuleRadius:.8});
  if(character){
   playerPhysicsAttached=adventure.attachPhysicsController(character);
   qa.physicsCharacter=playerPhysicsAttached?'havok-swept-capsule':'deterministic-fallback';
  }else{
   qa.physicsCharacter='deterministic-fallback';
  }
 }
 if(sharedActivities&&!activityPhysicsAttached){
  sharedActivities.setPhysicsRuntime(physicsRuntime);
  activityPhysicsAttached=true;
 }
 qa.physics=physicsRuntime.snapshot();
}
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
 qa.worldCollisionObstacleCount=adventure.setWorldObstacles(info.externalTownAssets?.assets||[]);
 qa.vegetation=geography.vegetation?.metadata??info.vegetation??null;
 for(const [id,visible] of layerVisibility)geography.setLayerVisible(id,visible);
 qa.worldLayers=Object.fromEntries(layerVisibility);
 for(const mesh of geography.courthouse?.meshes||[])staticShadowCasters.add(mesh);
 qa.meshCount=scene.meshes.length;
 applyQuality(quality.value);
 attachPhysicsRuntime();
}).catch(error=>{
 geographicState='unavailable';
 qa.geography={state:'unavailable',error:String(error?.message||error)};
 qa.vegetation=null;
 applyQuality(quality.value);
});
adventure=installPlayable({
 scene,engine,camera,qa,onDiscover:id=>sharedActivities?.onDiscover(id),
 getTerrainHeight:(x,z)=>geography?.terrain?.heightAtLocal(x,z),
 getInteriorManager:()=>geography?.interiorManager
});
qa.lighting=cinematicLighting.snapshot;
const lightingObserver=scene.onBeforeRenderObservable.add(()=>{
 qa.lighting=cinematicLighting.update(qa.hour??16);
});
sharedActivities=installSharedActivities({scene,adventure,qa});
attachPhysicsRuntime();
// Checkpoint reconciliation: existing discovered waypoints earn canonical legacy
// rewards exactly once, including saves created before the shared-rule migration.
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
  status.textContent='WebGL2 render fault ('+failureCount+') · retry in '+retryFrames+' frames · '+message;
 },
 onRecovered:()=>{
  qa.renderState='healthy';
  qa.lastRenderError=null;
  applyQuality(quality.value);
 }
});
engine.runRenderLoop(()=>renderSupervisor.tick());
window.addEventListener('resize',()=>engine.resize());
window.addEventListener('pagehide',()=>{panelToggle?.removeEventListener('click',togglePanel);heroAbort.abort();physicsAbort.abort();physicsRuntime?.dispose();media?.dispose();sharedActivities?.dispose();scene.onBeforeRenderObservable.remove(lightingObserver);cinematicLighting.dispose();geography.dispose();engine.stopRenderLoop();scene.dispose();engine.dispose();},{once:true});
