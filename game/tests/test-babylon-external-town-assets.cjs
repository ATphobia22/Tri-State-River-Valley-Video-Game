'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('external Mount Vernon buildings use the local CC0 import manifest and verified local GLBs',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','external-town-assets.mjs'),'utf8');
 const pathPolicy=fs.readFileSync(path.join(root,'babylon-preview','external-asset-paths.mjs'),'utf8');
 assert.match(source,/createAssetTransport/);
 assert.match(source,/fetchVerified/);
 assert.match(source,/same-origin/);
 assert.match(source,/SHA-256 verified before import/);
 assert.match(source,/LOD4-external-exterior/);
 assert.match(source,/resolveAllowedModelPath/);
 assert.match(source,/resolveManifestPath/);
 assert.match(source,/import importedManifest/);
 assert.match(source,/corner-shop\.glb\?url/);
 assert.match(source,/const MODEL_URLS/);
 assert.match(source,/bundledPath/);
 assert.ok(pathPolicy.includes('assets/external/imported/grab3d/'));
 assert.doesNotMatch(source,/https:\/\/grab3d\.com\/dl|https:\/\/ambientcg\.com\/get/);
});
test('Babylon geographic stage uses MV thin-instance buildings as the fallback massing',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','geo-stage.mjs'),'utf8');
 assert.match(source,/mountExternalTownAssets/);
 assert.match(source,/externalTownAssets/);
 assert.match(source,/hideNear/);
 assert.match(source,/mvHiddenBuildings/);
 assert.match(source,/externalStage\?\.dispose/);
 assert.match(source,/mountMvWorld/);
 assert.match(source,/buildings\?\.hideNear/);
 assert.match(source,/mvBuildings/);
 assert.doesNotMatch(source,/buildingMasses/);
});
test('external asset tier remains separate from courthouse and project-original models',()=>{
 const source=fs.readFileSync(path.join(root,'babylon-preview','external-town-assets.mjs'),'utf8');
 assert.match(source,/ALLOWED_MODELS/);
 assert.match(source,/interior:'closed exterior/);
 assert.match(source,/terrainHeightAtLocal/);
 assert.match(source,/receiveShadows=true/);
});

test('external GLB paths are confined to exact same-origin allowlisted files',async()=>{
 const {resolveAllowedModelPath}=await import('../babylon-preview/external-asset-paths.mjs');
 const base='https://game.example/river/game/babylon-preview.html';
 const resolved=resolveAllowedModelPath('assets/external/imported/grab3d/corner-shop.glb',base);
 assert.equal(resolved.href,'https://game.example/river/game/assets/external/imported/grab3d/corner-shop.glb');
 for(const value of [
  '../manifest.json',
  'assets/external/imported/grab3d/../manifest.json',
  'assets/external/imported/grab3d/%2e%2e/manifest.json',
  '/assets/external/imported/grab3d/corner-shop.glb',
  'https://evil.example/corner-shop.glb',
  'assets\\external\\imported\\grab3d\\corner-shop.glb',
  'assets/external/imported/grab3d/corner-shop.glb?redirect=https://evil.example'
 ])assert.throws(()=>resolveAllowedModelPath(value,base),/path/);
});

test('Babylon world-layer controls reach every rendered world layer',()=>{
 const stage=fs.readFileSync(path.join(root,'babylon-preview','geo-stage.mjs'),'utf8');
 const regional=fs.readFileSync(path.join(root,'babylon-preview','regional-world.mjs'),'utf8');
 const external=fs.readFileSync(path.join(root,'babylon-preview','external-town-assets.mjs'),'utf8');
 const main=fs.readFileSync(path.join(root,'babylon-preview','main.js'),'utf8');
 assert.match(stage,/function setLayerVisible/);
 assert.match(stage,/get layerVisibility/);
 assert.match(regional,/get tileMeshes/);
 assert.match(regional,/get buildingProxyMeshes/);
 assert.ok(external.includes('get meshes(){return roots.flatMap'));
 assert.ok(main.includes('geography.setLayerVisible'));
});
