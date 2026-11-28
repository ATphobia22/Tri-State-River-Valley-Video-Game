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

/**
 * Fast, reproducible downtown game massing from source building footprints.
 * Heights are artistic estimates, never survey or building-record claims.
 * Facade palette hints are presentation-only and always map to fixed local materials.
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
   // Hard per-building facade budget prevents dense downtown blocks from
   // multiplying into millions of pane vertices on mid-range mobile GPUs.
   let windowBudget=160;
   for(let i=0;i<pts.length;i++){
    const [x,z]=pts[i],[u,v]=pts[(i+1)%pts.length],n=positions.length/3;
    positions.push(x,0,z,u,0,v,u,height,v,x,height,z);
    indices.push(n,n+1,n+2,n,n+2,n+3);
    const length=Math.hypot(u-x,v-z),count=Math.min(8,Math.max(0,Math.floor(length/4.4)));
    const floors=Math.min(10,Math.max(1,Math.floor((height-1.2)/3.1)));
    for(let floor=0;floor<floors&&windowBudget>0;floor++){
     const y=1.25+floor*3.05;if(y+1.35>=height-.25)continue;
     for(let w=0;w<count&&windowBudget>0;w++){
      windowBudget--;
      const t=(w+1)/(count+1),cx=x+(u-x)*t,cz=z+(v-z)*t;
      const half=Math.min(.48,length/(count+1)*.24),dy=1.25;
      const dx=(u-x)/length*half,dz=(v-z)/length*half;
      const k=windowPositions.length/3;
      // Slight outward offset keeps panes from z-fighting with masonry.
      const ox=(v-z)/length*.035,oz=-(u-x)/length*.035;
      windowPositions.push(cx-dx+ox,y,cz-dz+oz,cx+dx+ox,y,cz+dz+oz,
       cx+dx+ox,y+dy,cz+dz+oz,cx-dx+ox,y+dy,cz-dz+oz);
      windowIndices.push(k,k+1,k+2,k,k+2,k+3);
     }
    }
   }
   const roof=positions.length/3;
   for(const [x,z] of pts)positions.push(x,height,z);
   for(let i=1;i<pts.length-1;i++)indices.push(roof,roof+i+1,roof+i);
   result.push({positions,indices,height,footprintArea,facadeStyle,
    facadeStyleSource:hintedStyle?'source-material-hint':'artistic-palette-variation',
    windows:{positions:windowPositions,indices:windowIndices},
    provenance:'artistic-estimated-height',detail:'generated-facade-window-layout'});
  }
 }
 return result;
}
