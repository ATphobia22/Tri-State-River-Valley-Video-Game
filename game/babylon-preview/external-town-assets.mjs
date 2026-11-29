/** Loads locally ingested CC0 town buildings onto existing game-art building footprints.
 * All external payloads are fetched same-origin and SHA-256 verified before Babylon decodes them.
 */
import {SceneLoader,TransformNode,Vector3} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import {createAssetTransport} from './asset-transport.mjs';
import {localMeters,validPoint} from './geo-scene.mjs';

const ALLOWED_MODELS=Object.freeze([
 'corner-shop','bookstore','pizzeria','cafe','suburban-family-house','market-hall'
]);
const SHA256=/^[0-9a-f]{64}$/i;

export function resolveAllowedModelPath(filePath,baseUrl){
 if(typeof filePath!=='string'||filePath.length>256||
    !/^assets\/external\/imported\/grab3d\/[a-z0-9]+(?:-[a-z0-9]+)*\.glb$/i.test(filePath))
  throw new Error('external model path is outside the fixed local GLB allowlist');
 const base=new URL(baseUrl),url=new URL(filePath,base);
 const prefix=new URL('assets/external/imported/grab3d/',base).pathname;
 if(url.origin!==base.origin||!url.pathname.startsWith(prefix)||url.search||url.hash)
  throw new Error('external model path escapes the local import directory');
 return url;
}
function resolveManifestPath(filePath,baseUrl){
 if(typeof filePath!=='string'||filePath.length>256||
    filePath!=='assets/external/imported/manifest.json')
  throw new Error('external model manifest path is not the fixed local manifest');
 const base=new URL(baseUrl),url=new URL(filePath,base);
 const prefix=new URL('assets/external/imported/',base).pathname;
 if(url.origin!==base.origin||!url.pathname.startsWith(prefix)||url.search||url.hash)
  throw new Error('external model manifest must remain inside the local import directory');
 return url;
}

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
async function readManifest(url,fetchImpl,signal){
 const response=await fetchImpl(url,{signal,credentials:'same-origin',redirect:'error',cache:'no-cache'});
 if(!response.ok)throw new Error('external town-art manifest unavailable: HTTP '+response.status);
 const manifest=await response.json();
 if(manifest.schemaVersion!==1||manifest.license!=='CC0-1.0'||!Array.isArray(manifest.models))
  throw new Error('external town-art manifest does not match the supported schema');
 return manifest;
}
export function mountExternalTownAssets(scene,{
 features=[],origin,terrainHeightAtLocal=()=>0,signal,baseUrl=globalThis.document?.baseURI,
 fetchImpl=globalThis.fetch,manifestPath='assets/external/imported/manifest.json',excludeObjectIds=[]
}={}){
 if(!scene||!Array.isArray(origin)||typeof fetchImpl!=='function'||typeof baseUrl!=='string')
  throw new TypeError('scene, local origin, browser base URL and fetch are required');
 let disposed=false;
 const imported=[];
 const roots=[];
 let metadata=Object.freeze({state:'loading',count:0,footprintObjectIds:[],errors:[]});
 const ready=(async()=>{
  try{
   const base=new URL(baseUrl);
   const manifestUrl=resolveManifestPath(manifestPath,base.href);
   const manifest=await readManifest(manifestUrl.href,fetchImpl,signal);
   const transport=createAssetTransport({origin:base.origin,fetchImpl,maxBytes:12*1024*1024});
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
     const url=resolveAllowedModelPath(file.path,base.href);
     const verified=await transport.fetchVerified(url.href,{sha256:file.sha256,expectedBytes:file.bytes,kind:'glb',signal});
     if(disposed||signal?.aborted)throw new Error('external town-art load cancelled');
     const blobUrl=URL.createObjectURL(new Blob([verified.bytes],{type:'model/gltf-binary'}));
     let result;
     try{result=await SceneLoader.ImportMeshAsync(null,'',blobUrl,scene,undefined,'.glb');}
     finally{URL.revokeObjectURL(blobUrl);}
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
     imported.push(result);roots.push(root);
     loaded.push({slug,sourceFootprintId:placement.sourceId,scale:placement.scale,
      meshCount:renderable.length,sha256:file.sha256});
    }catch(error){errors.push({slug,error:String(error?.message||error)});}
   }
   if(disposed)throw new Error('external town-art load cancelled');
   metadata=Object.freeze({state:loaded.length?'loaded':'unavailable',count:loaded.length,
    footprintObjectIds:Object.freeze(loaded.map(item=>item.sourceFootprintId).filter(value=>value!==null)),
    assets:Object.freeze(loaded),errors:Object.freeze(errors),materialsAvailable:manifest.materials?.length||0});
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
  roots.length=0;imported.length=0;
 }
 return Object.freeze({ready,dispose,get metadata(){return metadata;}});
}
