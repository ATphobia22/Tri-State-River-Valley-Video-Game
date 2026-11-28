const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const load=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/terrain-data.mjs')).href);
function manifest(){return {gridResolution:2,heightMeters:10,boundsWgs84:{lonMin:-88,lonMax:-87,latMin:37,latMax:38},
 heightmapFormat:'unsigned 16-bit little-endian normalized 0..65535, x fastest, row major',
 heightmapOrientation:'Rows south to north; columns west to east; Unity TerrainData heights[z,x]',
 sourceGrid:{verticalDatum:'PENDING_EVIDENCE',fillPct:8.4}};}
function bytes(values){const out=new Uint8Array(values.length*2);values.forEach((v,i)=>{out[i*2]=v&255;out[i*2+1]=v>>8;});return out;}
test('decodes little-endian DEM values without a vertical-datum gate',async()=>{
 const {decodeHeightmap,validateTerrainManifest,sampleHeightMeters}=await load,m=manifest();
 assert.equal(validateTerrainManifest(m).resolution,2);
 const grid=decodeHeightmap(bytes([0,16384,32768,65535]),m);
 assert.equal(grid.samples[0],0);assert.equal(grid.samples[3],65535);
 assert.equal(sampleHeightMeters(grid,-88,37),0);assert.equal(sampleHeightMeters(grid,-87,38),10);
 assert.equal(m.sourceGrid.verticalDatum,'PENDING_EVIDENCE');assert.equal(m.sourceGrid.fillPct,8.4);
});
test('bilinear sampler is local-relative and rejects coordinates outside source bounds',async()=>{
 const {decodeHeightmap,createTerrainSampler}=await load,grid=decodeHeightmap(bytes([0,16384,32768,65535]),manifest());
 const sampler=createTerrainSampler(grid,[-87.5,37.5]);
 assert.ok(Math.abs(sampler.heightAtLocal(0,0))<1e-6);assert.equal(sampler.heightAtLocal(100000,0),null);
});
test('terrain geometry has upward-facing winding, imagery UVs and finite bounds',async()=>{
 const {decodeHeightmap,buildTerrainGeometry}=await load,grid=decodeHeightmap(bytes([0,16384,32768,65535]),manifest());
 const g=buildTerrainGeometry(grid,{origin:[-87.5,37.5],extentMeters:1000,resolution:3,textureBounds:[-88,37,-87,38]});
 assert.equal(g.positions.length,27);assert.equal(g.uvs.length,18);assert.equal(g.indices.length,24);
 assert.deepEqual(Array.from(g.indices.slice(0,6)),[0,3,1,1,3,4]);
 assert.ok(g.uvs.every(v=>v>=0&&v<=1));assert.ok(g.heightRangeMeters>0);assert.ok(g.positions.every(Number.isFinite));
});
test('maximum terrain LOD uses 32-bit indices beyond the 16-bit vertex ceiling',async()=>{
 const {decodeHeightmap,buildTerrainGeometry}=await load,grid=decodeHeightmap(bytes([0,16384,32768,65535]),manifest());
 const g=buildTerrainGeometry(grid,{origin:[-87.5,37.5],extentMeters:1000,resolution:257,textureBounds:[-88,37,-87,38]});
 assert.ok(g.indices instanceof Uint32Array);assert.equal(g.positions.length/3,257*257);
 assert.equal(g.indices[g.indices.length-1],257*257-1);
});
test('rejects truncated bytes, invalid bounds and uncontrolled mesh sizes',async()=>{
 const {decodeHeightmap,buildTerrainGeometry}=await load,m=manifest();
 assert.throws(()=>decodeHeightmap(bytes([0,1]),m),/byte length/);
 assert.throws(()=>decodeHeightmap(bytes([0,1,2,3]),{...m,boundsWgs84:{lonMin:1,lonMax:1,latMin:0,latMax:1}}),/bounds/);
 const grid=decodeHeightmap(bytes([0,1,2,3]),m);
 assert.throws(()=>buildTerrainGeometry(grid,{origin:[-87.5,37.5],resolution:258,textureBounds:[-88,37,-87,38]}),/budget/);
});
