import {localMeters,validPoint} from './geo-scene.mjs';

/**
 * Fast, reproducible downtown game massing from source building footprints.
 * Heights are artistic estimates, never survey or building-record claims.
 * Emits simple facade window geometry to give the aerial view visual depth.
 */
export function buildingMasses(collection,origin,{radius=500,limit=300}={}){
 const result=[];
 for(const feature of collection?.features||[]){
  const g=feature?.geometry,properties=feature?.properties||{};
  const polygons=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];
  for(const polygon of polygons){
   if(result.length>=limit)return result;
   const ring=polygon?.[0];
   if(polygon.length!==1||!Array.isArray(ring)||ring.length<4||ring.length>65||!ring.every(validPoint))continue;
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
   result.push({positions,indices,height,footprintArea,
    windows:{positions:windowPositions,indices:windowIndices},
    provenance:'artistic-estimated-height',detail:'generated-facade-window-layout'});
  }
 }
 return result;
}
