/** Source-derived downtown context with relative-height terrain, a project-original landmark and artistic building extrusions.
 * The Indiana GIO aerial raster is draped over the local terrain; building heights remain artistic estimates.
 */
import {Mesh,VertexData,PBRMaterial,Texture,Color3,MeshBuilder,Vector3} from '@babylonjs/core';
import aerialUrl from '../reference/mount-vernon/overhead.jpg?url';
import roadsUrl from '../reference/mount-vernon/roads.geojson?url';
import buildingsUrl from '../reference/mount-vernon/buildings.geojson?url';
import registration from '../reference/mount-vernon/registration.json';
import anchors from '../reference/mount-vernon/landmark-anchors-receipt.json';
import {buildingMasses} from './building-masses.mjs';
import {aerialPlane,geographicLines} from './geo-scene.mjs';
import {loadVerifiedCourthouse} from './landmark-asset.mjs';
import {mountTerrainStage} from './terrain-stage.mjs';

export function mountGeographicStage(scene,{getTerrainResolution=()=>129}={}) {
 const origin=anchors.courthouse.centerWGS84,geometry=aerialPlane(registration.bboxReturnedWGS84,origin);
 const ground=new Mesh('Mount-Vernon-2023-aerial-game-reference',scene),vertices=new VertexData();
 vertices.positions=geometry.positions;vertices.indices=geometry.indices;vertices.uvs=geometry.uvs;
 vertices.normals=[0,1,0,0,1,0,0,1,0,0,1,0];vertices.applyToMesh(ground);
 const aerialTexture=new Texture(aerialUrl,scene);
 const material=new PBRMaterial('aerial-reference-material',scene);
 material.albedoTexture=aerialTexture;material.unlit=true;material.backFaceCulling=false;ground.material=material;
 ground.position.y=-40;
 const meshes=[ground];let terrain=null,terrainError=null;
 const facadePalette={
  'red-brick':new Color3(.43,.17,.13),
  'warm-brick':new Color3(.62,.32,.22),
  'limestone':new Color3(.63,.59,.50),
  'cream-stucco':new Color3(.76,.70,.59),
  'painted-siding':new Color3(.39,.48,.52)
 };
 const facadeMaterials=Object.fromEntries(Object.entries(facadePalette).map(([style,color])=>{
  const facade=new PBRMaterial('downtown-facade-'+style,scene);
  facade.albedoColor=color;facade.roughness=.91;facade.metallic=.015;facade.backFaceCulling=false;
  return [style,facade];
 }));
 const glass=new PBRMaterial('downtown-window-glass',scene);
 glass.albedoColor=new Color3(.12,.24,.32);glass.emissiveColor=new Color3(.018,.04,.055);
 glass.roughness=.24;glass.metallic=.08;glass.backFaceCulling=false;
 const controller=new AbortController();
 let courthouse=null,courthouseError=null;
 const courthouseReady=loadVerifiedCourthouse({scene,signal:controller.signal})
  .then(asset=>{courthouse=asset;return asset;})
  .catch(error=>{courthouseError=String(error?.message||error);return null;});
 const terrainReady=mountTerrainStage(scene,{origin,textureBounds:registration.bboxReturnedWGS84,aerialTexture,
  signal:controller.signal,extentMeters:1600,resolution:getTerrainResolution()})
  .then(stage=>{terrain=stage;return stage;}).catch(error=>{terrainError=String(error?.message||error);return null;});
 function addLines(name,source,color,y){
  if(!source.length)return;
  const mesh=MeshBuilder.CreateLineSystem(name,{lines:source.map(points=>points.map(([x,_,z])=>new Vector3(x,(terrain?.heightAtLocal(x,z)??0)+y,z)))},scene);
  mesh.color=Color3.FromHexString(color);meshes.push(mesh);
 }
 function drapePositions(source){const positions=Float32Array.from(source);if(terrain)for(let i=0;i<positions.length;i+=3)positions[i+1]+=(terrain.heightAtLocal(positions[i],positions[i+2])??0);return positions;}
 addLines('courthouse-source-footprint-art-overlay',
  geographicLines({features:[{geometry:{type:'LineString',coordinates:anchors.courthouse.sourceFootprintRingWGS84}}]},
   origin,{radiusMeters:500,maxLines:2}),'#ffe28b',.5);
 const ready=Promise.all([
  fetch(roadsUrl,{signal:controller.signal}),
  fetch(buildingsUrl,{signal:controller.signal}),
  courthouseReady,
  terrainReady
 ]).then(async ([roadsResponse,buildingsResponse])=>{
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
  addLines('Mount-Vernon-street-centerline-context',roadLines,'#8ac4e4',.25);
  addLines('downtown-footprint-and-block-outline-context',buildingLines,'#bca28a',.32);
  const masses=buildingMasses(buildings,origin,{
   excludeObjectIds:courthouse?[anchors.courthouse.footprintObjectID]:[]
  });
  let windowCount=0;
  for(const [i,mass] of masses.entries()){
   const mesh=new Mesh('downtown-artistic-building-'+i,scene),data=new VertexData();
   data.positions=drapePositions(mass.positions);data.indices=mass.indices;data.normals=[];
   VertexData.ComputeNormals(data.positions,data.indices,data.normals);data.applyToMesh(mesh);
   mesh.material=facadeMaterials[mass.facadeStyle]||facadeMaterials['warm-brick'];
   mesh.metadata={provenance:mass.provenance,estimatedHeightMeters:mass.height,
    footprintAreaSquareMeters:mass.footprintArea,facadeStyle:mass.facadeStyle,
    facadeStyleSource:mass.facadeStyleSource};meshes.push(mesh);
   if(mass.windows.indices.length){
    const panes=new Mesh('downtown-window-detail-'+i,scene),paneData=new VertexData();
    paneData.positions=drapePositions(mass.windows.positions);paneData.indices=mass.windows.indices;paneData.normals=[];
    VertexData.ComputeNormals(paneData.positions,paneData.indices,paneData.normals);paneData.applyToMesh(panes);
    panes.material=glass;panes.metadata={generatedDetail:true,provenance:'artistic-facade-window-placement'};
    meshes.push(panes);windowCount+=mass.windows.indices.length/6;
   }
  }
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
  return Object.freeze({state:'source-plotted',roadSegments:roadLines.length,buildingOutlines:buildingLines.length,
   artisticBuildings:masses.length,estimatedFacadeWindows:windowCount,sourceImageryYear:2023,
   courthouse:landmarkState,
   horizontalCRS:'EPSG:4326',verticalDatumVerified:false,registered3DTiles:0,
   terrain:terrain?.metadata||Object.freeze({state:'unavailable',error:terrainError||'heightmap-unavailable',surveyAuthority:false,verticalDatumVerified:false}),
   note:'Approximate game-art terrain, building extrusions and a project-original landmark; no survey authority'});
 });
 return Object.freeze({
  ready,
  get courthouse(){return courthouse;},get terrain(){return terrain;},
  setTerrainResolution(value){return terrain?.setResolution(value)??0;},
  dispose(){
   controller.abort();
   for(const mesh of meshes)mesh.dispose();
   terrain?.dispose();courthouse?.dispose();material.dispose();aerialTexture.dispose();
   for(const facade of Object.values(facadeMaterials))facade.dispose();
   glass.dispose();
  }
 });
}
