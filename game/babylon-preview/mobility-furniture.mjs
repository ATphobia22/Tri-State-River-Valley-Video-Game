export const MOBILITY_FURNITURE_PROVENANCE=Object.freeze({
 source:'Indiana GIO road-centerline-derived street-name sign placements',
 geometry:'procedural parking meters and accessible bus-stop shelters',
 dimensions:'artistic game-presentation estimates in metres',
 license:'project-original procedural game art',
 gameArt:true,surveyAuthority:false,verticalDatumVerified:false
});
const finite=value=>typeof value==='number'&&Number.isFinite(value);
function batch(){return {positions:[],indices:[],items:0};}
function appendBox(target,item,center,size,yaw,budget){
 if(budget.exhausted||budget.vertices+24>budget.maxVertices){budget.exhausted=true;return false;}
 const [cx,cy,cz]=center,[sx,sy,sz]=size,hx=sx/2,hy=sy/2,hz=sz/2;
 const faces=[
  [[-hx,-hy,-hz],[hx,-hy,-hz],[hx,hy,-hz],[-hx,hy,-hz]],
  [[hx,-hy,hz],[-hx,-hy,hz],[-hx,hy,hz],[hx,hy,hz]],
  [[-hx,-hy,hz],[-hx,-hy,-hz],[-hx,hy,-hz],[-hx,hy,hz]],
  [[hx,-hy,-hz],[hx,-hy,hz],[hx,hy,hz],[hx,hy,-hz]],
  [[-hx,hy,-hz],[hx,hy,-hz],[hx,hy,hz],[-hx,hy,hz]],
  [[-hx,-hy,hz],[hx,-hy,hz],[hx,-hy,-hz],[-hx,-hy,-hz]]
 ];
 const c=Math.cos(yaw),s=Math.sin(yaw),base=target.positions.length/3;
 for(const face of faces)for(const p of face){
  const x=p[0]+cx,z=p[2]+cz;
  target.positions.push(item.x+x*c+z*s,item.y+cy+p[1],item.z-x*s+z*c);
 }
 for(let face=0;face<6;face++){
  const i=base+face*4;target.indices.push(i,i+2,i+1,i,i+3,i+2);
 }
 budget.vertices+=24;target.items++;return true;
}
function appendCylinder(target,item,center,radius,height,budget,segments=10){
 const vertices=(segments+1)*2+2;
 if(budget.exhausted||budget.vertices+vertices>budget.maxVertices){budget.exhausted=true;return false;}
 const [cx,cy,cz]=center,base=target.positions.length/3,half=height/2;
 for(let ring=0;ring<2;ring++)for(let i=0;i<=segments;i++){
  const angle=i/segments*Math.PI*2;
  target.positions.push(item.x+cx+Math.cos(angle)*radius,item.y+cy+(ring?half:-half),item.z+cz+Math.sin(angle)*radius);
 }
 for(let i=0;i<segments;i++){
  const a=base+i,b=a+1,d=base+segments+1+i,c=d+1;
  target.indices.push(a,c,b,a,d,c);
 }
 const bottom=base+(segments+1)*2,top=bottom+1;
 target.positions.push(item.x+cx,item.y+cy-half,item.z+cz,item.x+cx,item.y+cy+half,item.z+cz);
 for(let i=0;i<segments;i++){
  const a=base+i,b=a+1,c=base+segments+1+i,d=c+1;
  target.indices.push(bottom,a,b,top,d,c);
 }
 budget.vertices+=vertices;target.items++;return true;
}
function makePlacement(source,dx,dz,heightAtLocal){
 const x=source.x+dx,z=source.z+dz,ground=heightAtLocal(x,z);
 return {x,y:finite(ground)?ground:0,z,yaw:source.yaw,roadName:source.roadName};
}
/** Generate low-poly parking meters and enterable-by-foot bus shelters from named-road sign anchors. */
export function buildMobilityFurnitureGeometry(signPlacements,heightAtLocal=()=>0,{
 maxParkingMeters=48,maxBusStops=12,maxGeneratedVertices=24000,meterSpacing=2.4,busStopOffset=7.5
}={}){
 if(!Array.isArray(signPlacements)||typeof heightAtLocal!=='function'||
  !Number.isSafeInteger(maxParkingMeters)||maxParkingMeters<0||maxParkingMeters>160||
  !Number.isSafeInteger(maxBusStops)||maxBusStops<0||maxBusStops>32||
  !Number.isSafeInteger(maxGeneratedVertices)||maxGeneratedVertices<100||maxGeneratedVertices>100000||
  !finite(meterSpacing)||meterSpacing<1||meterSpacing>10||
  !finite(busStopOffset)||busStopOffset<3||busStopOffset>20)throw Error('invalid mobility-furniture budget');
 const parkingMeters=batch(),busStops=batch(),budget={vertices:0,maxVertices:maxGeneratedVertices,exhausted:false};
 const meters=[],stops=[],seenRoads=new Set();
 for(const source of signPlacements){
  if(budget.exhausted)break;
  const name=String(source?.roadName??'').trim().slice(0,64);
  if(!name||![source?.x,source?.y,source?.z,source?.yaw].every(finite))continue;
  const tx=Math.cos(source.yaw),tz=-Math.sin(source.yaw);
  for(const side of [-1,1]){
   if(meters.length>=maxParkingMeters||budget.exhausted)break;
   const item=makePlacement(source,tx*meterSpacing*side,tz*meterSpacing*side,heightAtLocal);
   if(!appendCylinder(parkingMeters,item,[0,.075,0],.085,.15,budget)||
      !appendCylinder(parkingMeters,item,[0,.57,0],.032,1.0,budget)||
      !appendBox(parkingMeters,item,[0,1.08,0],[.23,.29,.15],item.yaw,budget))break;
   meters.push(Object.freeze(item));
  }
  const key=name.toLowerCase();
  if(seenRoads.has(key)||stops.length>=maxBusStops||budget.exhausted)continue;
  seenRoads.add(key);
  const shelter=makePlacement(source,tx*busStopOffset,tz*busStopOffset,heightAtLocal);
  const ok=
   appendCylinder(busStops,shelter,[-1.58,1.12,-.62],.045,2.24,budget)&&
   appendCylinder(busStops,shelter,[1.58,1.12,-.62],.045,2.24,budget)&&
   appendCylinder(busStops,shelter,[-1.58,1.12,.62],.045,2.24,budget)&&
   appendCylinder(busStops,shelter,[1.58,1.12,.62],.045,2.24,budget)&&
   appendBox(busStops,shelter,[0,2.27,0],[3.55,.14,1.65],shelter.yaw,budget)&&
   appendBox(busStops,shelter,[0,1.27,-.72],[3.35,1.35,.07],shelter.yaw,budget)&&
   appendBox(busStops,shelter,[-1.65,1.27,0],[.07,1.35,1.35],shelter.yaw,budget)&&
   appendBox(busStops,shelter,[0,.64,.24],[2.45,.12,.42],shelter.yaw,budget);
  if(ok)stops.push(Object.freeze(shelter));
 }
 const freeze=source=>Object.freeze({positions:Object.freeze(source.positions),indices:Object.freeze(source.indices),items:source.items});
 const batches=Object.freeze({parkingMeters:freeze(parkingMeters),busStops:freeze(busStops)});
 const metadata=Object.freeze({
  state:'generated',parkingMeterCount:meters.length,busStopCount:stops.length,
  busStopBenchCount:stops.length,clearApproachWidthMeters:1.5,
  meshBatchCount:Object.values(batches).filter(value=>value.indices.length>0).length,
  generatedVertices:budget.vertices,maxGeneratedVertices,budgetExhausted:budget.exhausted,
  dimensionsAreArtistic:true,gameArt:true,surveyAuthority:false,verticalDatumVerified:false,
  provenance:MOBILITY_FURNITURE_PROVENANCE
 });
 return Object.freeze({batches,metadata,placements:Object.freeze({
  parkingMeters:Object.freeze(meters),busStops:Object.freeze(stops)
 })});
}
