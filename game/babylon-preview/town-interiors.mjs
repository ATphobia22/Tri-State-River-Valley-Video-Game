/** Four project-original enterable downtown shop interiors for the Babylon WebGL2 game.
 * Licensed exterior GLBs remain the exterior presentation; interior sets are local procedural game art.
 */
import {
 MeshBuilder,TransformNode,PBRMaterial,Texture,Color3,Vector3,PointLight,Matrix,Quaternion
} from '@babylonjs/core';
import {
 buildTownInteriorPlans,townInteriorPrompt,interactWithTownInterior
} from './town-interior-contract.mjs';
import woodColorUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_Color.jpg?url';
import woodNormalUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_NormalGL.jpg?url';
import woodRoughnessUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_Roughness.jpg?url';
import brickColorUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_Color.jpg?url';
import brickNormalUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_NormalGL.jpg?url';
import brickRoughnessUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_Roughness.jpg?url';

export function mountTownInteriors(scene,{
 assets=[],externalStage,heightAtLocal=()=>0,canStandAt=()=>true
}={}){
 if(!scene)throw new TypeError('Babylon scene is required');
 const plans=buildTownInteriorPlans(assets,{canStandAt});
 const meshes=[],roots=new Map(),lights=[],materials=[],textures=[];
 const makeMaterial=(name,color,{roughness=.78,metallic=0,emissive=null}={})=>{
  const material=new PBRMaterial(name,scene);
  material.albedoColor=Color3.FromHexString(color);material.roughness=roughness;
  material.metallic=metallic;material.backFaceCulling=false;
  if(emissive)material.emissiveColor=Color3.FromHexString(emissive);
  materials.push(material);return material;
 };
 const texture=(url,name,tiling=1)=>{
  const value=new Texture(url,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE);
  value.name=name;value.uScale=tiling;value.vScale=tiling;textures.push(value);return value;
 };
 const wood=makeMaterial('town-interior-oak-wood','#b18a5c',{roughness:.7});
 const brick=makeMaterial('town-interior-exposed-brick','#8b4733',{roughness:.93});
 const plaster=makeMaterial('town-interior-warm-plaster','#e6dcc8',{roughness:.94});
 const floor=makeMaterial('town-interior-hardwood-floor','#9a704b',{roughness:.52});
 const tile=makeMaterial('town-interior-ceramic-tile','#c9c5b9',{roughness:.32});
 const dark=makeMaterial('town-interior-dark-iron','#34383a',{roughness:.42,metallic:.68});
 const glass=makeMaterial('town-interior-window-glass','#8bb9c4',{roughness:.16,metallic:.08,emissive:'#10252b'});
 const brass=makeMaterial('town-interior-aged-brass','#b08a4d',{roughness:.3,metallic:.7});
 const paper=makeMaterial('town-interior-paper','#e7d9b8',{roughness:.98});
 const green=makeMaterial('town-interior-produce-green','#4c7440',{roughness:.84});
 const red=makeMaterial('town-interior-produce-red','#a43d2c',{roughness:.72});
 const cream=makeMaterial('town-interior-cream','#f0e5d0',{roughness:.8});
 const glow=makeMaterial('town-interior-warm-lamp','#f7d99a',{roughness:.2,emissive:'#f2b95f'});
 const woodColor=texture(woodColorUrl,'ambientCG-Wood099-color',1.8);
 const woodNormal=texture(woodNormalUrl,'ambientCG-Wood099-normalGL',1.8);
 const woodRoughness=texture(woodRoughnessUrl,'ambientCG-Wood099-roughness',1.8);
 const brickColor=texture(brickColorUrl,'ambientCG-Bricks097-color',1.4);
 const brickNormal=texture(brickNormalUrl,'ambientCG-Bricks097-normalGL',1.4);
 const brickRoughness=texture(brickRoughnessUrl,'ambientCG-Bricks097-roughness',1.4);
 for(const material of [wood,floor]){
  material.albedoTexture=woodColor;material.bumpTexture=woodNormal;material.metallicTexture=woodRoughness;
  material.useRoughnessFromMetallicTextureGreen=true;material.useMetallnessFromMetallicTextureBlue=false;material.metallic=0;
 }
 brick.albedoTexture=brickColor;brick.bumpTexture=brickNormal;brick.metallicTexture=brickRoughness;
 brick.useRoughnessFromMetallicTextureGreen=true;brick.useMetallnessFromMetallicTextureBlue=false;brick.metallic=0;

 const attach=(root,mesh,material,position,rotationY=0)=>{
  mesh.parent=root;mesh.position.set(position[0],position[1],position[2]);mesh.rotation.y=rotationY;
  mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;
  mesh.metadata={gameArt:true,kind:'town-interior-mesh',interiorId:root.metadata.interiorId,
   provenance:'project-original procedural interior',surveyAuthority:false};
  meshes.push(mesh);return mesh;
 };
 const box=(root,name,w,h,d,position,material,rotationY=0)=>
  attach(root,MeshBuilder.CreateBox(name,{width:w,height:h,depth:d},scene),material,position,rotationY);
 const cylinder=(root,name,height,diameter,position,material,rotationX=0)=>
  attach(root,MeshBuilder.CreateCylinder(name,{height,diameter,tessellation:20},scene),material,position,rotationX);
 const sphere=(root,name,diameter,position,material,scale=[1,1,1])=>{
  const mesh=attach(root,MeshBuilder.CreateSphere(name,{diameter,segments:16},scene),material,position);
  mesh.scaling.set(scale[0],scale[1],scale[2]);return mesh;
 };
 const thinBoxes=(root,name,w,h,d,positions,material)=>{
  if(!positions.length)return null;
  const mesh=MeshBuilder.CreateBox(name,{width:w,height:h,depth:d},scene);
  mesh.parent=root;mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;
  const matrices=new Float32Array(positions.length*16);
  for(let i=0;i<positions.length;i++)
   Matrix.Compose(Vector3.One(),Quaternion.Identity(),new Vector3(...positions[i])).copyToArray(matrices,i*16);
  mesh.thinInstanceSetBuffer('matrix',matrices,16,true);mesh.thinInstanceCount=positions.length;
  mesh.metadata={gameArt:true,kind:'town-interior-instanced-props',interiorId:root.metadata.interiorId,
   instanceCount:positions.length,surveyAuthority:false};
  meshes.push(mesh);return mesh;
 };

 function buildShell(plan,root,groundY){
  const w=plan.width,d=plan.depth,h=plan.height;
  box(root,plan.slug+'-hardwood-floor',w,.2,d,[0,0,0],floor);
  box(root,plan.slug+'-ceiling',w,.18,d,[0,h,0],plaster);
  box(root,plan.slug+'-north-wall',w,h,.24,[0,h/2,-d/2],brick);
  box(root,plan.slug+'-west-wall',.24,h,d,[-w/2,h/2,0],plaster);
  box(root,plan.slug+'-east-wall',.24,h,d,[w/2,h/2,0],plaster);
  box(root,plan.slug+'-south-wall-left',3.35,h,.24,[-3.325,h/2,d/2],plaster);
  box(root,plan.slug+'-south-wall-right',3.35,h,.24,[3.325,h/2,d/2],plaster);
  for(const x of [-1.68,1.68]){
   box(root,plan.slug+'-entry-door-jamb',.16,4,.32,[x,2,d/2-.08],wood);
   box(root,plan.slug+'-entry-door-brass-trim',.055,3.8,.08,[x+(x<0?.11:-.11),2,d/2-.27],brass);
  }
  box(root,plan.slug+'-entry-door-header',3.45,.2,.32,[0,4.05,d/2-.08],wood);
  box(root,plan.slug+'-door-transom',3.1,.62,.07,[0,4.42,d/2-.25],glass);
  for(const side of [-1,1]){
   box(root,plan.slug+'-display-window-frame',.12,2.2,2.4,[side*(w/2-.02),2.6,-1.1],wood);
   box(root,plan.slug+'-display-window-glass',.07,1.9,2.12,[side*(w/2-.11),2.6,-1.1],glass);
   for(const z of [-4,4]){
    box(root,plan.slug+'-baseboard',.1,.2,3.7,[side*(w/2-.18),.25,z],wood);
   }
  }
  for(const x of [-2.6,2.6]){
   cylinder(root,plan.slug+'-pendant-cord',.72,.035,[x,h-.55,-.7],dark);
   sphere(root,plan.slug+'-pendant-globe',.42,[x,h-1.05,-.7],glow,[1,1,1]);
  }
  const outsideY=Number(heightAtLocal(plan.outside.x,plan.outside.z));
  const ring=MeshBuilder.CreateTorus(plan.slug+'-exterior-entry-ring',{diameter:2.4,thickness:.12,tessellation:28},scene);
  ring.position.set(plan.outside.x,(Number.isFinite(outsideY)?outsideY:0)+.14,plan.outside.z);
  ring.rotation.x=Math.PI/2;ring.material=glow;ring.isPickable=false;
  ring.metadata={kind:'interior-portal',action:'enter',interiorId:plan.id,gameArt:true,surveyAuthority:false};
  meshes.push(ring);
  const insideRing=MeshBuilder.CreateTorus(plan.slug+'-interior-exit-ring',{diameter:2.2,thickness:.1,tessellation:28},scene);
  insideRing.parent=root;insideRing.position.set(0,.28,d/2-1.0);insideRing.rotation.x=Math.PI/2;
  insideRing.material=glow;insideRing.isPickable=false;
  insideRing.metadata={kind:'interior-portal',action:'exit',interiorId:plan.id,gameArt:true,surveyAuthority:false};
  meshes.push(insideRing);
  const light=new PointLight(plan.slug+'-interior-warm-light',new Vector3(0,h-.7,0),scene);
  light.parent=root;light.diffuse=new Color3(1,.78,.53);light.intensity=.58;light.range=19;lights.push(light);
  return {groundY,ring};
 }

 function decorateBookstore(root){
  for(const side of [-1,1]){
   for(const z of [-3.4,-.4,2.6]){
    const x=side*3.95;
    box(root,'bookstore-oak-shelf-frame',.42,3.5,2.55,[x,1.9,z],wood);
    for(const y of [.65,1.45,2.25,3.05])
     box(root,'bookstore-shelf-board',1.35,.12,2.55,[side*3.62,y,z],wood);
   }
  }
  const books=[];
  const colors=[red,green,paper,glass,brass];
  for(let shelf=0;shelf<6;shelf++)for(let row=0;row<4;row++)for(let book=0;book<9;book++){
   const x=-3.6+book*.38,z=-3.5+shelf*1.12,y=.92+row*.79;
   books.push({position:[x,y,z],material:colors[(shelf+book+row)%colors.length]});
  }
  for(let colorIndex=0;colorIndex<colors.length;colorIndex++)
   thinBoxes(root,'bookstore-book-spines-'+colorIndex,.25,.55,.2,
    books.filter(item=>item.material===colors[colorIndex]).map(item=>item.position),colors[colorIndex]);
  box(root,'bookstore-checkout-counter',3.4,1.05,.9,[0,.72,4.2],wood);
  box(root,'bookstore-checkout-counter-top',3.6,.14,1.05,[0,1.32,4.2],tile);
  box(root,'bookstore-cash-register',.55,.42,.45,[.65,1.6,4.05],dark);
  box(root,'bookstore-reading-table',2.2,.14,1.3,[0,.95,-.1],wood);
  for(const x of [-.85,.85])box(root,'bookstore-reading-chair-seat',.7,.12,.7,[x,.48,-.1],wood);
  return {bookShelves:6,instancedBooks:books.length,checkoutCounters:1,readingTables:1};
 }
 function decorateCafe(root){
  box(root,'cafe-service-counter',6.6,1.08,1.05,[0,.76,-4.1],wood);
  box(root,'cafe-marble-countertop',6.8,.16,1.2,[0,1.38,-4.1],tile);
  box(root,'cafe-espresso-machine',1.5,1.05,.68,[-1.4,1.95,-4.1],dark);
  for(const x of [-1.85,-1.4,-.95])cylinder(root,'cafe-espresso-knob',.12,.1,[x,2.55,-3.72],brass,Math.PI/2);
  box(root,'cafe-pastry-display-base',1.65,.55,.82,[1.55,1.72,-4.08],wood);
  box(root,'cafe-pastry-display-glass',1.6,.72,.72,[1.55,2.32,-4.08],glass);
  for(const x of [-3.1,0,3.1]){
   for(const z of [-.8,3.1]){
    cylinder(root,'cafe-bistro-table-pedestal',.78,.16,[x,.55,z],dark);
    cylinder(root,'cafe-bistro-table-top',.16,1.55,[x,.98,z],wood);
    for(const side of [-1,1])box(root,'cafe-bistro-chair-seat',.62,.12,.62,[x+side*1.05,.48,z],wood);
   }
  }
  box(root,'cafe-menu-board-frame',3.1,1.25,.14,[0,3.25,-5.78],wood);
  box(root,'cafe-menu-board',2.8,1.02,.06,[0,3.25,-5.68],dark);
  for(let row=0;row<4;row++)box(root,'cafe-menu-line',1.9-row*.2,.035,.025,[0,3.55-row*.22,-5.62],paper);
  return {espressoMachines:1,pastryDisplayCases:1,bistroTables:6,menuBoards:1};
 }
 function decoratePizzeria(root){
  box(root,'pizzeria-prep-counter',5.8,1.05,.95,[0,.75,-4.2],wood);
  box(root,'pizzeria-marble-prep-top',6,.16,1.1,[0,1.35,-4.2],tile);
  sphere(root,'pizzeria-brick-oven-dome',3.1,[0,1.65,-5.0],brick,[1,.72,.82]);
  box(root,'pizzeria-oven-mouth',1.3,.78,.18,[0,1.42,-3.55],dark);
  sphere(root,'pizzeria-oven-fire',.55,[0,1.42,-3.42],glow,[1,.7,.35]);
  for(const x of [-3,0,3]){
   for(const z of [-.2,3.2]){
    box(root,'pizzeria-dining-table',1.8,.14,1.3,[x,.95,z],wood);
    box(root,'pizzeria-checkered-tablecloth',1.82,.035,1.32,[x,1.04,z],cream);
    for(const side of [-1,1])box(root,'pizzeria-dining-chair',.62,.9,.62,[x+side*1.1,.55,z],wood);
   }
  }
  for(const x of [-2.2,0,2.2]){
   cylinder(root,'pizzeria-wall-plate',.08,.65,[x,3.4,-5.78],brass,Math.PI/2);
   cylinder(root,'pizzeria-wall-plate-inner',.06,.48,[x,3.4,-5.72],cream,Math.PI/2);
  }
  return {woodFiredOvens:1,diningTables:6,wallPlates:3};
 }
 function decorateMarket(root){
  for(const x of [-3,0,3]){
   box(root,'market-hall-stall-counter',2.45,.9,1.15,[x,.65,-2.6],wood);
   box(root,'market-hall-stall-canopy',2.7,.14,1.55,[x,3.05,-2.6],red);
   for(const row of [0,1])for(let item=0;item<5;item++){
    const px=x-1+item*.5,pz=-2.4+row*.55;
    sphere(root,'market-hall-produce',.36,[px,1.28+((item+row)%2)*.12,pz],
     (item+row)%2?green:red,[1,.9,1]);
   }
  }
  box(root,'market-hall-central-aisle-runner',2.2,.035,8,[0,.13,1.1],tile);
  for(const x of [-3.6,3.6]){
   for(const z of [-4,0,4])box(root,'market-hall-iron-truss',.12,.12,8,[x,4.35,z],dark);
  }
  return {produceStalls:3,produceItems:30,centralAisle:1};
 }

 const decorators={bookstore:decorateBookstore,cafe:decorateCafe,pizzeria:decoratePizzeria,market:decorateMarket};
 const roomRecords=[];
 for(const plan of plans){
  const root=new TransformNode(plan.slug+'-enterable-interior',scene);
  const sampled=Number(heightAtLocal(plan.center.x,plan.center.z));
  const groundY=Number.isFinite(sampled)?sampled:0;
  root.position.set(plan.center.x,groundY,plan.center.z);
  root.metadata={kind:'enterable-game-interior',interiorId:plan.id,slug:plan.slug,
   gameArt:true,provenance:plan.provenance,license:plan.license,surveyAuthority:false};
  root.setEnabled(false);roots.set(plan.id,root);
  buildShell(plan,root,groundY);
  const details=decorators[plan.style]?.(root)||{};
  roomRecords.push(Object.freeze({id:plan.id,slug:plan.slug,title:plan.title,style:plan.style,
   sourceFootprintId:plan.sourceFootprintId,sourcePage:plan.sourcePage,license:plan.license,
   outside:plan.outside,inside:plan.inside,exit:plan.exit,meshCount:root.getChildMeshes(false).length,
   detailCounts:Object.freeze(details),surveyAuthority:false}));
 }
 const metadata=Object.freeze({
  state:plans.length?'loaded':'unavailable',roomCount:plans.length,enterableCount:plans.length,
  rooms:Object.freeze(roomRecords),meshCount:meshes.length,instancedPropBatches:meshes.filter(mesh=>mesh.thinInstanceCount>0).length,
  materialCount:materials.length,textureCount:textures.length,
  provenance:'project-original procedural interior game art paired with CC0-1.0 local exterior models',
  surveyAuthority:false
 });
 let visible=true,disposed=false;
 function sync(position){
  const active=plans.find(plan=>position&&position.x>=plan.bounds.minX&&position.x<=plan.bounds.maxX&&
   position.z>=plan.bounds.minZ&&position.z<=plan.bounds.maxZ);
  for(const plan of plans){
   const enabled=visible&&active?.id===plan.id;
   roots.get(plan.id)?.setEnabled(enabled);
   externalStage?.setExteriorVisible?.(plan.slug,!enabled);
  }
 }
 function prompt(position){
  if(disposed)return null;
  sync(position);
  const cue=townInteriorPrompt(position,plans);
  if(!visible&&cue?.startsWith('Press E to enter'))return null;
  return cue;
 }
 function interact(position){
  if(disposed)return Object.freeze({handled:false});
  const result=interactWithTownInterior(position,plans);
  if(result.handled&&result.action==='enter'&&visible)sync(result.position);
  else if(result.handled&&result.action==='exit')sync(result.position);
  else if(result.handled)sync(position);
  return result;
 }
 function setVisible(value){
  visible=Boolean(value);
  for(const mesh of meshes){
   if(mesh.metadata?.kind==='interior-portal'&&mesh.metadata.action==='enter')mesh.setEnabled(visible);
  }
  if(!visible){
   for(const plan of plans){roots.get(plan.id)?.setEnabled(false);externalStage?.setExteriorVisible?.(plan.slug,true);}
  }
 }
 function dispose(){
  if(disposed)return;disposed=true;
  for(const root of roots.values())root.dispose(false,false);
  roots.clear();
  for(const mesh of meshes)if(mesh.metadata?.kind==='interior-portal')try{mesh.dispose(false,false);}catch{}
  for(const light of lights)light.dispose();
  for(const material of materials)material.dispose(false,false);
  for(const value of textures)value.dispose();
 }
 return Object.freeze({
  metadata,prompt,interact,setVisible,dispose,
  get meshes(){return meshes.slice();}
 });
}
