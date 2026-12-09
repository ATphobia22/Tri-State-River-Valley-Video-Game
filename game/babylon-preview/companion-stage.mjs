import {Color3} from '@babylonjs/core/Maths/math.color.js';
import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder.js';
import {PBRMaterial} from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode.js';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
/** Original stylized 3D Scout companion. It follows the playable capsule and animates locally. */
export function mountCompanionStage(scene,{heightAtLocal=()=>0}={}){
 if(!scene||typeof heightAtLocal!=='function')throw new TypeError('scene and terrain sampler are required');
 const root=new TransformNode('river-explorer-scout-companion',scene);
 const bodyMaterial=new PBRMaterial('scout-warm-brown-fur',scene);
 bodyMaterial.albedoColor=new Color3(.43,.25,.13);bodyMaterial.roughness=.96;
 const creamMaterial=new PBRMaterial('scout-cream-chest-and-muzzle',scene);
 creamMaterial.albedoColor=new Color3(.82,.69,.49);creamMaterial.roughness=.98;
 const darkMaterial=new PBRMaterial('scout-dark-paws-and-nose',scene);
 darkMaterial.albedoColor=new Color3(.08,.055,.04);darkMaterial.roughness=.72;
 const eyeMaterial=new PBRMaterial('scout-eyes',scene);
 eyeMaterial.albedoColor=new Color3(.025,.018,.012);eyeMaterial.roughness=.25;
 const meshes=[];
 function sphere(name,diameter,position,material,scale=null){
  const mesh=MeshBuilder.CreateSphere(name,{diameter,segments:10},scene);
  mesh.parent=root;mesh.position.set(...position);if(scale)mesh.scaling.set(...scale);
  mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;meshes.push(mesh);return mesh;
 }
 function box(name,width,height,depth,position,material){
  const mesh=MeshBuilder.CreateBox(name,{width,height,depth},scene);
  mesh.parent=root;mesh.position.set(...position);mesh.material=material;
  mesh.isPickable=false;mesh.receiveShadows=true;meshes.push(mesh);return mesh;
 }
 sphere('scout-body',1.35,[0,.83,0],bodyMaterial,[1.18,.78,.78]);
 sphere('scout-chest',.82,[0,.91,.48],creamMaterial,[.78,1.08,.7]);
 const head=sphere('scout-head',.86,[0,1.42,.68],bodyMaterial,[.94,.9,.9]);
 sphere('scout-muzzle',.43,[0,1.27,1.04],creamMaterial,[1.2,.72,.82]);
 sphere('scout-nose',.19,[0,1.34,1.22],darkMaterial);
 for(const side of [-1,1]){
  const ear=sphere('scout-floppy-ear',.48,[side*.37,1.56,.55],bodyMaterial,[.55,1.12,.65]);
  ear.rotation.z=side*.34;
  sphere('scout-eye',.09,[side*.23,1.51,1.02],eyeMaterial);
 }
 const tail=sphere('scout-wagging-tail',.55,[0,1.06,-.72],bodyMaterial,[.42,.42,1.5]);
 tail.rotation.x=-.58;
 const legs=[];
 for(const x of [-.39,.39])for(const z of [-.34,.43]){
  const leg=box('scout-leg',.23,.62,.25,[x,.34,z],bodyMaterial);
  const paw=sphere('scout-paw',.29,[x,.1,z+.035],darkMaterial,[1,.55,1]);
  legs.push({leg,paw,phase:(x+z)*2.4});
 }
 const collar=MeshBuilder.CreateTorus('scout-red-adventure-collar',{diameter:.62,thickness:.09,tessellation:16},scene);
 collar.parent=root;collar.position.set(0,1.22,.57);collar.rotation.x=Math.PI/2;
 collar.material=creamMaterial;collar.isPickable=false;meshes.push(collar);
 let previous=null,lastTime=0,enabled=true,tailAngle=0;
 let command='follow',commandAnchor=null,commandStartedAt=0;
 function setCommand(next,now=performance.now()){
  if(!['follow','sit','stay','fetch','track'].includes(next)||!finite(now))return false;
  command=next;commandStartedAt=now;
  if(next==='sit'||next==='stay')commandAnchor={x:root.position.x,y:root.position.y,z:root.position.z};
  else commandAnchor=null;
  root.scaling.y=next==='sit'?.82:1;
  return true;
 }
 function setEnabled(value){enabled=Boolean(value);root.setEnabled(enabled);return enabled;}
 function update(position,now=performance.now(),groundY=0){
  if(!enabled||!finite(position?.x)||!finite(position?.z))return null;
  const dt=lastTime?Math.max(0,Math.min(.1,(now-lastTime)/1000)):.016;lastTime=now;
  let dx=0,dz=1;
  if(previous){dx=position.x-previous.x;dz=position.z-previous.z;}
  const speed=Math.hypot(dx,dz);
  if(speed>.025){dx/=speed;dz/=speed;}
  let targetX=position.x-dx*2.15+dz*.78;
  let targetZ=position.z-dz*2.15-dx*.78;
  if((command==='sit'||command==='stay')&&commandAnchor){
   targetX=commandAnchor.x;targetZ=commandAnchor.z;
  }else if(command==='fetch'){
   const phase=Math.max(0,(now-commandStartedAt)/1000);
   const radius=phase<1.5?3.8:phase<3?1.8:2.6;
   targetX=position.x+Math.sin(phase*2.7)*radius;
   targetZ=position.z+Math.cos(phase*2.7)*radius;
  }else if(command==='track'){
   targetX=position.x+dx*1.1+dz*.6;
   targetZ=position.z+dz*1.1-dx*.6;
  }
  const targetY=(command==='sit'||command==='stay')&&commandAnchor
   ?commandAnchor.y:(finite(groundY)?groundY:Number(heightAtLocal(targetX,targetZ))||0);
  const blend=1-Math.exp(-dt*(command==='sit'||command==='stay'?3:7.5));
  root.position.x+= (targetX-root.position.x)*blend;
  root.position.z+= (targetZ-root.position.z)*blend;
  root.position.y=targetY;
  if(speed>.025&&command!=='sit'&&command!=='stay')root.rotation.y=Math.atan2(dx,dz);
  tailAngle=Math.sin(now*.012)*.48;tail.rotation.y=tailAngle;
  head.position.y=command==='track'?1.22+.035*Math.sin(now*.006):command==='sit'?1.28:1.42;
  for(const item of legs){
   const swing=command==='sit'?-.38:command==='stay'?0:
    Math.min(.42,speed*.12)*Math.sin(now*.014+item.phase);
   item.leg.rotation.x=swing;item.paw.rotation.x=swing*.65;
  }
  previous={x:position.x,z:position.z};
  return Object.freeze({x:root.position.x,y:root.position.y,z:root.position.z,speed,tailAngle,command});
 }
 function dispose(){
  root.dispose(true,false);
  for(const mesh of meshes)mesh.dispose(false,false);
  for(const mat of [bodyMaterial,creamMaterial,darkMaterial,eyeMaterial])mat.dispose(false,false);
 }
 return Object.freeze({root,meshes:Object.freeze(meshes),setEnabled,setCommand,update,dispose,
  get metadata(){return Object.freeze({state:'loaded',species:'domestic-dog',name:'Scout',
   meshCount:meshes.length,animated:true,followDistanceMeters:2.15,command,gameArt:true,surveyAuthority:false});}});
}
