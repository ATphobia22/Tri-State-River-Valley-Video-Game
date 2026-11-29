import {localMeters,validPoint} from './geo-scene.mjs';

export const ROAD_ART_PROFILES=Object.freeze({
 street:Object.freeze({width:7.2,sidewalk:1.65,curb:.18,markings:false}),
 route:Object.freeze({width:8.6,sidewalk:1.2,curb:.18,markings:true}),
 road:Object.freeze({width:7.8,sidewalk:1.2,curb:.18,markings:false}),
 circle:Object.freeze({width:6.5,sidewalk:1.4,curb:.18,markings:false}),
 drive:Object.freeze({width:4.2,sidewalk:0,curb:0,markings:false}),
 default:Object.freeze({width:6.4,sidewalk:1.2,curb:.18,markings:false})
});
export const ROAD_ART_PROVENANCE=Object.freeze({
 source:'Indiana GIO statewide road centerlines',
 geometry:'procedural terrain-draped road, curb and sidewalk ribbons',
 widths:'artistic class-based estimates in metres',
 license:'source-derived game presentation; retain source attribution',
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
 if(type==='drive'||type==='driveway')return ROAD_ART_PROFILES.drive;
 if(type==='circle'||type==='cul-de-sac')return ROAD_ART_PROFILES.circle;
 if(/^\d{1,3}[a-z]?$/i.test(name)||type==='highway')return ROAD_ART_PROFILES.route;
 if(type==='road')return ROAD_ART_PROFILES.road;
 if(type==='street'||type==='avenue'||type==='boulevard')return ROAD_ART_PROFILES.street;
 return ROAD_ART_PROFILES.default;
}
function interpolate(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];}
function clipSegmentToCircle(a,b,radius){
 const dx=b[0]-a[0],dz=b[1]-a[1],aa=dx*dx+dz*dz;
 if(aa<1e-8)return null;
 const bb=2*(a[0]*dx+a[1]*dz),cc=a[0]*a[0]+a[1]*a[1]-radius*radius;
 const discriminant=bb*bb-4*aa*cc;
 let start=0,end=1;
 if(discriminant<0){
  if(cc>0)return null;
 }else{
  const root=Math.sqrt(discriminant),lo=(-bb-root)/(2*aa),hi=(-bb+root)/(2*aa);
  start=Math.max(0,lo);end=Math.min(1,hi);
  if(start>end)return null;
 }
 return [interpolate(a,b,start),interpolate(a,b,end)];
}
function clippedPaths(sequence,origin,radius){
 const paths=[];let current=[];
 const flush=()=>{if(current.length>=2)paths.push(current);current=[];};
 for(let i=1;i<sequence.length;i++){
  const a=sequence[i-1],b=sequence[i];
  if(!validPoint(a)||!validPoint(b)){flush();continue;}
  const localA=localMeters(a,origin),localB=localMeters(b,origin);
  const clipped=clipSegmentToCircle(localA,localB,radius);
  if(!clipped){flush();continue;}
  const [start,end]=clipped;
  const last=current.at(-1);
  if(!last||Math.hypot(last[0]-start[0],last[1]-start[1])>.08){
   flush();current=[start,end];
  }else if(Math.hypot(last[0]-end[0],last[1]-end[1])>.08){
   current.push(end);
  }
 }
 flush();
 return paths.map(path=>{
  const clean=[];
  for(const point of path)if(!clean.length||Math.hypot(point[0]-clean.at(-1)[0],point[1]-clean.at(-1)[1])>.08)clean.push(point);
  return clean;
 }).filter(path=>path.length>=2);
}
function direction(a,b){
 const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
 return length>1e-7?[dx/length,dz/length]:[0,0];
}
function offsetPath(path,offset){
 return path.map((point,index)=>{
  const previous=index>0?direction(path[index-1],point):direction(point,path[index+1]);
  const next=index<path.length-1?direction(point,path[index+1]):previous;
  const n0=[-previous[1],previous[0]],n1=[-next[1],next[0]];
  let mx=n0[0]+n1[0],mz=n0[1]+n1[1],ml=Math.hypot(mx,mz);
  if(ml<1e-6){mx=n1[0];mz=n1[1];ml=Math.hypot(mx,mz)||1;}
  mx/=ml;mz/=ml;
  const denominator=mx*n1[0]+mz*n1[1];
  let scale=Math.abs(denominator)<.35?offset:offset/denominator;
  const limit=Math.max(.05,Math.abs(offset)*2.5);
  scale=Math.max(-limit,Math.min(limit,scale));
  return [point[0]+mx*scale,point[1]+mz*scale];
 });
}
function makeBatch(){return {chunks:[],quadCount:0,vertexCount:0};}
function appendQuad(batch,corners,uvs,budget){
 if(budget.exhausted||budget.vertices+4>budget.maxVertices){budget.exhausted=true;return false;}
 let chunk=batch.chunks.at(-1);
 if(!chunk||chunk.positions.length/3+4>budget.chunkVertices){
  chunk={positions:[],indices:[],uvs:[],items:0};batch.chunks.push(chunk);
 }
 const base=chunk.positions.length/3;
 for(const point of corners)chunk.positions.push(point[0],point[1],point[2]);
 chunk.indices.push(base,base+1,base+2,base,base+2,base+3);
 chunk.uvs.push(...uvs);chunk.items++;
 batch.quadCount++;batch.vertexCount+=4;budget.vertices+=4;
 return true;
}
function yAt(heightAtLocal,x,z,offset){const value=heightAtLocal(x,z);return (Number.isFinite(value)?value:0)+offset;}
function pushStrip(batch,path,offsetA,offsetB,heightAtLocal,yOffset,tileMeters,budget){
 const sideA=offsetPath(path,offsetA),sideB=offsetPath(path,offsetB);
 for(let i=0;i<path.length-1;i++){
  const a=sideA[i],b=sideB[i],c=sideB[i+1],d=sideA[i+1];
  const length=Math.hypot(path[i+1][0]-path[i][0],path[i+1][1]-path[i][1]);
  const width=Math.abs(offsetB-offsetA);
  if(!appendQuad(batch,[
   [a[0],yAt(heightAtLocal,a[0],a[1],yOffset),a[1]],
   [b[0],yAt(heightAtLocal,b[0],b[1],yOffset),b[1]],
   [c[0],yAt(heightAtLocal,c[0],c[1],yOffset),c[1]],
   [d[0],yAt(heightAtLocal,d[0],d[1],yOffset),d[1]]
  ],[0,0,0,width/tileMeters,length/tileMeters,width/tileMeters,length/tileMeters,0],budget))return;
 }
}
function pushCurb(batch,path,halfWidth,curbWidth,heightAtLocal,budget){
 for(const side of [-1,1]){
  const inner=side*halfWidth,outer=side*(halfWidth+curbWidth);
  pushStrip(batch,path,inner,outer,heightAtLocal,.205,1.5,budget);
  const edgeA=offsetPath(path,inner),edgeB=offsetPath(path,outer);
  for(let i=0;i<path.length-1;i++){
   const a=edgeA[i],b=edgeB[i],c=edgeB[i+1],d=edgeA[i+1];
   if(!appendQuad(batch,[
    [a[0],yAt(heightAtLocal,a[0],a[1],.075),a[1]],
    [b[0],yAt(heightAtLocal,b[0],b[1],.075),b[1]],
    [c[0],yAt(heightAtLocal,c[0],c[1],.205),c[1]],
    [d[0],yAt(heightAtLocal,d[0],d[1],.205),d[1]]
   ],[0,0,0,1,1,1,1,0],budget))return;
  }
 }
}
function pushLaneDashes(batch,path,heightAtLocal,budget){
 const dashLength=3.1,gapLength=12.5,halfWidth=.075;
 let distance=0;
 for(let i=0;i<path.length-1;i++){
  const a=path[i],b=path[i+1],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  if(length<.01)continue;
  const tx=dx/length,tz=dz/length,nx=-tz,nz=tx;
  let cursor=0;
  while(cursor<length){
   const cycle=distance+cursor,phase=cycle%(dashLength+gapLength);
   const remaining=phase<dashLength?dashLength-phase:dashLength+gapLength-phase;
   if(phase<dashLength){
    const end=Math.min(length,cursor+remaining),startPoint=[a[0]+tx*cursor,a[1]+tz*cursor],endPoint=[a[0]+tx*end,a[1]+tz*end];
    const corners=[
     [startPoint[0]-nx*halfWidth,yAt(heightAtLocal,startPoint[0]-nx*halfWidth,startPoint[1]-nz*halfWidth,.112),startPoint[1]-nz*halfWidth],
     [startPoint[0]+nx*halfWidth,yAt(heightAtLocal,startPoint[0]+nx*halfWidth,startPoint[1]+nz*halfWidth,.112),startPoint[1]+nz*halfWidth],
     [endPoint[0]+nx*halfWidth,yAt(heightAtLocal,endPoint[0]+nx*halfWidth,endPoint[1]+nz*halfWidth,.112),endPoint[1]+nz*halfWidth],
     [endPoint[0]-nx*halfWidth,yAt(heightAtLocal,endPoint[0]-nx*halfWidth,endPoint[1]-nz*halfWidth,.112),endPoint[1]-nz*halfWidth]
    ];
    if(!appendQuad(batch,corners,[0,0,0,1,end-cursor,1,end-cursor,0],budget))return;
   }
   cursor+=Math.max(.01,remaining);
   if(budget.exhausted)return;
  }
  distance+=length;
 }
}
function featurePaths(feature,origin,radius){
 const paths=[];
 for(const sequence of sequences(feature?.geometry))paths.push(...clippedPaths(sequence,origin,radius));
 return paths;
}

/**
 * Build bounded, terrain-draped road ribbons from local road-centerline source features.
 * Widths, curbs and sidewalks are artistic presentation estimates, not measured roadway data.
 */
export function buildRoadSurfaceGeometry(collection,origin,heightAtLocal=()=>0,{
 radiusMeters=500,maxFeatures=180,maxCenterlineVertices=4200,
 maxGeneratedVertices=90000,chunkVertices=48000,terrainDraped=true
}={}){
 if(!validPoint(origin)||typeof heightAtLocal!=='function'||typeof terrainDraped!=='boolean'||
  !Number.isFinite(radiusMeters)||radiusMeters<=0||
  !Number.isSafeInteger(maxFeatures)||maxFeatures<1||maxFeatures>1000||
  !Number.isSafeInteger(maxCenterlineVertices)||maxCenterlineVertices<2||maxCenterlineVertices>20000||
  !Number.isSafeInteger(maxGeneratedVertices)||maxGeneratedVertices<100||maxGeneratedVertices>300000||
  !Number.isSafeInteger(chunkVertices)||chunkVertices<100||chunkVertices>60000)
  throw Error('invalid road-surface geometry budget');
 const batches={road:makeBatch(),sidewalk:makeBatch(),curb:makeBatch(),markings:makeBatch()};
 const budget={vertices:0,maxVertices:maxGeneratedVertices,chunkVertices,exhausted:false};
 let featureCount=0,pathCount=0,centerlineVertices=0,roadSegments=0,sidewalkSegments=0,curbSegments=0;
 const profileCounts=Object.create(null);
 for(const feature of collection?.features||[]){
  if(featureCount>=maxFeatures||centerlineVertices>=maxCenterlineVertices||budget.exhausted)break;
  const profile=profileFor(feature?.properties);
  const paths=featurePaths(feature,origin,radiusMeters);
  if(!paths.length)continue;
  featureCount++;
  const key=Object.keys(ROAD_ART_PROFILES).find(name=>ROAD_ART_PROFILES[name]===profile)||'default';
  profileCounts[key]=(profileCounts[key]||0)+1;
  for(const path of paths){
   if(centerlineVertices+path.length>maxCenterlineVertices)break;
   centerlineVertices+=path.length;pathCount++;
   const half=profile.width/2;
   pushStrip(batches.road,path,-half,half,heightAtLocal,.085,4.5,budget);
   roadSegments+=Math.max(0,path.length-1);
   if(profile.sidewalk>0&&profile.curb>0){
    for(const side of [-1,1]){
     const inner=side*(half+profile.curb),outer=side*(half+profile.curb+profile.sidewalk);
     pushStrip(batches.sidewalk,path,inner,outer,heightAtLocal,.155,2.5,budget);
     sidewalkSegments+=Math.max(0,path.length-1);
    }
    pushCurb(batches.curb,path,half,profile.curb,heightAtLocal,budget);
    curbSegments+=2*Math.max(0,path.length-1);
   }
   if(profile.markings&&path.length>=2)pushLaneDashes(batches.markings,path,heightAtLocal,budget);
   if(budget.exhausted)break;
  }
 }
 const freezeBatch=batch=>Object.freeze({
  chunks:Object.freeze(batch.chunks.map(chunk=>Object.freeze({
   positions:Object.freeze(chunk.positions),indices:Object.freeze(chunk.indices),
   uvs:Object.freeze(chunk.uvs),items:chunk.items
  }))),
  quadCount:batch.quadCount,vertexCount:batch.vertexCount
 });
 const result=Object.freeze({
  road:freezeBatch(batches.road),sidewalk:freezeBatch(batches.sidewalk),
  curb:freezeBatch(batches.curb),markings:freezeBatch(batches.markings),
  metadata:Object.freeze({
   state:'generated',featureCount,pathCount,centerlineVertices,roadSegments,sidewalkSegments,curbSegments,
   roadQuads:batches.road.quadCount,sidewalkQuads:batches.sidewalk.quadCount,
   curbQuads:batches.curb.quadCount,markingQuads:batches.markings.quadCount,
   generatedVertices:budget.vertices,maxGeneratedVertices,chunkVertices,
   profileCounts:Object.freeze({...profileCounts}),budgetExhausted:budget.exhausted,
   widthsAreArtistic:true,terrainDraped,sourceGeometry:'Indiana-GIO-road-centerlines',
   gameArt:true,surveyAuthority:false,verticalDatumVerified:false
  })
 });
 return result;
}
