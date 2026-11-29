'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const {pathToFileURL}=require('node:url');
const load=import(pathToFileURL(path.join(root,'babylon-preview','interior-contract.mjs')));

const memory=()=>{const values=new Map();return {
 getItem:key=>values.get(key)||null,
 setItem:(key,value)=>values.set(key,value)
};};

test('courthouse portal contract enters, prompts, exits and handles saved interior positions',async()=>{
 const {COURTHOUSE_INTERIOR,courthouseInteriorPrompt,interactWithCourthouseInterior}=await load;
 const storage=memory();
 const {createAdventure}=await import(pathToFileURL(path.join(root,'babylon-preview','gameplay.mjs')));
 const game=createAdventure({storage});
 assert.equal(game.setPosition(COURTHOUSE_INTERIOR.outside.x,COURTHOUSE_INTERIOR.outside.z),true);
 assert.match(courthouseInteriorPrompt(game.snapshot().position),/enter the Posey County Courthouse/i);
 const enter=interactWithCourthouseInterior(game.snapshot().position);
 assert.equal(enter.handled,true);assert.equal(enter.action,'enter');
 assert.equal(game.setPosition(enter.position.x,enter.position.z),true);
 assert.deepEqual(createAdventure({storage}).snapshot().position,COURTHOUSE_INTERIOR.inside);
 assert.match(courthouseInteriorPrompt(game.snapshot().position),/walk to the south doors/i);
 assert.equal(interactWithCourthouseInterior(game.snapshot().position).action,'inside');
 assert.equal(game.setPosition(COURTHOUSE_INTERIOR.exit.x,COURTHOUSE_INTERIOR.exit.z),true);
 assert.match(courthouseInteriorPrompt(game.snapshot().position),/exit the Posey County Courthouse/i);
 const leave=interactWithCourthouseInterior(game.snapshot().position);
 assert.equal(leave.action,'exit');
 assert.equal(game.setPosition(leave.position.x,leave.position.z),true);
 assert.deepEqual(game.snapshot().position,COURTHOUSE_INTERIOR.outside);
 assert.equal(interactWithCourthouseInterior({x:NaN,z:0}).handled,false);
});

test('courthouse room walls are collision-safe while the room interior remains walkable',async()=>{
 const {createAdventure,INTERIOR_WALL_COLLIDERS}=await import(pathToFileURL(path.join(root,'babylon-preview','gameplay.mjs')));
 const {TOWN_INTERIOR_WALL_COLLIDERS}=await import(pathToFileURL(path.join(root,'babylon-preview','town-interior-contract.mjs')));
 assert.equal(TOWN_INTERIOR_WALL_COLLIDERS.length,20);
 assert.equal(INTERIOR_WALL_COLLIDERS.length,4+TOWN_INTERIOR_WALL_COLLIDERS.length);
 const game=createAdventure();
 assert.equal(game.setPosition(0,-40),true);
 let position=game.move(1,0,1,true).position;
 assert.ok(position.x<=5.2,position);
 assert.ok(position.x>0,position);
 assert.equal(game.setPosition(0,-40),true);
 position=game.move(0,-1,1,true).position;
 assert.ok(position.z>-47.2,position);
 assert.equal(game.setPosition(0,-40),true);
 position=game.move(0,1,1,true).position;
 assert.ok(position.z<-32.8,position);
});

test('Babylon stage mounts and exposes the enterable courthouse as an independently toggled layer',()=>{
 const geo=fs.readFileSync(path.join(root,'babylon-preview','geo-stage.mjs'),'utf8');
 const main=fs.readFileSync(path.join(root,'babylon-preview','main.js'),'utf8');
 const html=fs.readFileSync(path.join(root,'babylon-preview.html'),'utf8');
 const playable=fs.readFileSync(path.join(root,'babylon-preview','playable.mjs'),'utf8');
 assert.match(geo,/mountCourthouseInterior/);
 assert.match(geo,/mountCourthouseGrounds/);
 assert.match(geo,/courthouseGrounds\?\.meshes/);
 assert.match(geo,/get courthouseGrounds\(\)/);
 assert.match(geo,/layerNames=.*interiors/);
 assert.match(geo,/layer==='interiors'/);
 assert.match(geo,/get interiors\(\)/);
 assert.match(main,/getInteriorManager:\(\)=>geography\?\.interiorManager/);
 assert.match(playable,/getInteriorManager\(\)\?\.interact/);
 assert.match(playable,/transition\.action/);
 assert.match(html,/data-world-layer="interiors"/);
});

test('courthouse interior includes authored LOD5 room details and no external model dependency',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','courthouse-interior.mjs'),'utf8');
 assert.match(source,/LOD5-interior-floor-tiles/);
 assert.match(source,/courthouse-interior-fluted-column-shaft/);
 assert.match(source,/courthouse-interior-judge-bench/);
 assert.match(source,/courthouse-interior-chandelier-light/);
 assert.match(source,/courthouse-interior-double-door-leaf/);
 assert.match(source,/courthouse-interior-ceiling-plaster/);
 assert.match(source,/courthouse-interior-ceiling-coffer-panel/);
 assert.match(source,/courthouse-interior-stained-glass-window-panel/);
 assert.match(source,/root\.position\.set\(spec\.room\.centerX,groundY-\.15/);
 assert.match(source,/new Vector3\(tiles\[i\]\[0\],\.1775,tiles\[i\]\[1\]\)/);
 assert.match(source,/ambientCG-Concrete049-color/);
 assert.match(source,/ambientCG-Wood099-normalGL/);
 assert.match(source,/materialSources/);
 assert.match(source,/project-original procedural interior game art/);
 assert.match(source,/surveyAuthority:false/);
 assert.doesNotMatch(source,/https?:\/\//);
});

test('downtown spawn has a collision-free street route to the courthouse entry portal',async()=>{
 const {createAdventure}=await import(pathToFileURL(path.join(root,'babylon-preview','gameplay.mjs')));
 const game=createAdventure();
 let position=game.snapshot().position;
 for(let i=0;i<100&&position.x>0.5;i++)position=game.move(-1,0,.05,true).position;
 assert.ok(position.x>=0&&position.x<=.5,position);
 for(let i=0;i<100&&position.z<16;i++)position=game.move(0,1,.05,true).position;
 assert.ok(position.z>=16,position);
});

test('courthouse interior layer visibility is respected by the portal manager',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','courthouse-interior.mjs'),'utf8');
 assert.match(source,/setVisible\(value\)/);
 assert.match(source,/root\.setEnabled\(visible&&inside\)/);
});
