const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const load=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/gameplay.mjs')));
test('movement is normalized bounded and collision-safe',async()=>{
 const {createAdventure,BUILDINGS,PLAYABLE_WORLD_BOUNDS}=await load;const g=createAdventure();
 assert.equal(PLAYABLE_WORLD_BOUNDS,560);
 assert.deepEqual(g.snapshot().position,{x:30,z:0});
 g.move(-1,0,1);const p=g.snapshot().position;
 assert.ok(Math.abs(Math.hypot(p.x-30,p.z)-9)<1e-6);
 g.move(0,-1,5);const q=g.snapshot().position;
 for(const b of BUILDINGS)assert.ok(!(Math.abs(q.x-b.x)<6.5&&Math.abs(q.z-b.z)<7));
 assert.equal(g.setPosition(56,0),true);
 g.move(1,0,1,true);
 assert.ok(g.snapshot().position.x>57,'the regional town area remains playable beyond the old preview clamp');
 g.move(10000,0,1000,true);assert.ok(g.snapshot().position.x<=PLAYABLE_WORLD_BOUNDS);
});
test('authorized interior portal entry bypasses exterior colliders but still respects room walls and world bounds',async()=>{
 const {createAdventure}=await load;const game=createAdventure();
 game.setWorldObstacles([{slug:'overlapping-exterior',centerX:0,centerZ:-40,width:8,depth:8}]);
 assert.equal(game.setPosition(0,-40),false,'ordinary movement cannot enter an exterior building collider');
 assert.equal(game.setInteriorPosition(0,-40),true,'the detached interior portal can place the player in its room');
 assert.equal(game.setInteriorPosition(0,-32),false,'the interior south wall remains collision-safe');
 assert.equal(game.setInteriorPosition(561,0),false,'interior transitions remain inside world bounds');
});

test('courthouse exit portal can cross its own imported exterior building footprint',async()=>{
 const {createAdventure}=await load;
 const game=createAdventure({syntheticBuildingCollision:false});
 game.setWorldObstacles([{slug:'courthouse-exterior',centerX:0,centerZ:19.5,width:18,depth:18}]);
 assert.equal(game.setPosition(0,19.5),false,'ordinary movement must not enter the courthouse footprint');
 assert.equal(game.setInteriorPosition(0,-40),true,'the player can enter the detached courthouse interior');
 assert.equal(game.setInteriorPosition(0,19.5),true,'the authorized exit portal must return the player to the courthouse frontage');
 assert.deepEqual(game.snapshot().position,{x:0,z:19.5});
});
test('slow renderer frames advance bounded simulation time without giant movement steps',async()=>{
 const {frameDeltaSeconds}=await load;
 assert.equal(frameDeltaSeconds(16),.016);
 assert.equal(frameDeltaSeconds(150),.15);
 assert.equal(frameDeltaSeconds(800),.15);
 assert.equal(frameDeltaSeconds(16,125),.125,'wall-clock elapsed time prevents simulation slow-motion under renderer throttling');
 assert.equal(frameDeltaSeconds(16,250),.15,'long stalls remain bounded by the maximum catch-up step');
 assert.equal(frameDeltaSeconds(20,17),.02,'a faster renderer delta is retained');
 assert.equal(frameDeltaSeconds(0),0);
 assert.equal(frameDeltaSeconds(-1),0);
 assert.equal(frameDeltaSeconds(NaN),0);
});
test('landmark discovery requires player proximity and persists once',async()=>{
 const {createAdventure,STOPS}=await load;const saved=new Map();
 const storage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)};
 const g=createAdventure({storage});assert.equal(g.discover('grove').ok,false);
 const pier=STOPS.find(x=>x.id==='pier');assert.equal(g.setPosition(pier.x,pier.z),true);
 assert.equal(g.discover('pier').ok,true);assert.equal(g.discover('pier').ok,false);
 assert.deepEqual(createAdventure({storage}).snapshot().discovered,['pier']);
});
test('malformed save and blocked storage degrade safely',async()=>{
 const {createAdventure}=await load;
 const storage={getItem:()=>'{bad',setItem:()=>{throw Error('blocked');}};
 const g=createAdventure({storage});
 assert.equal(g.setTime(NaN),false);assert.equal(g.setTime(21),true);
 assert.equal(g.snapshot().hour,21);assert.deepEqual(g.snapshot().discovered,[]);
});
test('main Babylon entrypoint wires real game loop and controls',()=>{
 const fs=require('node:fs');const root=path.resolve(__dirname,'..');
 const html=fs.readFileSync(path.join(root,'babylon-preview.html'),'utf8');
 const main=fs.readFileSync(path.join(root,'babylon-preview/main.js'),'utf8');
 assert.match(html,/id="adventure-status"/);assert.match(html,/data-move="forward"/);
 const playable=fs.readFileSync(path.join(root,'babylon-preview/playable.mjs'),'utf8');
 assert.match(main,/installPlayable/);assert.match(playable,/qa\.playable/);
 assert.match(playable,/\(transition\.action==='enter'\|\|transition\.action==='exit'\)\?game\.setInteriorPosition:game\.setPosition/);
});

const memory=()=>{let value=null;return {getItem:()=>value,setItem:(_key,next)=>{value=next;}};};
test('discovery checkpoints restore player location and progress',async()=>{
 const {createAdventure}=await load;const storage=memory();const game=createAdventure({storage});
 assert.equal(game.setPosition(-38,49),true);assert.equal(game.discover('pier').ok,true);
 const resumed=createAdventure({storage}).snapshot();
 assert.deepEqual(resumed.position,{x:-38,z:49});assert.deepEqual(resumed.discovered,['pier']);
});
test('invalid saved positions fall back to safe spawn without losing progress',async()=>{
 const {createAdventure}=await load;
 for(const position of [{x:1000,z:49},{x:-37.5,z:-27},{x:'0',z:49},null]){
  const storage={getItem:()=>JSON.stringify({version:1,position,discovered:['pier'],hour:21})};
  const resumed=createAdventure({storage}).snapshot();
  assert.deepEqual(resumed.position,{x:30,z:0});assert.deepEqual(resumed.discovered,['pier']);assert.equal(resumed.hour,21);
 }
});
test('browser storage getter denial is safe',async()=>{
 const {getBrowserStorage,createAdventure}=await load;
 const storage=getBrowserStorage({get localStorage(){throw new Error('SecurityError');}});
 assert.equal(storage,null);assert.equal(createAdventure({storage}).snapshot().total,6);
});
test('legacy saves without positions remain compatible',async()=>{
 const {createAdventure}=await load;
 const storage={getItem:()=>JSON.stringify({version:1,discovered:['grove'],hour:16})};
 assert.deepEqual(createAdventure({storage}).snapshot().position,{x:30,z:0});
});

test('Babylon gameplay owns and updates the Scout companion lifecycle',()=>{
 const fs=require('node:fs');const root=path.resolve(__dirname,'..');
 const playable=fs.readFileSync(path.join(root,'babylon-preview/playable.mjs'),'utf8');
 assert.match(playable,/createScoutCompanion/);
 assert.match(playable,/scout\.update\(dt/);
 assert.match(playable,/scout\.dispose\(\)/);
});

test('Babylon canvas is keyboard-focusable after graphics-quality selection',()=>{
 const fs=require('node:fs');
 const html=fs.readFileSync(path.resolve(__dirname,'../babylon-preview.html'),'utf8');
 assert.match(html,/<canvas id="babylon-world"[^>]*tabindex="0"/);
 assert.match(html,/#babylon-world:focus-visible/);
});

test('Babylon pointer and quality changes restore keyboard focus to the canvas',()=>{
 const fs=require('node:fs');
 const root=path.resolve(__dirname,'..');
 const main=fs.readFileSync(path.join(root,'babylon-preview/main.js'),'utf8');
 assert.match(main,/canvas\.addEventListener\('pointerdown',\(\)=>canvas\.focus\(\{preventScroll:true\}\)\)/);
 assert.match(main,/quality\.addEventListener\('change',\(\)=>\{[\s\S]*?canvas\.focus\(\{preventScroll:true\}\);[\s\S]*?\}\)/);
});

test('collision-safe downtown dogleg reaches the river pier without teleporting',async()=>{
 const {createAdventure,BUILDINGS,STOPS}=await load;const game=createAdventure();
 let position=game.snapshot().position,steps=0;
 const move=(dx,dz)=>{
  const before=position;
  position=game.move(dx,dz,.25,true).position;
  assert.ok(Math.hypot(position.x-before.x,position.z-before.z)<=3.750001);
  for(const building of BUILDINGS)
   assert.ok(!(Math.abs(position.x-building.x)<6.5&&Math.abs(position.z-building.z)<7),
    {position,building:building.id});
  assert.ok(++steps<200,'route must remain bounded');
 };
 while(position.x>-52)move(-1,0);
 while(position.z<48)move(0,1);
 while(position.x<-45)move(1,0);
 const pier=STOPS.find(stop=>stop.id==='pier');
 assert.ok(Math.hypot(position.x-pier.x,position.z-pier.z)<=8,position);
 assert.equal(game.nearby()?.id,'pier');
});

test('gameplay waypoints are ground-level rings and cannot occlude the player',()=>{
 const fs=require('node:fs');const source=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/playable.mjs'),'utf8');
 assert.match(source,/MeshBuilder\.CreateTorus\('waypoint-/);
 assert.match(source,/occludesPlayer:false/);
 assert.match(source,/qa\.waypointMarkerType='ground-ring'/);
 assert.doesNotMatch(source,/CreateCylinder\('waypoint-/);
});

test('Babylon character, Scout and waypoint rings follow sampled terrain elevation',()=>{
 const fs=require('node:fs');const root=path.resolve(__dirname,'../babylon-preview');
 const playable=fs.readFileSync(path.join(root,'playable.mjs'),'utf8');
 const hero=fs.readFileSync(path.join(root,'verified-hero.mjs'),'utf8');
 const scout=fs.readFileSync(path.join(root,'scout-companion.mjs'),'utf8');
 const main=fs.readFileSync(path.join(root,'main.js'),'utf8');
 assert.match(playable,/getTerrainHeight/);
 assert.match(playable,/qa\.playerGroundY=groundY/);
 assert.match(playable,/function groundSample\(x,z\)/);
 assert.match(playable,/qa\.playerGroundSampled=playerGround\.sampled/);
 assert.match(playable,/player\.position\.set\(snapshot\.position\.x,groundY\+1\.5/);
 assert.match(hero,/root\.position\.set\(position\.x,groundY-groundOffset/);
 assert.match(scout,/root\.position\.y\+=/);
 assert.match(main,/getTerrainHeight:\(x,z\)=>geography\?\.terrain\?\.heightAtLocal\(x,z\)/);
});
test('live Havok capsule stays attached while its first physics position initializes',()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/playable.mjs'),'utf8');
 assert.match(source,/physicsCharacterController=controller/);
 assert.match(source,/const\s+currentPhysics\s*=\s*physicsCharacterController\.getPosition\(\);[\s\S]*?if\s*\(\s*currentPhysics\s*&&\s*Number\.isFinite\(currentPhysics\.y\)\s*\)/);
 assert.match(source,/first Havok step can publish the capsule position one frame after creation/);
 assert.doesNotMatch(source,/if\(!moved\)\{physicsCharacterController\.dispose\(\);physicsCharacterController=null;return false;\}/);
});

test('live Mount Vernon pathing omits the synthetic demo grid but preserves imported building collisions',async()=>{
 const {createAdventure}=await load;
 const game=createAdventure({syntheticBuildingCollision:false});
 assert.equal(game.snapshot().collisionPolicy.syntheticBuildings,false);
 assert.equal(game.setPosition(1.88,1.75),true);
 for(let frame=0;frame<6;frame++)game.move(0,1,.2,true);
 const approach=game.snapshot().position;
 assert.ok(approach.z>=19.5,{approach,expected:'walk through the clear real-world route to the courthouse portal'});
 game.setWorldObstacles([{slug:'real-courthouse-frontage',centerX:1.88,centerZ:30,width:8,depth:8}]);
 assert.equal(game.setPosition(1.88,30),false,'real imported building footprints must remain collision-safe');
 assert.equal(game.setInteriorPosition(0,-40),true,'interior portal entry remains available');
 assert.equal(game.setInteriorPosition(0,-32),false,'interior wall collision remains active');
});

test('synthetic demo building collisions stay enabled for standalone deterministic worlds',async()=>{
 const {createAdventure}=await load;
 const game=createAdventure();
 assert.equal(game.snapshot().collisionPolicy.syntheticBuildings,true);
 assert.equal(game.setPosition(1.88,1.75),true);
 assert.equal(game.move(0,1,1,true).position.z,1.75);
 assert.equal(game.move(0,1,1,true).position.z,1.75,'the standalone synthetic city grid still blocks building penetration');
});
