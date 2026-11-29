import {localMeters,validPoint} from './geo-scene.mjs';

const FACADE_STYLES=Object.freeze(['red-brick','warm-brick','limestone','cream-stucco','painted-siding']);

/** Map descriptive source tags to a closed, authored game-art palette. */
function sourceFacadeStyle(properties){
 const material=String(properties['building:material']??properties.material??'').toLowerCase();
 const colour=String(properties['building:colour']??properties.colour??'').toLowerCase();
 const hint=material+' '+colour;
 if(/brick|red|terracotta|brown|orange/.test(hint))return 'red-brick';
 if(/limestone|stone|concrete|gray|grey/.test(hint))return 'limestone';
 if(/wood|timber|siding|weatherboard/.test(hint))return 'painted-siding';
 if(/stucco|plaster|cream|white|sand/.test(hint))return 'cream-stucco';
 return null;
}

/** Stable variation prevents every untagged downtown building sharing one tint. */
function estimatedFacadeStyle(points,area){
 const center=points.reduce((sum,p)=>[sum[0]+p[0]/points.length,sum[1]+p[1]/points.length],[0,0]);
 const seed=Math.abs(Math.trunc((center[0]*17.17+center[1]*31.73+area*.071)*1000));
 return FACADE_STYLES[seed%FACADE_STYLES.length];
}

/** Append one shallow, wall-aligned architectural detail box. */
function pushFacadeBox(target,{x,z,tx,tz,nx,nz,y,halfWidth,halfHeight,halfDepth=.055,offset=.09}){
 if(!(halfWidth>0&&halfHeight>0&&halfDepth>0))return;
 const base=target.positions.length/3,corners=[
  [-halfWidth,-halfHeight,-halfDepth],[halfWidth,-halfHeight,-halfDepth],
  [halfWidth,halfHeight,-halfDepth],[-halfWidth,halfHeight,-halfDepth],
  [-halfWidth,-halfHeight,halfDepth],[halfWidth,-halfHeight,halfDepth],
  [halfWidth,halfHeight,halfDepth],[-halfWidth,halfHeight,halfDepth]
 ];
 for(const [along,vertical,depth] of corners){
  target.positions.push(x+tx*along+nx*(offset+depth),y+vertical,z+tz*along+nz*(offset+depth));
 }
 target.indices.push(
  base,base+1,base+2,base,base+2,base+3,
  base+5,base+4,base+7,base+5,base+7,base+6,
  base+4,base,base+3,base+4,base+3,base+7,
  base+1,base+5,base+6,base+1,base+6,base+2,
  base+3,base+2,base+6,base+3,base+6,base+7,
  base+4,base+5,base+1,base+4,base+1,base
 );
 target.boxCount++;
}

/**
 * Fast, reproducible downtown game massing from source building footprints.
 * Heights are artistic estimates, never survey or building-record claims.
 * Facade palette hints are presentation-only and always map to fixed local materials.
 * The optional LOD4 detail pass creates bounded cornices, string courses,
 * corner pilasters, window frames and a single street-facing entry per building.
 */
/** Stable footprint seed for reproducible roof variation. */
function roofSeed(points,area){
 const center=points.reduce((sum,p)=>[sum[0]+p[0]/points.length,sum[1]+p[1]/points.length],[0,0]);
 return Math.abs(Math.trunc((center[0]*17.17+center[1]*31.73+area*.071)*1000));
}
function longestFootprintAxis(points){
 let length=0,axis=[1,0];
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1],candidate=Math.hypot(dx,dz);
  if(candidate>length){length=candidate;axis=[dx/candidate,dz/candidate];}
 }
 return {axis,normal:[-axis[1],axis[0]],length};
}
function selectRoofStyle(properties,aspect,area,seed){
 const hint=String(properties['roof:shape']??properties.roofShape??properties.roof_shape??'').toLowerCase();
 if(/parapet/.test(hint))return 'parapet';
 if(/flat/.test(hint))return 'flat';
 if(/gable|gabled|pitched/.test(hint))return 'gable';
 if(/hip|hipped/.test(hint))return 'hip';
 if(/shed|lean/.test(hint))return 'shed';
 if(area>450)return seed%2?'flat':'parapet';
 if(aspect>1.35)return seed%5===0?'hip':'gable';
 return seed%4===0?'gable':'hip';
}
function selectRoofMaterial(properties,style,seed){
 const hint=String(properties['roof:material']??properties.roof_material??'').toLowerCase();
 if(/metal|steel|standing seam/.test(hint))return 'metal';
 if(/slate/.test(hint))return 'slate';
 if(/tile|clay/.test(hint))return 'clay-tile';
 if(/membrane|bitumen|tar|gravel|concrete/.test(hint))return 'membrane';
 if(style==='flat'||style==='parapet')return 'membrane';
 return seed%5===0?'clay-tile':seed%3===0?'slate':'asphalt-shingle';
}
function clipRoofHalf(points,nx,nz,boundary,keepGreater){
 const clipped=[];
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length];
  const da=a[0]*nx+a[1]*nz-boundary,db=b[0]*nx+b[1]*nz-boundary;
  const insideA=keepGreater?da>=-1e-8:da<=1e-8;
  const insideB=keepGreater?db>=-1e-8:db<=1e-8;
  if(insideA&&insideB)clipped.push(b);
  else if(insideA&&!insideB){
   const t=da/(da-db);clipped.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
  }else if(!insideA&&insideB){
   const t=da/(da-db);clipped.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],b);
  }
 }
 const unique=[];
 for(const p of clipped)if(!unique.length||Math.hypot(p[0]-unique.at(-1)[0],p[1]-unique.at(-1)[1])>1e-5)unique.push(p);
 if(unique.length>2&&Math.hypot(unique[0][0]-unique.at(-1)[0],unique[0][1]-unique.at(-1)[1])<1e-5)unique.pop();
 return unique;
}
function appendRoofPolygon(target,polygon,heightAt){
 if(polygon.length<3)return;
 const base=target.positions.length/3;
 for(const [x,z] of polygon)target.positions.push(x,heightAt(x,z),z);
 for(let i=1;i<polygon.length-1;i++)target.indices.push(base,base+i+1,base+i);
}
function appendRoofTriangle(target,a,b,c){
 const base=target.positions.length/3;
 target.positions.push(...a,...b,...c);
 target.indices.push(base,base+1,base+2);
}
/** Bounded, deterministic LOD4 roof assemblies with true hip ridges and architectural fittings. */
function createRoofAssembly(points,height,area,properties){
 const {axis,normal}=longestFootprintAxis(points);
 const center=points.reduce((sum,p)=>[sum[0]+p[0]/points.length,sum[1]+p[1]/points.length],[0,0]);
 const normalValues=points.map(p=>p[0]*normal[0]+p[1]*normal[1]);
 const axisValues=points.map(p=>p[0]*axis[0]+p[1]*axis[1]);
 const minNormal=Math.min(...normalValues),maxNormal=Math.max(...normalValues);
 const minAxis=Math.min(...axisValues),maxAxis=Math.max(...axisValues);
 const span=Math.max(.2,maxNormal-minNormal),midNormal=(minNormal+maxNormal)/2,halfSpan=span/2;
 const axisSpan=Math.max(.2,maxAxis-minAxis),aspect=axisSpan/span,seed=roofSeed(points,area);
 const style=selectRoofStyle(properties,aspect,area,seed);
 const material=selectRoofMaterial(properties,style,seed);
 const centerAxis=(minAxis+maxAxis)/2;
 const baseY=height+.14;
 const rise=style==='flat'||style==='parapet'?0:Math.min(3.6,Math.max(.65,halfSpan*(style==='shed'?.2:.28)));
 const roof={positions:[],indices:[],style,material,rise,details:{positions:[],indices:[],boxCount:0}};
 const features={fasciaSegments:0,gutterSegments:0,downspouts:0,ridgeCapCount:0,dormers:0,vents:0,skylights:0,standingSeams:0,parapetCopingSegments:0};
 const point=(along,across,y)=>[axis[0]*along+normal[0]*across,y,axis[1]*along+normal[1]*across];
 let ridge=null;
 let ridgeStartAxis=minAxis,ridgeEndAxis=maxAxis;
 if(style==='hip') {
  const inset=aspect<1.35?axisSpan*.5:Math.min(halfSpan,axisSpan*.35);
  ridgeStartAxis=minAxis+inset;
  ridgeEndAxis=maxAxis-inset;
 }
 const ridgeLength=Math.max(0,ridgeEndAxis-ridgeStartAxis);
 if((style==='hip'||style==='gable')&&ridgeLength>.5){
  ridge={start:point(ridgeStartAxis,midNormal,baseY+rise),
   end:point(ridgeEndAxis,midNormal,baseY+rise),length:ridgeLength};
 }
 if(style==='flat'||style==='parapet'){
  appendRoofPolygon(roof,points,()=>baseY);
  if(style==='parapet'){
   for(let i=0;i<points.length;i++){
    const [x,z]=points[i],[u,v]=points[(i+1)%points.length],dx=u-x,dz=v-z,length=Math.hypot(dx,dz);
    if(length<1)continue;
    const edgeFrame={x:(x+u)/2,z:(z+v)/2,tx:dx/length,tz:dz/length,nx:dz/length,nz:-dx/length};
    pushFacadeBox(roof.details,{...edgeFrame,y:height+.43,halfWidth:length/2-.04,
     halfHeight:.27,halfDepth:.12,offset:0});
    // A separate coping cap gives the parapet a readable top silhouette.
    pushFacadeBox(roof.details,{...edgeFrame,y:height+.73,halfWidth:length/2-.04,
     halfHeight:.055,halfDepth:.16,offset:.015});
    features.parapetCopingSegments++;
   }
  }
  if(area>120){
   for(const side of [-1,1]){
    const equipment=point(centerAxis+side*1.2,midNormal+side*halfSpan*.24,baseY+.22);
    pushFacadeBox(roof.details,{x:equipment[0],z:equipment[2],tx:axis[0],tz:axis[1],
     nx:normal[0],nz:normal[1],y:baseY+.22,halfWidth:.58,halfHeight:.31,halfDepth:.42,offset:0});
    features.vents++;
    const skylight=point(centerAxis-side*1.5,midNormal-side*halfSpan*.24,baseY+.12);
    pushFacadeBox(roof.details,{x:skylight[0],z:skylight[2],tx:axis[0],tz:axis[1],
     nx:normal[0],nz:normal[1],y:baseY+.12,halfWidth:.68,halfHeight:.055,halfDepth:.48,offset:0});
    features.skylights++;
   }
  }
 }else if(style==='gable'){
  for(const keepGreater of [false,true]){
   const half=clipRoofHalf(points,normal[0],normal[1],midNormal,keepGreater);
   appendRoofPolygon(roof,half,(x,z)=>baseY+rise*(1-Math.min(1,Math.abs(x*normal[0]+z*normal[1]-midNormal)/halfSpan)));
  }
  if(area>75){
   const chimneyNormal=midNormal-halfSpan*.58;
   pushFacadeBox(roof.details,{x:center[0]+normal[0]*(chimneyNormal-midNormal)+axis[0]*1.2,
    z:center[1]+normal[1]*(chimneyNormal-midNormal)+axis[1]*1.2,tx:axis[0],tz:axis[1],
    nx:normal[0],nz:normal[1],y:baseY+rise*.58+.45,halfWidth:.22,
    halfHeight:.58,halfDepth:.22,offset:0});
  }
 }else if(style==='shed'){
  appendRoofPolygon(roof,points,(x,z)=>baseY+rise*((x*normal[0]+z*normal[1]-minNormal)/span));
 }else{
  if(ridge){
   // A true hip roof has a shortened horizontal ridge and triangular end planes,
   // not the single central apex used by a pyramidal roof.
   const midpoint=(minAxis+maxAxis)/2;
   for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    const aAxis=a[0]*axis[0]+a[1]*axis[1],bAxis=b[0]*axis[0]+b[1]*axis[1];
    const aNormal=a[0]*normal[0]+a[1]*normal[1],bNormal=b[0]*normal[0]+b[1]*normal[1];
    const eaveA=[a[0],baseY,a[1]],eaveB=[b[0],baseY,b[1]];
    if(Math.abs(bAxis-aAxis)>=Math.abs(bNormal-aNormal)*.75){
     appendRoofTriangle(roof,eaveA,eaveB,ridge.end);
     appendRoofTriangle(roof,eaveA,ridge.end,ridge.start);
    }else{
     appendRoofTriangle(roof,aAxis<midpoint?ridge.start:ridge.end,eaveA,eaveB);
    }
   }
  }else{
   const apex=[center[0],baseY+rise,center[1]];
   for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    appendRoofTriangle(roof,apex,[a[0],baseY,a[1]],[b[0],baseY,b[1]]);
   }
  }
 }
 // Fascia and gutters follow every usable eave edge; downspouts are deliberately
 // limited to two corners per building to keep the downtown detail budget bounded.
 for(let i=0;i<points.length;i++){
  const [x,z]=points[i],[u,v]=points[(i+1)%points.length],dx=u-x,dz=v-z,length=Math.hypot(dx,dz);
  if(length<.5)continue;
  const tx=dx/length,tz=dz/length,nx=dz/length,nz=-dx/length;
  const midpointX=(x+u)/2,midpointZ=(z+v)/2;
  pushFacadeBox(roof.details,{x:midpointX,z:midpointZ,tx,tz,nx,nz,y:height+.06,
   halfWidth:length/2-.025,halfHeight:.075,halfDepth:.105,offset:.09});
  features.fasciaSegments++;
  if(style!=='parapet'){
   pushFacadeBox(roof.details,{x:midpointX,z:midpointZ,tx,tz,nx,nz,y:height-.075,
    halfWidth:length/2-.035,halfHeight:.045,halfDepth:.07,offset:.19});
   features.gutterSegments++;
  }
 }
 if(height>3.5&&area>80){
  for(const index of [0,Math.floor(points.length/2)]){
   const p=points[index],next=points[(index+1)%points.length],dx=next[0]-p[0],dz=next[1]-p[1],length=Math.hypot(dx,dz);
   if(length<.5)continue;
   pushFacadeBox(roof.details,{x:p[0],z:p[1],tx:dx/length,tz:dz/length,
    nx:dz/length,nz:-dx/length,y:height/2,halfWidth:.055,
    halfHeight:height/2,halfDepth:.055,offset:.2});
   features.downspouts++;
  }
 }
 if(ridge){
  const ridgeCenter=[(ridge.start[0]+ridge.end[0])/2,(ridge.start[2]+ridge.end[2])/2];
  pushFacadeBox(roof.details,{x:ridgeCenter[0],z:ridgeCenter[1],tx:axis[0],tz:axis[1],
   nx:normal[0],nz:normal[1],y:baseY+rise+.055,halfWidth:ridgeLength/2,
   halfHeight:.055,halfDepth:.095,offset:0});
  features.ridgeCapCount=1;
 }
 // Raised metal standing seams run from eave to ridge on both roof planes.
 if(material==='metal'&&rise>0&&ridge){
  const seamCount=Math.min(8,Math.max(3,Math.floor(ridgeLength/3)));
  for(const side of [-1,1])for(let i=0;i<seamCount;i++){
   const along=ridgeStartAxis+(i+.5)*(ridgeLength/seamCount);
   const halfWidth=.025;
   const eaveN=midNormal+side*halfSpan;
   const eaveY=baseY+.025,ridgeY=baseY+rise+.025;
   const a=point(along-halfWidth,eaveN,eaveY),b=point(along+halfWidth,eaveN,eaveY);
   const c=point(along+halfWidth,midNormal,ridgeY),d=point(along-halfWidth,midNormal,ridgeY);
   appendRoofTriangle(roof,a,b,c);appendRoofTriangle(roof,a,c,d);
   features.standingSeams++;
  }
 }
 // Larger pitched roofs receive a small number of dormers with framed glazing.
 if((style==='gable'||style==='hip')&&area>160&&axisSpan>14&&halfSpan>3){
  const alongPositions=axisSpan>34
   ?[minAxis+axisSpan*.34,minAxis+axisSpan*.66]
   :[(minAxis+maxAxis)/2];
  for(const side of [-1,1])for(const along of alongPositions){
   const across=midNormal+side*halfSpan*.56;
   const surfaceY=baseY+rise*(1-Math.min(1,Math.abs(across-midNormal)/halfSpan));
   const location=point(along,across,surfaceY+.5);
   const orientationNormal=[normal[0]*side,normal[1]*side];
   const frame={tx:axis[0],tz:axis[1],nx:orientationNormal[0],nz:orientationNormal[1]};
   pushFacadeBox(roof.details,{x:location[0],z:location[2],...frame,y:location[1],
    halfWidth:.78,halfHeight:.56,halfDepth:.2,offset:.04});
   pushFacadeBox(roof.details,{x:location[0],z:location[2],...frame,y:location[1],
    halfWidth:.44,halfHeight:.34,halfDepth:.07,offset:.27});
   pushFacadeBox(roof.details,{x:location[0],z:location[2],...frame,y:location[1]+.66,
    halfWidth:.88,halfHeight:.08,halfDepth:.29,offset:.04});
   features.dormers++;
  }
 }
 return Object.freeze({...roof,details:Object.freeze(roof.details),ridge:ridge?Object.freeze({
  start:Object.freeze(ridge.start),end:Object.freeze(ridge.end),length:ridge.length
 }):null,features:Object.freeze(features),provenance:'artistic-roof-form-from-footprint',
  detailTier:'LOD4-roof-assembly'});
}

export function buildingMasses(collection,origin,{radius=500,limit=300,excludeObjectIds=[]}={}){
 const excluded=new Set(excludeObjectIds.map(String));
 const result=[];
 for(const feature of collection?.features||[]){
  const g=feature?.geometry,properties=feature?.properties||{};
  const sourceId=properties.objectid??properties.OBJECTID??properties.id;
  if(sourceId!==undefined&&sourceId!==null&&excluded.has(String(sourceId)))continue;
  const polygons=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'&&Array.isArray(g.coordinates)?g.coordinates:[];
  for(const polygon of polygons){
   if(result.length>=limit)return result;
   const ring=polygon?.[0];
   if(!Array.isArray(polygon)||polygon.length!==1||!Array.isArray(ring)||ring.length<4||ring.length>65||!ring.every(validPoint))continue;
   const pts=ring.map(p=>localMeters(p,origin));
   if(Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])>.01)continue;
   pts.pop();
   if(pts.some(p=>Math.hypot(...p)>radius))continue;
   let sign=0,area=0,valid=true;
   for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[(i+1)%pts.length],c=pts[(i+2)%pts.length];
    const cross=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
    if(Math.hypot(b[0]-a[0],b[1]-a[1])<.01){valid=false;break;}
    if(Math.abs(cross)>1e-5){if(sign&&Math.sign(cross)!==sign){valid=false;break;}sign=Math.sign(cross);}
    area+=a[0]*b[1]-b[0]*a[1];
   }
   if(!valid||!sign||Math.abs(area)<8)continue;
   if(area<0)pts.reverse();
   const footprintArea=Math.abs(area)/2;
   const explicitHeight=Number.parseFloat(properties['building:height']??properties.height);
   const levels=Number.parseFloat(properties['building:levels']??properties.levels);
   const height=Number.isFinite(explicitHeight)&&explicitHeight>2&&explicitHeight<120
    ?Math.max(3.5,explicitHeight)
    :Number.isFinite(levels)&&levels>=1&&levels<=35
      ?Math.max(3.5,levels*3.15)
      :Math.min(30,Math.max(4.2,Math.sqrt(footprintArea)*.42));
   const hintedStyle=sourceFacadeStyle(properties);
   const facadeStyle=hintedStyle||estimatedFacadeStyle(pts,footprintArea);
   const positions=[],indices=[],windowPositions=[],windowIndices=[];
   const detail={positions:[],indices:[],boxCount:0,windowFrameCount:0};
   const doors={positions:[],indices:[],boxCount:0};
   // Hard per-building budgets prevent dense downtown blocks multiplying into
   // unbounded pane and trim geometry on mid-range mobile GPUs.
   let windowBudget=160,frameBudget=48,doorBudget=1;
   for(let i=0;i<pts.length;i++){
    const [x,z]=pts[i],[u,v]=pts[(i+1)%pts.length],n=positions.length/3;
    positions.push(x,0,z,u,0,v,u,height,v,x,height,z);
    indices.push(n,n+1,n+2,n,n+2,n+3);
    const dx=u-x,dz=v-z,length=Math.hypot(dx,dz);
    const tx=dx/length,tz=dz/length,nx=dz/length,nz=-dx/length;
    const count=Math.min(8,Math.max(0,Math.floor(length/4.4)));
    const floors=Math.min(10,Math.max(1,Math.floor((height-1.2)/3.1)));

    // LOD4 corner pilasters and horizontal floor courses use the same
    // wall-aligned coordinate frame as the facade and do not alter footprints.
    for(const t of [.035,.965]){
     pushFacadeBox(detail,{x:x+dx*t,z:z+dz*t,tx,tz,nx,nz,y:height/2,
      halfWidth:.105,halfHeight:Math.max(.25,height/2-.08),halfDepth:.075,offset:.075});
    }
    for(let band=3.15;band<height-.8;band+=3.15){
     pushFacadeBox(detail,{x:(x+u)/2,z:(z+v)/2,tx,tz,nx,nz,y:band,
      halfWidth:Math.max(.2,length/2-.04),halfHeight:.045,halfDepth:.065,offset:.065});
    }
    // Two stepped cornice courses create a readable roofline silhouette.
    if(length>1.2){
     pushFacadeBox(detail,{x:(x+u)/2,z:(z+v)/2,tx,tz,nx,nz,y:height-.16,
      halfWidth:length/2-.04,halfHeight:.085,halfDepth:.13,offset:.12});
     pushFacadeBox(detail,{x:(x+u)/2,z:(z+v)/2,tx,tz,nx,nz,y:height-.39,
      halfWidth:length/2-.06,halfHeight:.045,halfDepth:.095,offset:.09});
    }

    for(let floor=0;floor<floors&&windowBudget>0;floor++){
     const y=1.25+floor*3.05;if(y+1.35>=height-.25)continue;
     for(let w=0;w<count&&windowBudget>0;w++){
      windowBudget--;
      const t=(w+1)/(count+1),cx=x+dx*t,cz=z+dz*t;
      const half=Math.min(.48,length/(count+1)*.24),dy=1.25;
      const ox=nx*.035,oz=nz*.035;
      const k=windowPositions.length/3;
      // Slight outward offset keeps panes from z-fighting with masonry.
      const wx=tx*half,wz=tz*half;
      windowPositions.push(cx-wx+ox,y,cz-wz+oz,cx+wx+ox,y,cz+wz+oz,
       cx+wx+ox,y+dy,cz+wz+oz,cx-wx+ox,y+dy,cz-wz+oz);
      windowIndices.push(k,k+1,k+2,k,k+2,k+3);
      if(frameBudget>0){
       frameBudget--;
       const frameOffset=.115,bar=.055;
       pushFacadeBox(detail,{x:cx-wx,z:cz-wz,tx,tz,nx,nz,y:y+dy/2,
        halfWidth:bar,halfHeight:dy/2+.045,halfDepth:.045,offset:frameOffset});
       pushFacadeBox(detail,{x:cx+wx,z:cz+wz,tx,tz,nx,nz,y:y+dy/2,
        halfWidth:bar,halfHeight:dy/2+.045,halfDepth:.045,offset:frameOffset});
       pushFacadeBox(detail,{x:cx,z:cz,tx,tz,nx,nz,y:y+.035,
        halfWidth:half+.055,halfHeight:.045,halfDepth:.045,offset:frameOffset});
       pushFacadeBox(detail,{x:cx,z:cz,tx,tz,nx,nz,y:y+dy-.035,
        halfWidth:half+.055,halfHeight:.045,halfDepth:.045,offset:frameOffset});
       detail.windowFrameCount++;
      }
     }
    }

    // A single recessed-looking wood entry gives each usable street frontage
    // a readable human-scale access point without inventing interior layouts.
    if(doorBudget>0&&length>10){
     doorBudget--;
     const cx=(x+u)/2,cz=(z+v)/2;
     pushFacadeBox(doors,{x:cx,z:cz,tx,tz,nx,nz,y:1.13,
      halfWidth:.56,halfHeight:1.05,halfDepth:.07,offset:.105});
     pushFacadeBox(detail,{x:cx,z:cz,tx,tz,nx,nz,y:2.22,
      halfWidth:.66,halfHeight:.065,halfDepth:.085,offset:.11});
     pushFacadeBox(detail,{x:cx-tx*.62,z:cz-tz*.62,tx,tz,nx,nz,y:1.13,
      halfWidth:.065,halfHeight:1.12,halfDepth:.085,offset:.11});
     pushFacadeBox(detail,{x:cx+tx*.62,z:cz+tz*.62,tx,tz,nx,nz,y:1.13,
      halfWidth:.065,halfHeight:1.12,halfDepth:.085,offset:.11});
    }
   }
   const roofCap=positions.length/3;
   for(const [x,z] of pts)positions.push(x,height,z);
   for(let i=1;i<pts.length-1;i++)indices.push(roofCap,roofCap+i+1,roofCap+i);
   const roof=createRoofAssembly(pts,height,footprintArea,properties);
   result.push({positions,indices,height,footprintArea,facadeStyle,
    facadeStyleSource:hintedStyle?'source-material-hint':'artistic-palette-variation',
    windows:{positions:windowPositions,indices:windowIndices},
    detail:Object.freeze({...detail,detailTier:'LOD4-facade-art'}),
    doors:Object.freeze({...doors,detailTier:'LOD4-entry-art'}),
    roof,
    provenance:'artistic-estimated-height',detailTier:'LOD4-exterior-art'});
  }
 }
 return result;
}
