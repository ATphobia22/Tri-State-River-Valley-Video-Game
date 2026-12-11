const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'babylon-preview.html'),'utf8');
const css=fs.readFileSync(path.join(root,'babylon-ui.css'),'utf8');
const ui=fs.readFileSync(path.join(root,'babylon-ui.js'),'utf8');
const main=fs.readFileSync(path.join(root,'babylon-preview','main.js'),'utf8');
test('visual menu provides accessible start, settings, controls and world art library',()=>{
 for(const id of ['main-menu','menu-start','menu-resume','menu-settings','menu-controls','menu-library','settings-dialog','controls-dialog','library-dialog','open-menu','open-settings'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/aria-modal="true"/);
 assert.match(html,/<script type="module" src="\.\/babylon-ui\.js"><\/script>/);
 assert.match(html,/aria-labelledby="menu-title"/);
 assert.match(ui,/dialog\.showModal\(\)/);
 assert.match(ui,/document\.body\.classList\.add\("is-playing"\)/);
 assert.match(ui,/event\.key==="Tab"/);
});
test('settings retain the production graphics-quality contract and existing panel controls',()=>{
 assert.match(html,/id="quality"/);
 for(const id of ['control-panel','panel-toggle','panel-content','world-layers','media-panel','gameplay-panel','save-slot','world-season','world-weather','world-time','county-region','fish-kind','hunt-kind','farm-action','cook-action'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.equal((html.match(/id="panel-content"/g)||[]).length,1);
 assert.match(main,/quality\.addEventListener\('change'/);
 assert.match(css,/prefers-reduced-motion/);
 assert.match(css,/body:not\(\.is-playing\) #actions/);
});
test('how-to-play matches the actual playable input bindings and mobile actions',()=>{
 for(const key of ['W','A','S','D','SHIFT','SPACE','E','T'])assert.ok(html.includes('>'+key+'</kbd>'),key);
 for(const id of ['jump-button','discover-waypoint','cycle-time'])assert.match(html,new RegExp('id="'+id+'"'));
 for(const move of ['left','forward','back','right','sprint'])assert.match(html,new RegExp('data-move="'+move+'"'));
 const playable=fs.readFileSync(path.join(root,'babylon-preview','playable.mjs'),'utf8');
 for(const key of ["'w'","'a'","'s'","'d'","'shift'","' '","'e'","'t'"])assert.ok(playable.includes(key),key);
});
test('visual catalog separates shipped materials from unintegrated discovery candidates',()=>{
 for(const material of ['Bricks 097','Concrete 049','Wood 099','Asphalt 033'])assert.ok(html.includes(material));
 for(const source of ['Kenney City Kit','Quaternius Animated Animals','Poly Haven','ambientCG'])assert.ok(html.includes(source));
 assert.match(html,/discovery candidates, not all installed assets/);
 assert.match(html,/CC0 1\.0/);
});

test('starting or resuming gameplay collapses the adventure drawer and synchronizes its ARIA state',()=>{
 assert.match(ui,/function setPanelCollapsed\(collapsed\)/);
 const start=ui.match(/function start\(\)\s*\{([\s\S]*?)\n\}/);
 assert.ok(start,'the start/resume transition must be defined');
 assert.match(start[1],/setPanelCollapsed\(true\)/,
  'new and resumed gameplay must return to the collapsed drawer state');
 assert.match(ui,/function setPanelCollapsed\(collapsed\)[\s\S]*?panel\.classList\.toggle\([\"']collapsed[\"'],collapsed\)[\s\S]*?setAttribute\([\"']aria-expanded[\"'],String\(!collapsed\)\)/);
 const openMenu=ui.match(/function openMenu\(\)\s*\{([\s\S]*?)\n\}/);
 assert.ok(openMenu,'the pause-to-title transition must be defined');
 assert.match(openMenu[1],/setPanelCollapsed\(true\)/,
  'pausing to the title menu must collapse and synchronize the adventure drawer');
});

test('mobile action trays cannot cover the primary jump and movement controls',()=>{
 const inlineStyle=html.match(/<style>([\\s\\S]*?)<\\/style>/)?.[1]||'';
 assert.match(inlineStyle,/@media\\(max-width:600px\\)[\\s\\S]*?#game-actions\\{[^}]*top:auto[^}]*bottom:210px[^}]*max-height:min\\(28vh,240px\\)[^}]*overflow-y:auto/);
 assert.match(css,/@media\\(max-width:760px\\)[\\s\\S]*?#actions\\{[^}]*bottom:8px/);
});
