'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const os=require('node:os');
const root=path.resolve(__dirname,'..');
const modulePromise=import(pathToFileURL(path.join(root,'tools','ingest-external-assets.mjs')).href);
function makeGlb(document){
 const json=Buffer.from(JSON.stringify(document));
 const jsonPad=(4-json.length%4)%4;
 const paddedJson=Buffer.concat([json,Buffer.alloc(jsonPad,0x20)]);
 const binary=Buffer.from([1,2,3,4]);
 const total=12+8+paddedJson.length+8+binary.length;
 const out=Buffer.alloc(total);
 out.write('glTF',0,'ascii');out.writeUInt32LE(2,4);out.writeUInt32LE(total,8);
 out.writeUInt32LE(paddedJson.length,12);out.writeUInt32LE(0x4e4f534a,16);paddedJson.copy(out,20);
 const binOffset=20+paddedJson.length;
 out.writeUInt32LE(binary.length,binOffset);out.writeUInt32LE(0x004e4942,binOffset+4);binary.copy(out,binOffset+8);
 return out;
}
test('external ingestion accepts only exact allowlisted slugs',async()=>{
 const {validateModelSlug}=await modulePromise;
 assert.equal(validateModelSlug('corner-shop',['corner-shop']),'corner-shop');
 for(const value of ['../corner-shop','Corner-Shop','corner_shop','https://evil.test/model.glb','bookstore'])
  assert.throws(()=>validateModelSlug(value,['corner-shop']),/allowlist/);
});
test('publisher GLB inspection validates complete v2 chunks and embedded assets',async()=>{
 const {validateGlb}=await modulePromise;
 const good=makeGlb({asset:{version:'2.0'},buffers:[{byteLength:4}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],materials:[{}]});
 assert.deepEqual(validateGlb(good).meshes,1);
 assert.throws(()=>validateGlb(Buffer.from('not-glb')),/GLB/);
 const external=makeGlb({asset:{version:'2.0'},buffers:[{byteLength:4,uri:'https://bad.test/x.bin'}],meshes:[{}],materials:[{}]});
 assert.throws(()=>validateGlb(external),/external/);
 const compressed=makeGlb({asset:{version:'2.0'},extensionsRequired:['EXT_meshopt_compression'],meshes:[{}],materials:[{}]});
 assert.throws(()=>validateGlb(compressed),/extensions/);
});
test('ingestion source records pin official model and surface-material allowlists',()=>{
 const plan=JSON.parse(fs.readFileSync(path.join(root,'assets','external','ingestion-plan.json'),'utf8'));
 assert.equal(plan.license,'CC0-1.0');
 assert.deepEqual(plan.models,['corner-shop','bookstore','pizzeria','cafe','suburban-family-house','market-hall']);
 assert.deepEqual(plan.materialIds,['Bricks097','Asphalt033','Concrete049','Wood099']);
 assert.equal(plan.limits.modelCount,plan.models.length);
 assert.equal(plan.limits.materialCount,plan.materialIds.length);
});

test('ingestAll honors a caller-supplied root and counts publisher license bytes in the download budget',async()=>{
 const {ingestAll}=await modulePromise;
 const tempRoot=fs.mkdtempSync(path.join(os.tmpdir(),'river-valley-ingest-root-'));
 const gameRoot=path.join(tempRoot,'game');
 const externalRoot=path.join(gameRoot,'assets','external');
 fs.mkdirSync(externalRoot,{recursive:true});
 const plan={
  schemaVersion:1,license:'CC0-1.0',licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',
  publisher:'Grab3D',publisherPack:'https://grab3d.com/packs/city-builder-pack/',
  models:[],materialPublisher:'ambientCG',materialLicense:'CC0-1.0',
  materialLicenseUrl:'https://ambientcg.com/license.html',materialVariant:'1K-JPG',materialIds:[],
  limits:{modelBytesEach:1024,materialArchiveBytesEach:1024,totalDownloadBytes:1024,modelCount:0,materialCount:0}
 };
 fs.writeFileSync(path.join(externalRoot,'ingestion-plan.json'),JSON.stringify(plan));
 const fetchImpl=async()=>new Response('CC0-1.0',{status:200,headers:{'content-length':'7'}});
 try{
  const manifest=await ingestAll({root:gameRoot,fetchImpl});
  const output=path.join(externalRoot,'imported');
  assert.equal(manifest.totalDownloadBytes,7);
  assert.equal(manifest.materialLicenseFile.bytes,7);
  assert.ok(fs.existsSync(path.join(output,'manifest.json')));
  assert.ok(fs.existsSync(path.join(output,'ambientcg','SOURCE-LICENSE.html')));
  assert.equal(fs.readFileSync(path.join(output,'ambientcg','SOURCE-LICENSE.html'),'utf8'),'CC0-1.0');
 }finally{fs.rmSync(tempRoot,{recursive:true,force:true});}
});

test('download hosts are publisher-scoped and the ambientCG redirect is narrowly allowlisted',async()=>{
 const {isTrustedUrl}=await modulePromise;
 assert.equal(isTrustedUrl('https://grab3d.com/api/v1/models/cafe.json','grab3d'),true);
 assert.equal(isTrustedUrl('https://grab3d.com/dl/cafe/cafe.glb','ambientcg'),false);
 assert.equal(isTrustedUrl('https://ambientcg.com/api/v3/assets','ambientcg'),true);
 assert.equal(isTrustedUrl('https://acg-download.struffelproductions.com/material.zip','ambientcg'),true);
 assert.equal(isTrustedUrl('https://acg-download.struffelproductions.com/material.zip','grab3d'),false);
 assert.equal(isTrustedUrl('https://evil.example/material.zip','ambientcg'),false);
 assert.equal(isTrustedUrl('http://ambientcg.com/material.zip','ambientcg'),false);
 assert.equal(isTrustedUrl('https://user:pass@ambientcg.com/material.zip','ambientcg'),false);
});

test('ingestAll budgets publisher metadata, source manifest, license and GLB bytes',async()=>{
 const {ingestAll}=await modulePromise;
 const tempRoot=fs.mkdtempSync(path.join(os.tmpdir(),'river-valley-ingest-publisher-'));
 const gameRoot=path.join(tempRoot,'game');
 const externalRoot=path.join(gameRoot,'assets','external');
 fs.mkdirSync(externalRoot,{recursive:true});
 const glb=makeGlb({asset:{version:'2.0'},buffers:[{byteLength:4}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],materials:[{}]});
 const license='CC0-1.0';
 const sourceManifest={provider:'Grab3D',license:'CC0-1.0',source:'publisher manifest'};
 const metadata={
  slug:'corner-shop',license:'CC0-1.0',name:{en:'Corner Shop'},
  origin:{method:'publisher',aiContent:false,licenseUrl:'https://grab3d.com/dl/corner-shop/LICENSE.txt',
   manifestUrl:'https://grab3d.com/dl/corner-shop/manifest.json'},
  files:[{format:'glb',variant:'full',bytes:glb.length,url:'https://grab3d.com/dl/corner-shop.glb'}],
  specs:{dimensionsMeters:[8,6,5],triangles:12,texturePx:1024,maps:[]}
 };
 const metadataText=JSON.stringify(metadata),sourceManifestText=JSON.stringify(sourceManifest);
 const metadataBytes=Buffer.byteLength(metadataText),sourceManifestBytes=Buffer.byteLength(sourceManifestText);
 const licenseBytes=Buffer.byteLength(license),materialLicenseBytes=Buffer.byteLength(license);
 const expected=metadataBytes+sourceManifestBytes+licenseBytes+glb.length+materialLicenseBytes;
 const plan={
  schemaVersion:1,license:'CC0-1.0',licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',
  publisher:'Grab3D',publisherPack:'https://grab3d.com/packs/city-builder-pack/',
  models:['corner-shop'],materialPublisher:'ambientCG',materialLicense:'CC0-1.0',
  materialLicenseUrl:'https://ambientcg.com/license.html',materialVariant:'1K-JPG',materialIds:[],
  limits:{modelBytesEach:glb.length,materialArchiveBytesEach:1024,totalDownloadBytes:expected,modelCount:1,materialCount:0}
 };
 fs.writeFileSync(path.join(externalRoot,'ingestion-plan.json'),JSON.stringify(plan));
 const payloads=new Map([
  ['https://grab3d.com/api/v1/models/corner-shop.json',metadataText],
  ['https://grab3d.com/dl/corner-shop/LICENSE.txt',license],
  ['https://grab3d.com/dl/corner-shop/manifest.json',sourceManifestText],
  ['https://grab3d.com/dl/corner-shop.glb',glb],
  ['https://ambientcg.com/license.html',license]
 ]);
 const fetchImpl=async url=>{
  const key=String(url);
  if(!payloads.has(key))throw new Error('unexpected publisher request: '+key);
  const body=payloads.get(key),bytes=Buffer.isBuffer(body)?body:Buffer.from(body);
  return new Response(bytes,{status:200,headers:{'content-length':String(bytes.length)}});
 };
 try{
  const manifest=await ingestAll({root:gameRoot,fetchImpl});
  assert.equal(manifest.totalDownloadBytes,expected);
  assert.equal(manifest.models[0].downloadBytes,metadataBytes+sourceManifestBytes+licenseBytes+glb.length);
  assert.equal(manifest.materialLicenseFile.bytes,materialLicenseBytes);
  assert.equal(fs.statSync(path.join(externalRoot,'imported','grab3d','corner-shop.glb')).size,glb.length);
 }finally{fs.rmSync(tempRoot,{recursive:true,force:true});}
});
