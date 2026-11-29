/** Pure enter/exit contract for the project-original Posey County Courthouse game interior. */
export const COURTHOUSE_INTERIOR=Object.freeze({
 id:'posey-county-courthouse-lobby',
 title:'Posey County Courthouse',
 outside:Object.freeze({x:0,z:19.5}),
 inside:Object.freeze({x:0,z:-40}),
 exit:Object.freeze({x:0,z:-34.1}),
 bounds:Object.freeze({minX:-5.2,maxX:5.2,minZ:-47.2,maxZ:-32.8}),
 room:Object.freeze({centerX:0,centerZ:-40,width:12,depth:16,height:8})
});
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const insideRoom=position=>position.x>=COURTHOUSE_INTERIOR.bounds.minX&&
 position.x<=COURTHOUSE_INTERIOR.bounds.maxX&&
 position.z>=COURTHOUSE_INTERIOR.bounds.minZ&&
 position.z<=COURTHOUSE_INTERIOR.bounds.maxZ;

/** Return a deterministic player-facing prompt without consulting scene or browser state. */
export function courthouseInteriorPrompt(position){
 if(!position||!finite(position.x)||!finite(position.z))return null;
 if(insideRoom(position)){
  return distance(position,COURTHOUSE_INTERIOR.exit)<=4.5
   ?'Press E to exit the Posey County Courthouse'
   :'Courthouse lobby · walk to the south doors to exit';
 }
 return distance(position,COURTHOUSE_INTERIOR.outside)<=4.5
  ?'Press E to enter the Posey County Courthouse'
  :null;
}

/** Resolve the E-key portal action. The room remains an ordinary saved game position. */
export function interactWithCourthouseInterior(position){
 if(!position||!finite(position.x)||!finite(position.z))return Object.freeze({handled:false});
 if(insideRoom(position)){
  if(distance(position,COURTHOUSE_INTERIOR.exit)<=4.5)
   return Object.freeze({handled:true,action:'exit',position:COURTHOUSE_INTERIOR.outside});
  return Object.freeze({handled:true,action:'inside',position:null});
 }
 if(distance(position,COURTHOUSE_INTERIOR.outside)<=4.5)
  return Object.freeze({handled:true,action:'enter',position:COURTHOUSE_INTERIOR.inside});
 return Object.freeze({handled:false});
}
