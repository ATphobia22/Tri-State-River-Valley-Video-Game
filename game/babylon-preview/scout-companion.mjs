import {MeshBuilder,TransformNode,Vector3,Color3,PBRMaterial} from '@babylonjs/core';

/** Original Babylon-native Scout companion. Geometry is authored game art. */
export function createScoutCompanion(scene,{followDistance=3.2,followSpeed=9}={}){
 if(!scene)throw new TypeError('Babylon scene required');
 if(!Number.isFinite(followDistance)||followDistance<1||!Number.isFinite(followSpeed)||followSpeed<=0)
  throw new RangeError('Invalid companion follow parameters');
 const root=new TransformNode('Scout-companion-root',scene);
 root.metadata={kind:'scout-companion',provenance:'original-procedural-game-art',surveyAuthority:false};
 const mats={
  fur:new PBRMaterial('Scout-warm-fur',scene),cream:new PBRMaterial('Scout-cream-fur',scene),
  dark:new PBRMaterial('Scout-dark-paws',scene),eye:new PBRMaterial('Scout-eyes',scene),
  collar:new PBRMaterial('Scout-green-collar',scene),tag:new PBRMaterial('Scout-brass-tag',scene)
 };
 mats.fur.albedoColor=Color3.FromHexString('#8b6849');mats.fur.roughness=.94;
 mats.cream.albedoColor=Color3.FromHexString('#d7bd96');mats.cream.roughness=.96;
 mats.dark.albedoColor=Color3.FromHexString('#34291f');mats.dark.roughness=.9;
 mats.eye.albedoColor=Color3.FromHexString('#17120f');mats.eye.roughness=.25;
 mats.collar.albedoColor=Color3.FromHexString('#285a46');mats.collar.roughness=.68;
 mats.tag.albedoColor=Color3.FromHexString('#c79b43');mats.tag.metallic=.72;mats.tag.roughness=.3;
 const parts={legs:[],tail:null,head:null};
 function sphere(name,material,position,scale){
  const mesh=MeshBuilder.CreateSphere(name,{diameter:1,segments:12},scene);
  mesh.parent=root;mesh.position.copyFrom(position);mesh.scaling.copyFrom(scale);mesh.material=material;
  mesh.isPickable=false;mesh.receiveShadows=true;mesh.metadata={generatedCompanionPart:true};return mesh;
 }
 function cylinder(name,material,parent,position,diameter,height){
  const mesh=MeshBuilder.CreateCylinder(name,{height,diameterTop:diameter*.86,diameterBottom:diameter, tessellation:10},scene);
  mesh.parent=parent;mesh.position.copyFrom(position);mesh.material=material;mesh.isPickable=false;return mesh;
 }
 sphere('Scout-body',mats.fur,new Vector3(0,.92,0),new Vector3(1.05,.9,1.65));
 sphere('Scout-chest',mats.cream,new Vector3(0,.78,-.62),new Vector3(.76,.72,.82));
 const head=new TransformNode('Scout-head-pivot',scene);head.parent=root;head.position.set(0,1.35,-.92);parts.head=head;
 const headMesh=MeshBuilder.CreateSphere('Scout-head',{diameter:1,segments:14},scene);
 headMesh.parent=head;headMesh.scaling.set(.68,.62,.7);headMesh.material=mats.fur;headMesh.isPickable=false;
 const muzzle=MeshBuilder.CreateSphere('Scout-muzzle',{diameter:1,segments:10},scene);
 muzzle.parent=head;muzzle.position.set(0,-.2,-.52);muzzle.scaling.set(.42,.3,.5);muzzle.material=mats.cream;
 const nose=MeshBuilder.CreateSphere('Scout-nose',{diameter:1,segments:8},scene);
 nose.parent=head;nose.position.set(0,-.13,-.9);nose.scaling.set(.17,.12,.14);nose.material=mats.dark;
 for(const side of [-1,1]){
  const ear=sphere('Scout-ear-'+side,mats.dark,new Vector3(side*.52,1.9,-.92),new Vector3(.22,.48,.19));
  ear.rotation.z=side*.2;
  const eye=sphere('Scout-eye-'+side,mats.eye,new Vector3(side*.43,1.48,-1.49),new Vector3(.105,.12,.07));
  eye.parent=head;eye.position.set(side*.43,.12,-.52);
 }
 cylinder('Scout-collar',mats.collar,root,new Vector3(0,1.1,-.55),.12,.18);
 sphere('Scout-brass-tag',mats.tag,new Vector3(0,.99,-.75),new Vector3(.13,.16,.055));
 const offsets=[[-.39,.62,-.55],[.39,.62,-.55],[-.39,.62,.62],[.39,.62,.62]];
 offsets.forEach((p,i)=>{
  const pivot=new TransformNode('Scout-leg-pivot-'+i,scene);pivot.parent=root;pivot.position.set(...p);
  cylinder('Scout-leg-'+i,mats.fur,pivot,new Vector3(0,-.27,0),.2,.58);
  sphere('Scout-paw-'+i,mats.dark,new Vector3(0,-.57,-.04),new Vector3(.24,.12,.28)).parent=pivot;
  parts.legs.push(pivot);
 });
 const tail=new TransformNode('Scout-tail-pivot',scene);tail.parent=root;tail.position.set(0,1.08,.78);parts.tail=tail;
 const tailMesh=MeshBuilder.CreateSphere('Scout-tail', {diameter:1,segments:10},scene);
 tailMesh.parent=tail;tailMesh.position.set(0,.04,.34);tailMesh.scaling.set(.2,.2,.58);tailMesh.material=mats.fur;
 let phase=0,disposed=false;
 function update(dt,playerPosition,heading=0,{moving=false}={}){
  if(disposed)throw new Error('Scout companion is disposed');
  if(!Number.isFinite(dt)||dt<0||!playerPosition||!Number.isFinite(playerPosition.x)||!Number.isFinite(playerPosition.z)||
     (playerPosition.y!==undefined&&!Number.isFinite(playerPosition.y))||!Number.isFinite(heading))
   throw new TypeError('Finite companion update inputs required');
  const targetX=playerPosition.x-Math.sin(heading)*followDistance;
  const targetZ=playerPosition.z-Math.cos(heading)*followDistance;
  const targetY=Number.isFinite(playerPosition.y)?playerPosition.y:0;
  const alpha=1-Math.exp(-followSpeed*Math.min(dt,.25));
  root.position.x+=(targetX-root.position.x)*alpha;
  root.position.y+=(targetY-root.position.y)*alpha;
  root.position.z+=(targetZ-root.position.z)*alpha;
  root.rotation.y=heading;
  phase+=Math.min(dt,.1)*(moving?10:2.2);
  const gait=moving?Math.sin(phase)*.48:Math.sin(phase)*.035;
  parts.legs.forEach((leg,index)=>{leg.rotation.x=moving?Math.sin(phase+(index%2)*Math.PI+(index>1?Math.PI:0))*.48:0;});
  parts.tail.rotation.x=Math.sin(phase*1.6)*.12;
  parts.tail.rotation.z=Math.sin(phase*2.1)*(moving?.36:.22);
  parts.head.rotation.x=Math.sin(phase*.55)*.025+(moving?0:gait*.1);
  return root.position;
 }
 function dispose(){
  if(disposed)return;disposed=true;root.dispose(false,true);
  Object.values(mats).forEach(material=>material.dispose());
 }
 /** Drive the figure from a scout-brain pose (Phase 2): position + heading
  * from the brain, legs/tail/head from its pace and action. */
 function applyBrainPose(pose,dt=0.016){
  if(disposed||!pose)return;
  root.position.set(pose.x,pose.y??root.position.y,pose.z);
  root.rotation.y=pose.heading||0;
  const pace=pose.pace||0;
  phase+=Math.min(dt,.1)*(pace>0.5?10:2.2);
  const sitting=pose.action==='sit'||pose.action==='stay';
  const gait=sitting?0:Math.sin(phase)*.48;
  parts.legs.forEach((leg,index)=>{
   leg.rotation.x=sitting?(index>1?.95:-.12):Math.sin(phase+(index%2)*Math.PI+(index>1?Math.PI:0))*.48;
  });
  parts.tail.rotation.x=Math.sin(phase*1.6)*.12;
  parts.tail.rotation.z=Math.sin(phase*2.1)*(pace>0.5?.36:.22);
  parts.head.rotation.x=Math.sin(phase*.55)*.025+(sitting?-.12:gait*.1);
  root.rotation.x=sitting?-.38:0;
 }
 return Object.freeze({root,parts,update,dispose,applyBrainPose});
}
