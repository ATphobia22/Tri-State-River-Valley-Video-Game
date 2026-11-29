import {localMeters,validPoint} from './geo-scene.mjs';

export const ROAD_DETAILS_PROVENANCE=Object.freeze({
 source:'Indiana GIO statewide road centerlines',
 geometry:'procedural crosswalks, curb ramps, tactile warning pads and parallel parking markings',
 dimensions:'artistic game-presentation estimates in metres',
 license:'project-original procedural game art',
 gameArt:true,surveyAuthority:false,verticalDatumVerified:false
});

function sequences(geometry){
 if(geometry?.type==='LineString')return [geometry.coordinates];
 if(geometry?.type==='MultiLineString')return geometry.coordinates;
 return [];
}
function profileFor(properties={}){
 const type=String(properties.st_postyp??properties.postyp??'').trim().toLowerCase();
 const name=String(properties.st_name??properties.name??'').trim();
 if(type==='drive'||type==='driveway')return null;
 if(type==='circle'||type==='cul-de-sac')return null;
 if(/^\\d{1,3}[a-z]?$/i.test(name)||type==='highway')return null;
 if(type==='street'||type==='avenue'||type==='boulevard')
  return {width:7.2,curb:.18,sidewalk:1.65,parking:true};
 if(type==='road')return {width:7.8,curb:.18,sidewalk:1.2,parking:false};
 return null;
}
function interpolate(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];}
function clipSegment(a,b,radius){
 const dx=b[0]-a[0],dz=b[1]-a[1],aa=dx*dx+dz*dz;
 if(aa<1e-8)return null;
 const bb=2*(a[0]*dx+a[1]*dz),cc=a[0]*a[0]+a[1]*a[1]-radius*radius;
 const discriminant=bb*bb-4*aa*cc;
 let start=0,end=1;
 if(discriminant<0){if(cc>0)return null;}
 else{
  const root=Math.sqrt(discriminant),lo=(-bb-root)/(2*aa),hi=(-bb+root)/(2*aa);
  start=Math.max(0,lo);end=Math.min(1,hi);
  if(start>end)return null;
 }
 return [interpolate(a,b,start),interpolate(a,b,end)];
}
function cross(a,b){return a[0]*b[1]-a[1]*b[0];}
function intersection(a,b,c,d){
 const r=[b[0]-a[0],b[1]-a[1]],s=[d[0]-c[0],d[1]-c[1]];
 const rLength=Math.hypot(r[0],r[1]),sLength=Math.hypot(s[0],s[1]);
 if(rLength<.01||sLength<.01)return null;
 const denominator=cross(r,s);
 if(Math.abs(denominator)<1e-7)return null;
 const q=[c[0]-a[0],c[1]-a[1]];
 const t=cross(q,s)/denominator,u=cross(q,r)/denominator;
 if(t<-.001||t>1.001||u<-.001||u>1.001)return null;
 const alignment=Math.abs((r[0]*s[0]+r[1]*s[1])/(rLength*sLength));
 const angle=Math.acos(Math.max(-1,Math.min(1,alignment)))*180/Math.PI;
 if(angle<28)return null;
 return {point:[a[0]+r[0]*Math.max(0,Math.min(1,t)),a[1]+r[1]*Math.max(0,Math.min(1,t))],angle};
}
function collectSegments(collection,origin,radius,maxFeatures,maxSegments){
 const segments=[];let featureCount=0,centerlineSegments=0;
 for(let featureIndex=0;featureIndex<(collection?.features||[]).length;featureIndex++){
  if(featureCount>=maxFeatures||segments.length>=maxSegments)break;
  const feature=collection.features[featureIndex],profile=profileFor(feature?.properties);
  if(!profile)continue;
  const name=String(feature?.properties?.st_name??feature?.properties?.name??'').trim().slice(0,64);
  let accepted=false;
  for(const sequence of sequences(feature?.geometry)){
   for(let index=1;index<sequence.length;index++){
    centerlineSegments++;
    const a=sequence[index-1],b=sequence[index];
    if(!validPoint(a)||!validPoint(b))continue;
    const clipped=clipSegment(localMeters(a,origin),localMeters(b,origin),radius);
    if(!clipped)continue;
    const [start,end]=clipped,length=Math.hypot(end[0]-start[0],end[1]-start[1]);
    if(length<8)continue;
    segments.push({a:start,b:end,length,featureIndex,segmentIndex:index,name,profile});
    accepted=true;
    if(segments.length>=maxSegments)break;
   }
   if(segments.length>=maxSegments)break;
  }
  if(accepted)featureCount++;
 }
 return {segments,featureCount,centerlineSegments};
}
function addToGrid(grid,segmentIndex,segment,cellSize,budget){
 const minX=Math.floor(Math.min(segment.a[0],segment.b[0])/cellSize);
 const maxX=Math.floor(Math.max(segment.a[0],segment.b[0])/cellSize);
 const minZ=Math.floor(Math.min(segment.a[1],segment.b[1])/cellSize);
 const maxZ=Math.floor(Math.max(segment.a[1],segment.b[1])/cellSize);
 const entries=(maxX-minX+1)*(maxZ-minZ+1);
 // Bound the spatial-hash allocation itself, not only the later pair comparisons.
 if(!Number.isSafeInteger(entries)||budget.entries+entries>budget.maxEntries){
  budget.exhausted=true;return false;
 }
 for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
  const key=x+','+z;let bucket=grid.get(key);
  if(!bucket){bucket=[];grid.set(key,bucket);}
  bucket.push(segmentIndex);
 }
 budget.entries+=entries;return true;
}
function axisDirection(segment){
 let dx=(segment.b[0]-segment.a[0])/segment.length;
 let dz=(segment.b[1]-segment.a[1])/segment.length;
 if(dx<0||(Math.abs(dx)<1e-9&&dz<0)){dx=-dx;dz=-dz;}
 return {dx,dz,width:segment.profile.width,curb:segment.profile.curb,
  sidewalk:segment.profile.sidewalk,featureIndex:segment.featureIndex,name:segment.name};
}
function addAxis(cluster,segment){
 const axis=axisDirection(segment);
 const existing=cluster.axes.find(item=>Math.abs(item.dx*axis.dx+item.dz*axis.dz)>.978);
 if(existing){existing.width=Math.max(existing.width,axis.width);existing.curb=Math.max(existing.curb,axis.curb);existing.sidewalk=Math.max(existing.sidewalk,axis.sidewalk);}
 else if(cluster.axes.length<4)cluster.axes.push(axis);
}
function findIntersections(segments,{cellSize,maxCandidatePairs,maxIntersections,maxGridCellEntries,radius}){
 const grid=new Map(),gridBudget={entries:0,maxEntries:maxGridCellEntries,exhausted:false};
 for(let index=0;index<segments.length;index++){
  if(!addToGrid(grid,index,segments[index],cellSize,gridBudget))break;
 }
 const pairs=new Set(),clusters=[];let candidatePairs=0,intersectionTests=0,exhausted=false;
 for(const bucket of grid.values()){
  for(let i=0;i<bucket.length&&!exhausted;i++)for(let j=i+1;j<bucket.length;j++){
   const left=Math.min(bucket[i],bucket[j]),right=Math.max(bucket[i],bucket[j]);
   const key=left+':'+right;
   if(pairs.has(key))continue;
   pairs.add(key);
   if(++candidatePairs>maxCandidatePairs){exhausted=true;break;}
   const a=segments[left],b=segments[right];
   if(a.featureIndex===b.featureIndex)continue;
   if(a.name&&b.name&&a.name.toLowerCase()===b.name.toLowerCase())continue;
   const hit=intersection(a.a,a.b,b.a,b.b);
   if(!hit||Math.hypot(hit.point[0],hit.point[1])>radius)continue;
   intersectionTests++;
   let cluster=clusters.find(item=>Math.hypot(item.x-hit.point[0],item.z-hit.point[1])<4.5);
   if(!cluster){cluster={x:hit.point[0],z:hit.point[1],axes:[],roads:new Set()};clusters.push(cluster);}
   addAxis(cluster,a);addAxis(cluster,b);
   if(a.name)cluster.roads.add(a.name);
   if(b.name)cluster.roads.add(b.name);
  }
  if(exhausted)break;
 }
 clusters.sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z));
 const selected=clusters.slice(0,maxIntersections).filter(item=>item.axes.length>=2);
 return {clusters:selected,candidatePairs,intersectionTests,exhausted,gridCellEntries:gridBudget.entries,gridBudgetExhausted:gridBudget.exhausted};
}
function makeBatch(){return {positions:[],indices:[],items:0};}
function appendQuad(batch,corners,budget){
 if(budget.exhausted||budget.vertices+4>budget.maxVertices){budget.exhausted=true;return false;}
 // Every road-detail surface is viewed from above. Keep triangle normals upward even
 // when a line's direction or sidewalk side reverses the generated corner order.
 const a=corners[0],b=corners[1],c=corners[2];
 const abx=b[0]-a[0],abz=b[2]-a[2],acx=c[0]-a[0],acz=c[2]-a[2];
 const normalY=abz*acx-abx*acz;
 if(!Number.isFinite(normalY)||Math.abs(normalY)<1e-9)return false;
 const ordered=normalY<0?[corners[0],corners[3],corners[2],corners[1]]:corners;
 const base=batch.positions.length/3;
 for(const point of ordered)batch.positions.push(point[0],point[1],point[2]);
 batch.indices.push(base,base+1,base+2,base,base+2,base+3);
 batch.items++;budget.vertices+=4;return true;
}
function heightAt(heightAtLocal,x,z,offset){
 const sampled=heightAtLocal(x,z);
 return (Number.isFinite(sampled)?sampled:0)+offset;
}
function point(center,dir,normal,along,across){
 return [center[0]+dir[0]*along+normal[0]*across,
  center[1]+dir[1]*along+normal[1]*across];
}
function appendFlatQuad(batch,center,dir,normal,halfAlong,acrossA,acrossB,heightAtLocal,yOffset,budget){
 const corners=[
  point(center,dir,normal,-halfAlong,acrossA),
  point(center,dir,normal,-halfAlong,acrossB),
  point(center,dir,normal,halfAlong,acrossB),
  point(center,dir,normal,halfAlong,acrossA)
 ];
 return appendQuad(batch,corners.map(([x,z])=>[x,heightAt(heightAtLocal,x,z,yOffset),z]),budget);
}
function pushCrosswalk(batch,center,axis,heightAtLocal,budget){
 const dir=[axis.dx,axis.dz],normal=[-axis.dz,axis.dx];
 const halfRoad=Math.max(2.6,axis.width/2-.22),stripeCount=7,stripeWidth=.42,spacing=.72;
 let count=0;
 for(let i=0;i<stripeCount;i++){
  const along=(i-(stripeCount-1)/2)*spacing;
  const stripeCenter=[center[0]+dir[0]*along,center[1]+dir[1]*along];
  if(!appendFlatQuad(batch,stripeCenter,dir,normal,stripeWidth/2,-halfRoad,halfRoad,heightAtLocal,.113,budget))break;
  count++;
  if(budget.exhausted)break;
 }
 return count;
}
function pushRamp(batch,tactile,center,axis,side,heightAtLocal,budget){
 const dir=[axis.dx,axis.dz],normal=[-axis.dz,axis.dx];
 const inner=axis.width/2+axis.curb+.04;
 const outer=axis.width/2+axis.curb+axis.sidewalk-.05;
 const halfLength=.92;
 const corners=[
  point(center,dir,normal,-halfLength,side*inner),
  point(center,dir,normal,halfLength,side*inner),
  point(center,dir,normal,halfLength,side*outer),
  point(center,dir,normal,-halfLength,side*outer)
 ];
 const rampVertices=corners.map(([x,z],index)=>[
  x,heightAt(heightAtLocal,x,z,index<2 ? .102 : .155),z
 ]);
 if(!appendQuad(batch,rampVertices,budget))
  return {rampAdded:false,padAdded:false,dotsAdded:0,complete:false};
 const padInner=outer-.49,padOuter=outer-.05;
 if(!appendFlatQuad(tactile,center,dir,normal,.74,side*padInner,side*padOuter,heightAtLocal,.166,budget))
  return {rampAdded:true,padAdded:false,dotsAdded:0,complete:false};
 let dotsAdded=0;
 for(let row=0;row<3;row++)for(let col=0;col<5;col++){
  const along=(col-2)*.235,across=side*(padInner+.075+row*.13);
  const dotCenter=point(center,dir,normal,along,across);
  if(!appendFlatQuad(tactile,dotCenter,dir,normal,.045,-.045,.045,heightAtLocal,.183,budget))
   return {rampAdded:true,padAdded:true,dotsAdded,complete:false};
  dotsAdded++;
 }
 return {rampAdded:true,padAdded:true,dotsAdded,complete:true};
}
function samplePath(segment,distance){
 const t=Math.max(0,Math.min(1,distance/segment.length));
 return [segment.a[0]+(segment.b[0]-segment.a[0])*t,
  segment.a[1]+(segment.b[1]-segment.a[1])*t];
}
function pushParkingLine(batch,a,b,thickness,heightAtLocal,budget){
 const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
 if(length<.02)return false;
 const nx=-dz/length*thickness/2,nz=dx/length*thickness/2;
 return appendQuad(batch,[
  [a[0]+nx,heightAt(heightAtLocal,a[0]+nx,a[1]+nz,.114),a[1]+nz],
  [a[0]-nx,heightAt(heightAtLocal,a[0]-nx,a[1]-nz,.114),a[1]-nz],
  [b[0]-nx,heightAt(heightAtLocal,b[0]-nx,b[1]-nz,.114),b[1]-nz],
  [b[0]+nx,heightAt(heightAtLocal,b[0]+nx,b[1]+nz,.114),b[1]+nz]
 ],budget);
}
function buildParking(batch,segments,heightAtLocal,budget,{maxParkingStalls,stallLength}){
 let stallCount=0,segmentCount=0;
 for(const segment of segments){
  if(stallCount>=maxParkingStalls||budget.exhausted)break;
  if(!segment.profile.parking||segment.length<68)continue;
  const side=segment.featureIndex%2===0?1:-1;
  const half=segment.profile.width/2,outerOffset=side*(half-.12),innerOffset=side*(half-2.05);
  const start=18,end=segment.length-18;
  const stalls=Math.floor((end-start)/stallLength);
  if(stalls<1)continue;
  const lineStart=samplePath(segment,start),lineEnd=samplePath(segment,end);
  const normal=[-(segment.b[1]-segment.a[1])/segment.length,(segment.b[0]-segment.a[0])/segment.length];
  const sideOffset=normal.map(value=>value*side);
  const outerA=[lineStart[0]+sideOffset[0]*outerOffset*side,lineStart[1]+sideOffset[1]*outerOffset*side];
  const outerB=[lineEnd[0]+sideOffset[0]*outerOffset*side,lineEnd[1]+sideOffset[1]*outerOffset*side];
  if(!pushParkingLine(batch,outerA,outerB,.11,heightAtLocal,budget))break;
  for(let i=0;i<=stalls&&stallCount<maxParkingStalls;i++){
   const distance=start+i*stallLength;
   const center=samplePath(segment,distance);
   const a=[center[0]+sideOffset[0]*(innerOffset*side),center[1]+sideOffset[1]*(innerOffset*side)];
   const b=[center[0]+sideOffset[0]*(outerOffset*side),center[1]+sideOffset[1]*(outerOffset*side)];
   if(!pushParkingLine(batch,a,b,.11,heightAtLocal,budget))break;
   if(i<stalls)stallCount++;
  }
  segmentCount++;
 }
 return {stallCount,segmentCount};
}

/** Generate bounded crosswalks, curb cuts, tactile warning pads and parallel-parking markings. */
export function buildRoadDetailsGeometry(collection,origin,heightAtLocal=()=>0,{
 radiusMeters=500,maxFeatures=180,maxSegments=1800,cellSize=36,maxCandidatePairs=120000,maxGridCellEntries=250000,
 maxIntersections=18,maxCrosswalkSets=64,maxParkingStalls=36,maxGeneratedVertices=32000,
 crosswalkOffset=6.5,parkingStallLength=6.2
}={}){
 if(!validPoint(origin)||typeof heightAtLocal!=='function'||
  !Number.isFinite(radiusMeters)||radiusMeters<=0||
  !Number.isSafeInteger(maxFeatures)||maxFeatures<1||maxFeatures>1000||
  !Number.isSafeInteger(maxSegments)||maxSegments<1||maxSegments>12000||
  !Number.isFinite(cellSize)||cellSize<8||cellSize>200||
  !Number.isSafeInteger(maxCandidatePairs)||maxCandidatePairs<1||maxCandidatePairs>500000||
  !Number.isSafeInteger(maxGridCellEntries)||maxGridCellEntries<1||maxGridCellEntries>1000000||
  !Number.isSafeInteger(maxIntersections)||maxIntersections<1||maxIntersections>100||
  !Number.isSafeInteger(maxCrosswalkSets)||maxCrosswalkSets<1||maxCrosswalkSets>400||
  !Number.isSafeInteger(maxParkingStalls)||maxParkingStalls<0||maxParkingStalls>200||
  !Number.isSafeInteger(maxGeneratedVertices)||maxGeneratedVertices<100||maxGeneratedVertices>150000||
  !Number.isFinite(crosswalkOffset)||crosswalkOffset<3||crosswalkOffset>20||
  !Number.isFinite(parkingStallLength)||parkingStallLength<4||parkingStallLength>12)
  throw Error('invalid road-detail geometry budget');
 const collected=collectSegments(collection,origin,radiusMeters,maxFeatures,maxSegments);
 const intersections=findIntersections(collected.segments,{
  cellSize,maxCandidatePairs,maxIntersections:Math.min(maxIntersections,100),maxGridCellEntries,radius:radiusMeters
 });
 const batches={crosswalks:makeBatch(),parking:makeBatch(),curbRamps:makeBatch(),tactile:makeBatch()};
 const budget={vertices:0,maxVertices:maxGeneratedVertices,exhausted:false};
 let crosswalkCount=0,stripeCount=0,curbRampCount=0,tactilePadCount=0,tactileDotCount=0;
 for(const cluster of intersections.clusters){
  for(const axis of cluster.axes.slice(0,2)){
   for(const side of [-1,1]){
    if(crosswalkCount>=maxCrosswalkSets||budget.exhausted)break;
    const center=[cluster.x+axis.dx*crosswalkOffset*side,cluster.z+axis.dz*crosswalkOffset*side];
    const addedStripes=pushCrosswalk(batches.crosswalks,center,axis,heightAtLocal,budget);
    stripeCount+=addedStripes;
    if(addedStripes>0)crosswalkCount++;
    if(budget.exhausted)break;
    for(const rampSide of [-1,1]){
     const ramp=pushRamp(batches.curbRamps,batches.tactile,center,axis,rampSide,heightAtLocal,budget);
     if(ramp.rampAdded)curbRampCount++;
     if(ramp.padAdded)tactilePadCount++;
     tactileDotCount+=ramp.dotsAdded;
     if(!ramp.complete)break;
    }
   }
   if(crosswalkCount>=maxCrosswalkSets||budget.exhausted)break;
  }
  if(crosswalkCount>=maxCrosswalkSets||budget.exhausted)break;
 }
 const parking=buildParking(batches.parking,collected.segments,heightAtLocal,budget,{
  maxParkingStalls,stallLength:parkingStallLength
 });
 const freezeBatch=batch=>Object.freeze({
  positions:Object.freeze(batch.positions),indices:Object.freeze(batch.indices),items:batch.items
 });
 const frozen=Object.freeze(Object.fromEntries(Object.entries(batches).map(([key,batch])=>[key,freezeBatch(batch)])));
 const metadata=Object.freeze({
  state:'generated',featureCount:collected.featureCount,centerlineSegments:collected.centerlineSegments,
  candidatePairs:intersections.candidatePairs,intersectionTests:intersections.intersectionTests,
  gridCellEntries:intersections.gridCellEntries,maxGridCellEntries,gridBudgetExhausted:intersections.gridBudgetExhausted,
  intersectionCount:intersections.clusters.length,intersectionBudgetExhausted:intersections.exhausted,
  crosswalkCount,stripeCount,curbRampCount,tactilePadCount,tactileDotCount,
  parkingStallCount:parking.stallCount,parkingSegmentCount:parking.segmentCount,
  meshBatchCount:Object.values(batches).filter(batch=>batch.indices.length>0).length,
  generatedVertices:budget.vertices,maxGeneratedVertices,budgetExhausted:budget.exhausted,
  source:'Indiana-GIO-road-centerlines',dimensionsAreArtistic:true,windingPolicy:'upward-facing road-detail triangles',
  gameArt:true,surveyAuthority:false,verticalDatumVerified:false,
  provenance:ROAD_DETAILS_PROVENANCE
 });
 const intersectionPoints=Object.freeze(intersections.clusters.map(cluster=>Object.freeze({
  x:cluster.x,z:cluster.z,axes:Object.freeze(cluster.axes.slice(0,2).map(axis=>Object.freeze({
   dx:axis.dx,dz:axis.dz,width:axis.width,name:axis.name
  })))
 })));
 return Object.freeze({batches:frozen,metadata,intersections:intersectionPoints});
}
