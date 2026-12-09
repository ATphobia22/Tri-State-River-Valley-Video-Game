/** Procedural Babylon wildlife with articulated transform rigs and deterministic gameplay animation.
 * These are original game-art animals, not wildlife survey specimens or ecological data.
 */
import {MeshBuilder,PBRMaterial,Color3,TransformNode} from '@babylonjs/core';

const MATERIALS=Object.freeze({
 fur:{color:[.43,.29,.17],roughness:.96},
 cream:{color:[.72,.61,.46],roughness:.97},
 dark:{color:[.19,.14,.10],roughness:.94},
 hoof:{color:[.12,.10,.08],roughness:.88},
 eye:{color:[.035,.027,.02],roughness:.18},
 highlight:{color:[.94,.91,.82],roughness:.24},
 antler:{color:[.48,.36,.22],roughness:.88},
 feather:{color:[.31,.20,.12],roughness:.95},
 featherTip:{color:[.63,.48,.29],roughness:.94},
 beak:{color:[.70,.39,.12],roughness:.76},
 snood:{color:[.56,.12,.09],roughness:.8},
 pink:{color:[.66,.39,.34],roughness:.9}
});
const finite=value=>typeof value==='number'&&Number.isFinite(value);
function createMaterials(scene){
 const result={};
 for(const [name,definition] of Object.entries(MATERIALS)){
  const material=new PBRMaterial('wildlife-pbr-'+name,scene);
  material.albedoColor=new Color3(...definition.color);
  material.roughness=definition.roughness;
  material.metallic=0;
  result[name]=material;
 }
 return result;
}
function node(name,parent,scene){
 const result=new TransformNode(name,scene);
 if(parent)result.parent=parent;
 return result;
}
function sphere(name,parent,scene,material,position,scale=[1,1,1],segments=14){
 const mesh=MeshBuilder.CreateSphere(name,{diameter:1,segments},scene);
 mesh.parent=parent;mesh.position.set(...position);mesh.scaling.set(...scale);
 mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;
 return mesh;
}
function cylinder(name,parent,scene,material,position,dimensions,rotation=[0,0,0],tessellation=10){
 const mesh=MeshBuilder.CreateCylinder(name,{
  height:dimensions[0],diameterTop:dimensions[1],diameterBottom:dimensions[2],tessellation
 },scene);
 mesh.parent=parent;mesh.position.set(...position);mesh.rotation.set(...rotation);
 mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;
 return mesh;
}
function makeLeg(root,scene,m,name,x,y,z,{upper=.78,lower=.78,radius=.18,hoof=true}={}){
 const hip=node(name+'-hip',root,scene);hip.position.set(x,y,z);
 cylinder(name+'-upper',hip,scene,m.fur,[0,-upper/2,0],[upper,radius*1.45,radius*1.8],[0,0,0],8);
 const knee=node(name+'-knee',hip,scene);knee.position.y=-upper;
 cylinder(name+'-lower',knee,scene,m.fur,[0,-lower/2,0],[lower,radius,radius*1.2],[0,0,0],8);
 if(hoof)sphere(name+'-hoof',knee,scene,m.hoof,[0,-lower-.06,-.05],[radius*1.3,.15,radius*1.65],10);
 return {hip,knee};
}
function createDeer(scene,m){
 const root=node('wildlife-deer-articulated-root',null,scene);
 sphere('deer-torso',root,scene,m.fur,[0,2.45,0],[1.05,.78,1.95],18);
 sphere('deer-chest',root,scene,m.cream,[0,2.13,-1.12],[.78,.57,.82],16);
 cylinder('deer-neck',root,scene,m.fur,[0,3.18,-1.28],[1.42,.76,1.08],[-.34,0,0],14);
 const head=node('deer-head-pivot',root,scene);head.position.set(0,3.85,-1.95);
 sphere('deer-skull',head,scene,m.fur,[0,.05,-.1],[.58,.57,.72],16);
 sphere('deer-muzzle',head,scene,m.cream,[0,-.2,-.63],[.36,.28,.57],14);
 sphere('deer-nose',head,scene,m.dark,[0,-.15,-1.08],[.19,.16,.16],12);
 for(const side of [-1,1]){
  sphere('deer-eye-'+side,head,scene,m.eye,[side*.43,.16,-.39],[.105,.12,.09],10);
  sphere('deer-eye-glint-'+side,head,scene,m.highlight,[side*.47,.20,-.455],[.035,.04,.025],8);
  const ear=sphere('deer-ear-'+side,head,scene,m.fur,[side*.72,.34,.02],[.48,.16,.25],12);
  ear.rotation.z=side*.34;
  const inner=sphere('deer-ear-inner-'+side,head,scene,m.pink,[side*.74,.35,-.015],[.34,.065,.15],10);
  inner.rotation.z=side*.34;
  cylinder('deer-antler-main-'+side,head,scene,m.antler,[side*.42,.78,.02],[1.12,.11,.15],[0,0,side*.22],8);
  cylinder('deer-antler-tine-a-'+side,head,scene,m.antler,[side*.72,1.12,-.02],[.62,.075,.09],[0,0,-side*.36],7);
  cylinder('deer-antler-tine-b-'+side,head,scene,m.antler,[side*.98,1.40,.04],[.54,.065,.075],[0,0,-side*.08],7);
  cylinder('deer-antler-tine-c-'+side,head,scene,m.antler,[side*1.12,.88,.03],[.43,.065,.075],[0,0,side*.58],7);
 }
 const tail=node('deer-tail-pivot',root,scene);tail.position.set(0,2.65,1.72);
 sphere('deer-tail',tail,scene,m.fur,[0,.08,.24],[.23,.26,.48],10);
 sphere('deer-tail-white',tail,scene,m.cream,[0,.1,.48],[.19,.19,.24],10);
 const legs=[];
 for(const side of [-1,1])for(const z of [-1.12,1.18]){
  legs.push(makeLeg(root,scene,m,'deer-leg-'+side+'-'+z,side*.66,1.92,z,{upper:1.1,lower:1.0,radius:.15}));
 }
  root.metadata={kind:'deer',gameArt:true,rigType:'hierarchical-transform',animated:true,surveyAuthority:false};
 return {root,parts:{head,tail,legs},update(state,time){
  const gait=finite(state.gait)?state.gait:0;
  head.rotation.x=finite(state.headDip)?state.headDip:Math.sin(time*.0004)*.025;
  head.rotation.y=Math.sin(time*.00025)*.08;
  tail.rotation.x=finite(state.tailSwish)?state.tailSwish:0;
  legs.forEach((leg,index)=>{
   const phase=index%2?Math.PI:0;
   leg.hip.rotation.x=gait*Math.cos(phase)*1.1;
   leg.knee.rotation.x=Math.max(0,Math.sin(time*.006+phase))*.22;
  });
 }};
}
function createTurkey(scene,m){
 const root=node('wildlife-turkey-articulated-root',null,scene);
 sphere('turkey-body',root,scene,m.feather,[0,1.18,0],[.75,.72,1.02],18);
 sphere('turkey-breast',root,scene,m.featherTip,[0,1.05,-.56],[.55,.59,.56],16);
 for(const side of [-1,1]){
  const wing=sphere('turkey-wing-'+side,root,scene,m.feather,[side*.62,1.37,.05],[.25,.46,.72],14);
  wing.rotation.z=side*.18;
  for(let n=0;n<3;n++){
   const tip=sphere('turkey-wing-feather-'+side+'-'+n,root,scene,m.featherTip,
    [side*(.68+n*.045),1.12-n*.12,-.15+n*.32],[.09,.3,.34],10);
   tip.rotation.x=-.2;
  }
 }
 const tail=node('turkey-tail-fan',root,scene);tail.position.set(0,1.6,.72);
 for(let i=-4;i<=4;i++){
  const feather=sphere('turkey-tail-feather-'+i,tail,scene,i%2?m.feather:m.featherTip,
   [i*.13,.43,Math.abs(i)*.035],[.13,.65,.18],10);
  feather.rotation.z=i*.115;feather.rotation.x=-.24;
 }
 const neck=cylinder('turkey-neck',root,scene,m.feather,[0,1.95,-.57],[1.15,.24,.3],[.08,0,0],12);
 const head=node('turkey-head-pivot',root,scene);head.position.set(0,2.48,-.62);
 sphere('turkey-head',head,scene,m.feather,[0,0,0],[.27,.29,.3],14);
 cylinder('turkey-beak',head,scene,m.beak,[0,-.08,-.32],[.32,.11,.2],[Math.PI/2,0,0],8);
 sphere('turkey-snood',head,scene,m.snood,[0,-.28,-.23],[.1,.28,.1],10);
 for(const side of [-1,1])sphere('turkey-eye-'+side,head,scene,m.eye,[side*.19,.06,-.19],[.055,.06,.05],8);
 const legs=[];
 for(const side of [-1,1]){
  const leg=makeLeg(root,scene,m,'turkey-leg-'+side,side*.25,.62,.13,{upper:.42,lower:.38,radius:.07,hoof:false});
  cylinder('turkey-foot-'+side,leg.knee,scene,m.beak,[0,-.42,-.08],[.12,.06,.25],[0,0,0],7);
  legs.push(leg);
 }
 root.metadata={kind:'turkey',gameArt:true,rigType:'hierarchical-transform',animated:true,surveyAuthority:false};
 return {root,parts:{head,tail,neck,legs},update(state,time){
  const gait=finite(state.gait)?state.gait:0;
  head.rotation.x=finite(state.headDip)?state.headDip:0;
  head.rotation.y=Math.sin(time*.00035)*.16;
  tail.rotation.y=Math.sin(time*.00022)*.09;
  legs.forEach((leg,index)=>{leg.hip.rotation.x=gait*(index?-.9:.9);});
 }};
}
function createRabbit(scene,m){
 const root=node('wildlife-rabbit-articulated-root',null,scene);
 sphere('rabbit-body',root,scene,m.fur,[0,.76,.1],[.55,.5,.84],16);
 sphere('rabbit-haunch-left',root,scene,m.fur,[-.32,.62,.48],[.34,.4,.48],14);
 sphere('rabbit-haunch-right',root,scene,m.fur,[.32,.62,.48],[.34,.4,.48],14);
 sphere('rabbit-belly',root,scene,m.cream,[0,.55,-.22],[.42,.29,.48],14);
 const head=node('rabbit-head-pivot',root,scene);head.position.set(0,1.17,-.54);
 sphere('rabbit-skull',head,scene,m.fur,[0,0,0],[.42,.43,.43],16);
 sphere('rabbit-cheeks',head,scene,m.cream,[0,-.16,-.32],[.3,.2,.26],14);
 sphere('rabbit-nose',head,scene,m.snood,[0,-.07,-.55],[.09,.08,.09],10);
 for(const side of [-1,1]){
  sphere('rabbit-eye-'+side,head,scene,m.eye,[side*.29,.1,-.25],[.07,.085,.06],10);
  const ear=node('rabbit-ear-pivot-'+side,head,scene);ear.position.set(side*.2,.28,.08);
  const outer=sphere('rabbit-ear-'+side,ear,scene,m.fur,[0,.57,0],[.15,.64,.12],14);
  outer.rotation.z=side*.1;
  const inner=sphere('rabbit-ear-inner-'+side,ear,scene,m.pink,[0,.58,-.08],[.085,.49,.045],12);
  inner.rotation.z=side*.1;
 }
 const legs=[];
 for(const side of [-1,1]){
  legs.push(makeLeg(root,scene,m,'rabbit-hind-'+side,side*.32,.72,.55,{upper:.46,lower:.42,radius:.16,hoof:false}));
  legs.push(makeLeg(root,scene,m,'rabbit-front-'+side,side*.24,.73,-.38,{upper:.46,lower:.45,radius:.095,hoof:false}));
 }
 sphere('rabbit-tail',root,scene,m.highlight,[0,.8,.86],[.2,.2,.2],10);
 root.metadata={kind:'rabbit',gameArt:true,rigType:'hierarchical-transform',animated:true,surveyAuthority:false};
 return {root,parts:{head,legs},update(state,time){
  const gait=finite(state.gait)?state.gait:0;
  head.rotation.x=finite(state.headDip)?state.headDip:0;
  head.rotation.y=Math.sin(time*.0003)*.12;
  const ears=head.getChildren().filter(child=>child.name.startsWith('rabbit-ear-pivot'));
  ears.forEach((ear,index)=>{ear.rotation.z=(index?1:-1)*(finite(state.earFlick)?state.earFlick:0);});
  legs.forEach((leg,index)=>{leg.hip.rotation.x=gait*(index%2?-.8:.8);});
 }};
}

export function mountWildlifeStage(scene,{baseHeight=.28,baseX=0,baseZ=0,detailDistance=42,cullDistance=110}={}){
 if(!scene)throw new TypeError('Babylon scene is required');
 if(![baseHeight,baseX,baseZ,detailDistance,cullDistance].every(finite)||baseHeight<0||baseHeight>5||detailDistance<10||detailDistance>100||cullDistance<=detailDistance||cullDistance>300)throw new RangeError('invalid wildlife placement or LOD settings');
 const materials=createMaterials(scene);
 const animals=new Map([
  ['deer',createDeer(scene,materials)],
  ['turkey',createTurkey(scene,materials)],
  ['rabbit',createRabbit(scene,materials)]
 ]);
 const detailMeshes=new Map();
 for(const [kind,actor] of animals){
  const meshes=actor.root.getChildMeshes(false);
  for(const mesh of meshes){
   const name=mesh.name.toLowerCase();
   const wildlifeLod=/eye-glint|ear-inner|wing-feather|tail-feather|hoof|beak|snood|nose/.test(name)?2:
    /eye|antler|tail|ear|feather|muzzle|cheek/.test(name)?1:0;
   mesh.metadata={...(mesh.metadata||{}),wildlifeLod};
  }
  detailMeshes.set(kind,meshes);
 }
 let disposed=false,updates=0;
 function update(states={},time=0,observerPosition={x:baseX,z:baseZ}){
  if(disposed)return 0;
  let visibleActors=0;
  const observerX=finite(observerPosition?.x)?observerPosition.x:baseX;
  const observerZ=finite(observerPosition?.z)?observerPosition.z:baseZ;
  for(const [kind,actor] of animals){
   const state=states[kind];
   if(!state){actor.root.setEnabled(false);continue;}
   const x=baseX+(finite(state.x)?state.x:0);
   const z=baseZ+(finite(state.z)?state.z:0);
   const distance=Math.hypot(x-observerX,z-observerZ);
   const visible=state.visible!==false&&distance<=cullDistance;
   actor.root.setEnabled(visible);
   if(!visible)continue;
   actor.root.position.set(x,baseHeight+(finite(state.bob)?state.bob:0),z);
   actor.root.rotation.y=finite(state.rotationY)?state.rotationY:0;
   const detailLevel=distance<=detailDistance?2:distance<=detailDistance*1.65?1:0;
   for(const mesh of detailMeshes.get(kind)||[])mesh.setEnabled((mesh.metadata?.wildlifeLod??0)<=detailLevel);
   actor.update(state,time);
   visibleActors++;
  }
  updates++;
  return visibleActors;
 }
 const metadata=Object.freeze({
  species:Object.freeze([...animals.keys()]),
  actorCount:animals.size,
  meshCount:animals.size? [...animals.values()].reduce((sum,actor)=>sum+actor.root.getChildMeshes(false).length,0):0,
  rigType:'hierarchical-transform',
  animated:true,
  pbrMaterials:Object.keys(materials).length,
  surveyAuthority:false,
  worldOffset:Object.freeze({x:baseX,z:baseZ}),
  detailDistance,cullDistance,lodLevels:3
 });
 function dispose(){
  if(disposed)return;
  disposed=true;
  for(const actor of animals.values())actor.root.dispose(false,false);
  for(const material of Object.values(materials))material.dispose(false,false);
  animals.clear();
 }
 return Object.freeze({update,dispose,getActor(kind){return animals.get(kind)?.root??null;},get metadata(){return metadata;},get updates(){return updates;}});
}

/**
 * Phase 2 herd mount: one articulated rig per placement (8 animals —
 * 3 deer, 2 turkey, 3 rabbit, data/wildlife.json), driven by
 * wildlife-brain states. Animation throttles beyond ~30 m (10 Hz far,
 * 30 Hz near); animals are parked (not simulated) beyond cullDistance.
 * groundAt(x,z) is the Phase 1 analytic DEM sampler in metres.
 */
export function mountWildlifeHerd(scene,{placements=[],groundAt=null,detailDistance=42,cullDistance=400}={}) {
 if(!scene)throw new TypeError('Babylon scene is required');
 const materials=createMaterials(scene);
 const actors=[];
 for(const [i,def] of placements.entries()){
  const kind=def.kind;
  const actor=kind==='deer'?createDeer(scene,materials)
   :kind==='turkey'?createTurkey(scene,materials):createRabbit(scene,materials);
  actor.root.name='wildlife-herd-'+kind+'-'+i;
  actor.root.metadata={...(actor.root.metadata||{}),placementId:def.id||('animal-'+i)};
  const y=typeof groundAt==='function'?groundAt(def.home[0],def.home[1]):0;
  actor.root.position.set(def.home[0],y,def.home[1]);
  actor.root.rotation.y=def.heading||0;
  actors.push({def,actor,lastAnimatedMs:0});
 }
 let disposed=false,updates=0;
 function update(statesById={},time=0,observerPosition={x:0,z:0}) {
  if(disposed)return 0;
  let visibleActors=0;
  for(const entry of actors){
   const {def,actor}=entry;
   const state=statesById[def.id];
   const x=state?.x??def.home[0],z=state?.z??def.home[1];
   const distance=Math.hypot(x-observerPosition.x,z-observerPosition.z);
   const visible=state!==undefined&&state!==null&&distance<=cullDistance;
   actor.root.setEnabled(visible);
   if(!visible)continue;
   const nowMs=typeof time==='number'?time*1000:0;
   const groundY=typeof groundAt==='function'?groundAt(x,z):0;
   actor.root.position.set(x,groundY+(state?.bob||0),z);
   actor.root.rotation.y=state?.rotationY??def.heading??0;
   if(shouldAnimateHerd(distance,nowMs,entry.lastAnimatedMs)){
    entry.lastAnimatedMs=nowMs;
    actor.update(state||{},time);
   }
   visibleActors++;
  }
  updates++;
  return visibleActors;
 }
 function shouldAnimateHerd(distance,nowMs,lastMs){
  const interval=distance>30?100:33;
  return nowMs-lastMs>=interval;
 }
 function dispose(){
  if(disposed)return;
  disposed=true;
  for(const {actor} of actors)actor.root.dispose(false,false);
  for(const material of Object.values(materials))material.dispose(false,false);
 }
 return Object.freeze({
  update,dispose,
  get metadata(){return Object.freeze({actorCount:actors.length,species:['deer','turkey','rabbit'],detailDistance,cullDistance,surveyAuthority:false});},
  get updates(){return updates;},
  getActor(id){return actors.find(e=>e.def.id===id)?.actor.root??null;},
 });
}
