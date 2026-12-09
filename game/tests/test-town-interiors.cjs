'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const contract=import(pathToFileURL(path.join(root,'babylon-preview','town-interior-contract.mjs')));
const gameplay=import(pathToFileURL(path.join(root,'babylon-preview','gameplay.mjs')));

function assets(){
 return [
  {slug:'bookstore',centerX:0,centerZ:0,width:8,depth:10,yaw:0,sourceFootprintId:101,sourcePage:'https://grab3d.com/models/buildings/bookstore/',license:'CC0-1.0'},
  {slug:'cafe',centerX:0,centerZ:0,width:10,depth:10,yaw:0,sourceFootprintId:102,sourcePage:'https://grab3d.com/models/buildings/cafe/',license:'CC0-1.0'},
  {slug:'pizzeria',centerX:0,centerZ:0,width:10,depth:10,yaw:0,sourceFootprintId:103,sourcePage:'https://grab3d.com/models/buildings/pizzeria/',license:'CC0-1.0'},
  {slug:'market-hall',centerX:0,centerZ:0,width:20,depth:20,yaw:0,sourceFootprintId:104,sourcePage:'https://grab3d.com/models/buildings/market-hall/',license:'CC0-1.0'}
 ];
}

function remoteAssets(){
 return [
  {slug:'bookstore',centerX:-83.47969194667724,centerZ:-61.0427632049483,width:7.878125891154056,depth:16.948910105733297,yaw:1.3023732062556108,sourceFootprintId:759631,sourcePage:'https://grab3d.com/models/buildings/bookstore/',license:'CC0-1.0'},
  {slug:'cafe',centerX:261.6364847589418,centerZ:-210.2178018335288,width:11.088015339727008,depth:10.580879052379487,yaw:-0.39979704281455253,sourceFootprintId:759111,sourcePage:'https://grab3d.com/models/buildings/cafe/',license:'CC0-1.0'},
  {slug:'pizzeria',centerX:378.76070149389363,centerZ:-112.39431918946354,width:11.287893426488779,depth:11.058461912907504,yaw:2.7418033906529318,sourceFootprintId:759456,sourcePage:'https://grab3d.com/models/buildings/pizzeria/',license:'CC0-1.0'},
  {slug:'market-hall',centerX:-264.3080101628875,centerZ:-368.95567296542004,width:24.318909690905144,depth:15.189470339541401,yaw:2.846381330144147,sourceFootprintId:758613,sourcePage:'https://grab3d.com/models/buildings/market-hall/',license:'CC0-1.0'}
 ];
}

test('four licensed exterior assets produce deterministic, collision-free enterable interior plans',async()=>{
 const {buildTownInteriorPlans,TOWN_INTERIOR_SPECS}=await contract;
 const {isGamePositionWalkable}=await gameplay;
 const first=buildTownInteriorPlans(assets(),{canStandAt:isGamePositionWalkable});
 const second=buildTownInteriorPlans(assets(),{canStandAt:isGamePositionWalkable});
 assert.deepEqual(first,second);
 assert.equal(TOWN_INTERIOR_SPECS.length,4);
 assert.equal(first.length,4);
 assert.deepEqual(first.map(item=>item.slug),['bookstore','cafe','pizzeria','market-hall']);
 for(const plan of first){
  assert.equal(plan.license,'CC0-1.0');
  assert.equal(plan.surveyAuthority,false);
  assert.ok(isGamePositionWalkable(plan.outside.x,plan.outside.z),plan);
  assert.ok(isGamePositionWalkable(plan.inside.x,plan.inside.z),plan);
  assert.ok(isGamePositionWalkable(plan.exit.x,plan.exit.z),plan);
  assert.ok(Math.hypot(plan.outside.x,plan.outside.z)<=57,plan.outside);
 }
});

test('town interior prompts and E-key transitions enter, remain inside and exit each room',async()=>{
 const {buildTownInteriorPlans,townInteriorPrompt,interactWithTownInterior}=await contract;
 const plans=buildTownInteriorPlans(assets());
 for(const plan of plans){
  assert.match(townInteriorPrompt(plan.outside,plans),/Press E to enter/);
  const enter=interactWithTownInterior(plan.outside,plans);
  assert.equal(enter.handled,true);assert.equal(enter.action,'enter');
  assert.equal(enter.interiorId,plan.id);assert.deepEqual(enter.position,plan.inside);
  assert.match(townInteriorPrompt(plan.inside,plans),/walk to the south doors/);
  const stay=interactWithTownInterior(plan.inside,plans);
  assert.equal(stay.handled,true);assert.equal(stay.action,'inside');assert.equal(stay.position,null);
  assert.match(townInteriorPrompt(plan.exit,plans),/Press E to exit/);
  const exit=interactWithTownInterior(plan.exit,plans);
  assert.equal(exit.handled,true);assert.equal(exit.action,'exit');
  assert.deepEqual(exit.position,plan.outside);
 }
});

test('exterior portal search rejects blocked positions and keeps portals separated',async()=>{
 const {findTownInteriorPortal}=await contract;
 const blocked={centerX:0,centerZ:0,width:10,depth:10,yaw:0};
 assert.equal(findTownInteriorPortal(blocked,{canStandAt:()=>false}),null);
 const first=findTownInteriorPortal(blocked);
 const second=findTownInteriorPortal(blocked,{used:[first]});
 assert.ok(first&&second);
 assert.ok(Math.hypot(first.x-second.x,first.z-second.z)>=8);
});

test('town interior wall colliders leave walkable doorways and block the wall shell',async()=>{
 const {TOWN_INTERIOR_SPECS,TOWN_INTERIOR_WALL_COLLIDERS}=await contract;
 const {createAdventure,isGamePositionWalkable}=await gameplay;
 assert.equal(TOWN_INTERIOR_WALL_COLLIDERS.length,20);
 for(const spec of TOWN_INTERIOR_SPECS){
  const {x,z}=spec.center;
  const game=createAdventure();
  assert.equal(game.setPosition(x,z-3.4),true,'interior spawn must be walkable: '+spec.slug);
  assert.equal(game.setPosition(x,z+5.05),true,'exit threshold must be walkable: '+spec.slug);
  assert.equal(isGamePositionWalkable(x-spec.width/2-.15,z),false,'west wall must collide: '+spec.slug);
  assert.equal(isGamePositionWalkable(x+spec.width/2+.15,z),false,'east wall must collide: '+spec.slug);
  assert.equal(isGamePositionWalkable(x,z-spec.depth/2-.15),false,'north wall must collide: '+spec.slug);
  assert.equal(isGamePositionWalkable(x,z+spec.depth/2+.15),true,'south doorway must remain open: '+spec.slug);
 }
});

test('Babylon town interiors use local CC0 PBR maps, distinct room dressing and reversible exterior visibility',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','town-interiors.mjs'),'utf8');
 const geo=fs.readFileSync(path.join(root,'babylon-preview','geo-stage.mjs'),'utf8');
 const external=fs.readFileSync(path.join(root,'babylon-preview','external-town-assets.mjs'),'utf8');
 const main=fs.readFileSync(path.join(root,'babylon-preview','main.js'),'utf8');
 const playable=fs.readFileSync(path.join(root,'babylon-preview','playable.mjs'),'utf8');
 assert.match(source,/Wood099_1K-JPG_NormalGL/);
 assert.match(source,/Bricks097_1K-JPG_NormalGL/);
 assert.match(source,/bookstore-book-spines/);
 assert.match(source,/cafe-espresso-machine/);
 assert.match(source,/pizzeria-brick-oven-dome/);
 assert.match(source,/market-hall-produce/);
 assert.match(source,/thinInstanceSetBuffer/);
 assert.match(source,/setExteriorVisible/);
 assert.match(source,/surveyAuthority:false/);
 assert.doesNotMatch(source,/https?:\/\//);
 assert.match(external,/centerX:placement\.centerX,centerZ:placement\.centerZ,yaw:placement\.yaw/);
 assert.match(external,/function setExteriorVisible/);
 assert.match(geo,/mountTownInteriors/);
 assert.match(geo,/townInteriors:townInteriors\?\.metadata/);
 assert.match(geo,/interiorManager/);
 assert.match(geo,/townInteriors\?\.dispose/);
 assert.match(main,/getInteriorManager:\(\)=>geography\?\.interiorManager/);
 // 2.0.0 wiring: main.js reads the external town assets into `assets` and
 // registers them together with the Tuckers storefront footprints, so both
 // the imported buildings and the shop block the player.
 assert.match(main,/const assets=geographyInfo\?\.externalTownAssets\?\.assets\|\|\[\];/);
 assert.match(main,/adventure\.setWorldObstacles\(\[\.\.\.assets,\.\.\.storefront\]\)/);
 assert.match(playable,/setWorldObstacles:game\.setWorldObstacles/);
 assert.match(playable,/qa\.interiorId=transition\.interiorId/);
});

test('regional downtown interiors receive reachable portals beside the imported CC0 buildings',async()=>{
 const {buildTownInteriorPlans}=await contract;
 const {createAdventure,isGamePositionWalkable,PLAYABLE_WORLD_BOUNDS}=await gameplay;
 const source=remoteAssets();
 const plans=buildTownInteriorPlans(source,{canStandAt:isGamePositionWalkable});
 assert.equal(PLAYABLE_WORLD_BOUNDS,560);
 assert.equal(plans.length,4,plans);
 const game=createAdventure();
 assert.equal(game.setWorldObstacles(source),4);
 for(const plan of plans){
  const asset=source.find(item=>item.slug===plan.slug);
  assert.ok(Math.abs(plan.outside.x)<=PLAYABLE_WORLD_BOUNDS&&Math.abs(plan.outside.z)<=PLAYABLE_WORLD_BOUNDS,plan);
  assert.equal(isGamePositionWalkable(plan.outside.x,plan.outside.z,source),true,plan);
  assert.equal(game.setPosition(plan.outside.x,plan.outside.z),true,plan);
  assert.equal(game.setPosition(asset.centerX,asset.centerZ),false,'imported exterior footprint blocks player entry: '+plan.slug);
  const moved=game.move(asset.centerX-plan.outside.x,asset.centerZ-plan.outside.z,1,true).position;
  assert.equal(isGamePositionWalkable(moved.x,moved.z,source),true,'movement cannot enter imported GLB: '+plan.slug);
  assert.equal(game.setPosition(plan.inside.x,plan.inside.z),true,plan);
  assert.equal(game.setPosition(plan.exit.x,plan.exit.z),true,plan);
 }
});

test('older saved positions inside newly registered exterior assets can move outward',async()=>{
 const {createAdventure,isGamePositionWalkable}=await gameplay;
 const asset=remoteAssets()[0],game=createAdventure();
 assert.equal(game.setPosition(asset.centerX,asset.centerZ),true);
 game.setWorldObstacles([asset]);
 const escaped=game.move(1,0,1,true).position;
 assert.equal(isGamePositionWalkable(escaped.x,escaped.z,[asset]),true,escaped);
 assert.ok(escaped.x>asset.centerX+asset.width/2);
});
