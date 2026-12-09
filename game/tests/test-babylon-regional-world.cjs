'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');

const root=path.resolve(__dirname,'..');
const assets=path.join(root,'valley-scene','assets');
const expected={
 'posey_terrain.glb':{sha1:'40cecc5268e6a7260d897c3be4f046db8d2c1893',size:652144},
 'mount_vernon_lod0.glb':{sha1:'34ecba3583bf63bd19f7877b573c38cdbb1e8852',size:857716},
 'mount_vernon_lod1.glb':{sha1:'3b25973535a093cf5399e1ecec08ea133074010d',size:55472},
 'rivers.glb':{sha1:'a81e0258167aca808e7adadf8c6ec05a287b5cfd',size:18044},
 'scene.json':{sha1:'016bebf0549bbb489430310b04b2aeb8c688042d',size:176161}
};
function gitBlobSha1(bytes){
 return createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
}
function readGlb(name){
 const bytes=fs.readFileSync(path.join(assets,name));
 assert.equal(bytes.toString('ascii',0,4),'glTF',name+' has a GLB 2.0 header');
 assert.equal(bytes.readUInt32LE(4),2,name+' is GLB version 2');
 assert.equal(bytes.readUInt32LE(8),bytes.length,name+' total length is exact');
 const jsonLength=bytes.readUInt32LE(12);
 assert.equal(bytes.readUInt32LE(16),0x4e4f534a,name+' begins with a JSON chunk');
 return {bytes,document:JSON.parse(bytes.toString('utf8',20,20+jsonLength))};
}

test('Posey regional GLB assets are pinned and supported by the local Babylon Draco decoder',()=>{
 const decoder=fs.readFileSync(path.join(root,'babylon-preview','draco-config.mjs'),'utf8');
 assert.match(decoder,/DracoDecoder\.DefaultConfiguration/);
 assert.match(decoder,/draco_wasm_wrapper_gltf\.js\?url/);
 assert.match(decoder,/draco_decoder_gltf\.wasm\?url/);
 assert.match(decoder,/draco_decoder_gltf\.js\?url/);
 assert.doesNotMatch(decoder,/cdn\.babylonjs\.com|https?:\/\//);
 for(const [name,identity] of Object.entries(expected)){
  const bytes=fs.readFileSync(path.join(assets,name));
  assert.equal(bytes.length,identity.size,name+' size changed; review source and refresh the manifest deliberately');
  assert.equal(gitBlobSha1(bytes),identity.sha1,name+' Git blob identity changed');
 }
 for(const name of ['posey_terrain.glb','mount_vernon_lod0.glb','mount_vernon_lod1.glb','rivers.glb']){
  const {document:gltf}=readGlb(name);
  assert.ok((gltf.extensionsRequired||[]).every(ext=>ext==='KHR_draco_mesh_compression'),
   name+' requires only the locally bundled, pinned Draco decoder');
  assert.ok((gltf.buffers||[]).every(buffer=>!buffer.uri||buffer.uri.startsWith('data:')),
   name+' has no external buffer dependency');
  assert.ok((gltf.images||[]).every(image=>!image.uri||image.uri.startsWith('data:')||Number.isInteger(image.bufferView)),
   name+' has no external image dependency');
 }
});

test('regional proxy manifest matches Mount Vernon anchor and has bounded 3D building data',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(assets,'scene.json'),'utf8'));
 const anchors=JSON.parse(fs.readFileSync(path.join(root,'reference','mount-vernon','landmark-anchors-receipt.json'),'utf8'));
 const origin=anchors.courthouse.centerWGS84;
 assert.ok(Math.abs(manifest.origin[0]-origin[0])<1e-8);
 assert.ok(Math.abs(manifest.origin[1]-origin[1])<1e-8);
 assert.equal(manifest.tiles.length,27);
 const proxies=manifest.tiles.flatMap(tile=>(tile.proxies||[]).map(p=>({tile,p})));
 assert.equal(proxies.length,4045);
 for(const {tile,p} of proxies){
  assert.equal(p.length,7);
  assert.ok(p.every(Number.isFinite));
  assert.ok(p[3]>.5&&p[3]<500);
  assert.ok(p[4]>1.8&&p[4]<60);
  assert.ok(p[5]>.5&&p[5]<500);
  assert.ok(Math.hypot(tile.center[0]+p[0],tile.center[1]+p[2])<3000);
 }
});

test('Babylon regional stage verifies local GLBs, streams LOD terrain, rivers and instanced buildings',()=>{
 const stage=fs.readFileSync(path.join(root,'babylon-preview','regional-world.mjs'),'utf8');
 assert.match(stage,/draco-config\.mjs/);
 assert.match(stage,/verifyGitBlob/);
 assert.match(stage,/SceneLoader\.ImportMeshAsync/);
 assert.match(stage,/width<500/);
 assert.match(stage,/for\(const material of county\?\.materials\|\|\[\]\)/);
 assert.doesNotMatch(stage,/for\(const result of \[county,downtownHigh,downtownLow\]\)/);
 assert.match(stage,/thinInstanceSetBuffer\('matrix'/);
 assert.match(stage,/thinInstanceSetBuffer\('color'/);
 assert.match(stage,/Posey-regional-building-proxy-facades/);
 assert.match(stage,/posey-county-river-water/);
 assert.match(stage,/scrolling procedural normal map/);
 assert.match(stage,/activeDowntownLod/);
 assert.match(stage,/surveyAuthority:false/);
});

test('continuous regional river source contains Ohio, Wabash, old-channel and Hovey Lake surfaces',()=>{
 const {document:gltf}=readGlb('rivers.glb');
 const names=new Set((gltf.nodes||[]).map(node=>node.name));
 for(const name of ['Ohio Riv','Wabash Riv','Old Channel Wabash Riv','Hovey Lk'])assert.ok(names.has(name),'missing regional water feature '+name);
 const ranges=(gltf.accessors||[]).filter(accessor=>accessor.type==='VEC3'&&accessor.min&&accessor.max);
 assert.equal(ranges.length,4);
 assert.ok(ranges.some(range=>range.max[0]-range.min[0]>30000),'Ohio/Wabash source spans broad regional east-west coverage');
 assert.ok(ranges.some(range=>range.max[2]-range.min[2]>40000),'Wabash source spans broad regional north-south coverage');
});

test('Babylon regional world creates disposable continuous riverbank and foam geometry',()=>{
 const stage=fs.readFileSync(path.join(root,'babylon-preview','regional-world.mjs'),'utf8');
 const geo=fs.readFileSync(path.join(root,'babylon-preview','geo-stage.mjs'),'utf8');
 const corridor=fs.readFileSync(path.join(root,'babylon-preview','river-corridor.mjs'),'utf8');
 assert.match(stage,/buildRiverCorridorGeometry/);
 assert.match(stage,/regional-riverbank-ribbon/);
 assert.match(stage,/regional-water-edge-foam/);
 assert.match(stage,/riverBoundarySegments/);
 assert.match(stage,/riverEnvironmentMeshes/);
 assert.match(stage,/for\(const mesh of riverEnvironmentMeshes\)mesh\.dispose/);
 assert.match(geo,/regional\.riverEnvironmentMeshes/);
 assert.match(corridor,/maxBoundarySegments/);
});

test('Babylon local terrain is the full-town MV DEM with graded NAIP (2025 overlay + 2023 imagery retired)',()=>{
 const geo=fs.readFileSync(path.join(root,'babylon-preview','geo-stage.mjs'),'utf8');
 const terrain=fs.readFileSync(path.join(root,'babylon-preview','mv-terrain.mjs'),'utf8');
 // The 2025 overlay reference files stay intact as archived reference data.
 const receipt=JSON.parse(fs.readFileSync(path.join(root,'reference','mount-vernon','leafon-2025-receipt.json'),'utf8'));
 const overlay=fs.readFileSync(path.join(root,'reference','mount-vernon','leafon-2025-overlay.png'));
 assert.equal(createHash('sha256').update(overlay).digest('hex'),receipt.sourceOverlaySHA256);
 assert.equal(receipt.sourceYear,2025);
 assert.equal(receipt.verticalDatumValidated,false);
 assert.ok(receipt.coveredFraction>.98&&receipt.coveredFraction<1);
 // The live terrain is the MV world: full 200x200 DEM, tiled NAIP albedo,
 // no 2025-overlay compositing and no 2023 aerial ground plane.
 assert.match(geo,/mountMvWorld/);
 assert.match(geo,/leafon2025Overlay:null/);
 assert.doesNotMatch(geo,/leafon-2025-overlay/);
 assert.doesNotMatch(geo,/mountTerrainStage/);
 assert.match(terrain,/naip-tile-0-0\.jpg\?url/);
 assert.match(terrain,/terrainTint/);
 assert.match(terrain,/70 m skirt ring/);
 assert.match(geo,/mountRegionalWorld/);
});
