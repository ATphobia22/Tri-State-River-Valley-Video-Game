import {DynamicTexture,MeshBuilder,PBRMaterial,Color3} from '@babylonjs/core';

export const STREET_SIGN_TEXT_POLICY=Object.freeze({
 source:'Indiana GIO statewide road-centerline street names',
 geometry:'project-original readable green street-name sign face overlays',
 license:'project-original procedural game art',
 maxSigns:24,gameArt:true,surveyAuthority:false
});

/** Mount readable text faces over the already-batched 3D street-name sign boards. */
export function mountStreetSignText(scene,placements,heightAtLocal=()=>0,{maxSigns=24}={}){
 if(!scene||typeof heightAtLocal!=='function'||!Number.isSafeInteger(maxSigns)||maxSigns<0||maxSigns>48)
  throw Error('invalid street-sign text configuration');
 const meshes=[],textures=[],materials=[],labels=[];
 for(const [index,item] of (Array.isArray(placements)?placements:[]).slice(0,maxSigns).entries()){
  const label=String(item?.roadName||'LOCAL ROAD').replace(/[^\p{L}\p{N} .'-]/gu,'').trim().toUpperCase().slice(0,28)||'LOCAL ROAD';
  const texture=new DynamicTexture('mount-vernon-street-sign-text-'+index,{width:512,height:128},scene,false);
  const context=texture.getContext();
  context.clearRect(0,0,512,128);
  context.fillStyle='#07552d';context.fillRect(0,0,512,128);
  context.strokeStyle='#f4f4e8';context.lineWidth=9;context.strokeRect(6,6,500,116);
  let fontSize=58;context.textAlign='center';context.textBaseline='middle';
  do{context.font='700 '+fontSize+'px Arial, sans-serif';fontSize-=2;}
  while(context.measureText(label).width>460&&fontSize>28);
  context.fillStyle='#ffffff';context.fillText(label,256,65,460);
  texture.update(false);
  const material=new PBRMaterial('mount-vernon-street-sign-text-material-'+index,scene);
  material.albedoTexture=texture;material.albedoColor=new Color3(1,1,1);
  material.metallic=0;material.roughness=.62;material.backFaceCulling=false;
  const plane=MeshBuilder.CreatePlane('Mount-Vernon-readable-street-sign-'+index,{width:1.03,height:.21},scene);
  const ground=Number(heightAtLocal(item.x,item.z));
  const yaw=Number.isFinite(item.yaw)?item.yaw:0;
  plane.position.set(item.x+Math.sin(yaw)*.052,(Number.isFinite(ground)?ground:0)+2.35,item.z+Math.cos(yaw)*.052);
  plane.rotation.y=yaw;
  plane.material=material;plane.isPickable=false;
  plane.metadata=Object.freeze({gameArt:true,streetName:label,readableText:true,
   source:STREET_SIGN_TEXT_POLICY.source,surveyAuthority:false});
  meshes.push(plane);textures.push(texture);materials.push(material);labels.push(label);
 }
 const metadata=Object.freeze({state:'generated',signCount:meshes.length,
  readableTextCount:labels.length,labels:Object.freeze(labels),
  source:STREET_SIGN_TEXT_POLICY.source,license:STREET_SIGN_TEXT_POLICY.license,
  gameArt:true,surveyAuthority:false});
 return Object.freeze({meshes:Object.freeze(meshes),metadata,dispose(){
  for(const mesh of meshes)mesh.dispose(false,false);
  for(const material of materials)material.dispose();
  for(const texture of textures)texture.dispose();
 }});
}
