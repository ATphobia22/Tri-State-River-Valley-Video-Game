import {Mesh,MeshBuilder,PBRMaterial,Color3} from '@babylonjs/core';

export const TRAFFIC_SIGNAL_POLICY=Object.freeze({
 source:'Indiana GIO road-centerline intersections',
 geometry:'procedural multi-aspect traffic signal heads and roadside poles',
 license:'project-original procedural game art',
 maxIntersections:12,gameArt:true,surveyAuthority:false
});

/** Build bounded, terrain-positioned traffic signal heads at actual intersecting road corridors. */
export function mountTrafficSignals(scene,intersections,heightAtLocal=()=>0,{maxIntersections=12}={}){
 if(!scene||typeof heightAtLocal!=='function'||!Number.isSafeInteger(maxIntersections)||maxIntersections<0||maxIntersections>24)
  throw Error('invalid traffic-signal configuration');
 const poleMaterial=new PBRMaterial('mount-vernon-traffic-signal-pole-material',scene);
 poleMaterial.albedoColor=new Color3(.075,.085,.09);poleMaterial.metallic=.72;poleMaterial.roughness=.48;
 const housingMaterial=new PBRMaterial('mount-vernon-traffic-signal-housing-material',scene);
 housingMaterial.albedoColor=new Color3(.035,.04,.045);housingMaterial.metallic=.24;housingMaterial.roughness=.58;
 const lensMaterial=(name,color,emission)=>{const material=new PBRMaterial(name,scene);
  material.albedoColor=color;material.emissiveColor=emission;material.roughness=.25;return material;};
 const redLit=lensMaterial('traffic-signal-red-lit',new Color3(.95,.04,.025),new Color3(.55,.008,.004));
 const redUnlit=lensMaterial('traffic-signal-red-unlit',new Color3(.32,.025,.02),new Color3(.012,.002,.001));
 const amberLit=lensMaterial('traffic-signal-amber-lit',new Color3(1,.48,.025),new Color3(.55,.18,.004));
 const amberUnlit=lensMaterial('traffic-signal-amber-unlit',new Color3(.34,.16,.018),new Color3(.014,.006,.001));
 const greenLit=lensMaterial('traffic-signal-green-lit',new Color3(.04,.78,.16),new Color3(.008,.28,.035));
 const greenUnlit=lensMaterial('traffic-signal-green-unlit',new Color3(.025,.3,.07),new Color3(.002,.012,.003));
 const parts={poles:[],arms:[],housings:[],redLit:[],redUnlit:[],amberLit:[],amberUnlit:[],greenLit:[],greenUnlit:[]};
 const selected=(Array.isArray(intersections)?intersections:[])
  .filter(item=>Number.isFinite(item?.x)&&Number.isFinite(item?.z)&&Array.isArray(item.axes)&&item.axes.length>=2)
  .slice(0,maxIntersections);
 let headCount=0;
 for(const crossing of selected){
  const axis=crossing.axes[0],length=Math.hypot(axis.dx,axis.dz);
  if(!Number.isFinite(length)||length<.5)continue;
  const dx=axis.dx/length,dz=axis.dz/length,nx=-dz,nz=dx;
  const yaw=Math.atan2(-dz,dx);
  for(const side of [-1,1]){
   const x=crossing.x+dx*3.8+nx*side*((Number(axis.width)||7.2)/2+1.4);
   const z=crossing.z+dz*3.8+nz*side*((Number(axis.width)||7.2)/2+1.4);
   const sampled=Number(heightAtLocal(x,z)),ground=Number.isFinite(sampled)?sampled:0;
   const headX=x+dx*.65,headZ=z+dz*.65;
   const pole=MeshBuilder.CreateCylinder('traffic-signal-pole',{height:4.65,diameter:.13,tessellation:10},scene);
   pole.position.set(x,ground+2.325,z);parts.poles.push(pole);
   const arm=MeshBuilder.CreateBox('traffic-signal-arm',{width:1.25,height:.11,depth:.11},scene);
   arm.position.set(headX,ground+4.35,headZ);arm.rotation.y=yaw;parts.arms.push(arm);
   const housing=MeshBuilder.CreateBox('traffic-signal-head',{width:.43,height:1.02,depth:.34},scene);
   housing.position.set(headX,ground+3.88,headZ);housing.rotation.y=yaw;parts.housings.push(housing);
   const activeAspect=side>0?'green':'red';
   for(const [key,offset] of [['red',.31],['amber',0],['green',-.31]]){
    const lit=key===activeAspect,part=key+(lit?'Lit':'Unlit');
    const lens=MeshBuilder.CreateSphere('traffic-signal-'+part+'-lens',{diameter:.205,segments:10},scene);
    lens.position.set(headX+Math.sin(yaw)*.185,ground+3.88+offset,headZ+Math.cos(yaw)*.185);
    lens.rotation.y=yaw;parts[part].push(lens);
   }
   headCount++;
  }
 }
 const materialMap={poles:poleMaterial,arms:poleMaterial,housings:housingMaterial,
  redLit,redUnlit,amberLit,amberUnlit,greenLit,greenUnlit};
 const meshes=[];
 for(const [key,source] of Object.entries(parts)){
  if(!source.length)continue;
  for(const mesh of source)mesh.computeWorldMatrix(true);
  const merged=Mesh.MergeMeshes(source,true,true,undefined,false,true);
  if(merged){merged.name='Mount-Vernon-traffic-signals-'+key;merged.material=materialMap[key];
   merged.isPickable=false;merged.metadata=Object.freeze({gameArt:true,detailTier:'street-furniture',
    component:key,source:TRAFFIC_SIGNAL_POLICY.source,surveyAuthority:false});meshes.push(merged);}
 }
 const metadata=Object.freeze({state:'generated',intersectionCount:selected.length,signalHeadCount:headCount,
  poleCount:parts.poles.length,armCount:parts.arms.length,lensCount:parts.redLit.length+parts.redUnlit.length+parts.amberLit.length+parts.amberUnlit.length+parts.greenLit.length+parts.greenUnlit.length,
  activeAspectPolicy:'opposed-red-green-static-game-art',meshBatchCount:meshes.length,source:TRAFFIC_SIGNAL_POLICY.source,
  license:TRAFFIC_SIGNAL_POLICY.license,gameArt:true,surveyAuthority:false});
 return Object.freeze({meshes:Object.freeze(meshes),metadata,dispose(){
  for(const mesh of meshes)mesh.dispose(false,false);
  poleMaterial.dispose();housingMaterial.dispose();
  for(const material of [redLit,redUnlit,amberLit,amberUnlit,greenLit,greenUnlit])material.dispose();
 }});
}
