/** SHA-256 verified project-original courthouse import for the Babylon WebGL2 stage. */
import {SceneLoader,TransformNode} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import courthouseUrl from '../assets/models/courthouse.glb?url';
import manifest from '../assets/models/MANIFEST.json';
import anchors from '../reference/mount-vernon/landmark-anchors-receipt.json';
import {createAssetTransport} from './asset-transport.mjs';
import {resolveCourthouseAsset} from './landmark-contract.mjs';

function disposeImported(imported){
 for(const group of imported?.animationGroups||[])group.dispose();
 for(const mesh of imported?.meshes||[]){
  if(typeof mesh.isDisposed!=='function'||!mesh.isDisposed())mesh.dispose(false,true);
 }
 for(const skeleton of imported?.skeletons||[])skeleton.dispose();
}

export async function loadVerifiedCourthouse({
 scene,signal,fetchImpl=globalThis.fetch,origin=globalThis.location?.origin
}={}){
 if(!scene||typeof fetchImpl!=='function'||typeof origin!=='string')
  throw new TypeError('Babylon scene, same-origin fetch and origin are required');
 if(signal?.aborted)throw new Error('courthouse import aborted');
 const asset=resolveCourthouseAsset(manifest,anchors);
 const transport=createAssetTransport({origin,fetchImpl,maxBytes:asset.bytes});
 const verified=await transport.fetchVerified(courthouseUrl,{
  sha256:asset.sha256,expectedBytes:asset.bytes,kind:'glb',signal
 });
 if(signal?.aborted||scene.isDisposed===true)throw new Error('courthouse import cancelled');
 const blobUrl=URL.createObjectURL(new Blob([verified.bytes],{type:'model/gltf-binary'}));
 let imported;
 try{
  imported=await SceneLoader.ImportMeshAsync(null,'',blobUrl,scene,undefined,'.glb');
 }finally{
  URL.revokeObjectURL(blobUrl);
 }
 if(signal?.aborted||scene.isDisposed===true){
  disposeImported(imported);
  throw new Error('courthouse import cancelled');
 }
 const renderable=imported.meshes.filter(mesh=>
  typeof mesh.getTotalVertices==='function'&&mesh.getTotalVertices()>0
 );
 if(!renderable.length){
  disposeImported(imported);
  throw new Error('courthouse GLB contains no renderable mesh');
 }
 const root=new TransformNode('Posey-County-Courthouse',scene);
 for(const mesh of imported.meshes){
  if(!mesh.parent)mesh.parent=root;
  if(renderable.includes(mesh)){
   mesh.isPickable=false;
   mesh.receiveShadows=true;
   mesh.metadata={...(mesh.metadata||{}),gameArt:true,provenance:'project-original-courthouse-glb'};
  }
 }
 root.position.set(asset.position.x,asset.position.y,asset.position.z);
 root.rotation.y=asset.rotationY;
 root.metadata={
  kind:'landmark',
  id:'posey-county-courthouse',
  source:asset.source,
  license:asset.license,
  sourceFootprintObjectID:asset.footprintObjectID,
  registration:'approximate local game transform',
  heightEvidence:asset.heightEvidence,
  estimatedMaxHeightMeters:asset.nominalMaxHeightMeters,
  surveyAuthority:false,
  geodeticRegistrationRequired:false
 };
 let disposed=false;
 function dispose(){
  if(disposed)return;
  disposed=true;
  for(const group of imported.animationGroups||[])group.dispose();
  for(const skeleton of imported.skeletons||[])skeleton.dispose();
  root.dispose(false,true);
 }
 return Object.freeze({root,meshes:Object.freeze(renderable),asset,dispose});
}
