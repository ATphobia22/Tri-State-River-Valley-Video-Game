import {Engine} from '@babylonjs/core/Engines/engine.js';
import {WebGPUEngine} from '@babylonjs/core/Engines/webgpuEngine.js';

const WEBGL2_OPTIONS=Object.freeze({
 disableWebGL2Support:false,
 disableWebGL1Support:true,
 preserveDrawingBuffer:false,
 stencil:true
});

/**
 * Select the rendering backend before any Scene or GPU resource is constructed.
 * WebGPU initialization failures are treated as capability failures and cleanly
 * fall back to WebGL2; WebGL1 is never accepted as a production backend.
 */
export async function createProductionEngine(canvas,{
 preferWebGPU=false,
 webgpuOptions={},
 webglOptions={},
 WebGPUEngineClass=WebGPUEngine,
 EngineClass=Engine
}={}){
 if(!canvas)throw new TypeError('a rendering canvas is required');
 if(typeof preferWebGPU!=='boolean')throw new TypeError('preferWebGPU must be boolean');
 if(preferWebGPU){
  let supported=false;
  try{supported=await WebGPUEngineClass.IsSupportedAsync===true;}catch{supported=false;}
  if(supported){
   let candidate=null;
   try{
    candidate=new WebGPUEngineClass(canvas,{...webgpuOptions});
    await candidate.initAsync();
    return Object.freeze({engine:candidate,backend:'webgpu'});
   }catch(error){
    try{candidate?.dispose();}catch{}
   }
  }
 }
 const engine=new EngineClass(canvas,true,{
  ...WEBGL2_OPTIONS,
  ...webglOptions,
  disableWebGL1Support:true,
  preserveDrawingBuffer:false
 });
 if(engine.webGLVersion!==2){
  try{engine.dispose();}catch{}
  throw new Error('WebGL2 is required; WebGL1 fallback is disabled');
 }
 return Object.freeze({engine,backend:'webgl2'});
}

export const PRODUCTION_RENDERER_POLICY=Object.freeze({
 preferredBackend:'webgl2',
 fallbackBackend:'webgl2',
 optionalWebGPU:true,
 webgl1Allowed:false,
 sceneCreatedAfterBackendSelection:true
});
