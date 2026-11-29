/** Deterministic contracts for four enterable downtown game interiors.
 * Rooms are detached interior sets entered from locally bundled, licensed exterior game art.
 * Coordinates are playable staging positions, not surveyed building measurements.
 */
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

export const TOWN_INTERIOR_SPECS=Object.freeze([
 Object.freeze({slug:'bookstore',id:'mount-vernon-bookstore',title:'Downtown Bookstore',
  center:Object.freeze({x:20,z:-46}),width:10,depth:12,height:4.8,style:'bookstore'}),
 Object.freeze({slug:'cafe',id:'mount-vernon-cafe',title:'Downtown Café',
  center:Object.freeze({x:-20,z:-46}),width:10,depth:12,height:4.8,style:'cafe'}),
 Object.freeze({slug:'pizzeria',id:'mount-vernon-pizzeria',title:'Downtown Pizzeria',
  center:Object.freeze({x:20,z:46}),width:10,depth:12,height:4.8,style:'pizzeria'}),
 Object.freeze({slug:'market-hall',id:'mount-vernon-market-hall',title:'Downtown Market Hall',
  center:Object.freeze({x:-20,z:46}),width:10,depth:12,height:5.2,style:'market'})
]);

const makeBounds=spec=>Object.freeze({
 minX:spec.center.x-spec.width/2+.9,maxX:spec.center.x+spec.width/2-.9,
 minZ:spec.center.z-spec.depth/2+.9,maxZ:spec.center.z+spec.depth/2-.9
});
const makeInside=spec=>Object.freeze({x:spec.center.x,z:spec.center.z-3.4});
const makeExit=spec=>Object.freeze({x:spec.center.x,z:spec.center.z+5.05});

/** Find a nearby, collision-free exterior interaction point around the imported GLB. */
export function findTownInteriorPortal(asset,{canStandAt=()=>true,used=[],blockedAreas=[]}={}){
 if(!asset||!finite(asset.centerX)||!finite(asset.centerZ)||
    !finite(asset.width)||!finite(asset.depth)||asset.width<4||asset.depth<4)return null;
 const preferred=finite(asset.yaw)?asset.yaw+Math.PI/2:0;
 const baseRadius=Math.hypot(asset.width*.5,asset.depth*.5)+2.8;
 const occupied=used.filter(point=>point&&finite(point.x)&&finite(point.z));
 const candidates=[];
 for(let ring=0;ring<7;ring++){
  const radius=baseRadius+ring*1.75;
  for(let index=0;index<32;index++){
   const angle=preferred+index*Math.PI/16;
   const point=Object.freeze({
    x:Number((asset.centerX+Math.cos(angle)*radius).toFixed(3)),
    z:Number((asset.centerZ+Math.sin(angle)*radius).toFixed(3))
   });
   if(!canStandAt(point.x,point.z))continue;
   if(blockedAreas.some(bounds=>point.x>=bounds.minX&&point.x<=bounds.maxX&&point.z>=bounds.minZ&&point.z<=bounds.maxZ))continue;
   if(occupied.some(other=>distance(point,other)<8))continue;
   candidates.push({point,score:ring*10+Math.abs(Math.atan2(Math.sin(angle-preferred),Math.cos(angle-preferred)))});
  }
  if(candidates.length)break;
 }
 candidates.sort((a,b)=>a.score-b.score);
 return candidates[0]?.point??null;
}

/** Build only rooms whose corresponding local GLB was loaded and has a safe exterior portal. */
export function buildTownInteriorPlans(assets,{canStandAt=()=>true}={}){
 const records=Array.isArray(assets)?assets:[];
 const bySlug=new Map(records.filter(asset=>asset&&typeof asset.slug==='string').map(asset=>[asset.slug,asset]));
 const assetBounds=records.filter(asset=>asset&&finite(asset.centerX)&&finite(asset.centerZ)&&
  finite(asset.width)&&finite(asset.depth)&&asset.width>=2&&asset.depth>=2).map(asset=>{
  const yaw=finite(asset.yaw)?asset.yaw:0,cos=Math.abs(Math.cos(yaw)),sin=Math.abs(Math.sin(yaw));
  const halfWidth=cos*asset.width/2+sin*asset.depth/2+1.25;
  const halfDepth=sin*asset.width/2+cos*asset.depth/2+1.25;
  return Object.freeze({minX:asset.centerX-halfWidth,maxX:asset.centerX+halfWidth,
   minZ:asset.centerZ-halfDepth,maxZ:asset.centerZ+halfDepth});
 });
 const plans=[],used=[],blockedAreas=[...TOWN_INTERIOR_SPECS.map(makeBounds),...assetBounds];
 for(const spec of TOWN_INTERIOR_SPECS){
  const asset=bySlug.get(spec.slug);
  if(!asset)continue;
  const outside=findTownInteriorPortal(asset,{canStandAt,used,blockedAreas});
  if(!outside)continue;
  used.push(outside);
  plans.push(Object.freeze({
   ...spec,center:spec.center,bounds:makeBounds(spec),inside:makeInside(spec),exit:makeExit(spec),
   outside,sourceFootprintId:asset.sourceFootprintId??null,sourcePage:asset.sourcePage??null,
   license:asset.license??'unknown',sourceAsset:spec.slug,
   provenance:'project-original procedural interior paired with locally bundled exterior game art',
   surveyAuthority:false
  }));
 }
 return Object.freeze(plans);
}

function insideRoom(position,plan){
 const b=plan.bounds;
 return position.x>=b.minX&&position.x<=b.maxX&&position.z>=b.minZ&&position.z<=b.maxZ;
}

/** Deterministic prompt used by keyboard, touch and the interaction button. */
export function townInteriorPrompt(position,plans=[]){
 if(!position||!finite(position.x)||!finite(position.z))return null;
 for(const plan of plans){
  if(insideRoom(position,plan)){
   return distance(position,plan.exit)<=2.8
    ?'Press E to exit '+plan.title
    :'Explore '+plan.title+' · walk to the south doors to exit';
  }
 }
 for(const plan of plans){
  if(distance(position,plan.outside)<=4.5)return 'Press E to enter '+plan.title;
 }
 return null;
}

/** Resolve an enter/exit action. Interior positions are ordinary saved game positions. */
export function interactWithTownInterior(position,plans=[]){
 if(!position||!finite(position.x)||!finite(position.z))return Object.freeze({handled:false});
 for(const plan of plans){
  if(insideRoom(position,plan)){
   if(distance(position,plan.exit)<=2.8)return Object.freeze({
    handled:true,action:'exit',position:plan.outside,interiorId:plan.id,title:plan.title,slug:plan.slug
   });
   return Object.freeze({handled:true,action:'inside',position:null,interiorId:plan.id,title:plan.title,slug:plan.slug});
  }
 }
 for(const plan of plans){
  if(distance(position,plan.outside)<=4.5)return Object.freeze({
   handled:true,action:'enter',position:plan.inside,interiorId:plan.id,title:plan.title,slug:plan.slug
  });
 }
 return Object.freeze({handled:false});
}

/** Static collision walls for the detached room staging areas; the south doorway stays open. */
export const TOWN_INTERIOR_WALL_COLLIDERS=Object.freeze(TOWN_INTERIOR_SPECS.flatMap(spec=>{
 const {x,z}=spec.center,w=spec.width,d=spec.depth;
 return [
  Object.freeze({id:spec.id+'-west',x:x-w/2-.15,z,width:.3,depth:d,padding:.65}),
  Object.freeze({id:spec.id+'-east',x:x+w/2+.15,z,width:.3,depth:d,padding:.65}),
  Object.freeze({id:spec.id+'-north',x,z:z-d/2-.15,width:w,depth:.3,padding:.65}),
  Object.freeze({id:spec.id+'-south-left',x:x-w*.39,z:z+d/2+.15,width:w*.22,depth:.3,padding:.65}),
  Object.freeze({id:spec.id+'-south-right',x:x+w*.39,z:z+d/2+.15,width:w*.22,depth:.3,padding:.65})
 ];
}));
