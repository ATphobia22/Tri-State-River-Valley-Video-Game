'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../babylon-preview');

test('Babylon GUI HUD uses the pinned GUI package and live progression telemetry',()=>{
 const hud=fs.readFileSync(path.join(root,'hud.mjs'),'utf8');
 const main=fs.readFileSync(path.join(root,'main.js'),'utf8');
 const pkg=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../package.json'),'utf8'));
 assert.equal(pkg.dependencies['@babylonjs/gui'],'9.35.0');
 assert.match(hud,/AdvancedDynamicTexture\.CreateFullscreenUI/);
 assert.match(hud,/new Rectangle/);
 assert.match(hud,/new StackPanel/);
 assert.match(hud,/new TextBlock/);
 for(const field of ['quests','questTotal','coins','xp','season','weather','region','rendererBackend','saveStorage'])
  assert.ok(hud.includes(field),'HUD must display '+field);
 assert.match(hud,/texture\.dispose\(\)/);
 assert.match(main,/createBabylonHud/);
 assert.match(main,/qa\.gui=\{state:'ready',package:'@babylonjs\/gui'/);
 assert.match(main,/hud\.update\(qa\)/);
 assert.match(main,/hud\.dispose\(\)/);
});

test('Babylon HUD is pointer-transparent and does not replace existing mobile controls',()=>{
 const hud=fs.readFileSync(path.join(root,'hud.mjs'),'utf8');
 const html=fs.readFileSync(path.resolve(__dirname,'../babylon-preview.html'),'utf8');
 assert.match(hud,/panel\.isPointerBlocker=false/);
 assert.match(hud,/crosshair\.isPointerBlocker=false/);
 for(const id of ['actions','panel-toggle','save-slot','fishing-cast','farm-action','cook-action'])
  assert.match(html,new RegExp('id="'+id+'"'));
});
