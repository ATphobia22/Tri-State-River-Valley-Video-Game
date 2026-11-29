'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/external/catalog.json'),'utf8'));
test('external asset catalog has explicit tiers and source records',()=>{
 assert.equal(catalog.schemaVersion,2);
 assert.ok(catalog.detailTiers.LOD4&&catalog.detailTiers.LOD5);
 assert.ok(catalog.externalSources.length>=5);
});
test('every external candidate records category, license, source and honest ingestion status',()=>{
 for(const asset of catalog.externalSources){
  assert.ok(asset.id&&asset.publisher&&asset.url&&asset.license,asset.id);
  assert.ok(Array.isArray(asset.categories)&&asset.categories.length,asset.id);
  assert.ok(['catalogued-not-ingested','partially-ingested','ingested'].includes(asset.status),asset.id);
 }
});
test('integrated project assets are not mislabeled as external downloads',()=>{
 for(const asset of catalog.integratedProjectAssets){
  assert.ok(asset.path.startsWith('game/'),asset.path);
  assert.equal(asset.status,'integrated-project-original',asset.path);
 }
});

test('expanded source records include pack-level license evidence and useful game categories',()=>{
 const selected=['kenney-city-kit-suburban-v2','quaternius-ultimate-animated-animals','quaternius-medieval-village-megakit-standard','polyhaven-tree-stump-02','ambientcg-pbr-library'];
 for(const id of selected){
  const asset=catalog.externalSources.find(item=>item.id===id);
  assert.ok(asset, id);
  assert.ok(asset.title&&asset.licenseEvidenceUrl, id);
  assert.equal(asset.status,'catalogued-not-ingested',id);
 }
});
test('legacy game assets are protected until replacement parity is proven',()=>{
 assert.ok(catalog.ingestionRules.some(rule=>/Do not remove or move a currently referenced original model/.test(rule)));
 assert.ok(catalog.ingestionRules.some(rule=>/Archive superseded originals/.test(rule)));
});

test('publisher-backed import plan is allowlisted and carries CC0 evidence',()=>{
 const plan=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/external/ingestion-plan.json'),'utf8'));
 assert.equal(plan.license,'CC0-1.0');
 assert.equal(plan.materialLicense,'CC0-1.0');
 assert.equal(plan.models.length,6);
 assert.equal(plan.materialIds.length,4);
 const grab3d=catalog.externalSources.find(item=>item.id==='grab3d-city-builder-pack');
 const ambient=catalog.externalSources.find(item=>item.id==='ambientcg-selected-pbr-sets');
 assert.equal(grab3d.status,'catalogued-not-ingested');
 assert.equal(ambient.status,'catalogued-not-ingested');
});
