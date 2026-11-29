/** Project-original, enterable Posey County Courthouse lobby/courtroom interior for Babylon WebGL2.
 * Geometry, dimensions and placement are fictional game art; no survey authority is implied.
 */
import {
 MeshBuilder,TransformNode,PBRMaterial,Texture,Color3,Vector3,Matrix,Quaternion,PointLight
} from '@babylonjs/core';
import {COURTHOUSE_INTERIOR,courthouseInteriorPrompt,interactWithCourthouseInterior} from './interior-contract.mjs';
import concreteColorUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_Color.jpg?url';
import concreteNormalUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_NormalGL.jpg?url';
import concreteRoughnessUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_Roughness.jpg?url';
import woodColorUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_Color.jpg?url';
import woodNormalUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_NormalGL.jpg?url';
import woodRoughnessUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_Roughness.jpg?url';

export function mountCourthouseInterior(scene,{heightAtLocal=()=>0}={}){
 if(!scene)throw new TypeError('Babylon scene is required');
 const spec=COURTHOUSE_INTERIOR,base=heightAtLocal(0,spec.room.centerZ);
 const groundY=Number.isFinite(base)?base:0;
 const root=new TransformNode('Posey-County-Courthouse-Interior',scene);
 // The foundation top is the walking surface; align it to the sampled terrain height.
 root.position.set(spec.room.centerX,groundY-.15,spec.room.centerZ);
 root.metadata={kind:'enterable-game-interior',id:spec.id,gameArt:true,
  provenance:'project-original-procedural-interior',surveyAuthority:false};
 root.setEnabled(false);
 const meshes=[],materials=[],textures=[],lights=[];
 const makeMaterial=(name,color,{roughness=.82,metallic=0,emissive=null}={})=>{
  const material=new PBRMaterial(name,scene);
  material.albedoColor=Color3.FromHexString(color);
  material.roughness=roughness;material.metallic=metallic;
  material.backFaceCulling=false;
  if(emissive)material.emissiveColor=Color3.FromHexString(emissive);
  materials.push(material);return material;
 };
 const stone=makeMaterial('courthouse-interior-warm-limestone','#b9ae99');
 const marble=makeMaterial('courthouse-interior-marble','#d8d1c1',{roughness:.28});
 const marbleAlt=makeMaterial('courthouse-interior-marble-alt','#aeb5b5',{roughness:.32});
 const walnut=makeMaterial('courthouse-interior-walnut','#553421',{roughness:.48});
 const walnutLight=makeMaterial('courthouse-interior-walnut-light','#8a5b36',{roughness:.54});
 const brass=makeMaterial('courthouse-interior-aged-brass','#a67c39',{roughness:.31,metallic:.72});
 const glass=makeMaterial('courthouse-interior-stained-glass','#416b79',{roughness:.18,metallic:.08,emissive:'#0b2029'});
 const carpet=makeMaterial('courthouse-interior-rug','#6b2524',{roughness:.98});
 const plaster=makeMaterial('courthouse-interior-plaster','#e1d8c8');
 const dark=makeMaterial('courthouse-interior-dark-metal','#292d2e',{roughness:.36,metallic:.55});
 const emit=makeMaterial('courthouse-interior-lamp-glow','#f4d99b',{roughness:.2,emissive:'#f4bf66'});
 const loadTexture=(url,name,tiling=1)=>{
  const texture=new Texture(url,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE);
  texture.name=name;texture.uScale=tiling;texture.vScale=tiling;
  textures.push(texture);return texture;
 };
 const concreteColor=loadTexture(concreteColorUrl,'ambientCG-Concrete049-color',2.2);
 const concreteNormal=loadTexture(concreteNormalUrl,'ambientCG-Concrete049-normalGL',2.2);
 const concreteRoughness=loadTexture(concreteRoughnessUrl,'ambientCG-Concrete049-roughness',2.2);
 const woodColor=loadTexture(woodColorUrl,'ambientCG-Wood099-color',1.6);
 const woodNormal=loadTexture(woodNormalUrl,'ambientCG-Wood099-normalGL',1.6);
 const woodRoughness=loadTexture(woodRoughnessUrl,'ambientCG-Wood099-roughness',1.6);
 for(const material of [stone,marble,marbleAlt]){
  material.albedoTexture=concreteColor;material.bumpTexture=concreteNormal;
  material.metallicTexture=concreteRoughness;
  material.useRoughnessFromMetallicTextureGreen=true;
  material.useMetallnessFromMetallicTextureBlue=false;material.metallic=0;
 }
 for(const material of [walnut,walnutLight]){
  material.albedoTexture=woodColor;material.bumpTexture=woodNormal;
  material.metallicTexture=woodRoughness;
  material.useRoughnessFromMetallicTextureGreen=true;
  material.useMetallnessFromMetallicTextureBlue=false;material.metallic=0;
 }
 const attach=(mesh,material,position,rotationY=0)=>{
  mesh.parent=root;mesh.position.set(position[0],position[1],position[2]);
  mesh.rotation.y=rotationY;mesh.material=material;mesh.isPickable=false;
  mesh.receiveShadows=true;mesh.metadata={gameArt:true,interiorId:spec.id,surveyAuthority:false};
  meshes.push(mesh);return mesh;
 };
 const box=(name,w,h,d,position,material,rotationY=0)=>
  attach(MeshBuilder.CreateBox(name,{width:w,height:h,depth:d},scene),material,position,rotationY);
 const cylinder=(name,height,diameter,position,material,{top=diameter,bottom=diameter,tessellation=20}={})=>
  attach(MeshBuilder.CreateCylinder(name,{height,diameterTop:top,diameterBottom:bottom,tessellation},scene),material,position);
 const sphere=(name,diameter,position,material)=>
  attach(MeshBuilder.CreateSphere(name,{diameter,segments:12},scene),material,position);
 const torus=(name,diameter,thickness,position,material)=>
  attach(MeshBuilder.CreateTorus(name,{diameter,thickness,tessellation:32},scene),material,position);
 const tileBatch=(name,material,tiles)=>{
  if(!tiles.length)return null;
  const mesh=MeshBuilder.CreateBox(name,{width:1.82,height:.055,depth:1.82},scene);
  mesh.parent=root;mesh.material=material;mesh.isPickable=false;mesh.receiveShadows=true;
  const matrices=new Float32Array(tiles.length*16);
  for(let i=0;i<tiles.length;i++){
   Matrix.Compose(Vector3.One(),Quaternion.Identity(),
    new Vector3(tiles[i][0],.1775,tiles[i][1])).copyToArray(matrices,i*16);
  }
  mesh.thinInstanceSetBuffer('matrix',matrices,16,true);
  mesh.thinInstanceCount=tiles.length;
  mesh.metadata={gameArt:true,detailTier:'LOD5-interior-floor-tiles',tileCount:tiles.length,
   interiorId:spec.id,surveyAuthority:false};
  meshes.push(mesh);return mesh;
 };

 // Stone floor, alternating marble inlays and a central ceremonial runner.
 box('courthouse-interior-foundation',12,.34,16,[0,-.02,0],stone);
 const lightTiles=[],darkTiles=[];
 for(let row=0;row<8;row++)for(let col=0;col<6;col++){
  const tile=[-5+col*2,-7+row*2];
  ((row+col)%2?darkTiles:lightTiles).push(tile);
 }
 tileBatch('courthouse-interior-marble-tile-batch',marble,lightTiles);
 tileBatch('courthouse-interior-marble-alt-tile-batch',marbleAlt,darkTiles);
 box('courthouse-interior-center-runner',3.2,.035,12,[0,.2225,.1],carpet);

 // Perimeter walls include a framed, double-door opening on the south elevation.
 box('courthouse-interior-north-wall',12,8,.5,[0,4,-7.75],stone);
 box('courthouse-interior-west-wall',.5,8,16,[-5.75,4,0],stone);
 box('courthouse-interior-east-wall',.5,8,16,[5.75,4,0],stone);
 box('courthouse-interior-south-wall-left',3.5,8,.5,[-4.25,4,7.75],stone);
 box('courthouse-interior-south-wall-right',3.5,8,.5,[4.25,4,7.75],stone);
 for(const [x,z,w,d] of [[0,-7.42,11.5,.16],[-5.42,0,.16,15.5],[5.42,0,.16,15.5],[-4.25,7.42,3.35,.16],[4.25,7.42,3.35,.16]]){
  box('courthouse-interior-walnut-wainscot',w,1.5,d,[x,1.05,z],walnut);
  box('courthouse-interior-brass-chair-rail',w,.09,d+.06,[x,1.86,z],brass);
  box('courthouse-interior-plaster-crown',w,.24,d+.08,[x,7.78,z],plaster);
 }
 // Double doors, transom, handles and stone surround.
 box('courthouse-interior-door-frame-left',.24,5.2,.34,[-2.55,2.65,7.48],stone);
 box('courthouse-interior-door-frame-right',.24,5.2,.34,[2.55,2.65,7.48],stone);
 box('courthouse-interior-door-header',5.3,.32,.4,[0,5.1,7.48],stone);
 for(const x of [-1.15,1.15]){
  box('courthouse-interior-double-door-leaf',2.2,4.25,.18,[x,2.45,7.42],walnutLight);
  box('courthouse-interior-door-recess-panel',1.72,3.5,.045,[x,2.45,7.3],walnut);
  cylinder('courthouse-interior-brass-door-handle',.14,.09,[x+(x<0?.72:-.72),2.25,7.24],brass,{top:.09,bottom:.09,tessellation:12});
 }
 box('courthouse-interior-transom-glass',4.35,.78,.12,[0,5.65,7.42],glass);
 box('courthouse-interior-entry-threshold',5.1,.18,.72,[0,.12,7.5],marble);

 // Classical columns, plinths, capitals and architrave details.
 for(const x of [-4.15,4.15])for(const z of [-4.6,1.8]){
  box('courthouse-interior-column-plinth',1.05,.34,1.05,[x,.42,z],marble);
  cylinder('courthouse-interior-column-base',.42,.88,[x,.8,z],stone,{top:.98,bottom:.88});
  cylinder('courthouse-interior-fluted-column-shaft',5.65,.62,[x,3.84,z],plaster,{top:.7,bottom:.62,tessellation:24});
  cylinder('courthouse-interior-column-capital',.48,1.05,[x,6.88,z],marble,{top:1.05,bottom:.78});
  box('courthouse-interior-capital-abacus',1.12,.16,1.12,[x,7.18,z],stone);
 }
 box('courthouse-interior-architrave-north',10.6,.42,.42,[0,7.15,-5.8],plaster);
 box('courthouse-interior-architrave-south',10.6,.42,.42,[0,7.15,5.8],plaster);

 // Close the room with a coffered plaster ceiling so the chandelier and sconces read as an interior.
 box('courthouse-interior-ceiling-plaster',12,.28,16,[0,7.96,0],plaster);
 for(const x of [-4,0,4])
  box('courthouse-interior-ceiling-longitudinal-beam',.24,.22,16,[x,7.68,0],stone);
 for(const z of [-6,-2,2,6])
  box('courthouse-interior-ceiling-cross-beam',12,.22,.24,[0,7.68,z],stone);
 for(const x of [-2,2])for(const z of [-4,0,4])
  box('courthouse-interior-ceiling-coffer-panel',3.55,.06,3.55,[x,7.79,z],marbleAlt);
 cylinder('courthouse-interior-ceiling-brass-medallion',.08,2.45,[0,7.72,0],brass,
  {top:2.45,bottom:2.45,tessellation:48});

 // Six inset stained-glass window bays and brass mullions add side-wall daylight detail.
 for(const side of [-1,1])for(const z of [-4.2,0,4.2]){
  box('courthouse-interior-stained-glass-window-frame',.2,2.35,1.58,[side*5.45,4.75,z],walnut);
  box('courthouse-interior-stained-glass-window-panel',.08,2.08,1.28,[side*5.34,4.75,z],glass);
  for(const offset of [-.4,.4])
   box('courthouse-interior-stained-glass-window-mullion',.055,2.02,.06,
    [side*5.28,4.75,z+offset],brass);
  box('courthouse-interior-stained-glass-window-crossbar',.055,.07,1.26,
   [side*5.28,4.75,z],brass);
 }
 for(const side of [-1,1])for(const z of [-3,3]){
  box('courthouse-interior-wall-sconce-plate',.12,.52,.4,[side*5.34,6.35,z],brass);
  sphere('courthouse-interior-wall-sconce-globe',.26,[side*5.22,6.35,z],emit);
 }

 // North-end judge's bench, counsel desks, gallery rail and public benches.
 box('courthouse-interior-judge-bench-base',6.6,1.15,1.25,[0,.9,-6.15],walnut);
 box('courthouse-interior-judge-bench-top',7,.22,1.5,[0,1.58,-6.15],walnutLight);
 box('courthouse-interior-judge-bench-front-panel',5.8,.68,.12,[0,.92,-5.48],walnutLight);
 box('courthouse-interior-courtroom-dais',8,.28,2.4,[0,.36,-5.35],carpet);
 for(const x of [-2.6,2.6]){
  box('courthouse-interior-counsel-table',2.2,.18,1,[x,.92,-3.25],walnut);
  box('courthouse-interior-counsel-table-leg',.14,.8,.14,[x,.48,-3.25],brass);
  box('courthouse-interior-counsel-chair-seat',.9,.18,.85,[x,1.05,-1.8],walnutLight);
  box('courthouse-interior-counsel-chair-back',.9,1.1,.18,[x,1.62,-1.38],walnut);
 }
 for(const z of [1.7,3.7,5.7]){
  for(const x of [-3.7,0,3.7]){
   box('courthouse-interior-public-bench-seat',3.05,.22,.7,[x,.68,z],walnut);
   box('courthouse-interior-public-bench-back',3.05,1.05,.16,[x,1.22,z+.25],walnutLight);
   for(const legX of [x-1.25,x+1.25])
    box('courthouse-interior-public-bench-leg',.12,.62,.12,[legX,.32,z],brass);
  }
 }
 // Reception counter and clerk station on the west wall.
 box('courthouse-interior-clerk-counter-base',3.8,1.1,1.05,[-3.7,.86,-.6],walnut);
 box('courthouse-interior-clerk-counter-top',4,.18,1.2,[-3.7,1.5,-.6],marble);
 box('courthouse-interior-clerk-counter-front',3.4,.72,.12,[-3.7,.88,-.02],walnutLight);
 box('courthouse-interior-clerk-monitor',.72,.55,.12,[-3.7,2.05,-1],dark);
 box('courthouse-interior-clerk-monitor-screen',.62,.42,.035,[-3.7,2.06,-.92],glass);

 // A short ceremonial stair and upper landing on the east side.
 for(let i=0;i<7;i++){
  const stepY=.22+i*.31,stepZ=-1.8-i*.68;
  box('courthouse-interior-gallery-stair-step',2.4,.32,1.05,[4.35,stepY,stepZ],marble);
 }
 box('courthouse-interior-gallery-landing',2.8,.3,2.2,[4.35,2.55,-6.3],marble);
 for(const z of [-4.5,-3,-1.5,0,1.5]){
  cylinder('courthouse-interior-gallery-baluster',1.1,.07,[5.35,3.1,z],brass,{top:.07,bottom:.07,tessellation:8});
 }
 box('courthouse-interior-gallery-railing',.16,.2,7.2,[5.35,3.7,-1.8],walnut);

 // Framed local-history panels use generated color fields and linework, not unlicensed photos.
 for(const x of [-3.6,0,3.6]){
  box('courthouse-interior-history-panel-frame',2.15,1.65,.18,[x,4.55,-7.42],walnut);
  box('courthouse-interior-history-panel-art',1.82,1.32,.07,[x,4.55,-7.3],x===0?glass:marbleAlt);
  box('courthouse-interior-history-panel-caption',1.2,.08,.06,[x,3.5,-7.29],brass);
 }
 // Warm brass chandelier, hanging chain, candle cups and emissive bulbs.
 cylinder('courthouse-interior-chandelier-stem',1.5,.09,[0,6.05,0],brass,{top:.09,bottom:.09});
 torus('courthouse-interior-chandelier-ring',3.2,.12,[0,5.55,0],brass);
 torus('courthouse-interior-chandelier-inner-ring',1.75,.08,[0,5.85,0],brass);
 for(let i=0;i<8;i++){
  const angle=i*Math.PI/4,x=Math.cos(angle)*1.35,z=Math.sin(angle)*1.35;
  cylinder('courthouse-interior-chandelier-arm',.1,.08,[x,5.8,z],brass);
  cylinder('courthouse-interior-chandelier-cup',.2,.22,[x,5.95,z],brass);
  sphere('courthouse-interior-chandelier-bulb',.24,[x,6.14,z],emit);
 }
 const chandelierLight=new PointLight('courthouse-interior-chandelier-light',new Vector3(0,6.2,0),scene);
 chandelierLight.parent=root;chandelierLight.diffuse=new Color3(1,.78,.48);
 chandelierLight.intensity=.85;chandelierLight.range=23;lights.push(chandelierLight);

 // Doorway signs, clock and framed notice board.
 box('courthouse-interior-entry-sign-board',3.4,.48,.14,[0,6.15,7.18],walnut);
 box('courthouse-interior-entry-sign-lettering',2.8,.12,.05,[0,6.15,7.07],brass);
 cylinder('courthouse-interior-court-clock-face',.78,.12,[0,5.5,-7.36],brass,{top:.12,bottom:.12,tessellation:32});
 sphere('courthouse-interior-clock-center',.1,[0,5.5,-7.24],dark);
 box('courthouse-interior-notice-board-frame',1.7,1.25,.14,[-5.35,4.2,3.2],walnut);
 box('courthouse-interior-notice-board',1.45,1,.07,[-5.24,4.2,3.2],marbleAlt);

 // Separate entry/exit rings are visual cues; E-key interaction performs the transition.
 const outsideHeight=heightAtLocal(spec.outside.x,spec.outside.z);
 const outsideRing=MeshBuilder.CreateTorus('courthouse-exterior-entry-portal',
  {diameter:3.2,thickness:.16,tessellation:32},scene);
 outsideRing.position.set(spec.outside.x,(Number.isFinite(outsideHeight)?outsideHeight:0)+.12,spec.outside.z);
 outsideRing.material=emit;outsideRing.isPickable=false;
 outsideRing.metadata={kind:'interior-portal',action:'enter',interiorId:spec.id,gameArt:true,surveyAuthority:false};
 meshes.push(outsideRing);
 const insideRing=torus('courthouse-interior-exit-portal',2.6,.13,[0,.34,5.6],emit);
 insideRing.metadata={kind:'interior-portal',action:'exit',interiorId:spec.id,gameArt:true,surveyAuthority:false};
 const metadata=Object.freeze({
  state:'loaded',id:spec.id,title:spec.title,enterable:true,roomCount:1,
  meshCount:meshes.length,interiorTileInstances:lightTiles.length+darkTiles.length,stainedGlassWindowCount:6,cofferedCeilingPanels:6,
  architecturalFeatures:['marble tile floor','classical columns','courtroom bench','public gallery benches',
   'clerk counter','stair landing','history panels','brass chandelier','coffered plaster ceiling','six stained-glass window bays','double entry doors'],
  portal:{outside:spec.outside,inside:spec.inside,exit:spec.exit},
  provenance:'project-original procedural interior game art',materialSources:['ambientCG Concrete049 CC0-1.0','ambientCG Wood099 CC0-1.0'],surveyAuthority:false
 });
 let disposed=false,visible=true;
 function dispose(){
  if(disposed)return;disposed=true;
  for(const light of lights)light.dispose();
  for(const mesh of meshes)try{mesh.dispose(false,false);}catch{}
  root.dispose(false,false);
  for(const material of materials)material.dispose(false,false);
  for(const texture of textures)texture.dispose();
 }
 function prompt(position){
  const inside=!!position&&Number.isFinite(position.x)&&Number.isFinite(position.z)&&
   position.x>=spec.bounds.minX&&position.x<=spec.bounds.maxX&&
   position.z>=spec.bounds.minZ&&position.z<=spec.bounds.maxZ;
  root.setEnabled(visible&&inside);
  return courthouseInteriorPrompt(position);
 }
 function interact(position){
  const result=interactWithCourthouseInterior(position);
  if(result.handled&&result.action==='enter')root.setEnabled(visible);
  if(result.handled&&result.action==='exit')root.setEnabled(false);
  return result;
 }
 return Object.freeze({
  get meshes(){return meshes.slice();},
  metadata,
  prompt,
  interact,
  setVisible(value){visible=Boolean(value);outsideRing.setEnabled(visible);if(!visible)root.setEnabled(false);},
  dispose
 });
}
