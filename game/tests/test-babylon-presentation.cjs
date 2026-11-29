const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const ROOT=path.resolve(__dirname,'..');
const gameplay=import(pathToFileURL(path.join(ROOT,'babylon-preview/gameplay.mjs')));
const contract=import(pathToFileURL(path.join(ROOT,'babylon-preview/hero-contract.mjs')));

test('new Babylon adventures start at the Mount Vernon downtown anchor',async()=>{
 const {createAdventure}=await gameplay;
 const adventure=createAdventure({storage:null});
 assert.deepEqual(adventure.snapshot().position,{x:30,z:0});
 assert.equal(adventure.setPosition(30,0),true);
 assert.deepEqual(adventure.snapshot().position,{x:30,z:0});
});

test('River Explorer source rig is normalized to the playable three-unit character scale',async()=>{
 const {HERO_MODEL_HEIGHT_UNITS,HERO_TARGET_HEIGHT_UNITS,HERO_SCALE}=await contract;
 assert.equal(HERO_MODEL_HEIGHT_UNITS,17);
 assert.equal(HERO_TARGET_HEIGHT_UNITS,3);
 assert.equal(HERO_SCALE,3/17);
 const source=fs.readFileSync(path.join(ROOT,'babylon-preview/verified-hero.mjs'),'utf8');
 assert.ok(source.includes('root.scaling.setAll(HERO_SCALE)'));
 assert.ok(source.includes('imported.transformNodes'));
 assert.match(source,/groundOffset/);
});

test('mobile Babylon controls are collapsible and default closed at phone widths',()=>{
 const html=fs.readFileSync(path.join(ROOT,'babylon-preview.html'),'utf8');
 const main=fs.readFileSync(path.join(ROOT,'babylon-preview/main.js'),'utf8');
 const playable=fs.readFileSync(path.join(ROOT,'babylon-preview/playable.mjs'),'utf8');
 assert.match(html,/id="control-panel"/);
 assert.match(html,/id="panel-toggle"/);
 assert.ok(html.includes('aside.collapsed #panel-content{display:none}'));
 assert.ok(html.includes('max-width:95vw;z-index:5}#actions button'));
 assert.ok(html.includes('max-height:calc(100vh - 110px);overflow-y:auto'));
 assert.ok(html.includes('@media(max-width:600px)'));
 assert.ok(main.includes("matchMedia?.('(max-width: 600px)')"));
 assert.ok(main.includes("panelToggle?.addEventListener('click',togglePanel)"));
 assert.ok(playable.includes('qa.activeMovementKeys=[...keys]'));
});
