/** Babylon-native regional world adapter for the existing Posey County game-art bundle.
 * All coordinates are local metres around the courthouse anchor. These meshes are game art,
 * not surveyed control, legal parcel geometry, or a certified flood/terrain product.
 */
import './draco-config.mjs';
import {buildRiverCorridorGeometry} from './river-corridor.mjs';
import {
 SceneLoader,Mesh,MeshBuilder,Matrix,Quaternion,Vector3,Color3,PBRMaterial,Material,VertexData,
 RawTexture,Texture,VertexBuffer
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import poseyTerrainUrl from '../valley-scene/assets/posey_terrain.glb?url';
import downtownHighUrl from '../valley-scene/assets/mount_vernon_lod0.glb?url';
import downtownLowUrl from '../valley-scene/assets/mount_vernon_lod1.glb?url';
import riversUrl from '../valley-scene/assets/rivers.glb?url';
import regionalManifest from '../valley-scene/assets/scene.json';

const ASSETS=Object.freeze({
 poseyTerrain:{url:poseyTerrainUrl,gitBlobSha1:'40cecc5268e6a7260d897c3be4f046db8d2c1893'},
 downtownHigh:{url:downtownHighUrl,gitBlobSha1:'34ecba3583bf63bd19f7877b573c38cdbb1e8852'},
 downtownLow:{url:downtownLowUrl,gitBlobSha1:'3b25973535a093cf5399e1ecec08ea133074010d'},
 rivers:{url:riversUrl,gitBlobSha1:'a81e0258167aca808e7adadf8c6ec05a287b5cfd'}
});
const FACADE_PALETTE=[
 [.52,.23,.17,1],[.66,.34,.24,1],[.70,.64,.53,1],
 [.79,.73,.62,1],[.39,.48,.51,1],[.55,.49,.41,1]
];
const ROOF_PALETTE=[
 [.17,.19,.20,1],[.25,.22,.18,1],[.34,.27,.22,1],
 [.34,.38,.40,1],[.45,.42,.36,1]
];
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');

async function verifyGitBlob(buffer,expectedSha1){
 const subtle=globalThis.crypto?.subtle;
 if(!subtle)throw Error('Web Crypto is required to verify regional GLB assets');
 const prefix=new TextEncoder().encode('blob '+buffer.byteLength+'\0');
 const bytes=new Uint8Array(buffer),payload=new Uint8Array(prefix.length+bytes.length);
 payload.set(prefix);payload.set(bytes,prefix.length);
 const actual=hex(await subtle.digest('SHA-1',payload));
 if(actual!==expectedSha1)throw Error('regional asset Git blob SHA-1 mismatch: expected '+expectedSha1+', received '+actual);
 return actual;
}

async function importVerifiedGlb(scene,asset,signal){
 const response=await fetch(asset.url,{signal,credentials:'same-origin',cache:'force-cache'});
 if(!response.ok)throw Error('regional GLB request failed: HTTP '+response.status);
 const bytes=await response.arrayBuffer();
 await verifyGitBlob(bytes,asset.gitBlobSha1);
 if(signal?.aborted||scene.isDisposed===true)throw Error('regional GLB load cancelled');
 const blobUrl=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
 try{
  return await SceneLoader.ImportMeshAsync(null,'',blobUrl,scene,undefined,'.glb');
 }finally{
  URL.revokeObjectURL(blobUrl);
 }
}

function liveMeshes(imported){
 return (imported?.meshes||[]).filter(mesh=>typeof mesh.getTotalVertices==='function'&&mesh.getTotalVertices()>0);
}

function disposeImport(imported,disposeMaterials=true){
 if(!imported)return;
 for(const group of imported.animationGroups||[])try{group.dispose();}catch{}
 const roots=(imported.meshes||[]).filter(mesh=>!mesh.parent||(imported.meshes||[]).indexOf(mesh.parent)<0);
 for(const root of roots)try{root.dispose(false,disposeMaterials);}catch{}
 for(const node of imported.transformNodes||[])if(!node.parent)try{node.dispose(false,false);}catch{}
 for(const skeleton of imported.skeletons||[])try{skeleton.dispose();}catch{}
}

function stableHash(x,z,salt){
 const value=Math.sin(x*12.9898+z*78.233+salt*37.719)*43758.5453;
 return value-Math.floor(value);
}

function collectBuildingProxies(origin,nearRadiusMeters){
 if(!Array.isArray(regionalManifest.origin)||regionalManifest.origin.length!==2||
    Math.abs(regionalManifest.origin[0]-origin[0])>1e-8||
    Math.abs(regionalManifest.origin[1]-origin[1])>1e-8)
  throw Error('regional proxy manifest origin does not match the Babylon world anchor');
 if(!Array.isArray(regionalManifest.tiles)||regionalManifest.tiles.length<20)
  throw Error('regional proxy manifest is incomplete');
 const proxies=[];let sourceCount=0,invalidCount=0;
 for(const tile of regionalManifest.tiles){
  if(!Array.isArray(tile.center)||tile.center.length!==2||!Array.isArray(tile.proxies))continue;
  for(const proxy of tile.proxies){
   sourceCount++;
   if(!Array.isArray(proxy)||proxy.length<7||!proxy.slice(0,7).every(Number.isFinite)){
    invalidCount++;continue;
   }
   const [dx,floor,dz,width,height,depth,yaw]=proxy;
   const x=tile.center[0]+dx,z=tile.center[1]+dz;
   if(!(width>.5&&height>1.8&&depth>.5&&width<500&&height<60&&depth<500)||
      !Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(floor)||!Number.isFinite(yaw)){
    invalidCount++;continue;
   }
   if(Math.hypot(x,z)<=nearRadiusMeters)continue;
   proxies.push({x,z,floor,width,height,depth,yaw});
  }
 }
 return {proxies,sourceCount,invalidCount};
}

function createProxyMesh(scene,name,instances,palette,material,roof=false){
 if(!instances.length)return null;
 const mesh=MeshBuilder.CreateBox(name,{size:1},scene);
 const matrices=new Float32Array(instances.length*16),colors=new Float32Array(instances.length*4);
 for(let i=0;i<instances.length;i++){
  const p=instances[i],scale=roof
   ?new Vector3(p.width*1.035,.12,p.depth*1.035)
   :new Vector3(p.width,p.height,p.depth);
  const y=roof?p.floor+p.height+.055:p.floor+p.height/2;
  const transform=Matrix.Compose(scale,Quaternion.RotationYawPitchRoll(p.yaw,0,0),new Vector3(p.x,y,p.z));
  transform.copyToArray(matrices,i*16);
  const tint=palette[Math.floor(stableHash(p.x,p.z,roof?19:7)*palette.length)];
  colors.set(tint,i*4);
 }
 material.useVertexColors=true;material.useVertexAlpha=false;
 mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=false;
 mesh.thinInstanceSetBuffer('matrix',matrices,16,true);
 mesh.thinInstanceSetBuffer('color',colors,4,true);
 mesh.thinInstanceCount=instances.length;
 mesh.thinInstanceRefreshBoundingInfo(true);
 mesh.metadata={gameArt:true,detailTier:'LOD1-instanced-building-proxy',proxyCount:instances.length,
  source:'Indiana GIO 2025 building-footprint-derived regional manifest',
  heightAuthority:'artistic estimate',surveyAuthority:false};
 return mesh;
}

function createWaterNormalTexture(scene){
 const size=128,data=new Uint8Array(size*size*4),tau=Math.PI*2;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=x/size*tau,v=y/size*tau;
  const a=4*u+.65*Math.sin(2*v),b=5*v-1.7*u;
  const hx=4*.12*Math.cos(a)-1.7*.085*Math.cos(b);
  const hy=.65*2*.12*Math.cos(a)+5*.085*Math.cos(b);
  let nx=-hx*.52,ny=-hy*.52,nz=1;
  const length=Math.hypot(nx,ny,nz);nx/=length;ny/=length;nz/=length;
  const i=(y*size+x)*4;
  data[i]=Math.round((nx*.5+.5)*255);data[i+1]=Math.round((ny*.5+.5)*255);
  data[i+2]=Math.round((nz*.5+.5)*255);data[i+3]=255;
 }
 const texture=RawTexture.CreateRGBATexture(data,size,size,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE);
 texture.wrapU=Texture.WRAP_ADDRESSMODE;texture.wrapV=Texture.WRAP_ADDRESSMODE;
 texture.level=.42;texture.gammaSpace=false;
 return texture;
}

function worldVertexPositions(mesh){
 const source=mesh.getVerticesData(VertexBuffer.PositionKind);
 if(!source||source.length<9)return null;
 const matrix=mesh.computeWorldMatrix(true),positions=new Float32Array(source.length);
 for(let i=0;i<source.length;i+=3){
  const point=Vector3.TransformCoordinates(new Vector3(source[i],source[i+1],source[i+2]),matrix);
  positions[i]=point.x;positions[i+1]=point.y;positions[i+2]=point.z;
 }
 return positions;
}
function createRiverGeometryMesh(scene,name,positions,indices,material,colors,metadata){
 if(!positions?.length||!indices?.length)return null;
 const mesh=new Mesh(name,scene),data=new VertexData();
 data.positions=positions;data.indices=indices;data.normals=[];
 if(colors?.length)data.colors=colors;
 VertexData.ComputeNormals(data.positions,data.indices,data.normals);
 data.applyToMesh(mesh);mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;
 mesh.metadata={gameArt:true,surveyAuthority:false,...metadata};
 return mesh;
}

function prepareWaterMesh(mesh,material){
 const positions=mesh.getVerticesData(VertexBuffer.PositionKind);
 if(positions){
  const uvs=new Float32Array(positions.length/3*2);
  for(let i=0;i<positions.length;i+=3){
   uvs[(i/3)*2]=positions[i]/95;
   uvs[(i/3)*2+1]=positions[i+2]/95;
  }
  mesh.setVerticesData(VertexBuffer.UVKind,uvs,false,2);
 }
 mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=false;
 mesh.metadata={gameArt:true,detailTier:'regional-water-surface',
  source:'Census TIGER/Line 2025 water polygons',waterLevelAuthority:false,surveyAuthority:false,
  animation:'scrolling procedural normal map'};
}

export function mountRegionalWorld(scene,{origin,signal,nearRadiusMeters=520}={}){
 if(!scene||!Array.isArray(origin))throw new TypeError('scene and local-world origin are required');
 let disposed=false,activeDowntownLod='high',requestedDowntownLod='high',waterObserver=null;
 const imported={poseyTerrain:null,downtownHigh:null,downtownLow:null,rivers:null};
 const errors={};
 const proxyMeshes=[];
 const facadeMaterial=new PBRMaterial('regional-building-proxy-facade',scene);
 facadeMaterial.albedoColor=Color3.White();facadeMaterial.roughness=.9;facadeMaterial.metallic=.015;
 const roofMaterial=new PBRMaterial('regional-building-proxy-roof',scene);
 roofMaterial.albedoColor=Color3.White();roofMaterial.roughness=.82;roofMaterial.metallic=.035;
 const waterMaterial=new PBRMaterial('posey-county-river-water',scene);
 const riverBankMaterial=new PBRMaterial('posey-county-riverbank-pbr',scene);
 riverBankMaterial.albedoColor=Color3.White();riverBankMaterial.roughness=.97;
 riverBankMaterial.metallic=0;riverBankMaterial.useVertexColors=true;riverBankMaterial.useVertexAlpha=false;
 const riverFoamMaterial=new PBRMaterial('posey-county-river-foam-pbr',scene);
 riverFoamMaterial.albedoColor=new Color3(.72,.81,.78);riverFoamMaterial.emissiveColor=new Color3(.035,.055,.048);
 riverFoamMaterial.roughness=.38;riverFoamMaterial.metallic=0;riverFoamMaterial.alpha=.28;
 riverFoamMaterial.transparencyMode=Material.MATERIAL_ALPHABLEND;
 riverFoamMaterial.disableDepthWrite=true;riverFoamMaterial.backFaceCulling=false;
 const bankSeasonPalette=Object.freeze({
  spring:new Color3(.38,.34,.25),summer:new Color3(.34,.31,.23),
  autumn:new Color3(.39,.29,.20),winter:new Color3(.31,.32,.29)
 });
 const waterSeasonPalette=Object.freeze({
  spring:new Color3(.12,.34,.38),summer:new Color3(.11,.30,.35),
  autumn:new Color3(.17,.31,.34),winter:new Color3(.25,.39,.47)
 });
 let activeSeason='summer',activeWeather='clear';
 waterMaterial.albedoColor=waterSeasonPalette.summer;waterMaterial.emissiveColor=new Color3(.008,.022,.026);
 waterMaterial.roughness=.2;waterMaterial.metallic=.07;waterMaterial.alpha=.9;
 waterMaterial.transparencyMode=PBRMaterial.PBRMATERIAL_ALPHABLEND;
 waterMaterial.backFaceCulling=false;waterMaterial.twoSidedLighting=true;waterMaterial.disableDepthWrite=true;
 function setEnvironment({season=activeSeason,weather=activeWeather}={}){
  if(!Object.hasOwn(waterSeasonPalette,season)||!['clear','rain','mist'].includes(weather))return false;
  activeSeason=season;activeWeather=weather;
  waterMaterial.albedoColor.copyFrom(waterSeasonPalette[season]);
  riverBankMaterial.albedoColor.copyFrom(bankSeasonPalette[season]);
  riverFoamMaterial.alpha=weather==='rain'?.36:weather==='mist'?.16:.28;
  waterMaterial.roughness=weather==='rain'?.14:weather==='mist'?.58:season==='winter'?.38:.2;
  waterMaterial.alpha=weather==='mist'?.78:.9;
  waterMaterial.emissiveColor.copyFrom(weather==='mist'?new Color3(.012,.02,.025):
   weather==='rain'?new Color3(.004,.014,.02):new Color3(.008,.022,.026));
  metadata=Object.freeze({...metadata,season:activeSeason,weather:activeWeather});
  return true;
 }
 const waterNormal=createWaterNormalTexture(scene);waterMaterial.bumpTexture=waterNormal;
 const proxyInfo=collectBuildingProxies(origin,nearRadiusMeters);
 const facadeProxy=createProxyMesh(scene,'Posey-regional-building-proxy-facades',proxyInfo.proxies,FACADE_PALETTE,facadeMaterial,false);
 const roofProxy=createProxyMesh(scene,'Posey-regional-building-proxy-roofs',proxyInfo.proxies,ROOF_PALETTE,roofMaterial,true);
 if(facadeProxy)proxyMeshes.push(facadeProxy);
 if(roofProxy)proxyMeshes.push(roofProxy);
 let countyMeshes=[],downtownHighMeshes=[],downtownLowMeshes=[],riverMeshes=[],riverEnvironmentMeshes=[];
 let riverBoundarySegments=0,riverBoundaryEdges=0;
 const riverSourceMaterials=new Set();
 let metadata=Object.freeze({state:'loading',sourceAssetCount:4,buildingProxySourceCount:proxyInfo.sourceCount,
  buildingProxyCount:proxyInfo.proxies.length,buildingProxyDrawCalls:proxyMeshes.length,
  invalidBuildingProxies:proxyInfo.invalidCount,nearDetailRadiusMeters:nearRadiusMeters,
  tileCount:regionalManifest.tiles.length,surveyAuthority:false,verticalDatumVerified:false});
 waterObserver=scene.onBeforeRenderObservable.add(()=>{
  if(!waterNormal||disposed)return;
  const delta=Math.min(.05,Math.max(0,scene.getEngine().getDeltaTime()/1000));
  waterNormal.uOffset=(waterNormal.uOffset+delta*.006)%1;
  waterNormal.vOffset=(waterNormal.vOffset+delta*.0038)%1;
 });
 const ready=(async()=>{
  const load=async(name,asset)=>{
   try{
    const result=await importVerifiedGlb(scene,asset,signal);
    if(signal?.aborted||disposed){disposeImport(result);return null;}
    imported[name]=result;return result;
   }catch(error){
    if(signal?.aborted)throw error;
    errors[name]=String(error?.message||error);return null;
   }
  };
  const [county,downtownHigh,downtownLow,rivers]=await Promise.all([
   load('poseyTerrain',ASSETS.poseyTerrain),load('downtownHigh',ASSETS.downtownHigh),
   load('downtownLow',ASSETS.downtownLow),load('rivers',ASSETS.rivers)
  ]);
  if(disposed||signal?.aborted)throw Error('regional world load cancelled');
  countyMeshes=liveMeshes(county);
  downtownHighMeshes=liveMeshes(downtownHigh);
  downtownLowMeshes=liveMeshes(downtownLow);
  riverMeshes=liveMeshes(rivers);
  for(const mesh of [...countyMeshes,...downtownHighMeshes,...downtownLowMeshes]){
   mesh.isPickable=false;mesh.receiveShadows=true;
   mesh.metadata={...(mesh.metadata||{}),gameArt:true,detailTier:'regional-terrain',
    verticalDatumVerified:false,surveyAuthority:false};
  }
  // Only the source-draped county terrain bypasses scene lighting. Downtown GLBs retain
  // their authored PBR response so facades and roofs react to the cinematic light rig.
  for(const material of county?.materials||[]){
   if(material instanceof PBRMaterial){material.unlit=true;material.roughness=1;material.metallic=0;}
  }
  activeDowntownLod=downtownHighMeshes.length?requestedDowntownLod:'low';
  if(!downtownLowMeshes.length)activeDowntownLod='high';
  for(const mesh of downtownHighMeshes)mesh.setEnabled(activeDowntownLod==='high');
  for(const mesh of downtownLowMeshes)mesh.setEnabled(activeDowntownLod==='low');
  for(const mesh of riverMeshes){
   if(mesh.material&&mesh.material!==waterMaterial)riverSourceMaterials.add(mesh.material);
   const positions=worldVertexPositions(mesh),indices=mesh.getIndices();
   prepareWaterMesh(mesh,waterMaterial);
   if(!positions||!indices)continue;
   const corridor=buildRiverCorridorGeometry(positions,indices);
   riverBoundaryEdges+=corridor.boundaryEdgeCount;
   riverBoundarySegments+=corridor.boundarySegmentCount;
   if(corridor.boundarySegmentCount>0){
    const bank=createRiverGeometryMesh(scene,mesh.name+'-continuous-game-bank',
     corridor.bankPositions,corridor.bankIndices,riverBankMaterial,corridor.bankColors,{
      detailTier:'regional-riverbank-ribbon',boundaryEdgeCount:corridor.boundaryEdgeCount,
      boundarySegmentCount:corridor.boundarySegmentCount,bankWidthMeters:corridor.bankWidthMeters,
      bankRiseMeters:corridor.bankRiseMeters,source:'Census TIGER/Line 2025 water-polygon boundary',
      geometryPolicy:'approximate fictional game-art shoreline'
     });
    const foam=createRiverGeometryMesh(scene,mesh.name+'-shore-foam',
     corridor.foamPositions,corridor.foamIndices,riverFoamMaterial,null,{
      detailTier:'regional-water-edge-foam',boundaryEdgeCount:corridor.boundaryEdgeCount,
      boundarySegmentCount:corridor.boundarySegmentCount,source:'procedural game-art water edge',
      geometryPolicy:'visual effect only; not a water-level or flow model'
     });
    if(bank)riverEnvironmentMeshes.push(bank);
    if(foam)riverEnvironmentMeshes.push(foam);
   }
  }
  const riverNames=[...new Set(riverMeshes.map(mesh=>mesh.name).filter(Boolean))];
  const requiredLoaded=countyMeshes.length>0&&(downtownHighMeshes.length>0||downtownLowMeshes.length>0)&&riverMeshes.length>0&&riverEnvironmentMeshes.length>0;
  metadata=Object.freeze({
   state:requiredLoaded?'loaded':'partial',
   sourceAssetCount:4,verifiedAssets:Object.keys(imported).filter(name=>imported[name]).length,
   countyTerrainMeshes:countyMeshes.length,downtownHighTerrainMeshes:downtownHighMeshes.length,
   downtownLowTerrainMeshes:downtownLowMeshes.length,activeDowntownLod,
   riverMeshes:riverMeshes.length,riverNames,
   riverEnvironmentMeshes:riverEnvironmentMeshes.length,riverBoundaryEdges,riverBoundarySegments,
   buildingProxySourceCount:proxyInfo.sourceCount,buildingProxyCount:proxyInfo.proxies.length,
   buildingProxyDrawCalls:proxyMeshes.length,invalidBuildingProxies:proxyInfo.invalidCount,
   nearDetailRadiusMeters:nearRadiusMeters,tileCount:regionalManifest.tiles.length,
   assetIntegrity:'Git blob SHA-1 verified before GLB decode',
   sourceData:[
    {provider:'USGS 3DEP',role:'Posey County and Mount Vernon game terrain'},
    {provider:'USGS imagery-only',role:'regional terrain drape'},
    {provider:'Indiana GIO',role:'2023 aerial and 2025 leaf-on downtown imagery'},
    {provider:'Census TIGER/Line 2025',role:'Ohio River, Wabash River and waterbody surfaces'},
    {provider:'Indiana GIO 2025',role:'building footprint-derived regional proxies'}
   ],
   geometryPolicy:'approximate game art; estimated building heights and water surfaces',
   season:activeSeason,weather:activeWeather,
   verticalDatumVerified:false,surveyAuthority:false,
   errors:Object.freeze({...errors})
  });
  return metadata;
 })();
 function setLod(resolution){
  if(disposed)return activeDowntownLod;
  const low=Number(resolution)<=65;
  requestedDowntownLod=low?'low':'high';
  activeDowntownLod=downtownHighMeshes.length?requestedDowntownLod:'low';
  if(!downtownLowMeshes.length)activeDowntownLod='high';
  for(const mesh of downtownHighMeshes)mesh.setEnabled(activeDowntownLod==='high');
  for(const mesh of downtownLowMeshes)mesh.setEnabled(activeDowntownLod==='low');
  return activeDowntownLod;
 }
 function dispose(){
  if(disposed)return;disposed=true;
  if(waterObserver)scene.onBeforeRenderObservable.remove(waterObserver);
  for(const mesh of proxyMeshes)mesh.dispose(false,false);
  for(const mesh of riverEnvironmentMeshes)mesh.dispose(false,false);
  riverEnvironmentMeshes=[];
  disposeImport(imported.poseyTerrain);disposeImport(imported.downtownHigh);
  disposeImport(imported.downtownLow);disposeImport(imported.rivers,false);
  for(const material of riverSourceMaterials)try{material.dispose(false,true);}catch{}
  riverSourceMaterials.clear();
  waterMaterial.dispose(false,false);riverBankMaterial.dispose(false,false);riverFoamMaterial.dispose(false,false);waterNormal.dispose();
  facadeMaterial.dispose(false,false);roofMaterial.dispose(false,false);
 }
 return Object.freeze({ready,setLod,setEnvironment,dispose,get metadata(){return metadata;},
  get riverMeshes(){return riverMeshes.length;},get riverMeshList(){return riverMeshes.slice();},
  get riverEnvironmentMeshes(){return riverEnvironmentMeshes.slice();},
  get tileMeshes(){return [...countyMeshes,...downtownHighMeshes,...downtownLowMeshes];},
  get buildingProxyMeshes(){return proxyMeshes.slice();},
  get buildingProxyCount(){return proxyInfo.proxies.length;}});
}
