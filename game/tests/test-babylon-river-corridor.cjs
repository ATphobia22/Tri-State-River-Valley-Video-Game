'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const modulePromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/river-corridor.mjs')).href);

const squarePositions=new Float32Array([
  0,0,0, 10,0,0, 10,0,10, 0,0,10
]);
const squareIndices=new Uint32Array([0,1,2,0,2,3]);

test('builds continuous bank and foam ribbons from only the outer water-polygon edges',async()=>{
 const {buildRiverCorridorGeometry}=await modulePromise;
 const geometry=buildRiverCorridorGeometry(squarePositions,squareIndices);
 assert.equal(geometry.boundaryEdgeCount,4);
 assert.equal(geometry.boundarySegmentCount,4);
 assert.equal(geometry.skippedEdgeCount,0);
 assert.equal(geometry.bankPositions.length,4*4*3);
 assert.equal(geometry.bankIndices.length,4*6);
 assert.equal(geometry.bankColors.length,4*4*4);
 assert.equal(geometry.foamPositions.length,4*4*3);
 assert.equal(geometry.foamIndices.length,4*6);
 assert.ok(geometry.bankPositions.every(Number.isFinite));
 assert.ok(geometry.foamPositions.every(Number.isFinite));
 assert.ok(geometry.bankColors.every(Number.isFinite));
 // First oriented edge runs east along z=0. The generated bank must extend outward to z<0.
 assert.equal(geometry.bankPositions[2],0);
 assert.equal(geometry.bankPositions[5],0);
 assert.ok(geometry.bankPositions[8]<0);
 assert.ok(geometry.bankPositions[11]<0);
});

test('splits long shoreline edges into bounded continuous segments',async()=>{
 const {buildRiverCorridorGeometry}=await modulePromise;
 const positions=new Float32Array([0,0,0,100,0,0,0,0,10]);
 const indices=new Uint32Array([0,1,2]);
 const geometry=buildRiverCorridorGeometry(positions,indices,{maxSegmentLength:20});
 assert.equal(geometry.boundaryEdgeCount,3);
 assert.ok(geometry.boundarySegmentCount>=7);
 assert.ok(geometry.boundarySegmentCount<=9);
 assert.equal(geometry.bankPositions.length,geometry.boundarySegmentCount*12);
 assert.equal(geometry.bankIndices.length,geometry.boundarySegmentCount*6);
});

test('winding reversal preserves outward bank placement',async()=>{
 const {buildRiverCorridorGeometry}=await modulePromise;
 const forward=buildRiverCorridorGeometry(squarePositions,squareIndices);
 const reversed=buildRiverCorridorGeometry(squarePositions,new Uint32Array([0,2,1,0,3,2]));
 const extents=g=>({minX:Math.min(...g.bankPositions.filter((_,i)=>i%3===0)),
  maxX:Math.max(...g.bankPositions.filter((_,i)=>i%3===0)),
  minZ:Math.min(...g.bankPositions.filter((_,i)=>i%3===2)),
  maxZ:Math.max(...g.bankPositions.filter((_,i)=>i%3===2))});
 assert.deepEqual(extents(forward),extents(reversed));
});

test('rejects malformed geometry and unsafe corridor budgets',async()=>{
 const {buildRiverCorridorGeometry}=await modulePromise;
 assert.throws(()=>buildRiverCorridorGeometry([0,0],[0,1,2]),/positions/i);
 assert.throws(()=>buildRiverCorridorGeometry([0,0,0,1,0,0,0,0,1],[0,1]),/triangle/i);
 assert.throws(()=>buildRiverCorridorGeometry([0,0,0,1,0,0,0,0,1],[0,1,8]),/index/i);
 assert.throws(()=>buildRiverCorridorGeometry(squarePositions,squareIndices,{bankWidthMeters:0}),/bankWidthMeters/i);
 assert.throws(()=>buildRiverCorridorGeometry(squarePositions,squareIndices,{maxSegmentLength:0}),/maxSegmentLength/i);
});

test('degenerate and non-boundary interior edges do not create invalid quads',async()=>{
 const {buildRiverCorridorGeometry}=await modulePromise;
 const positions=new Float32Array([0,0,0,10,0,0,10,0,10,0,0,10,5,0,5]);
 const indices=new Uint32Array([0,1,4,1,2,4,2,3,4,3,0,4,0,0,1]);
 const geometry=buildRiverCorridorGeometry(positions,indices);
 assert.ok(geometry.boundaryEdgeCount>=4);
 assert.ok(geometry.boundarySegmentCount>0);
 assert.ok(geometry.bankPositions.every(Number.isFinite));
 assert.ok(geometry.foamPositions.every(Number.isFinite));
});
