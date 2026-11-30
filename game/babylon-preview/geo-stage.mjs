/** Source-derived downtown context with relative-height terrain, a project-original landmark and LOD4 facade art.
 * The Indiana GIO aerial raster is draped over local terrain; building heights remain artistic estimates.
 */
import {Mesh,VertexData,PBRMaterial,Texture,Color3,MeshBuilder,Vector3} from '@babylonjs/core';
import aerialUrl from '../reference/mount-vernon/overhead.jpg?url';
import roadsUrl from '../reference/mount-vernon/roads.geojson?url';
import buildingsUrl from '../reference/mount-vernon/buildings.geojson?url';
import registration from '../reference/mount-vernon/registration.json';
import anchors from '../reference/mount-vernon/landmark-anchors-receipt.json';
import {buildingMasses} from './building-masses.mjs';
import {aerialPlane,geographicLines} from './geo-scene.mjs';
import {buildRoadSurfaceGeometry,ROAD_ART_PROVENANCE} from './road-surfaces.mjs';
import {buildStreetFurnitureGeometry,STREET_FURNITURE_PROVENANCE} from './street-furniture.mjs';
import {buildMobilityFurnitureGeometry,MOBILITY_FURNITURE_PROVENANCE} from './mobility-furniture.mjs';
import {mountStreetSignText} from './street-sign-text.mjs';
import {mountTrafficSignals} from './traffic-signals.mjs';
import {buildRoadDetailsGeometry,ROAD_DETAILS_PROVENANCE} from './road-details.mjs';
import {loadVerifiedCourthouse} from './landmark-asset.mjs';
import {mountTerrainStage} from './terrain-stage.mjs';
import {mountRegionalWorld} from './regional-world.mjs';
import {mountVegetationStage} from './vegetation-stage.mjs';
import {mountExternalTownAssets} from './external-town-assets.mjs';
import {mountCourthouseInterior} from './courthouse-interior.mjs';
import {mountCourthouseGrounds} from './courthouse-grounds.mjs';
import {mountTownInteriors} from './town-interiors.mjs';
import {isGamePositionWalkable} from './gameplay.mjs';
import leafon2025Url from '../reference/mount-vernon/leafon-2025-overlay.png?url';
import leafon2025Receipt from '../reference/mount-vernon/leafon-2025-receipt.json';
import {FACADE_PBR_PROFILES,FACADE_PBR_SOURCE,worldAlignedUvs} from './facade-materials.mjs';
import bricksColorUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_Color.jpg?url';
import bricksNormalUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_NormalGL.jpg?url';
import bricksRoughnessUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_Roughness.jpg?url';
import concreteColorUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_Color.jpg?url';
import concreteNormalUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_NormalGL.jpg?url';
import concreteRoughnessUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_Roughness.jpg?url';
import woodColorUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_Color.jpg?url';
import woodNormalUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_NormalGL.jpg?url';
import woodRoughnessUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_Roughness.jpg?url';
import asphaltColorUrl from '../assets/external/imported/ambientcg/Asphalt033/Asphalt033_1K-JPG_Color.jpg?url';
import asphaltNormalUrl from '../assets/external/imported/ambientcg/Asphalt033/Asphalt033_1K-JPG_NormalGL.jpg?url';
import asphaltRoughnessUrl from '../assets/external/imported/ambientcg/Asphalt033/Asphalt033_1K-JPG_Roughness.jpg?url';

function appendChunked(chunks,sourcePositions,sourceIndices,vertexLimit=50000){
 if(!sourcePositions?.length||!sourceIndices?.length)return;
 const vertexCount=sourcePositions.length/3;
 let chunk=chunks.at(-1);
 if(!chunk||chunk.positions.length/3+vertexCount>vertexLimit){
  chunk={positions:[],indices:[],items:0};chunks.push(chunk);
 }
 const offset=chunk.positions.length/3;
 for(let i=0;i<sourcePositions.length;i++)chunk.positions.push(sourcePositions[i]);
 for(let i=0;i<sourceIndices.length;i++)chunk.indices.push(sourceIndices[i]+offset);
 chunk.items++;
}

export function mountGeographicStage(scene,{getTerrainResolution=()=>129}={}) {
 const origin=anchors.courthouse.centerWGS84,geometry=aerialPlane(registration.bboxReturnedWGS84,origin);
 const ground=new Mesh('Mount-Vernon-2023-aerial-game-reference',scene),vertices=new VertexData();
 vertices.positions=geometry.positions;vertices.indices=geometry.indices;vertices.uvs=geometry.uvs;
 vertices.normals=[0,1,0,0,1,0,0,1,0,0,1,0];vertices.applyToMesh(ground);
 const aerialTexture=new Texture(aerialUrl,scene);
 const material=new PBRMaterial('aerial-reference-material',scene);
 material.albedoTexture=aerialTexture;material.unlit=true;material.backFaceCulling=false;ground.material=material;
 ground.position.y=-40;
 const meshes=[ground],streetMeshes=[],buildingMeshes=[];
 const layerNames=['terrain','buildings','river','vegetation','courthouse','street-context','tiles','interiors'];
 const layerVisibility=new Map(layerNames.map(layer=>[layer,true]));
 let terrain=null,terrainError=null,interiors=null,townInteriors=null;
 const facadePalette={
  'red-brick':new Color3(1,.9,.88),
  'warm-brick':new Color3(1,.96,.91),
  'limestone':new Color3(1,1,1),
  'cream-stucco':new Color3(1,.98,.91),
  'painted-siding':new Color3(.82,.91,.85)
 };
 const facadeMaterials=Object.fromEntries(Object.entries(facadePalette).map(([style,color])=>{
  const facade=new PBRMaterial('downtown-facade-'+style,scene);
  facade.albedoColor=color;facade.roughness=.91;facade.metallic=.015;facade.backFaceCulling=false;
  return [style,facade];
 }));
 const facadeTextures=[];
 const facadeTextureUrls=Object.freeze({
  Bricks097:{color:bricksColorUrl,normal:bricksNormalUrl,roughness:bricksRoughnessUrl},
  Concrete049:{color:concreteColorUrl,normal:concreteNormalUrl,roughness:concreteRoughnessUrl},
  Wood099:{color:woodColorUrl,normal:woodNormalUrl,roughness:woodRoughnessUrl}
 });
 const facadeTextureSets=new Map();
 function makeFacadeTexture(url,name,gammaSpace){
  const texture=new Texture(url,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE);
  texture.name=name;texture.gammaSpace=gammaSpace;
  texture.wrapU=Texture.WRAP_ADDRESSMODE;texture.wrapV=Texture.WRAP_ADDRESSMODE;
  facadeTextures.push(texture);return texture;
 }
 for(const [style,profile] of Object.entries(FACADE_PBR_PROFILES)){
  let maps=facadeTextureSets.get(profile.set);
  if(!maps){
   const urls=facadeTextureUrls[profile.set];
   if(!urls)throw new Error('No bundled CC0 PBR texture set for '+profile.set);
   maps=Object.freeze({
    color:makeFacadeTexture(urls.color,profile.set+'-albedo',true),
    normal:makeFacadeTexture(urls.normal,profile.set+'-normal-gl',false),
    roughness:makeFacadeTexture(urls.roughness,profile.set+'-roughness',false)
   });
   facadeTextureSets.set(profile.set,maps);
  }
  const facade=facadeMaterials[style];
  facade.albedoColor=new Color3(...profile.tint);
  facade.albedoTexture=maps.color;
  facade.bumpTexture=maps.normal;
  facade.metallicTexture=maps.roughness;
  facade.useRoughnessFromMetallicTextureGreen=true;
  facade.useMetallnessFromMetallicTextureBlue=false;
  facade.roughness=.91;facade.metallic=.015;
  facade.metadata=Object.freeze({gameArt:true,publisher:FACADE_PBR_SOURCE.publisher,
   materialSet:profile.set,license:FACADE_PBR_SOURCE.license,
   tileMeters:profile.tileMeters,maps:FACADE_PBR_SOURCE.maps});
 }
 const facadeMaterialsMetadata=Object.freeze({
  state:'configured',publisher:FACADE_PBR_SOURCE.publisher,license:FACADE_PBR_SOURCE.license,
  uvProjection:'world-aligned-surface',
  materialCount:Object.keys(facadeMaterials).length,textureSetCount:facadeTextureSets.size,
  textureCount:facadeTextures.length,maps:FACADE_PBR_SOURCE.maps,
  materialSets:FACADE_PBR_SOURCE.materialSets,
  styles:Object.freeze(Object.fromEntries(Object.entries(FACADE_PBR_PROFILES).map(([style,profile])=>
   [style,Object.freeze({materialSet:profile.set,tileMeters:profile.tileMeters})]))),
  get readyTextureCount(){return facadeTextures.filter(texture=>texture.isReady()).length;}
 });
 const roadTextures=[];
 function makeRoadTexture(url,name,gammaSpace){
  const texture=new Texture(url,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE);
  texture.name=name;texture.gammaSpace=gammaSpace;
  texture.wrapU=Texture.WRAP_ADDRESSMODE;texture.wrapV=Texture.WRAP_ADDRESSMODE;
  roadTextures.push(texture);return texture;
 }
 const asphaltMaps={
  color:makeRoadTexture(asphaltColorUrl,'ambientCG-Asphalt033-color',true),
  normal:makeRoadTexture(asphaltNormalUrl,'ambientCG-Asphalt033-normalGL',false),
  roughness:makeRoadTexture(asphaltRoughnessUrl,'ambientCG-Asphalt033-roughness',false)
 };
 const concreteMaps=facadeTextureSets.get('Concrete049');
 const roadSurfaceMaterial=new PBRMaterial('mount-vernon-road-asphalt-pbr',scene);
 roadSurfaceMaterial.albedoColor=new Color3(1,1,1);
 roadSurfaceMaterial.albedoTexture=asphaltMaps.color;
 roadSurfaceMaterial.bumpTexture=asphaltMaps.normal;
 roadSurfaceMaterial.metallicTexture=asphaltMaps.roughness;
 roadSurfaceMaterial.useRoughnessFromMetallicTextureGreen=true;
 roadSurfaceMaterial.useMetallnessFromMetallicTextureBlue=false;
 roadSurfaceMaterial.roughness=.94;roadSurfaceMaterial.metallic=0;roadSurfaceMaterial.backFaceCulling=false;
 const sidewalkMaterial=new PBRMaterial('mount-vernon-sidewalk-concrete-pbr',scene);
 sidewalkMaterial.albedoColor=new Color3(.9,.89,.86);
 sidewalkMaterial.albedoTexture=concreteMaps.color;
 sidewalkMaterial.bumpTexture=concreteMaps.normal;
 sidewalkMaterial.metallicTexture=concreteMaps.roughness;
 sidewalkMaterial.useRoughnessFromMetallicTextureGreen=true;
 sidewalkMaterial.useMetallnessFromMetallicTextureBlue=false;
 sidewalkMaterial.roughness=.88;sidewalkMaterial.metallic=0;sidewalkMaterial.backFaceCulling=false;
 const curbMaterial=new PBRMaterial('mount-vernon-curb-concrete-pbr',scene);
 curbMaterial.albedoColor=new Color3(1,1,1);
 curbMaterial.albedoTexture=concreteMaps.color;
 curbMaterial.bumpTexture=concreteMaps.normal;
 curbMaterial.metallicTexture=concreteMaps.roughness;
 curbMaterial.useRoughnessFromMetallicTextureGreen=true;
 curbMaterial.useMetallnessFromMetallicTextureBlue=false;
 curbMaterial.roughness=.84;curbMaterial.metallic=0;curbMaterial.backFaceCulling=false;
 const roadMarkingMaterial=new PBRMaterial('mount-vernon-road-markings-pbr',scene);
 roadMarkingMaterial.albedoColor=new Color3(.91,.88,.77);
 roadMarkingMaterial.roughness=.9;roadMarkingMaterial.metallic=0;roadMarkingMaterial.backFaceCulling=false;
 const tactileMaterial=new PBRMaterial('mount-vernon-tactile-warning-pavers',scene);
 tactileMaterial.albedoColor=new Color3(.82,.62,.12);
 tactileMaterial.roughness=.94;tactileMaterial.metallic=0;tactileMaterial.backFaceCulling=false;
 const streetlightMaterial=new PBRMaterial('mount-vernon-streetlight-painted-metal',scene);
 streetlightMaterial.albedoColor=new Color3(.075,.09,.105);
 streetlightMaterial.metallic=.72;streetlightMaterial.roughness=.42;streetlightMaterial.backFaceCulling=false;
 const lampLensMaterial=new PBRMaterial('mount-vernon-streetlight-warm-lens',scene);
 lampLensMaterial.albedoColor=new Color3(1,.78,.42);
 lampLensMaterial.emissiveColor=new Color3(.9,.55,.2);
 lampLensMaterial.roughness=.28;lampLensMaterial.metallic=0;lampLensMaterial.backFaceCulling=false;
 const hydrantMaterial=new PBRMaterial('mount-vernon-fire-hydrant-red-enamel',scene);
 hydrantMaterial.albedoColor=new Color3(.72,.045,.025);
 hydrantMaterial.metallic=.12;hydrantMaterial.roughness=.48;hydrantMaterial.backFaceCulling=false;
 const streetSignMaterial=new PBRMaterial('mount-vernon-street-sign-green-enamel',scene);
 streetSignMaterial.albedoColor=new Color3(.025,.22,.105);
 streetSignMaterial.metallic=.08;streetSignMaterial.roughness=.5;streetSignMaterial.backFaceCulling=false;
 const parkingMeterMaterial=new PBRMaterial('mount-vernon-parking-meter-painted-metal',scene);
 parkingMeterMaterial.albedoColor=new Color3(.16,.19,.21);parkingMeterMaterial.metallic=.68;
 parkingMeterMaterial.roughness=.48;parkingMeterMaterial.backFaceCulling=false;
 const busStopMaterial=new PBRMaterial('mount-vernon-bus-shelter-metal-and-glass-frame',scene);
 busStopMaterial.albedoColor=new Color3(.17,.23,.27);busStopMaterial.metallic=.52;
 busStopMaterial.roughness=.42;busStopMaterial.backFaceCulling=false;
 const glass=new PBRMaterial('downtown-window-glass',scene);
 glass.albedoColor=new Color3(.12,.24,.32);glass.emissiveColor=new Color3(.018,.04,.055);
 glass.roughness=.24;glass.metallic=.08;glass.backFaceCulling=false;
 const trim=new PBRMaterial('downtown-lod4-architectural-trim',scene);
 trim.albedoColor=new Color3(.72,.67,.57);trim.roughness=.76;trim.metallic=.025;trim.backFaceCulling=false;
 const doors=new PBRMaterial('downtown-lod4-entry-wood',scene);
 doors.albedoColor=new Color3(.19,.095,.052);doors.roughness=.68;doors.metallic=.015;doors.backFaceCulling=false;
 const roofPalette={
  'asphalt-shingle':new Color3(.17,.18,.19),
  'slate':new Color3(.24,.27,.30),
  'metal':new Color3(.31,.37,.39),
  'clay-tile':new Color3(.48,.20,.14),
  'membrane':new Color3(.34,.36,.33)
 };
 const roofMaterials=Object.fromEntries(Object.entries(roofPalette).map(([kind,color])=>{
  const roof=new PBRMaterial('downtown-roof-'+kind,scene);
  roof.albedoColor=color;roof.roughness=kind==='metal'?.54:.88;
  roof.metallic=kind==='metal'?.32:.025;roof.backFaceCulling=false;
  return [kind,roof];
 }));
 const roofDetailMaterial=new PBRMaterial('downtown-roof-equipment',scene);
 roofDetailMaterial.albedoColor=new Color3(.35,.38,.39);
 roofDetailMaterial.roughness=.72;roofDetailMaterial.metallic=.28;roofDetailMaterial.backFaceCulling=false;
 const controller=new AbortController();
 let vegetation=null,externalStage=null,courthouseGrounds=null,streetFurnitureMetadata=null,roadDetailsMetadata=null;
 let streetSignTextStage=null,trafficSignalStage=null;
 let activeEnvironment={season:'summer',weather:'clear'};
 const regional=mountRegionalWorld(scene,{origin,signal:controller.signal,nearRadiusMeters:520});
 let courthouse=null,courthouseError=null;
 const courthouseReady=loadVerifiedCourthouse({scene,signal:controller.signal})
  .then(asset=>{courthouse=asset;applyLayerVisibility();return asset;})
  .catch(error=>{courthouseError=String(error?.message||error);return null;});
 const terrainReady=mountTerrainStage(scene,{origin,textureBounds:registration.bboxReturnedWGS84,aerialTexture,
  aerialOverlayUrl:leafon2025Url,aerialOverlayReceipt:leafon2025Receipt,
  signal:controller.signal,extentMeters:1600,resolution:getTerrainResolution()})
  .then(stage=>{terrain=stage;applyLayerVisibility();return stage;}).catch(error=>{terrainError=String(error?.message||error);return null;});
 function addLines(name,source,color,y){
  if(!source.length)return;
  const mesh=MeshBuilder.CreateLineSystem(name,{lines:source.map(points=>points.map(([x,_,z])=>new Vector3(x,(terrain?.heightAtLocal(x,z)??0)+y,z)))},scene);
  mesh.color=Color3.FromHexString(color);meshes.push(mesh);streetMeshes.push(mesh);applyLayerVisibility();
 }
 function drapePositions(source){
  const positions=Float32Array.from(source);
  if(terrain)for(let i=0;i<positions.length;i+=3)positions[i+1]+=(terrain.heightAtLocal(positions[i],positions[i+2])??0);
  return positions;
 }
 function densityForResolution(resolution){return resolution<=65?.25:resolution<=129?.5:resolution<=193?.8:1;}
 function collectLayerMeshes(layer){
  const selected=new Set();
  if(layer==='terrain'){
   if(ground)selected.add(ground);
   if(terrain?.mesh)selected.add(terrain.mesh);
   if(terrain?.overlayMesh)selected.add(terrain.overlayMesh);
  }
  if(layer==='buildings'){
   for(const mesh of buildingMeshes)selected.add(mesh);
   for(const mesh of regional.buildingProxyMeshes||[])selected.add(mesh);
   for(const mesh of externalStage?.meshes||[])selected.add(mesh);
  }
  if(layer==='river'){
   for(const mesh of regional.riverMeshList||[])selected.add(mesh);
   for(const mesh of regional.riverEnvironmentMeshes||[])selected.add(mesh);
  }
  if(layer==='vegetation')for(const mesh of vegetation?.meshes||[])selected.add(mesh);
  if(layer==='courthouse'){
   for(const mesh of courthouse?.meshes||[])selected.add(mesh);
   for(const mesh of courthouseGrounds?.meshes||[])selected.add(mesh);
  }
  if(layer==='street-context')for(const mesh of streetMeshes)selected.add(mesh);
  if(layer==='tiles')for(const mesh of regional.tileMeshes||[])selected.add(mesh);
  if(layer==='interiors'){
   for(const mesh of interiors?.meshes||[])selected.add(mesh);
   for(const mesh of townInteriors?.meshes||[])selected.add(mesh);
  }
  return [...selected];
 }
 function setLayerVisible(layer,visible){
  if(!layerVisibility.has(layer))return {reason:'unknown world layer',count:0};
  const state=Boolean(visible);layerVisibility.set(layer,state);
  const selected=collectLayerMeshes(layer);
  if(layer==='interiors'){
   interiors?.setVisible?.(state);townInteriors?.setVisible?.(state);
  }else for(const mesh of selected)mesh.setEnabled(state);
  return {count:selected.length,visible:state};
 }
 function setEnvironment({season=activeEnvironment.season,weather=activeEnvironment.weather}={}){
  if(!['spring','summer','autumn','winter'].includes(season)||
     !['clear','rain','mist'].includes(weather))return {result:'invalid'};
  activeEnvironment={season,weather};
  const foliage=vegetation?.setSeason?.(season)??false;
  const water=regional.setEnvironment?.({season,weather})??false;
  return Object.freeze({result:'updated',season,weather,foliage,water});
 }
 function applyLayerVisibility(){
  for(const [layer,visible] of layerVisibility)setLayerVisible(layer,visible);
 }

function mountSurfaceBatches(prefix,batch,assignedMaterial,detailTier){
  for(let i=0;i<(batch?.chunks?.length||0);i++){
   const chunk=batch.chunks[i],mesh=new Mesh(prefix+'-'+i,scene),data=new VertexData();
   data.positions=chunk.positions;data.indices=chunk.indices;data.uvs=chunk.uvs;data.normals=[];
   VertexData.ComputeNormals(data.positions,data.indices,data.normals);data.applyToMesh(mesh);
   mesh.material=assignedMaterial;mesh.isPickable=false;mesh.receiveShadows=true;
   mesh.metadata={gameArt:true,layer:'street-context',detailTier,quadCount:chunk.items,
    vertexCount:chunk.positions.length/3,provenance:ROAD_ART_PROVENANCE};
   meshes.push(mesh);streetMeshes.push(mesh);
  }
 }
 function mountFurnitureBatch(name,batch,assignedMaterial,detailTier){
  if(!batch?.indices?.length)return null;
  const mesh=new Mesh(name,scene),data=new VertexData();
  data.positions=batch.positions;data.indices=batch.indices;data.normals=[];
  VertexData.ComputeNormals(data.positions,data.indices,data.normals);data.applyToMesh(mesh);
  mesh.material=assignedMaterial;mesh.isPickable=false;mesh.receiveShadows=true;
  mesh.metadata={gameArt:true,layer:'street-context',detailTier,
   vertexCount:batch.positions.length/3,itemPrimitiveCount:batch.items,
   provenance:STREET_FURNITURE_PROVENANCE};
  meshes.push(mesh);streetMeshes.push(mesh);applyLayerVisibility();
  return mesh;
 }
 function mountDetailBatch(name,batch,assignedMaterial,detailTier){
  if(!batch?.indices?.length)return null;
  const mesh=new Mesh(name,scene),data=new VertexData();
  data.positions=batch.positions;data.indices=batch.indices;data.normals=[];
  VertexData.ComputeNormals(data.positions,data.indices,data.normals);data.applyToMesh(mesh);
  mesh.material=assignedMaterial;mesh.isPickable=false;mesh.receiveShadows=true;
  mesh.metadata={gameArt:true,layer:'street-context',detailTier,
   vertexCount:batch.positions.length/3,itemPrimitiveCount:batch.items,
   provenance:ROAD_DETAILS_PROVENANCE};
  meshes.push(mesh);streetMeshes.push(mesh);applyLayerVisibility();
  return mesh;
 }
 function mountChunks(prefix,chunks,assignedMaterial,detailTier,uvOptions=null){
  for(let i=0;i<chunks.length;i++){
   const chunk=chunks[i],mesh=new Mesh(prefix+'-'+i,scene),data=new VertexData();
   data.positions=drapePositions(chunk.positions);data.indices=chunk.indices;data.normals=[];
   VertexData.ComputeNormals(data.positions,data.indices,data.normals);
   if(uvOptions)data.uvs=worldAlignedUvs(data.positions,data.normals,uvOptions);
   data.applyToMesh(mesh);
   mesh.material=assignedMaterial;mesh.metadata={gameArt:true,detailTier,buildingCount:chunk.items,
    vertexCount:chunk.positions.length/3,uvProjection:uvOptions?'world-aligned-surface':'none',
    provenance:'artistic-estimated-height-and-generated-LOD4-detail'};
   meshes.push(mesh);buildingMeshes.push(mesh);applyLayerVisibility();
  }
 }
 addLines('courthouse-source-footprint-art-overlay',
  geographicLines({features:[{geometry:{type:'LineString',coordinates:anchors.courthouse.sourceFootprintRingWGS84}}]},
   origin,{radiusMeters:500,maxLines:2}),'#ffe28b',.5);
 const ready=Promise.all([
  fetch(roadsUrl,{signal:controller.signal}),
  fetch(buildingsUrl,{signal:controller.signal}),
  courthouseReady,
  terrainReady,
  regional.ready
 ]).then(async ([roadsResponse,buildingsResponse,,terrainInfo,regionalInfo])=>{
  if(roadsResponse.status<200||roadsResponse.status>=300||
     buildingsResponse.status<200||buildingsResponse.status>=300)
   throw Error('source GeoJSON request failed');
  const [roads,buildings]=await Promise.all([roadsResponse.json(),buildingsResponse.json()]);
  if(controller.signal.aborted){
   courthouse?.dispose();courthouse=null;
   return {state:'cancelled'};
  }
  const roadLines=geographicLines(roads,origin,{radiusMeters:500,maxLines:250,maxVertices:9500});
  const buildingLines=geographicLines(buildings,origin,{radiusMeters:500,maxLines:500,maxVertices:14000});
  const roadSurfaces=buildRoadSurfaceGeometry(roads,origin,terrain?.heightAtLocal??(()=>0),{
   radiusMeters:500,maxFeatures:180,maxCenterlineVertices:4200,maxGeneratedVertices:90000,terrainDraped:Boolean(terrain)
  });
  const roadSurfaceMetadata=Object.freeze({
   ...roadSurfaces.metadata,roadMaterial:'ambientCG Asphalt033',roadLicense:'CC0-1.0',
   asphaltTextureCount:roadTextures.length,
   asphaltReadyTextureCount:roadTextures.filter(texture=>texture.isReady()).length,
   sidewalkMaterial:'ambientCG Concrete049',sidewalkTextureReuse:true
  });
  mountSurfaceBatches('Mount-Vernon-3D-asphalt-road',roadSurfaces.road,roadSurfaceMaterial,'3D-terrain-draped-asphalt');
  mountSurfaceBatches('Mount-Vernon-3D-concrete-sidewalk',roadSurfaces.sidewalk,sidewalkMaterial,'3D-raised-sidewalk');
  mountSurfaceBatches('Mount-Vernon-3D-curb-and-gutter',roadSurfaces.curb,curbMaterial,'3D-curb-and-gutter');
  mountSurfaceBatches('Mount-Vernon-3D-road-markings',roadSurfaces.markings,roadMarkingMaterial,'3D-road-markings');
  const streetFurniture=buildStreetFurnitureGeometry(roads,origin,terrain?.heightAtLocal??(()=>0),{
   radiusMeters:500,maxFeatures:180,maxStreetlights:48,maxHydrants:28,maxSigns:24,maxGeneratedVertices:24000
  });
  mountFurnitureBatch('Mount-Vernon-3D-streetlights',streetFurniture.batches.streetlights,streetlightMaterial,'3D-roadside-streetlights');
  mountFurnitureBatch('Mount-Vernon-3D-streetlight-lenses',streetFurniture.batches.lampLenses,lampLensMaterial,'3D-emissive-streetlight-lenses');
  mountFurnitureBatch('Mount-Vernon-3D-fire-hydrants',streetFurniture.batches.hydrants,hydrantMaterial,'3D-fire-hydrants');
  mountFurnitureBatch('Mount-Vernon-3D-street-name-signs',streetFurniture.batches.streetSigns,streetSignMaterial,'3D-street-name-signs');
  mountFurnitureBatch('Mount-Vernon-3D-street-sign-frames',streetFurniture.batches.signFrames,roadMarkingMaterial,'3D-reflective-street-sign-frames');
  streetSignTextStage=mountStreetSignText(scene,streetFurniture.placements.streetSigns,terrain?.heightAtLocal??(()=>0),{maxSigns:24});
  streetMeshes.push(...streetSignTextStage.meshes);
  const mobilityFurniture=buildMobilityFurnitureGeometry(streetFurniture.placements.streetSigns,
   terrain?.heightAtLocal??(()=>0),{maxParkingMeters:48,maxBusStops:12,maxGeneratedVertices:12000});
  mountFurnitureBatch('Mount-Vernon-3D-parking-meters',mobilityFurniture.batches.parkingMeters,parkingMeterMaterial,'3D-parking-meters');
  mountFurnitureBatch('Mount-Vernon-3D-bus-shelters',mobilityFurniture.batches.busStops,busStopMaterial,'3D-accessible-bus-shelters');
  streetFurnitureMetadata=Object.freeze({
   ...streetFurniture.metadata,
   parkingMeterCount:mobilityFurniture.metadata.parkingMeterCount,
   busStopCount:mobilityFurniture.metadata.busStopCount,
   busStopBenchCount:mobilityFurniture.metadata.busStopBenchCount,
   busStopClearApproachWidthMeters:mobilityFurniture.metadata.clearApproachWidthMeters,
   mobilityFurniture:mobilityFurniture.metadata,
   parkingMeterMaterial:'project-original painted steel',
   busStopMaterial:'project-original painted steel and glazing',
   mobilityProvenance:MOBILITY_FURNITURE_PROVENANCE,
   streetlightMaterial:'project-original painted steel',
   lampLensMaterial:'project-original warm emissive glass',
   hydrantMaterial:'project-original red enamel',
   streetSignMaterial:'project-original green enamel',
   readableStreetSignText:streetSignTextStage.metadata,
   provenance:STREET_FURNITURE_PROVENANCE
  });
  const roadDetails=buildRoadDetailsGeometry(roads,origin,terrain?.heightAtLocal??(()=>0),{
   radiusMeters:500,maxFeatures:180,maxSegments:1800,cellSize:36,maxCandidatePairs:120000,
   maxIntersections:18,maxCrosswalkSets:64,maxParkingStalls:36,maxGeneratedVertices:32000
  });
  trafficSignalStage=mountTrafficSignals(scene,roadDetails.intersections,terrain?.heightAtLocal??(()=>0),{maxIntersections:12});
  streetMeshes.push(...trafficSignalStage.meshes);
  const roadDetailMeshes=[
   mountDetailBatch('Mount-Vernon-3D-zebra-crosswalks',roadDetails.batches.crosswalks,roadMarkingMaterial,'3D-zebra-crosswalks'),
   mountDetailBatch('Mount-Vernon-3D-parallel-parking-stalls',roadDetails.batches.parking,roadMarkingMaterial,'3D-parallel-parking-stalls'),
   mountDetailBatch('Mount-Vernon-3D-curb-cut-ramps',roadDetails.batches.curbRamps,sidewalkMaterial,'3D-curb-cut-ramps'),
   mountDetailBatch('Mount-Vernon-3D-tactile-warning-pads',roadDetails.batches.tactile,tactileMaterial,'3D-tactile-warning-pads')
  ].filter(Boolean);
  roadDetailsMetadata=Object.freeze({...roadDetails.metadata,
   trafficSignalIntersections:trafficSignalStage.metadata.intersectionCount,
   trafficSignalHeads:trafficSignalStage.metadata.signalHeadCount,
   mountedMeshCount:roadDetailMeshes.length,
   mountedMeshNames:Object.freeze(roadDetailMeshes.map(mesh=>mesh.name)),
   markingMaterial:'project-original high-visibility road paint',
   curbRampMaterial:'ambientCG Concrete049',tactileMaterial:'project-original warning-paver ochre',
   provenance:ROAD_DETAILS_PROVENANCE
  });
  addLines('downtown-footprint-and-block-outline-context',buildingLines,'#bca28a',.32);
  if(terrain){
   vegetation=mountVegetationStage(scene,{
    origin,roadLines,riverMeshes:regional.riverMeshList,buildingFeatures:buildings.features,
    heightAtLocal:terrain.heightAtLocal,density:densityForResolution(getTerrainResolution()),maxTrees:120
   });
   vegetation.setSeason(activeEnvironment.season);
   applyLayerVisibility();
  }
  interiors=mountCourthouseInterior(scene,{heightAtLocal:terrain?.heightAtLocal??(()=>0)});
  courthouseGrounds=mountCourthouseGrounds(scene,{heightAtLocal:terrain?.heightAtLocal??(()=>0)});
  applyLayerVisibility();
  externalStage=mountExternalTownAssets(scene,{
   features:buildings.features,origin,terrainHeightAtLocal:terrain?.heightAtLocal??(()=>0),
   signal:controller.signal,excludeObjectIds:courthouse?[anchors.courthouse.footprintObjectID]:[]
  });
  const externalTownAssets=await externalStage.ready;
  townInteriors=mountTownInteriors(scene,{
   assets:externalTownAssets.assets||[],externalStage,
   heightAtLocal:terrain?.heightAtLocal??(()=>0),canStandAt:isGamePositionWalkable
  });
  applyLayerVisibility();
  const masses=buildingMasses(buildings,origin,{
   excludeObjectIds:[...(courthouse?[anchors.courthouse.footprintObjectID]:[]),...(externalTownAssets.footprintObjectIds||[])]
  });
  const facadeChunks=new Map(),windowChunks=[],detailChunks=[],doorChunks=[],roofChunks=new Map(),roofDetailChunks=[];
  let windowCount=0,detailBoxCount=0,entryDoorCount=0,roofAssemblyCount=0,roofFeatureCount=0;
  const roofStyleCounts=Object.create(null),roofFeatureTypes=Object.create(null);
  for(const mass of masses){
   let chunks=facadeChunks.get(mass.facadeStyle);
   if(!chunks){chunks=[];facadeChunks.set(mass.facadeStyle,chunks);}
   appendChunked(chunks,mass.positions,mass.indices);
   appendChunked(windowChunks,mass.windows?.positions,mass.windows?.indices);
   appendChunked(detailChunks,mass.detail?.positions,mass.detail?.indices);
   appendChunked(doorChunks,mass.doors?.positions,mass.doors?.indices);
   let roofGroup=roofChunks.get(mass.roof.material);
   if(!roofGroup){roofGroup=[];roofChunks.set(mass.roof.material,roofGroup);}
   appendChunked(roofGroup,mass.roof.positions,mass.roof.indices);
   appendChunked(roofDetailChunks,mass.roof.details?.positions,mass.roof.details?.indices);
   windowCount+=mass.windows?.indices?.length/6||0;
   detailBoxCount+=mass.detail?.boxCount||0;
   entryDoorCount+=mass.doors?.boxCount||0;
   roofAssemblyCount++;
   roofFeatureCount+=mass.roof.details?.boxCount||0;
   roofStyleCounts[mass.roof.style]=(roofStyleCounts[mass.roof.style]||0)+1;
   for(const [feature,count] of Object.entries(mass.roof.features||{}))
    roofFeatureTypes[feature]=(roofFeatureTypes[feature]||0)+count;
  }
  for(const [style,chunks] of facadeChunks){
   const profile=FACADE_PBR_PROFILES[style];
   mountChunks('downtown-artistic-building-'+style,chunks,
    facadeMaterials[style]||facadeMaterials['warm-brick'],'LOD4-exterior',
    profile?{tileMeters:profile.tileMeters}:null);
  }
  mountChunks('downtown-window-detail-batch',windowChunks,glass,'LOD4-glazing');
  mountChunks('downtown-lod4-facade-trim',detailChunks,trim,'LOD4-cornices-pilasters-frames');
  mountChunks('downtown-lod4-entry-doors',doorChunks,doors,'LOD4-entry-doors');
  for(const [kind,chunks] of roofChunks)
   mountChunks('downtown-lod4-roof-'+kind,chunks,roofMaterials[kind]||roofMaterials['asphalt-shingle'],'LOD4-roof-'+kind);
  mountChunks('downtown-lod4-roof-equipment',roofDetailChunks,roofDetailMaterial,'LOD4-roof-equipment');
  applyLayerVisibility();
  const landmarkState=courthouse?Object.freeze({
   state:'loaded',
   asset:'courthouse.glb',
   sha256:courthouse.asset.sha256,
   meshCount:courthouse.meshes.length,
   footprintObjectID:courthouse.asset.footprintObjectID,
   heightEvidence:courthouse.asset.heightEvidence,
   nominalMaxHeightMeters:courthouse.asset.nominalMaxHeightMeters,
   surveyAuthority:false
  }):Object.freeze({state:'fallback-extrusion',error:courthouseError||'asset-unavailable'});
  return Object.freeze({state:'source-plotted',roadSegments:roadLines.length,roadSurfaces:roadSurfaceMetadata,streetFurniture:streetFurnitureMetadata,streetSignText:streetSignTextStage?.metadata??null,trafficSignals:trafficSignalStage?.metadata??null,roadDetails:roadDetailsMetadata,buildingOutlines:buildingLines.length,
   artisticBuildings:masses.length,estimatedFacadeWindows:windowCount,facadeDetailBoxes:detailBoxCount,
   facadeMaterials:facadeMaterialsMetadata,
   entryDoors:entryDoorCount,facadeDrawBatches:[...facadeChunks.values()].reduce((sum,chunks)=>sum+chunks.length,0),
   roofAssemblies:roofAssemblyCount,roofFeatures:roofFeatureCount,roofStyles:Object.freeze({...roofStyleCounts}),
   roofFeatureTypes:Object.freeze({...roofFeatureTypes}),
   roofDrawBatches:[...roofChunks.values()].reduce((sum,chunks)=>sum+chunks.length,0),
   sourceImageryYear:2023,newestImageryYear:terrain?.metadata?.newestImageryYear??2023,
   leafon2025Overlay:terrain?.metadata?.leafon2025Overlay??null,regionalWorld:regionalInfo,
   vegetation:vegetation?.metadata??Object.freeze({state:'unavailable',treeCount:0,surveyAuthority:false}),courthouse:landmarkState,
   interiors:interiors?.metadata??Object.freeze({state:'unavailable',enterable:false,surveyAuthority:false}),
   courthouseGrounds:courthouseGrounds?.metadata??Object.freeze({state:'unavailable',surveyAuthority:false}),
   townInteriors:townInteriors?.metadata??Object.freeze({state:'unavailable',roomCount:0,enterableCount:0,surveyAuthority:false}),
   externalTownAssets,
   horizontalCRS:'EPSG:4326',verticalDatumVerified:false,registered3DTiles:0,
   terrain:terrain?.metadata||Object.freeze({state:'unavailable',error:terrainError||'heightmap-unavailable',surveyAuthority:false,verticalDatumVerified:false}),
   note:'Approximate game-art terrain, batched LOD4 facade geometry and a project-original landmark; no survey authority'});
 });
 const environmentListener=event=>setEnvironment(event?.detail||{});
 if(typeof window!=='undefined')window.addEventListener('river-valley-environment-change',environmentListener);
 return Object.freeze({
  ready,setEnvironment,
  get courthouse(){return courthouse;},get terrain(){return terrain;},
  setTerrainResolution(value){const result=terrain?.setResolution(value)??0;regional.setLod(value);vegetation?.setDensity(densityForResolution(value));return result;},
  get vegetation(){return vegetation;},get interiors(){return interiors;},get townInteriors(){return townInteriors;},
  get interiorManager(){return Object.freeze({
   prompt(position){return townInteriors?.prompt(position)||interiors?.prompt(position)||null;},
   interact(position){const town=townInteriors?.interact(position);return town?.handled?town:(interiors?.interact(position)||Object.freeze({handled:false}));},
   setVisible(value){interiors?.setVisible?.(value);townInteriors?.setVisible?.(value);}
  });},get courthouseGrounds(){return courthouseGrounds;},
  setLayerVisible,
  get layerVisibility(){return Object.fromEntries(layerVisibility);},
  dispose(){
   if(typeof window!=='undefined')window.removeEventListener('river-valley-environment-change',environmentListener);
   controller.abort();
   externalStage?.dispose();
   for(const mesh of meshes)mesh.dispose();
   streetSignTextStage?.dispose();trafficSignalStage?.dispose();
   terrain?.dispose();regional.dispose();vegetation?.dispose();interiors?.dispose();townInteriors?.dispose();courthouseGrounds?.dispose();courthouse?.dispose();material.dispose();aerialTexture.dispose();
   for(const facade of Object.values(facadeMaterials))facade.dispose();
   facadeTextures.forEach(texture=>texture.dispose());
   for(const roof of Object.values(roofMaterials))roof.dispose();
   roadSurfaceMaterial.dispose();sidewalkMaterial.dispose();curbMaterial.dispose();roadMarkingMaterial.dispose();
   streetlightMaterial.dispose();lampLensMaterial.dispose();hydrantMaterial.dispose();streetSignMaterial.dispose();
   parkingMeterMaterial.dispose();busStopMaterial.dispose();tactileMaterial.dispose();
   roadTextures.forEach(texture=>texture.dispose());
   roofDetailMaterial.dispose();
   glass.dispose();trim.dispose();doors.dispose();
  }
 });
}
