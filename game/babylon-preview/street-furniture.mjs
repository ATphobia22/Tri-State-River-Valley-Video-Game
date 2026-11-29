import {localMeters,validPoint} from './geo-scene.mjs';
import {ROAD_ART_PROFILES} from './road-surfaces.mjs';

export const STREET_FURNITURE_PROVENANCE=Object.freeze({
 source:'Indiana GIO statewide road centerlines',
 geometry:'procedural streetlights, hydrants and street-name sign assemblies',
 dimensions:'artistic game-presentation estimates in metres',
 license:'project-original procedural game art',
 gameArt:true,surveyAuthority:false,verticalDatumVerified:false
});

function profileFor(properties={}) {
 const type=String(properties.st_postyp??properties.postyp??'').trim().toLowerCase();
 const name=String(properties.st_name??properties.name??'').trim();
 if(type==='drive'||type==='driveway')return ROAD_ART_PROFILES.drive;
 if(type==='circle'||type==='cul-de-sac')return ROAD_ART_PROFILES.circle;
 if(/^\d{1,3}[a-z]?$/i.test(name)||type==='highway')return ROAD_ART_PROFILES.route;
 if(type==='road')return ROAD_ART_PROFILES.road;
 if(type==='street'||type==='avenue'||type==='boulevard')return ROAD_ART_PROFILES.street;
 return ROAD_ART_PROFILES.default;
}
function sequences(geometry) {
 if(geometry?.type==='LineString')return [geometry.coordinates];
 if(geometry?.type==='MultiLineString')return geometry.coordinates;
 return [];
}
function interpolate(a,b,t) {
 return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
}
function clipSegment(a,b,radius) {
 const dx=b[0]-a[0],dz=b[1]-a[1],aa=dx*dx+dz*dz;
 if(aa<1e-8)return null;
 const bb=2*(a[0]*dx+a[1]*dz),cc=a[0]*a[0]+a[1]*a[1]-radius*radius;
 const discriminant=bb*bb-4*aa*cc;
 let start=0,end=1;
 if(discriminant<0) {
  if(cc>0)return null;
 } else {
  const root=Math.sqrt(discriminant),lo=(-bb-root)/(2*aa),hi=(-bb+root)/(2*aa);
  start=Math.max(0,lo);end=Math.min(1,hi);
  if(start>end)return null;
 }
 return [interpolate(a,b,start),interpolate(a,b,end)];
}
function localPaths(sequence,origin,radius) {
 const paths=[];let current=[];
 const flush=()=>{if(current.length>=2)paths.push(current);current=[];};
 for(let i=1;i<sequence.length;i++) {
  const a=sequence[i-1],b=sequence[i];
  if(!validPoint(a)||!validPoint(b)){flush();continue;}
  const clipped=clipSegment(localMeters(a,origin),localMeters(b,origin),radius);
  if(!clipped){flush();continue;}
  const [start,end]=clipped,last=current.at(-1);
  if(!last||Math.hypot(last[0]-start[0],last[1]-start[1])>.1) {
   flush();current=[start,end];
  } else if(Math.hypot(last[0]-end[0],last[1]-end[1])>.1) current.push(end);
 }
 flush();
 return paths;
}
function pathLength(path) {
 let length=0;
 for(let i=1;i<path.length;i++)length+=Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);
 return length;
}
function pointAt(path,distance) {
 let remaining=distance;
 for(let i=1;i<path.length;i++) {
  const a=path[i-1],b=path[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  if(length<1e-6)continue;
  if(remaining<=length||i===path.length-1) {
   const t=Math.max(0,Math.min(1,remaining/length));
   return {x:a[0]+dx*t,z:a[1]+dz*t,tx:dx/length,tz:dz/length};
  }
  remaining-=length;
 }
 return null;
}
function makePlacement(sample,profile,side,extraOffset,heightAtLocal,yawMode,name) {
 const nx=-sample.tz,nz=sample.tx;
 const offset=profile.width/2+profile.curb+extraOffset;
 const x=sample.x+nx*offset*side,z=sample.z+nz*offset*side;
 const ground=heightAtLocal(x,z);
 const yaw=yawMode==='road'?Math.atan2(-sample.tz,sample.tx):
  Math.atan2(nz*side,-nx*side);
 return Object.freeze({x,y:Number.isFinite(ground)?ground:0,z,yaw,side,roadName:name});
}

function makeBatch(){return {positions:[],indices:[],items:0};}
function appendBox(batch,item,center,size,yaw=0,budget) {
 if(budget.exhausted||budget.vertices+24>budget.maxVertices){budget.exhausted=true;return false;}
 const [cx,cy,cz]=center,[sx,sy,sz]=size,half=[sx/2,sy/2,sz/2];
 const [hx,hy,hz]=half;
 const faces=[
  [[-hx,-hy,-hz],[hx,-hy,-hz],[hx,hy,-hz],[-hx,hy,-hz]],
  [[hx,-hy,hz],[-hx,-hy,hz],[-hx,hy,hz],[hx,hy,hz]],
  [[-hx,-hy,hz],[-hx,-hy,-hz],[-hx,hy,-hz],[-hx,hy,hz]],
  [[hx,-hy,-hz],[hx,-hy,hz],[hx,hy,hz],[hx,hy,-hz]],
  [[-hx,hy,-hz],[hx,hy,-hz],[hx,hy,hz],[-hx,hy,hz]],
  [[-hx,-hy,hz],[hx,-hy,hz],[hx,-hy,-hz],[-hx,-hy,-hz]]
 ];
 const c=Math.cos(yaw),s=Math.sin(yaw),base=batch.positions.length/3;
 for(const face of faces)for(const p of face) {
  const lx=p[0]+cx,lz=p[2]+cz;
  batch.positions.push(
   item.x+lx*c+lz*s,
   item.y+p[1]+cy,
   item.z-lx*s+lz*c
  );
 }
 for(let face=0;face<6;face++) {
  const b=base+face*4;
  batch.indices.push(b,b+2,b+1,b,b+3,b+2);
 }
 budget.vertices+=24;batch.items++;
 return true;
}
function appendCylinder(batch,item,center,radius,height,segments=12,budget) {
 const vertices=(segments+1)*2+2;
 if(budget.exhausted||budget.vertices+vertices>budget.maxVertices){budget.exhausted=true;return false;}
 const [cx,cy,cz]=center,base=batch.positions.length/3,half=height/2;
 for(let ring=0;ring<2;ring++) {
  const y=cy+(ring?half:-half);
  for(let i=0;i<=segments;i++) {
   const angle=i/segments*Math.PI*2;
   batch.positions.push(item.x+cx+Math.cos(angle)*radius,item.y+y,item.z+cz+Math.sin(angle)*radius);
  }
 }
 for(let i=0;i<segments;i++) {
  const a=base+i,b=a+1,d=base+segments+1+i,c=d+1;
  batch.indices.push(a,c,b,a,d,c);
 }
 const bottom=base+(segments+1)*2,top=bottom+1;
 batch.positions.push(item.x+cx,item.y+cy-half,item.z+cz,item.x+cx,item.y+cy+half,item.z+cz);
 for(let i=0;i<segments;i++) {
  const a=base+i,b=a+1,c=base+segments+1+i,d=c+1;
  batch.indices.push(bottom,a,b,top,d,c);
 }
 budget.vertices+=vertices;batch.items++;
 return true;
}
function addBox(batch,item,center,size,yaw,budget){return appendBox(batch,item,center,size,yaw,budget);}
function addCylinder(batch,item,center,radius,height,budget){return appendCylinder(batch,item,center,radius,height,12,budget);}

function buildGeometry(layout,maxGeneratedVertices) {
 const batches={streetlights:makeBatch(),lampLenses:makeBatch(),hydrants:makeBatch(),streetSigns:makeBatch(),signFrames:makeBatch()};
 const budget={vertices:0,maxVertices:maxGeneratedVertices,exhausted:false};
 for(const item of layout.streetlights) {
  if(!addCylinder(batches.streetlights,item,[0,.18,0],.18,.36,budget)||
     !addCylinder(batches.streetlights,item,[0,2.78,0],.065,5.56,budget)||
     !addBox(batches.streetlights,item,[.39,5.2,0],[.92,.11,.11],item.yaw,budget)||
     !addBox(batches.streetlights,item,[.78,5.12,0],[.72,.17,.34],item.yaw,budget)||
     !addBox(batches.lampLenses,item,[.78,5.025,0],[.55,.025,.23],item.yaw,budget))break;
 }
 if(!budget.exhausted)for(const item of layout.hydrants) {
  if(!addCylinder(batches.hydrants,item,[0,.09,0],.19,.18,budget)||
     !addCylinder(batches.hydrants,item,[0,.39,0],.145,.62,budget)||
     !addCylinder(batches.hydrants,item,[0,.76,0],.17,.12,budget)||
     !addCylinder(batches.hydrants,item,[0,.91,0],.055,.18,budget)||
     !addBox(batches.hydrants,item,[.17,.48,0],[.24,.13,.14],item.yaw,budget)||
     !addBox(batches.hydrants,item,[-.17,.48,0],[.24,.13,.14],item.yaw,budget))break;
 }
 if(!budget.exhausted)for(const item of layout.streetSigns) {
  if(!addCylinder(batches.streetSigns,item,[0,1.34,0],.045,2.68,budget)||
     !addBox(batches.streetSigns,item,[0,2.35,0],[1.12,.25,.075],item.yaw,budget)||
     !addBox(batches.signFrames,item,[0,2.485,0],[1.16,.025,.09],item.yaw,budget)||
     !addBox(batches.signFrames,item,[0,2.215,0],[1.16,.025,.09],item.yaw,budget)||
     !addBox(batches.signFrames,item,[-.565,2.35,0],[.025,.25,.09],item.yaw,budget)||
     !addBox(batches.signFrames,item,[.565,2.35,0],[.025,.25,.09],item.yaw,budget))break;
 }
 return {batches,budget};
}

/** Build bounded procedural roadside props from the same local road centerlines as the road meshes. */
export function buildStreetFurnitureGeometry(collection,origin,heightAtLocal=()=>0,{
 radiusMeters=500,maxFeatures=180,maxStreetlights=48,maxHydrants=28,maxSigns=24,
 maxGeneratedVertices=24000,streetlightSpacing=88,hydrantSpacing=142
}={}) {
 if(!validPoint(origin)||typeof heightAtLocal!=='function'||
  !Number.isFinite(radiusMeters)||radiusMeters<=0||
  !Number.isSafeInteger(maxFeatures)||maxFeatures<1||maxFeatures>1000||
  !Number.isSafeInteger(maxStreetlights)||maxStreetlights<0||maxStreetlights>200||
  !Number.isSafeInteger(maxHydrants)||maxHydrants<0||maxHydrants>120||
  !Number.isSafeInteger(maxSigns)||maxSigns<0||maxSigns>120||
  !Number.isSafeInteger(maxGeneratedVertices)||maxGeneratedVertices<100||maxGeneratedVertices>100000||
  !Number.isFinite(streetlightSpacing)||streetlightSpacing<20||
  !Number.isFinite(hydrantSpacing)||hydrantSpacing<30)
  throw Error('invalid street-furniture budget');
 const layout={streetlights:[],hydrants:[],streetSigns:[]};
 const names=new Set();let featureCount=0,pathCount=0;
 for(const feature of collection?.features||[]) {
  if(featureCount>=maxFeatures)break;
  const properties=feature?.properties||{},profile=profileFor(properties);
  if(profile.sidewalk<=0||profile.curb<=0)continue;
  const name=String(properties.st_name??properties.name??'').trim().slice(0,64);
  const paths=sequences(feature?.geometry).flatMap(sequence=>localPaths(sequence,origin,radiusMeters));
  if(!paths.length)continue;
  featureCount++;
  if(name)names.add(name);
  for(const path of paths) {
   pathCount++;
   const length=pathLength(path);
   if(length<32)continue;
   let index=0;
   for(let distance=34;distance<length-12&&layout.streetlights.length<maxStreetlights;distance+=streetlightSpacing,index++) {
    const sample=pointAt(path,distance);if(!sample)continue;
    const side=(featureCount+index)%2?1:-1;
    layout.streetlights.push(makePlacement(sample,profile,side,profile.sidewalk*.68,heightAtLocal,'inward',name));
   }
   index=0;
   for(let distance=48;distance<length-12&&layout.hydrants.length<maxHydrants;distance+=hydrantSpacing,index++) {
    const sample=pointAt(path,distance);if(!sample)continue;
    const side=(featureCount+index)%2?-1:1;
    layout.hydrants.push(makePlacement(sample,profile,side,.28,heightAtLocal,'road',name));
   }
   if(name&&layout.streetSigns.length<maxSigns&&length>=48) {
    const sample=pointAt(path,Math.min(26,length*.38));
    if(sample)layout.streetSigns.push(makePlacement(sample,profile,1,profile.sidewalk*.8,heightAtLocal,'road',name));
   }
   if(layout.streetlights.length>=maxStreetlights&&layout.hydrants.length>=maxHydrants&&layout.streetSigns.length>=maxSigns)break;
  }
  if(layout.streetlights.length>=maxStreetlights&&layout.hydrants.length>=maxHydrants&&layout.streetSigns.length>=maxSigns)break;
 }
 const {batches,budget}=buildGeometry(layout,maxGeneratedVertices);
 const freezeBatch=batch=>Object.freeze({
  positions:Object.freeze(batch.positions),indices:Object.freeze(batch.indices),items:batch.items
 });
 const frozenBatches=Object.freeze(Object.fromEntries(Object.entries(batches).map(([key,batch])=>[key,freezeBatch(batch)])));
 const metadata=Object.freeze({
  state:'generated',featureCount,pathCount,
  streetlightCount:layout.streetlights.length,hydrantCount:layout.hydrants.length,streetSignCount:layout.streetSigns.length,
  meshBatchCount:Object.values(batches).filter(batch=>batch.indices.length>0).length,
  generatedVertices:budget.vertices,maxGeneratedVertices,budgetExhausted:budget.exhausted,
  namedRoads:Object.freeze([...names].slice(0,24)),
  source:'Indiana-GIO-road-centerlines',dimensionsAreArtistic:true,
  gameArt:true,surveyAuthority:false,verticalDatumVerified:false,
  provenance:STREET_FURNITURE_PROVENANCE
 });
 return Object.freeze({batches:frozenBatches,metadata,placements:Object.freeze({streetSigns:Object.freeze(layout.streetSigns.slice())})});
}
