import {Mesh,VertexData,PBRMaterial,Color3} from '@babylonjs/core';
import heightmapUrl from '../unity-starter/Assets/RiverValley/Data/heightmap_257.r16?url';
import manifest from '../unity-starter/Assets/RiverValley/Data/terrain_manifest.json';
import {decodeHeightmap,createTerrainSampler,buildTerrainGeometry} from './terrain-data.mjs';
async function sha256Hex(buffer){
 const subtle=globalThis.crypto?.subtle;if(!subtle)throw Error('Web Crypto is required to verify the terrain asset');
 const digest=await subtle.digest('SHA-256',buffer);
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
/** Mount source-derived DEM as relative-height fictional game terrain. */
export async function mountTerrainStage(scene,{origin,textureBounds,aerialTexture,signal,extentMeters=1600,resolution=129,verticalScale=1}={}){
 if(!scene||!aerialTexture||!Array.isArray(origin)||!Array.isArray(textureBounds))throw new TypeError('scene, terrain origin, texture bounds and aerial texture are required');
 if(signal?.aborted)throw Error('terrain load aborted');
 const response=await fetch(heightmapUrl,{signal,credentials:'same-origin',cache:'force-cache'});
 if(!response.ok)throw Error('terrain heightmap request failed: HTTP '+response.status);
 const bytes=await response.arrayBuffer(),expected=manifest.gridResolution*manifest.gridResolution*2;
 if(bytes.byteLength!==expected)throw Error('terrain heightmap byte length mismatch');
 if(await sha256Hex(bytes)!==manifest.unityHeightmapSha256)throw Error('terrain heightmap SHA-256 mismatch');
 if(signal?.aborted||scene.isDisposed===true)throw Error('terrain load cancelled');
 // Do not report the terrain as visually ready until the shared CC0 aerial raster has reached the GPU.
 await scene.whenReadyAsync();
 if(signal?.aborted||scene.isDisposed===true)throw Error('terrain load cancelled');
 if(typeof aerialTexture.isReady!=='function'||!aerialTexture.isReady())throw Error('Mount Vernon aerial imagery texture did not load');
 const grid=decodeHeightmap(bytes,manifest),sampler=createTerrainSampler(grid,origin,{verticalScale});
 const material=new PBRMaterial('posey-source-draped-terrain',scene);
 material.albedoTexture=aerialTexture;material.albedoColor=new Color3(1,1,1);
 // The aerial raster is authored color data; bypass scene-light attenuation so it remains legible at every time of day.
 material.unlit=true;material.roughness=1;material.metallic=0;material.backFaceCulling=false;
 let mesh=null,activeResolution=0,geometry=null,disposed=false;
 const provenance=Object.freeze({
  source:'USGS 3DEP derived preview heightmap',sourceDatasetSha256:manifest.sourceDataSha256,
  heightmapSha256:manifest.unityHeightmapSha256,sourceGridResolution:manifest.gridResolution,
  sourceResolution:manifest.sourceResolution,sourceWidthMeters:manifest.widthMeters,sourceDepthMeters:manifest.depthMeters,
  inpaintedFillPct:manifest.sourceGrid?.fillPct??null,imageryReady:true,imagerySource:'Indiana GIO CC0 aerial reference',terrainMaterial:'unlit-aerial',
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
  const previous=mesh;mesh=next;activeResolution=value;geometry=nextGeometry;previous?.dispose();
  return activeResolution;
 }
 setResolution(resolution);
 return Object.freeze({
  get mesh(){return mesh;},get resolution(){return activeResolution;},
  get heightRangeMeters(){return geometry?.heightRangeMeters??0;},
  get metadata(){return Object.freeze({...provenance,state:'loaded',resolution:activeResolution,heightRangeMeters:geometry?.heightRangeMeters??0});},
  heightAtLocal:sampler.heightAtLocal,setResolution,
  dispose(){if(disposed)return;disposed=true;mesh?.dispose();mesh=null;material.dispose();}
 });
}
