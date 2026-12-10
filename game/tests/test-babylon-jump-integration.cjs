const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
test('live Babylon player jump is wired to keyboard, mobile HUD, Havok and animation clips',()=>{
 const playable=read('babylon-preview/playable.mjs');
 const html=read('babylon-preview.html');
 const browser=read('tests/browser_babylon_webgl2.py');
 assert.match(playable,/createJumpController/);
 assert.match(playable,/key===' '/);
 assert.match(playable,/jumpController\.step\(dt\)/);
 // Vertical correction teleports the capsule Y (not moveBy): Babylon's
 // character controller removes the downward velocity toward a ground
 // contact, so a downward moveBy is a no-op and the capsule can only rise.
 assert.match(playable,/teleportTo\(\{x:horizontal\.x,y:targetY,z:horizontal\.z\}\)/);
 assert.match(playable,/chooseHeroAction\(traveled,dt,sprint,jumpState\.state\)/);
 assert.match(playable,/jumpButton\?\.addEventListener\('click',requestJump\)/);
 assert.match(html,/id="jump-button"/);
 assert.match(browser,/jump_result\[\"peak\"\] > 0\.5/);
 assert.match(browser,/jump-button/);
});
