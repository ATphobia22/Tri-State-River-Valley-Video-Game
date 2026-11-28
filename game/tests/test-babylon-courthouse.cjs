'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'assets/models/MANIFEST.json'),'utf8'));
const anchors=JSON.parse(fs.readFileSync(path.join(root,'reference/mount-vernon/landmark-anchors-receipt.json'),'utf8'));
const contract=import(pathToFileURL(path.join(root,'babylon-preview/landmark-contract.mjs')).href);

test('project-original courthouse GLB bytes, manifest and release checksum agree',async()=>{
 const {resolveCourthouseAsset}=await contract;
 const asset=resolveCourthouseAsset(manifest,anchors);
 const bytes=fs.readFileSync(path.join(root,'assets/models/courthouse.glb'));
 const digest=createHash('sha256').update(bytes).digest('hex');
 assert.equal(bytes.length,asset.bytes);
 assert.equal(digest,asset.sha256);
 const checksums=fs.readFileSync(path.join(root,'CHECKSUMS.sha256'),'utf8');
 const line=checksums.split(/\r?\n/).find(row=>row.endsWith('assets/models/courthouse.glb'));
 assert.equal(line,digest+'  assets/models/courthouse.glb');
 assert.equal(asset.footprintObjectID,741267);
 assert.equal(asset.heightEvidence,'UNMEASURED_ARTISTIC_PROPORTIONS');
 assert.equal(asset.surveyAuthority,false);
 assert.equal(asset.geodeticRegistrationRequired,false);
 assert.deepEqual(asset.position,{x:0,y:0,z:0});
 assert.equal(asset.rotationY,anchors.courthouse.rotationRadians);
});

test('courthouse game-art contract rejects license, digest and footprint mismatches',async()=>{
 const {resolveCourthouseAsset}=await contract;
 const badLicense={...manifest,license:'unknown source'};
 assert.throws(()=>resolveCourthouseAsset(badLicense,anchors),/project-original/i);
 const badDigest={...manifest,models:manifest.models.map(model=>
  model.name==='courthouse'?{...model,sha256:'not-a-sha256'}:model)};
 assert.throws(()=>resolveCourthouseAsset(badDigest,anchors),/SHA-256/i);
 const badFootprint={...manifest,models:manifest.models.map(model=>
  model.name==='courthouse'?{...model,architecturalProvenance:{
   ...model.architecturalProvenance,horizontalFootprintSourceObjectID:741268
  }}:model)};
 assert.throws(()=>resolveCourthouseAsset(badFootprint,anchors),/footprint identity/i);
});

test('Babylon imports the verified courthouse and replaces only its matching footprint extrusion',()=>{
 const loader=fs.readFileSync(path.join(root,'babylon-preview/landmark-asset.mjs'),'utf8');
 const stage=fs.readFileSync(path.join(root,'babylon-preview/geo-stage.mjs'),'utf8');
 const main=fs.readFileSync(path.join(root,'babylon-preview/main.js'),'utf8');
 assert.match(loader,/fetchVerified/);
 assert.match(loader,/ImportMeshAsync/);
 assert.match(loader,/surveyAuthority:false/);
 assert.match(stage,/loadVerifiedCourthouse/);
 assert.match(stage,/excludeObjectIds/);
 assert.match(main,/geography\.courthouse/);
});
