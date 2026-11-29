'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('external Mount Vernon buildings use the local CC0 import manifest and verified local GLBs',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','external-town-assets.mjs'),'utf8');
 assert.match(source,/createAssetTransport/);
 assert.match(source,/fetchVerified/);
 assert.match(source,/same-origin/);
 assert.match(source,/SHA-256 verified before import/);
 assert.match(source,/LOD4-external-exterior/);
 assert.match(source,/assets\/external\/imported\/grab3d/);
 assert.doesNotMatch(source,/https:\/\/grab3d\.com\/dl|https:\/\/ambientcg\.com\/get/);
});
test('Babylon geographic stage excludes substituted footprints and preserves fallback massing',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','geo-stage.mjs'),'utf8');
 assert.match(source,/mountExternalTownAssets/);
 assert.match(source,/externalTownAssets/);
 assert.match(source,/footprintObjectIds/);
 assert.match(source,/externalStage\?\.dispose/);
 assert.match(source,/buildingMasses/);
});
test('external asset tier remains separate from courthouse and project-original models',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','external-town-assets.mjs'),'utf8');
 assert.match(source,/ALLOWED_MODELS/);
 assert.match(source,/interior:'closed exterior/);
 assert.match(source,/terrainHeightAtLocal/);
 assert.match(source,/receiveShadows=true/);
});
