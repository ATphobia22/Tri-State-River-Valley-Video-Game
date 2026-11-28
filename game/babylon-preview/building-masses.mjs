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
   const roof=positions.length/3;
   for(const [x,z] of pts)positions.push(x,height,z);
   for(let i=1;i<pts.length-1;i++)indices.push(roof,roof+i+1,roof+i);
   result.push({positions,indices,height,footprintArea,facadeStyle,
    facadeStyleSource:hintedStyle?'source-material-hint':'artistic-palette-variation',
    windows:{positions:windowPositions,indices:windowIndices},
    detail:Object.freeze({...detail,detailTier:'LOD4-facade-art'}),
    doors:Object.freeze({...doors,detailTier:'LOD4-entry-art'}),
    provenance:'artistic-estimated-height',detailTier:'LOD4-exterior-art'});
  }
 }
 return result;
}
