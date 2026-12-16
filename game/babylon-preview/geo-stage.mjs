/** Full-town Mount Vernon world on real data (MV_DATA + MV_PLATFORM packs):
 * 200x200 DEM terrain with graded NAIP, all 4,429 platform-height buildings
 * as per-tile thin instances, and 719 OSM roads at true class widths.
 * The 1.6 km slice patch, the artistic LOD4 building masses and the
 * GeoJSON road ribbons they replaced are gone; the courthouse GLB, its
 * grounds/interiors, vegetation and regional layers are kept.
 */
import {Mesh,VertexData,PBRMaterial,Texture,Color3,MeshBuilder,Vector3} from '@babylonjs/core';
import {mountMvWorld} from './mv-world.mjs';
import roadsUrl from '../reference/mount-vernon/roads.geojson?url';
import buildingsUrl from '../reference/mount-vernon/buildings.geojson?url';
import anchors from '../reference/mount-vernon/landmark-anchors-receipt.json';
import {geographicLines} from './geo-scene.mjs';
import {buildStreetFurnitureGeometry,STREET_FURNITURE_PROVENANCE} from './street-furniture.mjs';
import {buildMobilityFurnitureGeometry,MOBILITY_FURNITURE_PROVENANCE} from './mobility-furniture.mjs';
import {mountStreetSignText} from './street-sign-text.mjs';
import {mountTrafficSignals} from './traffic-signals.mjs';
import {buildRoadDetailsGeometry,ROAD_DETAILS_PROVENANCE} from './road-details.mjs';
import {loadVerifiedCourthouse} from './landmark-asset.mjs';
import {mountRegionalWorld} from './regional-world.mjs';
import {mountVegetationStage} from './vegetation-stage.mjs';
import {mountExternalTownAssets} from './external-town-assets.mjs';
import {mountCourthouseInterior} from './courthouse-interior.mjs';
import {mountCourthouseGrounds} from './courthouse-grounds.mjs';
import {mountTownInteriors} from './town-interiors.mjs';
import {isGamePositionWalkable} from './gameplay.mjs';
import {applyTextureLodHints} from './mesh-lod.mjs';
import {FACADE_PBR_PROFILES,FACADE_PBR_SOURCE,worldAlignedUvs} from './facade-materials.mjs';
import bricksColorUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_Color.jpg?url';
import bricksNormalUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_NormalGL.jpg?url';
import bricksRoughnessUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_Roughness.jpg?url';
import bricksAoUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_AmbientOcclusion.jpg?url';
import concreteColorUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_Color.jpg?url';
import concreteNormalUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_NormalGL.jpg?url';
import concreteRoughnessUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_Roughness.jpg?url';
import concreteAoUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_AmbientOcclusion.jpg?url';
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

export function mountGeographicStage(scene,{getTerrainResolution=()=>129,onProgress=null,lowDetail=false}={}) {
 const origin=anchors.courthouse.centerWGS84;
 const meshes=[],streetMeshes=[],buildingMeshes=[];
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
  Bricks097:{color:bricksColorUrl,normal:bricksNormalUrl,roughness:bricksRoughnessUrl,ao:bricksAoUrl},
  Concrete049:{color:concreteColorUrl,normal:concreteNormalUrl,roughness:concreteRoughnessUrl,ao:concreteAoUrl},
  Wood099:{color:woodColorUrl,normal:woodNormalUrl,roughness:woodRoughnessUrl}
 });
 const facadeTextureSets=new Map();
 function makeFacadeTexture(url,name,gammaSpace){
  const texture=new Texture(url,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE);
  texture.name=name;texture.gammaSpace=gammaSpace;
  texture.wrapU=Texture.WRAP_ADDRESSMODE;texture.wrapV=Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel=8;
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
    roughness:makeFacadeTexture(urls.roughness,profile.set+'-roughness',false),
    ao:urls.ao?makeFacadeTexture(urls.ao,profile.set+'-ambient-occlusion',false):null
   });
   facadeTextureSets.set(profile.set,maps);
  }
  const facade=facadeMaterials[style];
  facade.albedoColor=new Color3(...profile.tint);
  facade.albedoTexture=maps.color;
  facade.bumpTexture=maps.normal;
  facade.bumpTexture.level=profile.normalStrength;
  facade.ambientTexture=maps.ao;
  facade.useAmbientInGrayScale=true;
  facade.ambientTextureStrength=maps.ao ? 0.72 : 0;
  facade.metallicTexture=maps.roughness;
  facade.useRoughnessFromMetallicTextureGreen=true;
  facade.useMetallnessFromMetallicTextureBlue=false;
  facade.roughness=profile.roughness;facade.metallic=profile.metallic;
  facade.metadata=Object.freeze({gameArt:true,publisher:FACADE_PBR_SOURCE.publisher,
   materialSet:profile.set,license:FACADE_PBR_SOURCE.license,
   tileMeters:profile.tileMeters,roughness:profile.roughness,metallic:profile.metallic,
   normalStrength:profile.normalStrength,maps:FACADE_PBR_SOURCE.maps});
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
 const terrainReady=mountMvWorld(scene,{signal:controller.signal,onProgress,lowDetail})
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
   for(const mesh of terrain?.terrain?.tileMeshes||[])selected.add(mesh);
   for(const mesh of terrain?.meshes||[]){
    if(mesh.name.startsWith('mv-terrain-skirt')||mesh.name.startsWith('mv-far-ground'))selected.add(mesh);
   }
  }
  if(layer==='buildings'){
   for(const mesh of terrain?.buildings?.meshes||[])selected.add(mesh);
   for(const mesh of regional.buildingProxyMeshes||[])selected.add(mesh);
   for(const mesh of externalStage?.meshes||[])selected.add(mesh);
  }
  if(layer==='river'){
   for(const mesh of regional.riverMeshList||[])selected.add(mesh);
   for(const mesh of regional.riverEnvironmentMeshes||[])selected.add(mesh);
   for(const mesh of terrain?.terrain?.waterMeshes||[])selected.add(mesh);
  }
  if(layer==='vegetation')for(const mesh of vegetation?.meshes||[])selected.add(mesh);
  if(layer==='courthouse'){
   for(const mesh of courthouse?.meshes||[])selected.add(mesh);
   for(const mesh of courthouseGrounds?.meshes||[])selected.add(mesh);
  }
  if(layer==='street-context'){
   for(const mesh of streetMeshes)selected.add(mesh);
   for(const mesh of terrain?.roads?.meshes||[])selected.add(mesh);
  }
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
  // Roads are the MV world ribbons (true OSM class widths); the old
  // GeoJSON road-surface batches were removed with the 1.6 km slice.
  const roadSurfaceMetadata=terrain?.roads?.metadata??Object.freeze({state:'unavailable',surveyAuthority:false});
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
  // Keep the MV extrusion from doubling up with the models that stand on
  // the same footprint: the courthouse GLB at the origin, and the six CC0
  // external-town GLBs at their chosen footprint centres.
  const hidePoints = [[0, 0]];
  for (const asset of externalTownAssets.assets || []) hidePoints.push([asset.centerX, asset.centerZ]);
  const mvHidden = terrain?.buildings?.hideNear?.(hidePoints, 5) || {hiddenBuildings: 0, hiddenInstances: 0};
  // Buildings are the MV world thin instances (all 4,429 platform-height
  // footprints); the artistic LOD4 building masses were removed with the
  // 1.6 km slice. The LOD4 facade material library above stays bound for
  // the courthouse and art-library surfaces.
  const mvBuildings=terrain?.buildings?.metadata??Object.freeze({state:'unavailable',buildingCount:0,surveyAuthority:false});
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
   mvBuildings,mvBuildingCount:mvBuildings.buildingCount??0,mvBuildingDrawCalls:mvBuildings.drawCalls??0,
   mvHouseLike:mvBuildings.houseLike??0,mvRoofSkins:mvBuildings.roofSkins??null,
   mvHiddenBuildings:mvHidden.hiddenBuildings,mvHiddenInstances:mvHidden.hiddenInstances,
   facadeMaterials:facadeMaterialsMetadata,
   sourceImageryYear:'NAIP (v57 pack; year not recorded in pack)',newestImageryYear:null,
   leafon2025Overlay:null,regionalWorld:regionalInfo,
   vegetation:vegetation?.metadata??Object.freeze({state:'unavailable',treeCount:0,surveyAuthority:false}),courthouse:landmarkState,
   interiors:interiors?.metadata??Object.freeze({state:'unavailable',enterable:false,surveyAuthority:false}),
   courthouseGrounds:courthouseGrounds?.metadata??Object.freeze({state:'unavailable',surveyAuthority:false}),
   townInteriors:townInteriors?.metadata??Object.freeze({state:'unavailable',roomCount:0,enterableCount:0,surveyAuthority:false}),
   externalTownAssets,
   horizontalCRS:'EPSG:4326',verticalDatumVerified:false,registered3DTiles:0,
   // The geography's terrain is the TERRAIN metadata (DEM/NAIP: state,
   // heightRangeMeters, imageryReady, sourceGridResolution) — the shape
   // the acceptance suite expects. The MV world's metadata (which nests
   // the terrain metadata under .terrain) stays available as mvWorld.
   terrain:terrain?.metadata?.terrain||Object.freeze({state:'unavailable',error:terrainError||'mv-world-unavailable',surveyAuthority:false,verticalDatumVerified:false}),
   mvWorld:terrain?.metadata||null,
   note:'Full-town MV real-data world (200x200 DEM, 4,429 platform-height buildings, 719 OSM roads) with a project-original landmark; no survey authority'});
 });
 const environmentListener=event=>setEnvironment(event?.detail||{});
 if(typeof window!=='undefined')window.addEventListener('river-valley-environment-change',environmentListener);
 return Object.freeze({
  ready,setEnvironment,
  get courthouse(){return courthouse;},get terrain(){return terrain;},
  // Surface the MV-world failure instead of swallowing it: main.js
  // reports it on qa and on the loading screen (Row 35 honesty).
  get terrainError(){return terrainError;},
  // The tile LOD manager lives on the MV-world buildings handle; main.js
  // drives it via geography.buildings.updateLod on a 500 ms cadence.
  // (Phase 3 wiring fix: this getter was missing, so updateLod never ran
  // and every tile stayed in full detail — the LOD shells never activated.)
  get buildings(){return terrain?.buildings;},
  setTerrainResolution(value){const result=terrain?.setResolution(value)??0;regional.setLod(value);vegetation?.setDensity(densityForResolution(value));return result;},
  setWaterSurfaceElevationMeters(stageMeters,originNavd88Meters,transformationReceipt){
   if(!terrain)throw new Error('Mount Vernon terrain is not ready');
   return terrain.setWaterSurfaceElevationMeters(stageMeters,originNavd88Meters,transformationReceipt);
  },
  resetWaterSurface(){return terrain?.resetWaterSurface?.()??Object.freeze({state:'unavailable'});},
  setTextureQuality(rung=4){
   const level=Math.max(0,Math.min(10,Math.round(Number(rung)||0)));
   const anisotropic=level<=2?16:level<=4?12:level<=6?8:level<=8?4:2;
   const textures=[...facadeTextures,...roadTextures];
   for(const texture of textures)applyTextureLodHints(texture,{anisotropic});
   const terrainTexture=terrain?.terrain?.setTextureQuality?.(level<=5?'high':'low')??null;
   return Object.freeze({state:'applied',rung:level,anisotropic,textures:textures.length,terrain:terrainTexture});
  },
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
   terrain?.dispose();regional.dispose();vegetation?.dispose();interiors?.dispose();townInteriors?.dispose();courthouseGrounds?.dispose();courthouse?.dispose();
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
