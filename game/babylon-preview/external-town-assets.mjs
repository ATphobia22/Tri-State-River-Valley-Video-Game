/** Loads locally ingested CC0 town buildings onto existing game-art building footprints.
 * All external payloads are fetched same-origin and SHA-256 verified before Babylon decodes them.
 */
import {TransformNode,Vector3} from '@babylonjs/core';
import {LoadAssetContainerAsync} from '@babylonjs/core/Loading/sceneLoader.js';
import {createAssetStatus, loadAssetContainer} from './asset-containers.mjs';
import '@babylonjs/loaders/glTF';
import {createAssetTransport} from './asset-transport.mjs';
import {localMeters,validPoint} from './geo-scene.mjs';
import {resolveAllowedModelPath,resolveManifestPath} from './external-asset-paths.mjs';
import importedManifest from '../assets/external/imported/manifest.json';
import cornerShopUrl from '../assets/external/imported/grab3d/corner-shop.glb?url';
import bookstoreUrl from '../assets/external/imported/grab3d/bookstore.glb?url';
import pizzeriaUrl from '../assets/external/imported/grab3d/pizzeria.glb?url';
import cafeUrl from '../assets/external/imported/grab3d/cafe.glb?url';
import familyHouseUrl from '../assets/external/imported/grab3d/suburban-family-house.glb?url';
import marketHallUrl from '../assets/external/imported/grab3d/market-hall.glb?url';

const ALLOWED_MODELS=Object.freeze([
 'corner-shop','bookstore','pizzeria','cafe','suburban-family-house','market-hall'
]);
const MODEL_URLS=Object.freeze({
 'corner-shop':cornerShopUrl,bookstore:bookstoreUrl,pizzeria:pizzeriaUrl,cafe:cafeUrl,
 'suburban-family-house':familyHouseUrl,'market-hall':marketHallUrl
});
const SHA256=/^[0-9a-f]{64}$/i;

function disposeImported(imported){
 if(!imported)return;
 for(const group of imported.animationGroups||[])try{group.dispose();}catch{}
 for(const skeleton of imported.skeletons||[])try{skeleton.dispose();}catch{}
 for(const mesh of imported.meshes||[])try{mesh.dispose(false,true);}catch{}
 for(const node of imported.transformNodes||[])try{node.dispose(false,false);}catch{}
}
function footprint(feature,origin){
 const geometry=feature?.geometry,ring=geometry?.type==='Polygon'?geometry.coordinates?.[0]:null;
 if(!Array.isArray(ring)||ring.length<4||ring.length>80||!ring.every(validPoint))return null;
 const points=ring.map(point=>localMeters(point,origin));
 if(points.length>2&&Math.hypot(points[0][0]-points.at(-1)[0],points[0][1]-points.at(-1)[1])<.02)points.pop();
 if(points.length<3)return null;
 const xs=points.map(point=>point[0]),zs=points.map(point=>point[1]);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
 const width=maxX-minX,depth=maxZ-minZ;
 if(!(width>=6&&depth>=6&&width<=60&&depth<=60))return null;
 let longest=null;
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  if(!longest||length>longest.length)longest={dx,dz,length};
 }
 return {
  sourceId:feature.properties?.objectid??feature.properties?.OBJECTID??feature.properties?.id??null,
  centerX:(minX+maxX)/2,centerZ:(minZ+maxZ)/2,width,depth,
  yaw:longest?Math.atan2(longest.dz,longest.dx):0,
  distance:Math.hypot((minX+maxX)/2,(minZ+maxZ)/2)
 };
}
function chooseFootprint(features,origin,dimensions,usedIds){
 let best=null;
 const ratio=dimensions[0]/dimensions[2];
 for(const feature of features||[]){
  const item=footprint(feature,origin);
  if(!item||item.distance>520||(item.sourceId!==null&&usedIds.has(String(item.sourceId))))continue;
  const sx=item.width/dimensions[0],sz=item.depth/dimensions[2];
  const scale=(sx+sz)/2;
  if(scale<.45||scale>1.45||Math.max(sx,sz)/Math.max(.001,Math.min(sx,sz))>1.32)continue;
  const aspect=Math.abs(Math.log((item.width/item.depth)/ratio));
  const size=Math.abs(Math.log(scale));
  const score=aspect+size*.22+item.distance/520*.018;
  if(!best||score<best.score)best={...item,score,scale};
 }
 return best;
}
export function mountExternalTownAssets(scene,{
 features=[],origin,terrainHeightAtLocal=()=>0,signal,baseUrl=globalThis.document?.baseURI,
 fetchImpl=globalThis.fetch,manifestPath='assets/external/imported/manifest.json',excludeObjectIds=[]
}={}){
 if(!scene||!Array.isArray(origin)||typeof fetchImpl!=='function'||typeof baseUrl!=='string')
  throw new TypeError('scene, local origin, browser base URL and fetch are required');
 let disposed=false;
 const imported=[];
 const handles=[];
 const roots=[];
 const rootBySlug=new Map();
 let metadata=Object.freeze({state:'loading',count:0,footprintObjectIds:[],errors:[]});
 const ready=(async()=>{
  try{
   const base=new URL(baseUrl);
   // The manifest and six allowlisted GLBs are bundled by Vite as local assets. This
   // avoids relying on an un-copied source-tree path in the packaged Pages game.
   const manifestUrl=resolveManifestPath(manifestPath,base.href);
   if(manifestUrl.origin!==base.origin)throw new Error('external town-art manifest must remain same-origin');
   const manifest=importedManifest;
   if(manifest.schemaVersion!==1||manifest.license!=='CC0-1.0'||!Array.isArray(manifest.models))
    throw new Error('external town-art manifest does not match the supported schema');
   const transport=createAssetTransport({origin:base.origin,fetchImpl,maxBytes:12*1024*1024});
   const status=createAssetStatus();
   const usedIds=new Set((excludeObjectIds||[]).map(String)),loaded=[],errors=[];
   for(const slug of ALLOWED_MODELS){
    if(disposed||signal?.aborted)throw new Error('external town-art load cancelled');
    const asset=manifest.models.find(item=>item.slug===slug);
    if(!asset)continue;
    const file=asset.files?.model;
    if(!file||!SHA256.test(file.sha256||'')||!Number.isSafeInteger(file.bytes)||
       file.bytes<1||file.bytes>8*1024*1024||!Array.isArray(asset.dimensionsMeters)||
       asset.dimensionsMeters.length!==3||!asset.dimensionsMeters.every(value=>Number.isFinite(value)&&value>0)){
     errors.push({slug,error:'manifest model record failed local integrity/shape checks'});continue;
    }
    const placement=chooseFootprint(features,origin,asset.dimensionsMeters,usedIds);
    if(!placement){errors.push({slug,error:'no matching local building footprint for this asset size'});continue;}
    try{
     const allowedPath=resolveAllowedModelPath(file.path,base.href);
     if(file.path!==`assets/external/imported/grab3d/${slug}.glb`||allowedPath.origin!==base.origin)
      throw new Error('external GLB path does not match its fixed local model identity');
     const bundledPath=MODEL_URLS[slug];
     if(typeof bundledPath!=='string'||!bundledPath)throw new Error('external GLB is not bundled for this build');
     const url=new URL(bundledPath,base.href);
     if(url.origin!==base.origin||url.hash)throw new Error('bundled external GLB escaped same-origin policy');
     const verified=await transport.fetchVerified(url.href,{sha256:file.sha256,expectedBytes:file.bytes,kind:'glb',signal});
     if(disposed||signal?.aborted)throw new Error('external town-art load cancelled');
     const blobUrl=URL.createObjectURL(new Blob([verified.bytes],{type:'model/gltf-binary'}));
     let handle=null;
     try{
      // AssetContainer load (Row 12): timeout + 1 retry, per-asset
      // status; the container is added to the scene only on entry.
      handle=await loadAssetContainer({scene,url:blobUrl,id:slug,status,timeoutMs:20000,retries:1,
       loadContainer:(u,s)=>LoadAssetContainerAsync(u,s,{pluginExtension:'.glb'})});
      if(!handle)throw new Error('external GLB container failed to load: '+slug);
     }finally{URL.revokeObjectURL(blobUrl);}
     const result=handle.addToScene();
     const renderable=(result.meshes||[]).filter(mesh=>
      typeof mesh.getTotalVertices==='function'&&mesh.getTotalVertices()>0);
     if(!renderable.length){disposeImported(result);throw new Error('GLB has no renderable mesh');}
     const root=new TransformNode('external-town-'+slug,scene);
     const allNodes=[...(result.transformNodes||[]),...(result.meshes||[])];
     const nodeSet=new Set(allNodes);
     for(const node of allNodes)if(!node.parent||!nodeSet.has(node.parent))node.parent=root;
     const y=Number(terrainHeightAtLocal(placement.centerX,placement.centerZ))||0;
     root.position=new Vector3(placement.centerX,y,placement.centerZ);
     root.rotation.y=placement.yaw;
     root.scaling=new Vector3(placement.scale,placement.scale,placement.scale);
     root.metadata={gameArt:true,kind:'building',assetId:slug,license:'CC0-1.0',
      source:asset.sourcePage,detailTier:'LOD4-external-exterior',
      sourceFootprintId:placement.sourceId,integrity:'SHA-256 verified before import',
      interior:'closed exterior; no enterable interior is claimed'};
     for(const mesh of renderable){
      mesh.isPickable=false;mesh.receiveShadows=true;
      mesh.metadata={...(mesh.metadata||{}),gameArt:true,detailTier:'LOD4-external-exterior',assetId:slug};
     }
     if(placement.sourceId!==null)usedIds.add(String(placement.sourceId));
     imported.push(result);handles.push(handle);roots.push(root);rootBySlug.set(slug,root);
     loaded.push({slug,sourceFootprintId:placement.sourceId,scale:placement.scale,
      centerX:placement.centerX,centerZ:placement.centerZ,yaw:placement.yaw,
      width:placement.width,depth:placement.depth,dimensionsMeters:Object.freeze([...asset.dimensionsMeters]),
      sourcePage:asset.sourcePage,license:asset.license,meshCount:renderable.length,sha256:file.sha256});
    }catch(error){errors.push({slug,error:String(error?.message||error)});}
   }
   if(disposed)throw new Error('external town-art load cancelled');
   metadata=Object.freeze({state:loaded.length?'loaded':'unavailable',count:loaded.length,
    footprintObjectIds:Object.freeze(loaded.map(item=>item.sourceFootprintId).filter(value=>value!==null)),
    assets:Object.freeze(loaded),errors:Object.freeze(errors),materialsAvailable:manifest.materials?.length||0,
    assetStatus:Object.freeze(status.summary())});
   return metadata;
  }catch(error){
   if(signal?.aborted||disposed)throw error;
   metadata=Object.freeze({state:'unavailable',count:0,footprintObjectIds:Object.freeze([]),
    errors:Object.freeze([{error:String(error?.message||error)}])});
   return metadata;
  }
 })();
 function dispose(){
  if(disposed)return;disposed=true;
  for(const result of imported){
   for(const group of result.animationGroups||[])try{group.dispose();}catch{}
   for(const skeleton of result.skeletons||[])try{skeleton.dispose();}catch{}
  }
  for(const root of roots)try{root.dispose(false,true);}catch{}
  // AssetContainer handles: dispose on exit (Row 12 load/unload cycle).
  for(const handle of handles)try{handle.dispose();}catch{}
  roots.length=0;rootBySlug.clear();imported.length=0;handles.length=0;
 }
 function setExteriorVisible(slug,visible){
  const root=rootBySlug.get(slug);if(!root)return false;
  root.setEnabled(Boolean(visible));return true;
 }
 return Object.freeze({ready,dispose,setExteriorVisible,get metadata(){return metadata;},
  get meshes(){return roots.flatMap(root=>root.getChildMeshes?.(false)||[]);}});
}
