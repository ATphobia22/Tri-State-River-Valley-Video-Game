const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');const {pathToFileURL}=require('node:url');
const loader=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/ion-3dtiles-adapter.mjs')).href);
const candidate={assetId:6204792,type:'3DTILES',status:'ION_COMPLETE_METADATA_ONLY'};
const asset=Object.freeze({
 id:'ion-6204792-preview',ionAssetId:6204792,kind:'tileset',license:'CC0-1.0',
 source:'Cesium ion asset 6204792 source metadata',technicallyUsable:true,
 integrityVerified:true,assetSha256:'a'.repeat(64),verifiedFileCount:2,totalBytes:136,tileCount:1,
 surveyApproved:false,verticalDatum:'UNVERIFIED',controlPoints:0,productionApproved:false
});
test('ion metadata is not geographic authority or a game-art approval gate',async()=>{
 const {validateCandidate}=await loader;
 const item=validateCandidate(candidate);
 assert.equal(item.assetId,6204792);
 assert.equal(item.metadataOnly,true);
 assert.equal(item.surveyAuthority,false);
 assert.equal(validateCandidate({...candidate,productionApproved:true}).assetId,6204792);
 assert.throws(()=>validateCandidate({...candidate,assetId:6204790}),/inventory/);
 assert.throws(()=>validateCandidate({...candidate,type:'TERRAIN'}),/mismatch/);
});
test('licensed and integrity-verified game-art pack loads without survey registration or human approval',async()=>{
 const {createTileController}=await loader;
 let disposed=0,loaded=0,passed=null;
 const ctl=createTileController({maxTiles:30,loader:async(item,opts)=>{
  loaded++;assert.equal(item.assetId,6204792);assert.equal(opts.maxTiles,30);
  passed=opts.admission;return {dispose:async()=>{disposed++;}};
 }});
 await ctl.load(candidate,{asset});
 assert.equal(loaded,1);assert.equal(ctl.isLoaded,true);
 assert.equal(passed.admitted,true);assert.equal(passed.surveyAuthority,false);
 await ctl.unload();
 assert.equal(disposed,1);assert.equal(ctl.isLoaded,false);
});
test('optional ion packs fail-open: skip on missing admission, never block play',async()=>{
 const {createTileController,FAIL_OPEN_POLICY}=await loader;
 let loaded=0;
 const ctl=createTileController({loader:async()=>{loaded++;return {dispose(){}};}});
 const missing=await ctl.load(candidate);
 assert.equal(missing.skipped,true);
 assert.equal(missing.policy,'fail-open');
 const badLicense=await ctl.load(candidate,{asset:{...asset,license:'unknown'}});
 assert.equal(badLicense.skipped,true);
 assert.match(badLicense.reason,/admission skipped|license/i);
 const badIntegrity=await ctl.load(candidate,{asset:{...asset,integrityVerified:false}});
 assert.equal(badIntegrity.skipped,true);
 const badCount=await ctl.load(candidate,{asset:{...asset,verifiedFileCount:0}});
 assert.equal(badCount.skipped,true);
 await assert.rejects(ctl.load({assetId:6155964,type:'TERRAIN',status:'ION_COMPLETE_METADATA_ONLY'},{asset}),
  /only accepts 3DTILES/);
 assert.equal(loaded,0);
 assert.equal(ctl.isLoaded,false);
 assert.equal(FAIL_OPEN_POLICY.neverBlocksPlay,true);
});
test('tile lifecycle aborts and disposes resources without a registration argument',async()=>{
 const {createTileController}=await loader;
 let disposed=0,loaded=0;
 const ctl=createTileController({maxTiles:30,loader:async(_,opts)=>{
  loaded++;assert.equal(opts.maxTiles,30);return {dispose:async()=>{disposed++;}};
 }});
 await ctl.load(candidate,{asset});
 assert.equal(ctl.isLoaded,true);
 await ctl.unload();
 assert.equal(disposed,1);assert.equal(ctl.isLoaded,false);
 const a=new AbortController();a.abort();
 await assert.rejects(ctl.load(candidate,{asset,signal:a.signal}),/aborted/);
 assert.equal(loaded,1);
});
