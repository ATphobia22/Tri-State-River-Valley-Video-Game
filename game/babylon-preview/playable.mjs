import {MeshBuilder,Vector3,Color3,PBRMaterial,PointLight} from '@babylonjs/core';
import {createAdventure,STOPS,getBrowserStorage,frameDeltaSeconds} from './gameplay.mjs';
import {chooseHeroAction} from './hero-contract.mjs';
import {createJumpController} from './jump-controller.mjs';
import {createScoutCompanion} from './scout-companion.mjs';
/** Illustrative world gameplay; never reports unsurveyed locations as authoritative geography. */
export function installPlayable({scene,engine,camera,qa,onDiscover=null,onInteract=null,getMovementSpeedMultiplier=()=>1,getTerrainHeight=()=>0,getMeshSupportHeight=()=>null,getInteriorManager=()=>null}){
 // The live Mount Vernon world registers surveyed/imported building footprints separately.
 // Do not overlay the legacy 24-box demo grid on the real courthouse approach.
 const game=createAdventure({storage:getBrowserStorage(window),syntheticBuildingCollision:false});
 qa.collisionPolicy=game.snapshot().collisionPolicy;
 const jumpController=createJumpController();
 let lastPersistedPosition={...game.snapshot().position};
 const markPositionPersisted=()=>{lastPersistedPosition={...game.snapshot().position};};
 const player=MeshBuilder.CreateCapsule('playable-explorer',{height:3,radius:.8},scene);
 let heroVisual=null,heading=0,physicsCharacterController=null;
 const scout=createScoutCompanion(scene);
 const outfit=new PBRMaterial('explorer-cloth',scene);outfit.albedoColor=new Color3(.89,.65,.31);outfit.roughness=.92;player.material=outfit;
 const markers=new Map();
 qa.interiorState='outside';
 function groundSample(x,z){
  // The hero / capsule ground is the terrain MESH support (highest mesh
  // height under the capsule), not the bilinear sampler: the Havok capsule
  // rests on the mesh, and the two differ by up to ~0.13 m on steep DEM
  // cells. Using the sampler here made the hero float above (or sink into)
  // the visible terrain. Falls back to the sampler when no mesh support
  // is provided (non-MV terrain).
  try{
   const meshHeight=getMeshSupportHeight(x,z);
   if(Number.isFinite(meshHeight))return {height:meshHeight,sampled:true};
  }catch{/* fall through to the sampler */}
  try{
   const height=getTerrainHeight(x,z),sampled=Number.isFinite(height);
   return {height:sampled?height:0,sampled};
  }catch{return {height:0,sampled:false};}
 }
 const groundAt=(x,z)=>groundSample(x,z).height;
 for(const stop of STOPS){
  // Ground-level rings mark destinations without placing a tall opaque beacon over the player.
  const marker=MeshBuilder.CreateTorus('waypoint-'+stop.id,{diameter:2.6,thickness:.11,tessellation:32},scene);
  marker.position.set(stop.x,groundAt(stop.x,stop.z)+.09,stop.z);
  marker.isPickable=false;
  marker.metadata={kind:'gameplay-waypoint-ring',id:stop.id,occludesPlayer:false};
  const mat=new PBRMaterial('waypoint-color-'+stop.id,scene);
  mat.albedoColor=new Color3(.16,.72,.62);mat.emissiveColor=new Color3(.08,.2,.16);mat.roughness=.4;
  marker.material=mat;markers.set(stop.id,marker);
 }
 qa.waypointMarkerType='ground-ring';
 qa.waypointMarkerCount=markers.size;
 qa.terrainGroundFollow=true;
 const lamp=new PointLight('explorer-lamp',new Vector3(0,4,0),scene);
 lamp.diffuse=new Color3(1,.76,.42);lamp.intensity=0;lamp.range=14;
 const stateNode=document.getElementById('adventure-status');
 const keys=new Set(),keyboardKeys=new Set(),activePointers=new Map();
 qa.activeMovementKeys=[];
 const syncMovementKeys=()=>{qa.activeMovementKeys=[...keys];};
 const interactButton=document.getElementById('discover-waypoint');
 const cycleButton=document.getElementById('cycle-time');
 const jumpButton=document.getElementById('jump-button');
 function updateHUD(){
  const s=game.snapshot(),stop=game.nearby();
  qa.hour=s.hour;
  // Keep browser QA state synchronized with immediate game-rule changes, not only the next render frame.
  qa.hour=s.hour;
  let portalCue=null;
  try{portalCue=getInteriorManager()?.prompt?.(s.position)||null;}catch{/* Interior stage may be unloading. */}
  qa.interiorPrompt=portalCue;
  const baseText='Explored '+s.discovered.length+'/'+s.total+' landmarks · '+(s.hour===21?'night':'day')+' · '+
   (stop?'E: Discover '+stop.title:'WASD move · Shift sprint · E discover · T day/night');
  if(stateNode)stateNode.textContent=portalCue?baseText+' · '+portalCue:baseText;
  for(const [id,marker] of markers)marker.material.emissiveColor=s.discovered.includes(id)?new Color3(.45,.28,.04):new Color3(.08,.2,.16);
  if(interactButton)interactButton.disabled=!(portalCue||(stop&&!s.discovered.includes(stop.id)));
 }
 function interact(){const stop=game.nearby();if(!stop)return;const result=game.discover(stop.id);if(result.ok){markPositionPersisted();onDiscover?.(stop.id);}updateHUD();}
 function handleInteraction(){
  try{
   if(onInteract?.(game.snapshot().position)===true){
    updateHUD();return;
   }
  }catch(error){qa.interactionError=String(error?.message||error);}
  let transition=null;
  try{transition=getInteriorManager()?.interact?.(game.snapshot().position)||null;}
  catch(error){qa.interiorError=String(error?.message||error);}
  if(transition?.handled){
   const setPortalPosition=(transition.action==='enter'||transition.action==='exit')?game.setInteriorPosition:game.setPosition;
   if(transition.position&&!setPortalPosition(transition.position.x,transition.position.z)){
    qa.interiorError='interior portal destination was blocked by the game collision map';
   }else{
    if(transition.position&&physicsCharacterController){
     const target={x:transition.position.x,y:groundAt(transition.position.x,transition.position.z)+1.5,z:transition.position.z};
     try{
      const teleported=physicsCharacterController.teleportTo(target);
      if(!teleported||Math.hypot(teleported.x-target.x,teleported.z-target.z)>.05)
       throw Error('Havok capsule did not accept the interior portal destination');
     }catch(error){
      // A renderer/physics backend failure must never strand the player outside an interior.
      qa.physicsPortalFallback=String(error?.message||error);
      try{physicsCharacterController.dispose();}catch{}
      physicsCharacterController=null;
      qa.characterController={state:'deterministic-fallback',backend:'existing-gameplay-collision',
       reason:'portal-teleport-fallback'};
     }
    }
    if(transition.position){jumpController.reset();markPositionPersisted();}
    qa.interiorState=transition.action;
    qa.interiorId=transition.interiorId||'posey-county-courthouse-lobby';
    qa.interiorTitle=transition.title||'Posey County Courthouse';
    qa.interiorError=null;
   }
   updateHUD();return;
  }
  interact();
 }
 function cycleTime(){if(game.setTime(game.snapshot().hour<18?21:16))markPositionPersisted();updateHUD();}
 function requestJump(){const accepted=jumpController.requestJump();qa.jumpRequests=(qa.jumpRequests||0)+1;qa.jumpRequestAccepted=accepted;qa.jumpState=jumpController.snapshot().state;return accepted;}
 function setTime(hour){
  const changed=game.setTime(hour);
  if(changed){markPositionPersisted();updateHUD();}
  return changed;
 }
 function setPosition(x,z,persist=true){
  const moved=game.setPosition(x,z,persist);
  if(moved){
   jumpController.reset();
   physicsCharacterController?.teleportTo({x,y:groundAt(x,z)+1.5,z});
   markPositionPersisted();updateHUD();
  }
  return moved;
 }
 function setPositionNearestWalkable(x,z,persist=true,maxRadius=48){
  const moved=game.setPositionNearestWalkable(x,z,persist,maxRadius);
  if(moved){
   jumpController.reset();
   const position=game.snapshot().position;
   physicsCharacterController?.teleportTo({
    x:position.x,y:groundAt(position.x,position.z)+1.5,z:position.z
   });
   markPositionPersisted();updateHUD();
  }
  return moved;
 }
 function setSaveSlot(slot){
  const changed=game.setSaveSlot(slot);
  if(changed){
   jumpController.reset();
   const position=game.snapshot().position;
   physicsCharacterController?.teleportTo({x:position.x,y:groundAt(position.x,position.z)+1.5,z:position.z});
   markPositionPersisted();updateHUD();
  }
  return changed;
 }
 function onKeyDown(event){
  const tag=event.target?.tagName?.toLowerCase();if(tag==='select'||tag==='input')return;
  const key=event.key.toLowerCase();
  if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(key)){
   keys.add(key);keyboardKeys.add(key);syncMovementKeys();
   if(key.startsWith('arrow'))event.preventDefault();
  }
  if(key===' '&&!event.repeat){event.preventDefault();requestJump();}
  if(key==='e'&&!event.repeat)handleInteraction();
  if(key==='t'&&!event.repeat)cycleTime();
 }
 const onKeyUp=event=>{
  const key=event.key.toLowerCase();
  keyboardKeys.delete(key);
  if(![...activePointers.values()].includes(key))keys.delete(key);
  syncMovementKeys();
 };
 const onBlur=()=>{keys.clear();keyboardKeys.clear();activePointers.clear();syncMovementKeys();};
 window.addEventListener('keydown',onKeyDown);window.addEventListener('keyup',onKeyUp);window.addEventListener('blur',onBlur);
 const pointerControls=[];
 // Pointer capture is best-effort: release is also observed at window capture phase so
 // a touch/mouse release outside the button cannot leave a movement key latched.
 const releasePointer=event=>{
  const name=activePointers.get(event.pointerId);
  if(!name)return;
  activePointers.delete(event.pointerId);
  if(!keyboardKeys.has(name)&&![...activePointers.values()].includes(name))keys.delete(name);
  syncMovementKeys();
 };
 for(const node of document.querySelectorAll('[data-move]')){
  const name=node.dataset.move;
  const down=event=>{
   activePointers.set(event.pointerId,name);keys.add(name);syncMovementKeys();
   try{node.setPointerCapture?.(event.pointerId);}catch{/* Window-level release remains active. */}
   event.preventDefault();
  };
  const lost=event=>releasePointer(event);
  node.addEventListener('pointerdown',down);node.addEventListener('lostpointercapture',lost);
  pointerControls.push([node,down,lost]);
 }
 window.addEventListener('pointerup',releasePointer,true);
 window.addEventListener('pointercancel',releasePointer,true);
 interactButton?.addEventListener('click',handleInteraction);cycleButton?.addEventListener('click',cycleTime);
 jumpButton?.addEventListener('click',requestJump);
 updateHUD();
 let lastHUD=0,lastPositionSave=performance.now(),lastSimulationFrameTime=performance.now();
 const observer=scene.onBeforeRenderObservable.add(()=>{
  const frameTime=performance.now();
  const wallElapsedMilliseconds=Math.max(0,frameTime-lastSimulationFrameTime);
  lastSimulationFrameTime=frameTime;
  const rendererDeltaMilliseconds=engine.getDeltaTime();
  // The renderer may report a small nominal delta while SwiftShader or a constrained
  // mobile GPU is actually presenting frames much more slowly. Use the larger elapsed
  // interval, bounded in gameplay.mjs, so movement and jumping do not enter slow motion.
  const dt=frameDeltaSeconds(rendererDeltaMilliseconds,wallElapsedMilliseconds);
  qa.simulationDeltaSeconds=dt;
  qa.rendererDeltaMilliseconds=rendererDeltaMilliseconds;
  qa.wallElapsedMilliseconds=wallElapsedMilliseconds;
  // Phase 2 external control (Drive / Route modes): the gameplay systems
  // own the adventure position, so this loop must not add its own WASD
  // displacement on top. Walk/Orbit keep the capsule path.
  const dx=externalControl?0:Number(keys.has('d')||keys.has('arrowright')||keys.has('right'))-
           Number(keys.has('a')||keys.has('arrowleft')||keys.has('left'));
  const dz=externalControl?0:Number(keys.has('s')||keys.has('arrowdown')||keys.has('back'))-
           Number(keys.has('w')||keys.has('arrowup')||keys.has('forward'));
  const before=game.snapshot().position;
  const sprint=!externalControl&&(keys.has('shift')||keys.has('sprint'));
  let snapshot,jumpState=jumpController.step(dt),jumpHeight=jumpState.height;
  if(physicsCharacterController){
   const magnitude=Math.hypot(dx,dz);
   let movementMultiplier=1;
   try{movementMultiplier=getMovementSpeedMultiplier();}catch{movementMultiplier=1;}
   movementMultiplier=Number.isFinite(movementMultiplier)?Math.max(1,Math.min(1.5,movementMultiplier)):1;
   const speed=(sprint?15:9)*movementMultiplier;
   qa.movementSpeedMultiplier=movementMultiplier;
   const displacement={x:magnitude>1e-8?(dx/magnitude)*speed*dt:0,y:0,
    z:magnitude>1e-8?(dz/magnitude)*speed*dt:0};
   const currentPhysics=physicsCharacterController.getPosition();
   if(currentPhysics && Number.isFinite(currentPhysics.y)){
    const horizontal=physicsCharacterController.moveBy(displacement)||currentPhysics;
    const targetGround=groundSample(horizontal.x,horizontal.z).height;
    // The controller keeps the capsule keepDistance above its support; the
    // vertical target includes it so the capsule never penetrates the mesh
    // (a penetration is pushed back out by the solver, and under a slow
    // renderer that recovery velocity integrates over seconds and launches
    // the capsule metres into the air — the hero float).
    const keepDistance=Number.isFinite(physicsCharacterController.keepDistance)
     ?physicsCharacterController.keepDistance:0.05;
    const targetY=targetGround+keepDistance+1.5+jumpState.height;
    const verticalDelta=targetY-horizontal.y;
    // Descend by teleport, not by moveBy: Babylon's character controller
    // (PhysicsCharacterController.moveWithCollisions) treats a ground
    // contact ahead of the capsule as immediate support and removes the
    // downward velocity, so a downward moveBy is a no-op and the capsule
    // can only ever rise. teleportTo sets Y directly; the target is the
    // exact mesh support + keepDistance, so it never penetrates and the
    // next horizontal move cannot launch it.
    let moved=Math.abs(verticalDelta)>.005
     ?(physicsCharacterController.teleportTo({x:horizontal.x,y:targetY,z:horizontal.z})||horizontal):horizontal;
    let actualGround=groundSample(moved.x,moved.z).height;
    if(!jumpState.grounded && jumpState.state==='descending' &&
       moved.y<=actualGround+keepDistance+1.5+.09)jumpState=jumpController.land();
    // The hero's lift is the kinematic jump only. The capsule's support
    // offset above the (bilinear) sampler is a diagnostic now, not the
    // hero's height: the hero's ground IS the mesh support, so standing
    // on a curb or ramp is already accounted for by groundSample.
    qa.supportOffsetMeters=moved.y-actualGround-keepDistance-1.5;
    jumpHeight=jumpState.height;
    if(!game.setPosition(moved.x,moved.z,false)){
     physicsCharacterController.teleportTo({x:before.x,y:groundAt(before.x,before.z)+keepDistance+1.5+jumpHeight,z:before.z});
     snapshot=game.snapshot();
    }else snapshot=game.snapshot();
   }else{
    // The first Havok step can publish the capsule position one frame after creation.
    // Keep deterministic state stable for that frame; the controller remains attached.
    snapshot=game.snapshot();
   }
   qa.characterController={state:'enabled',backend:'Babylon Physics V2 / Havok',
    movement:'swept-capsule',capsuleHeight:3,capsuleRadius:.8,maxSlopeDegrees:38,stepHeightMeters:.32};
  }else{
   let movementMultiplier=1;
   try{movementMultiplier=getMovementSpeedMultiplier();}catch{movementMultiplier=1;}
   movementMultiplier=Number.isFinite(movementMultiplier)?Math.max(1,Math.min(1.5,movementMultiplier)):1;
   qa.movementSpeedMultiplier=movementMultiplier;
   snapshot=game.move(dx,dz,Math.min(dt*movementMultiplier,1),sprint);
   jumpHeight=jumpState.height;
   qa.characterController={state:'deterministic-fallback',backend:'existing-gameplay-collision'};
  }
  qa.jumpState=jumpState.state;qa.jumpHeightMeters=jumpHeight;
  qa.jumpVelocity=jumpState.velocity;qa.jumpGrounded=jumpState.grounded;
  const traveled=Math.hypot(snapshot.position.x-before.x,snapshot.position.z-before.z);
  if(traveled>0.0001)heading=Math.atan2(snapshot.position.x-before.x,snapshot.position.z-before.z);
  // Persist at a bounded cadence instead of writing localStorage on every render frame.
  if(traveled>0.0001&&performance.now()-lastPositionSave>=1500&&
     game.setPosition(snapshot.position.x,snapshot.position.z,true)){
   lastPositionSave=performance.now();markPositionPersisted();snapshot=game.snapshot();
  }
  const playerGround=groundSample(snapshot.position.x,snapshot.position.z);
  const groundY=playerGround.height;
  qa.playerGroundSampled=playerGround.sampled;
  qa.terrainGroundSampled=playerGround.sampled;
  const worldPosition={...snapshot.position,y:groundY+jumpHeight};
  for(const stop of STOPS){const marker=markers.get(stop.id);if(marker)marker.position.y=groundAt(stop.x,stop.z)+.09;}
  if(heroVisual){
   try{heroVisual.setPose({position:worldPosition,heading,action:chooseHeroAction(traveled,dt,sprint,jumpState.state)});}
   catch(error){
    qa.heroState='fallback';qa.heroError=String(error?.message||error);
    try{heroVisual.dispose();}catch(disposeError){console.error('hero disposal failed',disposeError);}
    heroVisual=null;player.setEnabled(true);
   }
  }
  player.position.set(snapshot.position.x,groundY+1.5+jumpHeight,snapshot.position.z);
  scout.update(dt,new Vector3(snapshot.position.x,groundY,snapshot.position.z),heading,{moving:traveled>.0001});
  qa.scoutGroundY=scout.root.position.y;
  lamp.position.set(snapshot.position.x,groundY+4,snapshot.position.z);
  lamp.intensity=snapshot.hour>=19?1.4:0;
  camera.setTarget(new Vector3(snapshot.position.x,groundY+1.5+jumpHeight,snapshot.position.z));
  qa.playable=true;qa.playerPosition={...snapshot.position};qa.playerPosition3D={...worldPosition};qa.playerGroundY=groundY;
  syncMovementKeys();qa.discoveredCount=snapshot.discovered.length;
  qa.nearby=snapshot.nearby;qa.hour=snapshot.hour;
  if(performance.now()-lastHUD>250){updateHUD();lastHUD=performance.now();}
 });
 function attachPhysicsController(controller){
  if(!controller||typeof controller.moveBy!=='function'||
     typeof controller.getPosition!=='function'||typeof controller.teleportTo!=='function'||typeof controller.dispose!=='function')
   throw Error('a disposable Havok capsule controller is required');
  if(physicsCharacterController)physicsCharacterController.dispose();
  physicsCharacterController=controller;
  // Physics V2 may expose its first capsule position after the next simulation step.
  // Keep the valid controller attached; the render loop safely waits for that first position.
  qa.characterController={state:'enabled',backend:'Babylon Physics V2 / Havok',
   movement:'swept-capsule',capsuleHeight:3,capsuleRadius:.8,maxSlopeDegrees:38,stepHeightMeters:.32};
  return true;
 }
 function attachHeroVisual(controller){
  if(!controller||typeof controller.setPose!=='function'||typeof controller.dispose!=='function')
   throw Error('a disposable skinned hero controller is required');
  const position=game.snapshot().position;
  controller.setPose({position:{...position,y:groundAt(position.x,position.z)},heading,action:'Idle'});
  if(heroVisual)heroVisual.dispose();
  heroVisual=controller;
  player.setEnabled(false);
  return true;
 }
 // Phase 2: Drive/Route modes take external ownership of the adventure
 // position (gameplay-systems.mjs). Walk/Orbit resume the capsule path.
 let externalControl=false;
 function setExternalControl(on){
  externalControl=!!on;
  qa.externalControl=externalControl;
  return externalControl;
 }
 function stop(){
  const finalPosition=game.snapshot().position;
  // Do not overwrite a newer externally supplied save when this session has no unsaved movement.
  if(Math.hypot(finalPosition.x-lastPersistedPosition.x,finalPosition.z-lastPersistedPosition.z)>.01&&
     game.setPosition(finalPosition.x,finalPosition.z,true))markPositionPersisted();
  physicsCharacterController?.dispose();physicsCharacterController=null;
  scout.dispose();
  if(heroVisual){heroVisual.dispose();heroVisual=null;}
  scene.onBeforeRenderObservable.remove(observer);
  window.removeEventListener('keydown',onKeyDown);window.removeEventListener('keyup',onKeyUp);window.removeEventListener('blur',onBlur);
  window.removeEventListener('pointerup',releasePointer,true);window.removeEventListener('pointercancel',releasePointer,true);
  for(const [node,down,lost] of pointerControls){
   node.removeEventListener('pointerdown',down);node.removeEventListener('lostpointercapture',lost);
  }
  interactButton?.removeEventListener('click',handleInteraction);cycleButton?.removeEventListener('click',cycleTime);
  jumpButton?.removeEventListener('click',requestJump);
 }
 window.addEventListener('pagehide',stop,{once:true});
 return Object.freeze({snapshot:game.snapshot,stop,attachHeroVisual,attachPhysicsController,setExternalControl,
  setWorldObstacles:game.setWorldObstacles,addWorldObstacles:game.addWorldObstacles,
  getWorldObstacles:game.getWorldObstacles,setPosition,setPositionNearestWalkable,setTime,setSaveSlot,scout});
}
