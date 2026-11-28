import {Mesh,VertexData,PBRMaterial,Color3,Texture} from '@babylonjs/core';
import heightmapUrl from '../unity-starter/Assets/RiverValley/Data/heightmap_257.r16?url';
import manifest from '../unity-starter/Assets/RiverValley/Data/terrain_manifest.json';
import {decodeHeightmap,createTerrainSampler,buildTerrainGeometry} from './terrain-data.mjs';
async function sha256Hex(buffer){
 const subtle=globalThis.crypto?.subtle;if(!subtle)throw Error('Web Crypto is required to verify the terrain asset');
 const digest=await subtle.digest('SHA-256',buffer);
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
function sameBounds(a,b){
 return Array.isArray(a)&&Array.isArray(b)&&a.length===4&&b.length===4&&a.every((value,i)=>Math.abs(value-b[i])<1e-7);
}
async function loadLeafOnOverlay(scene,url,receipt,textureBounds,signal){
 if(!url||!receipt)throw Error('2025 leaf-on overlay URL or receipt is missing');
 if(receipt.sourceYear!==2025||receipt.status!=='SOURCE_DERIVED_PARTIAL_2025_OVERLAY'||
    receipt.verticalDatumValidated!==false||!Number.isFinite(receipt.coveredFraction)||
    receipt.coveredFraction<=0||receipt.coveredFraction>1||
    !/^[a-f0-9]{64}$/i.test(receipt.sourceOverlaySHA256||'')||
    !sameBounds(receipt.geographicExtentWGS84,textureBounds))
  throw Error('2025 leaf-on receipt does not match the Mount Vernon game texture extent');
 const response=await fetch(url,{signal,credentials:'same-origin',cache:'force-cache'});
 if(!response.ok)throw Error('2025 leaf-on overlay request failed: HTTP '+response.status);
 const bytes=await response.arrayBuffer();
 if(await sha256Hex(bytes)!==receipt.sourceOverlaySHA256)throw Error('2025 leaf-on overlay SHA-256 mismatch');
 const png=new Uint8Array(bytes),signature=[137,80,78,71,13,10,26,10];
 if(signature.some((value,i)=>png[i]!==value))throw Error('2025 leaf-on overlay is not a PNG image');
 const header=new DataView(bytes),width=header.getUint32(16,false),height=header.getUint32(20,false);
 if(width!==receipt.dimensions?.[0]||height!==receipt.dimensions?.[1]||png[25]!==6)
  throw Error('2025 leaf-on overlay dimensions or RGBA alpha channel do not match its receipt');
 if(signal?.aborted||scene.isDisposed===true)throw Error('2025 leaf-on overlay load cancelled');
 const texture=new Texture(url,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE);
 texture.hasAlpha=true;texture.wrapU=Texture.CLAMP_ADDRESSMODE;texture.wrapV=Texture.CLAMP_ADDRESSMODE;
 await scene.whenReadyAsync();
 if(signal?.aborted||scene.isDisposed===true)throw Error('2025 leaf-on overlay load cancelled');
 if(!texture.isReady()){texture.dispose();throw Error('2025 leaf-on overlay texture did not reach GPU readiness');}
 return texture;
}
/** Mount source-derived DEM as relative-height fictional game terrain. */
export async function mountTerrainStage(scene,{
 origin,textureBounds,aerialTexture,aerialOverlayUrl,aerialOverlayReceipt,signal,
 extentMeters=1600,resolution=129,verticalScale=1
}={}){
 if(!scene||!aerialTexture||!Array.isArray(origin)||!Array.isArray(textureBounds))throw new TypeError('scene, terrain origin, texture bounds and aerial texture are required');
 if(signal?.aborted)throw Error('terrain load aborted');
 const response=await fetch(heightmapUrl,{signal,credentials:'same-origin',cache:'force-cache'});
 if(!response.ok)throw Error('terrain heightmap request failed: HTTP '+response.status);
 const bytes=await response.arrayBuffer(),expected=manifest.gridResolution*manifest.gridResolution*2;
 if(bytes.byteLength!==expected)throw Error('terrain heightmap byte length mismatch');
 if(await sha256Hex(bytes)!==manifest.unityHeightmapSha256)throw Error('terrain heightmap SHA-256 mismatch');
 if(signal?.aborted||scene.isDisposed===true)throw Error('terrain load cancelled');
 // The 2023 aerial remains the opaque fallback; verified 2025 opaque pixels alpha-composite above it.
 await scene.whenReadyAsync();
 if(signal?.aborted||scene.isDisposed===true)throw Error('terrain load cancelled');
 if(typeof aerialTexture.isReady!=='function'||!aerialTexture.isReady())throw Error('Mount Vernon aerial imagery texture did not load');
 let overlayTexture=null,overlayMaterial=null,overlayError=null;
 try{
  overlayTexture=await loadLeafOnOverlay(scene,aerialOverlayUrl,aerialOverlayReceipt,textureBounds,signal);
 }catch(error){
  if(signal?.aborted)throw error;
  overlayError=String(error?.message||error);
  overlayTexture?.dispose();overlayTexture=null;
 }
 const overlayInfo=Object.freeze({
  applied:Boolean(overlayTexture),sourceYear:2025,source:'Indiana GIO Statewide Leaf-On Orthoimagery',
  license:'CC0 per official Indiana GIO notice',coveredFraction:aerialOverlayReceipt?.coveredFraction??null,
  sourceOverlaySha256:aerialOverlayReceipt?.sourceOverlaySHA256??null,
  bytesVerified:Boolean(overlayTexture),alphaCompositing:'2025 opaque pixels over 2023 aerial fallback',
  fallbackYear:2023,verticalDatumVerified:false,surveyAuthority:false,
  sourceServices:aerialOverlayReceipt?.sourceRenderServices?.map(item=>item.service)||[],
  officialNoticeUrl:aerialOverlayReceipt?.officialIGIONotice||null,
  officialViewerUrl:aerialOverlayReceipt?.officialViewer||null,
  error:overlayError
 });
 const grid=decodeHeightmap(bytes,manifest),sampler=createTerrainSampler(grid,origin,{verticalScale});
 const material=new PBRMaterial('posey-source-draped-terrain',scene);
 material.albedoTexture=aerialTexture;material.albedoColor=new Color3(1,1,1);
 // The aerial raster is authored color data; bypass scene-light attenuation so it remains legible at every time of day.
 material.unlit=true;material.roughness=1;material.metallic=0;material.backFaceCulling=false;
 if(overlayTexture){
  overlayMaterial=new PBRMaterial('posey-2025-leaf-on-alpha-overlay',scene);
  overlayMaterial.albedoTexture=overlayTexture;overlayMaterial.albedoColor=new Color3(1,1,1);
  overlayMaterial.useAlphaFromAlbedoTexture=true;overlayMaterial.transparencyMode=PBRMaterial.PBRMATERIAL_ALPHABLEND;
  overlayMaterial.disableDepthWrite=true;overlayMaterial.unlit=true;overlayMaterial.roughness=1;
  overlayMaterial.metallic=0;overlayMaterial.backFaceCulling=false;overlayMaterial.alpha=1;
 }
 let mesh=null,overlayMesh=null,activeResolution=0,geometry=null,disposed=false;
 const provenance=Object.freeze({
  source:'USGS 3DEP derived preview heightmap',sourceDatasetSha256:manifest.sourceDataSha256,
  heightmapSha256:manifest.unityHeightmapSha256,sourceGridResolution:manifest.gridResolution,
  sourceResolution:manifest.sourceResolution,sourceWidthMeters:manifest.widthMeters,sourceDepthMeters:manifest.depthMeters,
  inpaintedFillPct:manifest.sourceGrid?.fillPct??null,imageryReady:true,imagerySource:'Indiana GIO 2023 aerial reference',
  newestImageryYear:overlayTexture?2025:2023,leafon2025Overlay:overlayInfo,terrainMaterial:'unlit-aerial-alpha-overlay',
  verticalDatumVerified:false,surveyAuthority:false,
  geodeticRegistrationRequired:false,relativeToCourthouse:true,extentMeters
 });
 function setResolution(value){
  if(disposed)return 0;
  if(!Number.isSafeInteger(value)||value<65||value>257)throw Error('terrain LOD resolution must be an integer from 65 through 257');
  if(value===activeResolution&&mesh)return activeResolution;
  const nextGeometry=buildTerrainGeometry(grid,{origin,extentMeters,resolution:value,textureBounds,verticalScale});
  const next=new Mesh('Mount-Vernon-3DEP-game-terrain',scene),data=new VertexData();
  data.positions=nextGeometry.positions;data.indices=nextGeometry.indices;data.uvs=nextGeometry.uvs;data.normals=[];
  VertexData.ComputeNormals(data.positions,data.indices,data.normals);data.applyToMesh(next);
  next.material=material;next.isPickable=false;next.receiveShadows=true;
  next.metadata={gameArt:true,...provenance,state:'loaded',resolution:value,heightRangeMeters:nextGeometry.heightRangeMeters};
  let nextOverlay=null;
  if(overlayMaterial){
   nextOverlay=new Mesh('Mount-Vernon-2025-leaf-on-alpha-overlay',scene);
   const overlayData=new VertexData();
   overlayData.positions=nextGeometry.positions;overlayData.indices=nextGeometry.indices;
   overlayData.uvs=nextGeometry.uvs;overlayData.normals=data.normals;overlayData.applyToMesh(nextOverlay);
   nextOverlay.material=overlayMaterial;nextOverlay.position.y=.02;
   nextOverlay.isPickable=false;nextOverlay.receiveShadows=false;
   nextOverlay.metadata={gameArt:true,layer:'2025-leaf-on-alpha-over-2023-aerial',...overlayInfo,
    verticalDatumVerified:false,surveyAuthority:false,resolution:value};
  }
  const previous=mesh,previousOverlay=overlayMesh;
  mesh=next;overlayMesh=nextOverlay;activeResolution=value;geometry=nextGeometry;
  previous?.dispose();previousOverlay?.dispose();
  return activeResolution;
 }
 setResolution(resolution);
 return Object.freeze({
  get mesh(){return mesh;},get overlayMesh(){return overlayMesh;},get resolution(){return activeResolution;},
  get heightRangeMeters(){return geometry?.heightRangeMeters??0;},
  get metadata(){return Object.freeze({...provenance,state:'loaded',resolution:activeResolution,heightRangeMeters:geometry?.heightRangeMeters??0});},
  heightAtLocal:sampler.heightAtLocal,setResolution,
  dispose(){if(disposed)return;disposed=true;mesh?.dispose();overlayMesh?.dispose();mesh=null;overlayMesh=null;
   material.dispose();overlayMaterial?.dispose();overlayTexture?.dispose();}
 });
}
