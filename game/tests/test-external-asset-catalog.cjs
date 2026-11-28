'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/external/catalog.json'),'utf8'));
test('external asset catalog has explicit tiers and source records',()=>{
 assert.equal(catalog.schemaVersion,1);
 assert.ok(catalog.detailTiers.LOD4&&catalog.detailTiers.LOD5);
 assert.ok(catalog.externalSources.length>=5);
});
test('every external candidate records category, license, source and honest ingestion status',()=>{
 for(const asset of catalog.externalSources){
  assert.ok(asset.id&&asset.publisher&&asset.url&&asset.license,asset.id);
  assert.ok(Array.isArray(asset.categories)&&asset.categories.length,asset.id);
  assert.equal(asset.status,'catalogued-not-ingested',asset.id);
 }
});
test('integrated project assets are not mislabeled as external downloads',()=>{
 for(const asset of catalog.integratedProjectAssets){
  assert.ok(asset.path.startsWith('game/'),asset.path);
  assert.equal(asset.status,'integrated-project-original',asset.path);
 }
});
