import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder.js';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode.js';
import {PBRMaterial} from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import {Color3} from '@babylonjs/core/Maths/math.color.js';
import {TUCKERS_SHOP_SITE} from './shared-activities.mjs';

const PALETTE=Object.freeze({
 siding:'#e7dfca',trim:'#f6edd9',roof:'#354d4a',timber:'#6e4a32',
 window:'#77a7aa',awning:'#a94f3e',gold:'#d9b66e',ground:'#4e5a3d',
 equipment:'#b48a50',metal:'#58696a',dark:'#1b2c2a'
});

export function mountTuckersStorefront(scene){
 if(!scene)throw new TypeError('A Babylon scene is required for Tuckers Sporting Goods');
 const root=new TransformNode('tuckers-sporting-goods-storefront',scene);
 root.position.set(TUCKERS_SHOP_SITE.x,0,TUCKERS_SHOP_SITE.z);
 const meshes=[],materials=[];
 const material=(name,color,roughness=.82,metallic=0)=>{
  const value=new PBRMaterial(name,scene);
  value.albedoColor=Color3.FromHexString(color);
  value.roughness=roughness;value.metallic=metallic;
  materials.push(value);return value;
 };
 const wall=material('tuckers-warm-cream-siding',PALETTE.siding);
 const trim=material('tuckers-painted-ivory-trim',PALETTE.trim);
 const roof=material('tuckers-dark-green-metal-roof',PALETTE.roof,.58,.12);
 const timber=material('tuckers-weathered-timber',PALETTE.timber);
 const glass=material('tuckers-shop-window-glass',PALETTE.window,.18,.08);
 const awning=material('tuckers-rust-red-awning',PALETTE.awning);
 const gold=material('tuckers-sign-gold',PALETTE.gold,.45,.18);
 const metal=material('tuckers-display-metal',PALETTE.metal,.38,.52);
 const dark=material('tuckers-door-and-display-dark',PALETTE.dark);
 const ground=material('tuckers-entry-ground',PALETTE.ground);
 const equipment=material('tuckers-sports-gear-material',PALETTE.equipment,.62,.08);
 function box(name,width,height,depth,x,y,z,mat,parent=root){
  const node=MeshBuilder.CreateBox(name,{width,height,depth},scene);
  node.parent=parent;node.position.set(x,y,z);node.material=mat;node.isPickable=false;
  meshes.push(node);return node;
 }
 function cylinder(name,height,diameter,x,y,z,mat,rotationX=0){
  const node=MeshBuilder.CreateCylinder(name,{height,diameter,tessellation:12},scene);
  node.parent=root;node.position.set(x,y,z);node.rotation.x=rotationX;node.material=mat;
  node.isPickable=false;meshes.push(node);return node;
 }
 box('tuckers-store-foundation',14,.35,10,0,.18,0,ground);
 box('tuckers-main-store-volume',13,5,9,0,2.85,0,wall);
 box('tuckers-front-fascia',13,.45,.22,0,5.25,4.58,trim);
 box('tuckers-roof-canopy',14,.35,10,0,5.55,0,roof);
 box('tuckers-roof-front-edge',14,.55,.35,0,5.3,4.85,timber);
 box('tuckers-front-door-frame',2.25,3.5,.3,0,1.95,4.63,timber);
 box('tuckers-front-door',1.85,3.1,.12,0,1.9,4.82,dark);
 cylinder('tuckers-door-handle',.16,.09,.68,1.9,4.94,gold,Math.PI/2);
 for(const x of [-4.15,4.15]){
  box('tuckers-window-frame',3.5,2.7,.24,x,2.85,4.62,trim);
  box('tuckers-display-window',3.15,2.35,.08,x,2.85,4.78,glass);
  box('tuckers-window-mullion-vertical',.1,2.35,.1,x,2.85,4.84,trim);
  box('tuckers-window-mullion-horizontal',3.15,.1,.1,x,2.85,4.84,trim);
 }
 for(let i=0;i<7;i++){
  const stripeX=-5.1+i*1.7;
  box('tuckers-striped-awning-'+i,1.68,.18,1.1,stripeX,4.45,5.05,i%2?trim:awning);
 }
 box('tuckers-awning-front-valance',12,.35,.18,0,4.25,5.56,awning);
 box('tuckers-store-sign-board',9,1.25,.3,0,6.35,4.85,timber);
 const glyphs={
  T:[[0,0,1,0],[.5,0,.5,1]],
  U:[[0,0,0,1],[0,1,1,1],[1,1,1,0]],
  C:[[1,0,0,0],[0,0,0,1],[0,1,1,1]],
  K:[[0,0,0,1],[0,.5,1,0],[0,.5,1,1]],
  E:[[1,0,0,0],[0,0,0,1],[0,.5,.8,.5],[0,1,1,1]],
  R:[[0,0,0,1],[0,0,1,0],[1,0,1,.48],[0,.48,1,.48],[.48,.48,1,1]],
  S:[[1,0,0,0],[0,0,0,.5],[0,.5,1,.5],[1,.5,1,1],[1,1,0,1]],
  P:[[0,1,0,0],[0,0,1,0],[1,0,1,.5],[0,.5,1,.5]],
  O:[[0,0,1,0],[1,0,1,1],[1,1,0,1],[0,1,0,0]],
  I:[[0,0,1,0],[.5,0,.5,1],[0,1,1,1]],
  N:[[0,1,0,0],[0,0,1,1],[1,1,1,0]],
  G:[[1,0,0,0],[0,0,0,1],[0,1,1,1],[1,1,1,.55],[1,.55,.55,.55]],
  D:[[0,0,0,1],[0,0,.72,0],[.72,0,1,.5],[1,.5,.72,1],[.72,1,0,1]]
 };
 function makeWord(word,centerY,scale,gap,z){
  const total=word.length*scale+(word.length-1)*gap;
  let cursor=-total/2;
  for(const letter of word){
   for(const [x1,y1,x2,y2] of glyphs[letter]||[]){
    const ax=cursor+x1*scale,ay=centerY+(0.5-y1)*scale;
    const bx=cursor+x2*scale,by=centerY+(0.5-y2)*scale;
    const dx=bx-ax,dy=by-ay,length=Math.hypot(dx,dy);
    const stroke=box('tuckers-sign-letter-stroke',{width:length,height:scale*.105,depth:.075},
     (ax+bx)/2,(ay+by)/2,z,gold);
    stroke.rotation.z=Math.atan2(dy,dx);
   }
   cursor+=scale+gap;
  }
 }
 makeWord('TUCKERS',6.52,.72,.17,5.05);
 makeWord('SPORTING',6.02,.27,.065,5.05);
 makeWord('GOODS',5.78,.27,.09,5.05);
 for(const x of [-5.4,5.4])box('tuckers-storefront-post',.28,4.2,.28,x,2.35,5.1,timber);
 for(const x of [-4.3,0,4.3]){
  box('tuckers-interior-display-shelf',2.3,.16,1.1,x,1.1,2.1,metal);
  box('tuckers-shelf-support',.14,1.5,.14,x-1,1.55,2.1,timber);
  box('tuckers-shelf-support',.14,1.5,.14,x+1,1.55,2.1,timber);
  for(let j=0;j<3;j++)box('tuckers-sports-gear-display',.34,.45,.34,x-.62+j*.62,1.42,2.05, j===1?gold:equipment);
 }
 for(const x of [-5.6,5.6]){
  box('tuckers-side-wall-window',2.1,1.8,.12,x,2.9,0,glass);
 }
 box('tuckers-entry-walkway',5,.12,4,0,.12,7,ground);
 const welcomeRing=MeshBuilder.CreateTorus('tuckers-walk-up-interaction-ring',{
  diameter:TUCKERS_SHOP_SITE.radius*2,thickness:.09,tessellation:48
 },scene);
 welcomeRing.parent=root;welcomeRing.position.set(0,.08,0);
 welcomeRing.material=gold;welcomeRing.isPickable=false;meshes.push(welcomeRing);
 const collisionFootprints=Object.freeze([
  Object.freeze({slug:'tuckers-store-left-wall',centerX:TUCKERS_SHOP_SITE.x-6.5,centerZ:TUCKERS_SHOP_SITE.z,width:2.1,depth:9}),
  Object.freeze({slug:'tuckers-store-right-wall',centerX:TUCKERS_SHOP_SITE.x+6.5,centerZ:TUCKERS_SHOP_SITE.z,width:2.1,depth:9}),
  Object.freeze({slug:'tuckers-store-back-wall',centerX:TUCKERS_SHOP_SITE.x,centerZ:TUCKERS_SHOP_SITE.z-4.5,width:13,depth:2.1}),
  Object.freeze({slug:'tuckers-store-front-left',centerX:TUCKERS_SHOP_SITE.x-5,centerZ:TUCKERS_SHOP_SITE.z+4.5,width:4,depth:2.1}),
  Object.freeze({slug:'tuckers-store-front-right',centerX:TUCKERS_SHOP_SITE.x+5,centerZ:TUCKERS_SHOP_SITE.z+4.5,width:4,depth:2.1})
 ]);
 const metadata=Object.freeze({
  name:'Tuckers Sporting Goods',position:Object.freeze({x:TUCKERS_SHOP_SITE.x,z:TUCKERS_SHOP_SITE.z}),
  interactionRadius:TUCKERS_SHOP_SITE.radius,renderedMeshes:meshes.length,
  collisionFootprints,
  features:Object.freeze(['walk-up storefront','painted siding','roof and awning','lettered sign',
   'glass display windows','interior gear shelves','shop interaction ring','doorway collision opening'])
 });
 return Object.freeze({
  metadata,
  contains(position){
   return Number.isFinite(position?.x)&&Number.isFinite(position?.z)&&
    Math.hypot(position.x-TUCKERS_SHOP_SITE.x,position.z-TUCKERS_SHOP_SITE.z)<=TUCKERS_SHOP_SITE.radius;
  },
  dispose(){
   for(const mesh of meshes)mesh.dispose(false,false);
   for(const value of materials)value.dispose();
   root.dispose(false,false);
  }
 });
}
