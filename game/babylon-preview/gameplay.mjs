/** Deterministic playable Babylon game state. All geometry here is illustrative, not surveyed. */
import {TOWN_INTERIOR_WALL_COLLIDERS} from './town-interior-contract.mjs';
const KEY='river-babylon-webgl2-adventure-v1';
export const PLAYABLE_WORLD_BOUNDS=560;
const SPEED=9,MAX_FRAME_DELTA_SECONDS=.15,WORLD_COLLISION_PADDING=1.25;
// Static collision shell for the separate courthouse interior instance at (0,-40).
// A small extra padding keeps the player capsule from clipping through generated walls.
export const INTERIOR_WALL_COLLIDERS=Object.freeze([
 Object.freeze({id:'courthouse-west-wall',x:-6.1,z:-40,width:.5,depth:16,padding:.65}),
 Object.freeze({id:'courthouse-east-wall',x:6.1,z:-40,width:.5,depth:16,padding:.65}),
 Object.freeze({id:'courthouse-north-wall',x:0,z:-48,width:12,depth:.5,padding:.65}),
 Object.freeze({id:'courthouse-south-wall',x:0,z:-32,width:12,depth:.5,padding:.65}),
 ...TOWN_INTERIOR_WALL_COLLIDERS
]);
/** Convert renderer milliseconds to bounded simulation seconds.
 * Larger stalls still advance gameplay, while movement subdivides distance for collision safety.
 */
export function frameDeltaSeconds(rendererMilliseconds,wallElapsedMilliseconds=0){
 const rendererDelta=Number.isFinite(rendererMilliseconds)&&rendererMilliseconds>0
  ?rendererMilliseconds:0;
 const wallElapsed=Number.isFinite(wallElapsedMilliseconds)&&wallElapsedMilliseconds>0
  ?wallElapsedMilliseconds:0;
 const elapsedMilliseconds=Math.max(rendererDelta,wallElapsed);
 return elapsedMilliseconds>0
  ?Math.min(elapsedMilliseconds/1000,MAX_FRAME_DELTA_SECONDS):0;
}
export const BUILDINGS=Object.freeze(Array.from({length:24},(_,i)=>Object.freeze({
 id:'block-'+i,x:(i%6-2.5)*15,z:(Math.floor(i/6)-1.5)*18,width:8,height:6+(i%4)*2,depth:9
})));
export const STOPS=Object.freeze([
 Object.freeze({id:'courthouse',title:'Posey County Courthouse',x:0,z:19.5}),
 Object.freeze({id:'pier',title:'Ohio River Pier',x:-38,z:49}),
 Object.freeze({id:'grove',title:'Oak Grove Wildlife Trail',x:38,z:49}),
 Object.freeze({id:'farm',title:'Valley Family Farm',x:0,z:-50}),
 Object.freeze({id:'dock',title:'Working River Dock',x:-120,z:120}),
 Object.freeze({id:'trail',title:'Wildflower Trail',x:120,z:-120})
]);
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
function normalizeWorldObstacles(records){
 return Object.freeze((Array.isArray(records)?records:[]).filter(asset=>
  asset&&finite(asset.centerX)&&finite(asset.centerZ)&&finite(asset.width)&&finite(asset.depth)&&
  asset.width>=2&&asset.depth>=2&&asset.width<=120&&asset.depth<=120
 ).map(asset=>{
  const yaw=finite(asset.yaw)?asset.yaw:0,cos=Math.abs(Math.cos(yaw)),sin=Math.abs(Math.sin(yaw));
  return Object.freeze({
   id:String(asset.slug||asset.sourceFootprintId||'world-building'),
   x:asset.centerX,z:asset.centerZ,
   halfWidth:cos*asset.width/2+sin*asset.depth/2+WORLD_COLLISION_PADDING,
   halfDepth:sin*asset.width/2+cos*asset.depth/2+WORLD_COLLISION_PADDING
  });
 }));
}
const insideWorldObstacle=(x,z,obstacle)=>
 Math.abs(x-obstacle.x)<obstacle.halfWidth&&Math.abs(z-obstacle.z)<obstacle.halfDepth;
const staticCollision=(x,z,includeSyntheticBuildings=true)=>(includeSyntheticBuildings&&
 BUILDINGS.some(b=>Math.abs(x-b.x)<b.width/2+2.5&&Math.abs(z-b.z)<b.depth/2+2.5))||
 INTERIOR_WALL_COLLIDERS.some(w=>Math.abs(x-w.x)<w.width/2+w.padding&&Math.abs(z-w.z)<w.depth/2+w.padding);
const collision=(x,z,worldObstacles=[],includeSyntheticBuildings=true)=>staticCollision(x,z,includeSyntheticBuildings)||
 worldObstacles.some(obstacle=>insideWorldObstacle(x,z,obstacle));
const validPosition=(x,z,worldObstacles=[],includeSyntheticBuildings=true)=>finite(x)&&finite(z)&&
 Math.abs(x)<=PLAYABLE_WORLD_BOUNDS&&Math.abs(z)<=PLAYABLE_WORLD_BOUNDS&&
 !collision(x,z,worldObstacles,includeSyntheticBuildings);
/**
 * Resolve a regional arrival point without spawning the player inside imported building
 * footprints. Search deterministic concentric rings and return the closest walkable point.
 */
function nearestWalkablePosition(x,z,worldObstacles,maxRadius,includeSyntheticBuildings=true){
 if(!finite(x)||!finite(z)||!finite(maxRadius)||maxRadius<0||maxRadius>120)return null;
 const originX=clamp(x,-PLAYABLE_WORLD_BOUNDS,PLAYABLE_WORLD_BOUNDS);
 const originZ=clamp(z,-PLAYABLE_WORLD_BOUNDS,PLAYABLE_WORLD_BOUNDS);
 if(validPosition(originX,originZ,worldObstacles,includeSyntheticBuildings))return {x:originX,z:originZ};
 for(let radius=2;radius<=maxRadius;radius+=2){
  const samples=Math.max(16,Math.ceil(Math.PI*radius));
  for(let index=0;index<samples;index++){
   const angle=2*Math.PI*index/samples;
   const candidateX=clamp(originX+Math.cos(angle)*radius,-PLAYABLE_WORLD_BOUNDS,PLAYABLE_WORLD_BOUNDS);
   const candidateZ=clamp(originZ+Math.sin(angle)*radius,-PLAYABLE_WORLD_BOUNDS,PLAYABLE_WORLD_BOUNDS);
   if(validPosition(candidateX,candidateZ,worldObstacles,includeSyntheticBuildings))return {x:candidateX,z:candidateZ};
  }
 }
 return null;
}
function worldObstacleBlocksMove(fromX,fromZ,toX,toZ,obstacles){
 for(const obstacle of obstacles){
  const fromInside=insideWorldObstacle(fromX,fromZ,obstacle);
  const toInside=insideWorldObstacle(toX,toZ,obstacle);
  if(!toInside)continue;
  if(!fromInside)return true;
  // Preserve older saves that happen to load inside a newly registered exterior:
  // permit only radial movement toward the nearest outside, never deeper into it.
  const before=((fromX-obstacle.x)/obstacle.halfWidth)**2+
   ((fromZ-obstacle.z)/obstacle.halfDepth)**2;
  const after=((toX-obstacle.x)/obstacle.halfWidth)**2+
   ((toZ-obstacle.z)/obstacle.halfDepth)**2;
  if(after<=before+1e-8)return true;
 }
 return false;
}
export function isGamePositionWalkable(x,z,obstacles=[]){
 return validPosition(x,z,normalizeWorldObstacles(obstacles));
}
export function getBrowserStorage(host){try{return host?.localStorage??null;}catch{return null;}}
export function createAdventure({storage=null,slot=0,syntheticBuildingCollision=true}={}){
 if(!Number.isInteger(slot)||slot<0||slot>2)throw new RangeError('save slot must be 0, 1 or 2');
 if(typeof syntheticBuildingCollision!=='boolean')throw new TypeError('syntheticBuildingCollision must be boolean');
 const includeSyntheticBuildings=syntheticBuildingCollision;
 const ids=new Set(STOPS.map(s=>s.id));
 const keyFor=value=>value===0?KEY:KEY+'-slot-'+value;
 let activeSlot=slot,key=keyFor(slot),persisted={};
 const discovered=new Set();
 let worldObstacles=Object.freeze([]),x=30,z=0,hour=16;
 function loadSlot(){
  persisted={};
  try{persisted=JSON.parse(storage?.getItem(key)||'{}')||{};}catch{/* unavailable or damaged storage */}
  discovered.clear();
  for(const id of Array.isArray(persisted.discovered)?persisted.discovered:[])
   if(ids.has(id))discovered.add(id);
  x=30;z=0;
  hour=finite(persisted.hour)&&persisted.hour>=0&&persisted.hour<24?persisted.hour:16;
  if(validPosition(persisted.position?.x,persisted.position?.z,worldObstacles,includeSyntheticBuildings)){
   x=persisted.position.x;z=persisted.position.z;
  }
 }
 loadSlot();
 const save=()=>{try{storage?.setItem(key,JSON.stringify({version:1,discovered:[...discovered],hour,position:{x,z}}));}catch{/* no persistence permission */}};
 function setSaveSlot(next){
  if(!Number.isInteger(next)||next<0||next>2)return false;
  if(next===activeSlot)return true;
  save();activeSlot=next;key=keyFor(next);loadSlot();return true;
 }
 function move(dx,dz,dt,sprint=false){
  if(!finite(dx)||!finite(dz)||!finite(dt)||dt<=0)return snapshot();
  const n=Math.hypot(dx,dz);if(n<1e-9)return snapshot();
  const distance=Math.min(dt,1)*(sprint?15:SPEED),ux=dx/n,uz=dz/n,steps=Math.ceil(distance/1.25);
  for(let i=0;i<steps;i++){
   const nx=clamp(x+ux*distance/steps,-PLAYABLE_WORLD_BOUNDS,PLAYABLE_WORLD_BOUNDS);
   if(!staticCollision(nx,z,includeSyntheticBuildings)&&!worldObstacleBlocksMove(x,z,nx,z,worldObstacles))x=nx;
   const nz=clamp(z+uz*distance/steps,-PLAYABLE_WORLD_BOUNDS,PLAYABLE_WORLD_BOUNDS);
   if(!staticCollision(x,nz,includeSyntheticBuildings)&&!worldObstacleBlocksMove(x,z,x,nz,worldObstacles))z=nz;
  }
  return snapshot();
 }
 function nearby(){return STOPS.find(s=>Math.hypot(s.x-x,s.z-z)<=8)||null;}
 function discover(id){const stop=STOPS.find(s=>s.id===id);
  if(!stop||Math.hypot(stop.x-x,stop.z-z)>8||discovered.has(id))return {ok:false};
  discovered.add(id);save();return {ok:true,title:stop.title};
 }
 function setTime(t){if(!finite(t)||t<0||t>=24)return false;hour=t;save();return true;}
 function setWorldObstacles(records){worldObstacles=normalizeWorldObstacles(records);return worldObstacles.length;}
 function addWorldObstacles(records){
  const additions=normalizeWorldObstacles(records);
  worldObstacles=Object.freeze([...worldObstacles,...additions]);
  return worldObstacles.length;
 }
 function getWorldObstacles(){return worldObstacles;}
 function setPosition(nx,nz,persist=true){if(!validPosition(nx,nz,worldObstacles,includeSyntheticBuildings))return false;x=nx;z=nz;if(persist)save();return true;}
 function setPositionNearestWalkable(nx,nz,persist=true,maxRadius=48){
  const candidate=nearestWalkablePosition(nx,nz,worldObstacles,maxRadius,includeSyntheticBuildings);
  if(!candidate)return false;
  x=candidate.x;z=candidate.z;if(persist)save();return true;
 }
 // Entering a detached interior intentionally crosses its exterior building footprint.
 // It still respects the playable bounds and all authored interior wall colliders.
 function setInteriorPosition(nx,nz,persist=true){
  if(!finite(nx)||!finite(nz)||Math.abs(nx)>PLAYABLE_WORLD_BOUNDS||
     Math.abs(nz)>PLAYABLE_WORLD_BOUNDS||staticCollision(nx,nz,includeSyntheticBuildings))return false;
  x=nx;z=nz;if(persist)save();return true;
 }
 function snapshot(){return {position:{x,z},hour,discovered:[...discovered],total:STOPS.length,
  nearby:nearby()?.id||null,saveSlot:activeSlot,worldObstacleCount:worldObstacles.length,
  collisionPolicy:Object.freeze({syntheticBuildings:includeSyntheticBuildings,importedBuildingFootprints:true,interiorWalls:true})};}
 return Object.freeze({move,nearby,discover,setTime,setPosition,setPositionNearestWalkable,setInteriorPosition,setSaveSlot,
  setWorldObstacles,addWorldObstacles,getWorldObstacles,snapshot});
}
