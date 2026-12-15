'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const runtimePromise = import(pathToFileURL(path.resolve(__dirname, '../babylon-preview/hydrology-runtime.mjs')).href);

const source = () => ({
  provider:'USGS test station',
  upstreamUrl:'https://waterdata.usgs.gov/',
  license:'Public Domain',
  retrievedAt:'2026-12-15T00:00:00Z',
  kind:'observed',
  sha256:'a'.repeat(64),
  byteLength:128
});

function scenario(status='verified') {
  return {
    schema:'tri-state-river-valley-hydrology-scenario/v1',
    id:'posey-stage-test',
    name:'Verified Posey stage fixture',
    kind:'observed',
    status,
    source:source(),
    verticalReference:{
      datum:'NAVD88',
      geoidModel:'GEOID18',
      unit:'m',
      verification:status==='verified'?'verified':'unverified',
      transformationReceipt:status==='verified'?'receipt:survey-control-2026-01':null
    },
    timeSeries:[
      {time:'2026-12-15T00:00:00Z',waterSurfaceElevation:100},
      {time:'2026-12-15T01:00:00Z',waterSurfaceElevation:110}
    ]
  };
}

function origin() {
  return {
    datum:'NAVD88',
    geoidModel:'GEOID18',
    unit:'m',
    elevationMeters:90,
    sourceCrs:'EPSG:2966',
    verification:'verified',
    transformationReceipt:'receipt:local-origin-control-2026-02',
    source:source()
  };
}

function makeBinding(createHydrologyRuntimeBinding) {
  const visualCalls=[];
  const physicsCalls=[];
  const states=[];
  const geography={
    setWaterSurfaceElevationMeters(stage,base,receipt){
      const result={state:'applied',localWaterY:stage-base,receipt};
      visualCalls.push(result);
      return result;
    },
    resetWaterSurface(){return {state:'reset',localWaterY:-4};}
  };
  const activities={
    setWaterSurfaceY(y,options){
      const result={state:'applied',localWaterY:y,resetBobber:Boolean(options?.resetBobber)};
      physicsCalls.push(result);
      return result;
    }
  };
  const binding=createHydrologyRuntimeBinding({
    getGeography:()=>geography,
    getActivities:()=>activities,
    onState:state=>states.push(state)
  });
  return {binding,visualCalls,physicsCalls,states};
}

test('verified scenario drives Babylon water and Havok buoyancy from one local height',async()=>{
  const {createHydrologyRuntimeBinding}=await runtimePromise;
  const {binding,visualCalls,physicsCalls,states}=makeBinding(createHydrologyRuntimeBinding);
  const loaded=binding.loadScenario(scenario(),origin());
  assert.equal(loaded.state,'loaded');
  assert.equal(visualCalls[0].localWaterY,10);
  assert.equal(physicsCalls[0].localWaterY,10);
  assert.equal(physicsCalls[0].resetBobber,true);
  const scrubbed=binding.scrub('2026-12-15T00:30:00Z');
  assert.equal(scrubbed.waterSurfaceElevationMeters,105);
  assert.equal(visualCalls[1].localWaterY,15);
  assert.equal(physicsCalls[1].localWaterY,15);
  assert.equal(physicsCalls[1].resetBobber,false);
  assert.equal(states.at(-1).currentTime,'2026-12-15T00:30:00.000Z');
});

test('runtime refuses candidate scenarios and unverified vertical origins',async()=>{
  const {createHydrologyRuntimeBinding}=await runtimePromise;
  const {binding}=makeBinding(createHydrologyRuntimeBinding);
  assert.throws(()=>binding.loadScenario(scenario('candidate'),origin()),/only a named, verified hydrology scenario/);
  const badOrigin=origin();
  badOrigin.verification='unverified';
  assert.throws(()=>binding.loadScenario(scenario(),badOrigin),/verified vertical transformation receipt/);
});

test('runtime refuses missing source hashes and out-of-range extrapolation',async()=>{
  const {createHydrologyRuntimeBinding}=await runtimePromise;
  const {binding}=makeBinding(createHydrologyRuntimeBinding);
  const missingHash=scenario();
  missingHash.source.sha256='not-a-digest';
  assert.throws(()=>binding.loadScenario(missingHash,origin()),/SHA-256 digest/);
  binding.loadScenario(scenario(),origin());
  assert.throws(()=>binding.scrub('2026-12-15T02:00:00Z'),/extrapolation is disabled/);
});

test('unload restores the exact same visual and physics baseline',async()=>{
  const {createHydrologyRuntimeBinding}=await runtimePromise;
  const {binding,physicsCalls,visualCalls}=makeBinding(createHydrologyRuntimeBinding);
  binding.loadScenario(scenario(),origin());
  const unloaded=binding.unload();
  assert.equal(unloaded.state,'unloaded');
  assert.equal(physicsCalls.at(-1).localWaterY,-4);
  assert.equal(physicsCalls.at(-1).resetBobber,true);
  assert.equal(visualCalls.length,1);
});
