'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

const profilerPromise=import(pathToFileURL(path.resolve(__dirname,'../babylon-preview/performance-profiler.mjs')).href);

class FakeObservable{
 constructor(){this.observer=null;}
 add(callback){this.observer=callback;return callback;}
 remove(callback){if(this.observer!==callback)return false;this.observer=null;return true;}
 fire(){this.observer?.();}
}
function counter(current=0){return {current};}
function fixture(){
 const observable=new FakeObservable();
 const engine={};
 const scene={
  meshes:[{},{}],materials:[{}],textures:[{},{},{}],lights:[{}],
  onAfterRenderObservable:observable,
  getActiveMeshes:()=>({length:2})
 };
 class FakeEngineInstrumentation{
  constructor(target){assert.equal(target,engine);this.gpuFrameTimeCounter=counter(1_000_000);this.shaderCompilationTimeCounter=counter(2);this.disposals=0;}
  dispose(){this.disposals++;}
 }
 class FakeSceneInstrumentation{
  constructor(target){assert.equal(target,scene);this.frameTimeCounter=counter(10);this.renderTimeCounter=counter(8);
   this.activeMeshesEvaluationTimeCounter=counter(1);this.physicsTimeCounter=counter(0.5);
   this.drawCallsCounter=counter(42);this.disposals=0;}
  dispose(){this.disposals++;}
 }
 return {scene,engine,observable,EngineInstrumentationClass:FakeEngineInstrumentation,SceneInstrumentationClass:FakeSceneInstrumentation};
}

test('captures real Babylon frame counters and keeps a bounded percentile window',async()=>{
 const {createBabylonPerformanceProfiler}=await profilerPromise;
 const f=fixture();let now=0;
 const profiler=createBabylonPerformanceProfiler({...f,now:()=>now,sampleIntervalMs:0,sampleCapacity:3});
 const engineCapture=profiler.engineInstrumentation,sceneCapture=profiler.sceneInstrumentation;
 assert.equal(engineCapture.captureGPUFrameTime,true);
 assert.equal(engineCapture.captureShaderCompilationTime,true);
 assert.equal(sceneCapture.captureFrameTime,true);
 assert.equal(sceneCapture.captureRenderTime,true);
 assert.equal(sceneCapture.captureActiveMeshesEvaluationTime,true);
 assert.equal(sceneCapture.capturePhysicsTime,true);
 for(const [frame,gpu] of [[10,2],[20,3],[30,4],[40,5]]){
  now+=16.7;
  sceneCapture.frameTimeCounter.current=frame;
  sceneCapture.renderTimeCounter.current=frame-2;
  sceneCapture.activeMeshesEvaluationTimeCounter.current=1;
  sceneCapture.physicsTimeCounter.current=.5;
  sceneCapture.drawCallsCounter.current=100+frame;
  engineCapture.gpuFrameTimeCounter.current=gpu*1_000_000;
  engineCapture.shaderCompilationTimeCounter.current=2;
  f.observable.fire();
 }
 const report=profiler.snapshot();
 assert.equal(report.state,'recording');
 assert.equal(report.sampleCount,3);
 assert.equal(report.droppedSamples,1);
 assert.equal(report.sampleCapacity,3);
 assert.equal(report.scene.meshCount,2);
 assert.equal(report.scene.activeMeshes,2);
 assert.equal(report.scene.materialCount,1);
 assert.equal(report.scene.textureCount,3);
 assert.equal(report.scene.lightCount,1);
 assert.equal(report.latest.frameTimeMs,40);
 assert.equal(report.latest.renderTimeMs,38);
 assert.equal(report.latest.drawCalls,140);
 assert.equal(report.latest.gpuFrameTimeMs,5);
 assert.equal(report.latest.shaderCompilationMs,2);
 assert.equal(report.metrics.frameTimeMs.p50,30);
 assert.equal(report.metrics.frameTimeMs.p95,40);
 assert.equal(report.metrics.frameTimeMs.mean,30);
 assert.equal(report.metrics.gpuFrameTimeMs.p50,4);
 assert.equal(report.estimatedFps,1000/30);
 profiler.dispose();
});

test('honors the sampling interval and represents unavailable GPU timing as null',async()=>{
 const {createBabylonPerformanceProfiler}=await profilerPromise;
 const f=fixture();let now=0;
 const profiler=createBabylonPerformanceProfiler({...f,now:()=>now,sampleIntervalMs:250});
 f.observable.fire();
 now=100;f.observable.fire();
 now=250;f.observable.fire();
 profiler.engineInstrumentation.gpuFrameTimeCounter.current=0;
 now=500;f.observable.fire();
 const report=profiler.snapshot();
 assert.equal(report.sampleCount,3);
 assert.equal(report.latest.gpuFrameTimeMs,null);
 assert.equal(report.metrics.gpuFrameTimeMs.sampleCount,2);
 assert.equal(report.latest.capturedAtMs,500);
 profiler.dispose();
});

test('dispose removes the scene observer and releases both instrumentation objects once',async()=>{
 const {createBabylonPerformanceProfiler}=await profilerPromise;
 const f=fixture();
 const profiler=createBabylonPerformanceProfiler({...f,sampleIntervalMs:0});
 profiler.dispose();
 profiler.dispose();
 assert.equal(f.observable.observer,null);
 assert.equal(profiler.engineInstrumentation.disposals,1);
 assert.equal(profiler.sceneInstrumentation.disposals,1);
 assert.equal(profiler.snapshot().state,'disposed');
 assert.throws(()=>createBabylonPerformanceProfiler({...f,sampleCapacity:0}),/sample capacity/);
 assert.throws(()=>createBabylonPerformanceProfiler({...f,sampleIntervalMs:-1}),/sample interval/);
 assert.throws(()=>createBabylonPerformanceProfiler({...f,sampleIntervalMs:60001}),/sample interval/);
});
