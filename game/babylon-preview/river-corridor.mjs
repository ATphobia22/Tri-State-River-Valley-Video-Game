/**
 * Deterministic shoreline bank and foam geometry derived from verified water-polygon triangles.
 * All output is approximate fictional game art; it is not a flood, bank-stability, or survey model.
 */
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const coordinateKey=(x,y,z)=>[x,y,z].map(value=>Math.round(value*100)).join(':');
const edgeKey=(a,b)=>{const ka=coordinateKey(...a),kb=coordinateKey(...b);return ka<kb?ka+'|'+kb:kb+'|'+ka;};

function validateGeometry(positions,indices){
 if(!positions||!Number.isSafeInteger(positions.length)||positions.length<9||positions.length%3!==0)
  throw new TypeError('positions must contain at least three finite XYZ vertices');
 if(!indices||!Number.isSafeInteger(indices.length)||indices.length<3||indices.length%3!==0)
  throw new TypeError('indices must contain complete triangle triplets');
 for(let i=0;i<positions.length;i++)if(!finite(Number(positions[i])))throw new TypeError('positions must be finite');
 const vertexCount=positions.length/3;
 for(let i=0;i<indices.length;i++){
  const index=Number(indices[i]);
  if(!Number.isSafeInteger(index)||index<0||index>=vertexCount)throw new RangeError('triangle index is outside the position buffer');
 }
}

function pushQuad(positions,indices,colors,a,b,c,d,colorsForQuad){
 const base=positions.length/3;
 positions.push(...a,...b,...c,...d);
 indices.push(base,base+1,base+2,base,base+2,base+3);
 if(colors&&colorsForQuad)colors.push(...colorsForQuad[0],...colorsForQuad[1],...colorsForQuad[2],...colorsForQuad[3]);
}

function interpolate(a,b,t){
 return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
}

/**
 * Builds a sloped land-side bank ribbon and a narrow water-side foam ribbon for every
 * non-degenerate outer triangle edge. Interior triangulation edges are excluded.
 */
export function buildRiverCorridorGeometry(positions,indices,{
 bankWidthMeters=7.5,
 bankRiseMeters=.42,
 foamWidthMeters=.52,
 foamInsetMeters=.08,
 maxSegmentLength=28,
 maxBoundarySegments=50000,
 minEdgeLength=.35
}={}){
 validateGeometry(positions,indices);
 for(const [name,value,min,max] of [
  ['bankWidthMeters',bankWidthMeters,.1,40],
  ['bankRiseMeters',bankRiseMeters,.01,5],
  ['foamWidthMeters',foamWidthMeters,.05,5],
  ['foamInsetMeters',foamInsetMeters,0,2],
  ['maxSegmentLength',maxSegmentLength,1,250],
  ['maxBoundarySegments',maxBoundarySegments,1,200000],
  ['minEdgeLength',minEdgeLength,.01,20]
 ])if(!finite(value)||value<min||value>max)throw new RangeError(name+' is outside its safe range');

 const edgeMap=new Map(),readVertex=index=>{
  const offset=index*3;
  return [Number(positions[offset]),Number(positions[offset+1]),Number(positions[offset+2])];
 };
 let degenerateTriangleCount=0;
 for(let i=0;i<indices.length;i+=3){
  const ia=Number(indices[i]),ib=Number(indices[i+1]),ic=Number(indices[i+2]);
  const a=readVertex(ia),b=readVertex(ib),c=readVertex(ic);
  const area=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
  if(Math.abs(area)<1e-8){degenerateTriangleCount++;continue;}
  const triangle=[[ia,ib,c],[ib,ic,a],[ic,ia,b]];
  for(const [from,to,third] of triangle){
   const start=readVertex(from),end=readVertex(to),key=edgeKey(start,end);
   const previous=edgeMap.get(key);
   if(previous)previous.count++;
   else edgeMap.set(key,{a:start,b:end,third,count:1});
  }
 }
 const bankPositions=[],bankIndices=[],bankColors=[],foamPositions=[],foamIndices=[];
 let boundaryEdgeCount=0,boundarySegmentCount=0,skippedEdgeCount=0;
 const wet=[.14,.19,.16,1],soil=[.31,.28,.20,1],foam=[.62,.72,.69,1];
 for(const edge of edgeMap.values()){
  if(edge.count!==1)continue;
  boundaryEdgeCount++;
  const {a,b,third}=edge,dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
  if(!finite(length)||length<minEdgeLength){skippedEdgeCount++;continue;}
  const signedArea=dx*(third[2]-a[2])-dz*(third[0]-a[0]);
  if(Math.abs(signedArea)<1e-8){skippedEdgeCount++;continue;}
  // The third triangle vertex lies on the interior side of this oriented edge.
  const outwardX=signedArea>0?dz/length:-dz/length;
  const outwardZ=signedArea>0?-dx/length:dx/length;
  const steps=Math.max(1,Math.ceil(length/maxSegmentLength));
  if(boundarySegmentCount+steps>maxBoundarySegments)throw new RangeError('river corridor exceeds maxBoundarySegments');
  for(let step=0;step<steps;step++){
   const p0=interpolate(a,b,step/steps),p1=interpolate(a,b,(step+1)/steps);
   const bankA=[p0[0],p0[1]+.025,p0[2]];
   const bankB=[p1[0],p1[1]+.025,p1[2]];
   const bankC=[p1[0]+outwardX*bankWidthMeters,p1[1]+bankRiseMeters,p1[2]+outwardZ*bankWidthMeters];
   const bankD=[p0[0]+outwardX*bankWidthMeters,p0[1]+bankRiseMeters,p0[2]+outwardZ*bankWidthMeters];
   pushQuad(bankPositions,bankIndices,bankColors,bankA,bankB,bankC,bankD,[wet,wet,soil,soil]);

   // Foam remains just inside the water polygon and is raised only enough to avoid z-fighting.
   const nearA=[p0[0]-outwardX*foamInsetMeters,p0[1]+.055,p0[2]-outwardZ*foamInsetMeters];
   const nearB=[p1[0]-outwardX*foamInsetMeters,p1[1]+.055,p1[2]-outwardZ*foamInsetMeters];
   const farA=[p0[0]-outwardX*(foamInsetMeters+foamWidthMeters),p0[1]+.055,p0[2]-outwardZ*(foamInsetMeters+foamWidthMeters)];
   const farB=[p1[0]-outwardX*(foamInsetMeters+foamWidthMeters),p1[1]+.055,p1[2]-outwardZ*(foamInsetMeters+foamWidthMeters)];
   const base=foamPositions.length/3;
   foamPositions.push(...nearA,...nearB,...farB,...farA);
   // Reverse the water-side ribbon winding so its normal faces upward.
   foamIndices.push(base,base+3,base+2,base,base+2,base+1);
   boundarySegmentCount++;
  }
 }
 return Object.freeze({
  bankPositions:new Float32Array(bankPositions),
  bankIndices:new Uint32Array(bankIndices),
  bankColors:new Float32Array(bankColors),
  foamPositions:new Float32Array(foamPositions),
  foamIndices:new Uint32Array(foamIndices),
  boundaryEdgeCount,boundarySegmentCount,skippedEdgeCount,degenerateTriangleCount,
  bankWidthMeters,bankRiseMeters,foamWidthMeters,maxSegmentLength
 });
}
