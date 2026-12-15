'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const load=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/facade-materials.mjs')));

test('facade style profiles map to local ambientCG CC0 materials with bounded world tiling',async()=>{
 const {FACADE_PBR_PROFILES,FACADE_PBR_SOURCE}=await load;
 assert.deepEqual(FACADE_PBR_SOURCE.materialSets,['Bricks097','Concrete049','Wood099']);
 assert.equal(FACADE_PBR_SOURCE.publisher,'ambientCG');
 assert.equal(FACADE_PBR_SOURCE.license,'CC0-1.0');
 assert.deepEqual(FACADE_PBR_SOURCE.maps,['Color','NormalGL','Roughness','AmbientOcclusion (brick and concrete)']);
 assert.deepEqual(FACADE_PBR_PROFILES['red-brick'].set,'Bricks097');
 assert.deepEqual(FACADE_PBR_PROFILES['warm-brick'].set,'Bricks097');
 assert.equal(FACADE_PBR_PROFILES.limestone.set,'Concrete049');
 assert.equal(FACADE_PBR_PROFILES['cream-stucco'].set,'Concrete049');
 assert.equal(FACADE_PBR_PROFILES['painted-siding'].set,'Wood099');
 for(const profile of Object.values(FACADE_PBR_PROFILES)){
  assert.ok(profile.tileMeters>=1.5&&profile.tileMeters<=3);
  assert.ok(profile.roughness>=0&&profile.roughness<=1);
  assert.ok(profile.metallic>=0&&profile.metallic<=1);
  assert.ok(profile.normalStrength>=0&&profile.normalStrength<=1);
  assert.equal(profile.tint.length,3);
  assert.ok(profile.tint.every(value=>Number.isFinite(value)&&value>0&&value<=1));
 }
});

test('world-aligned UVs project Z-facing walls across X/Y',async()=>{
 const {worldAlignedUvs}=await load;
 const positions=[0,0,0, 4,0,0, 4,3,0, 0,3,0];
 const normals=[0,0,1, 0,0,1, 0,0,1, 0,0,1];
 assert.deepEqual(Array.from(worldAlignedUvs(positions,normals,{tileMeters:2})),
  [0,0,2,0,2,1.5,0,1.5]);
});

test('world-aligned UVs project X-facing walls across Z/Y',async()=>{
 const {worldAlignedUvs}=await load;
 const positions=[0,0,0, 0,0,6, 0,3,6, 0,3,0];
 const normals=[1,0,0, 1,0,0, 1,0,0, 1,0,0];
 assert.deepEqual(Array.from(worldAlignedUvs(positions,normals,{tileMeters:3})),
  [0,0,2,0,2,1,0,1]);
});

test('world-aligned UVs project horizontal roof surfaces across X/Z',async()=>{
 const {worldAlignedUvs}=await load;
 const positions=[0,2,0, 4,2,0, 4,2,6, 0,2,6];
 const normals=[0,1,0, 0,1,0, 0,1,0, 0,1,0];
 assert.deepEqual(Array.from(worldAlignedUvs(positions,normals,{tileMeters:2})),
  [0,0,2,0,2,3,0,3]);
});

test('UV projection rejects malformed arrays and invalid texture scale',async()=>{
 const {worldAlignedUvs}=await load;
 assert.throws(()=>worldAlignedUvs([0,0,0],[0,1],{}),/equal-length XYZ/);
 assert.throws(()=>worldAlignedUvs([0,0,0],[0,1,0],{tileMeters:0}),/positive finite/);
 assert.throws(()=>worldAlignedUvs([0,0,NaN],[0,1,0]),/finite numbers/);
});

test('Babylon geography stage binds local CC0 maps to PBR material slots and generated facade UVs',()=>{
 const stage=fs.readFileSync(path.resolve(__dirname,'../babylon-preview/geo-stage.mjs'),'utf8');
 assert.match(stage,/Bricks097_1K-JPG_Color\.jpg\?url/);
 assert.match(stage,/Bricks097_1K-JPG_NormalGL\.jpg\?url/);
 assert.match(stage,/Bricks097_1K-JPG_Roughness\.jpg\?url/);
 assert.match(stage,/Bricks097_1K-JPG_AmbientOcclusion\.jpg\?url/);
 assert.match(stage,/Concrete049_1K-JPG_Color\.jpg\?url/);
 assert.match(stage,/Concrete049_1K-JPG_NormalGL\.jpg\?url/);
 assert.match(stage,/Concrete049_1K-JPG_Roughness\.jpg\?url/);
 assert.match(stage,/Concrete049_1K-JPG_AmbientOcclusion\.jpg\?url/);
 assert.match(stage,/Wood099_1K-JPG_Color\.jpg\?url/);
 assert.match(stage,/Wood099_1K-JPG_NormalGL\.jpg\?url/);
 assert.match(stage,/Wood099_1K-JPG_Roughness\.jpg\?url/);
 assert.match(stage,/facade\.albedoTexture=/);
 assert.match(stage,/facade\.bumpTexture=/);
 assert.match(stage,/facade\.bumpTexture\.level=profile\.normalStrength/);
 assert.match(stage,/facade\.ambientTexture=maps\.ao/);
 assert.match(stage,/facade\.ambientTextureStrength=maps\.ao \? 0\.72 : 0/);
 assert.match(stage,/facade\.roughness=profile\.roughness/);
 assert.match(stage,/texture\.anisotropicFilteringLevel=8/);
 assert.match(stage,/facade\.metallicTexture=/);
 assert.match(stage,/useRoughnessFromMetallicTextureGreen=true/);
 assert.match(stage,/worldAlignedUvs/);
 assert.match(stage,/readyTextureCount/);
 assert.match(stage,/facadeTextures\.forEach\(texture=>texture\.dispose\(\)\)/);
 assert.doesNotMatch(stage,/https?:\/\//);
});
