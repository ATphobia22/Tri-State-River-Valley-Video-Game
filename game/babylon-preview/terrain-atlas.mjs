const finite=value=>typeof value==='number'&&Number.isFinite(value);
function validateRect(rect){
 if(!rect||![rect.x,rect.y,rect.width,rect.height].every(finite)||rect.x<0||rect.y<0||
  rect.width<=0||rect.height<=0||rect.x+rect.width>1||rect.y+rect.height>1)
  throw Error('invalid atlas rectangle');
 const padding=rect.padding??0;
 if(!finite(padding)||padding<0||padding*2>=Math.min(rect.width,rect.height))
  throw Error('invalid atlas rectangle padding');
 return {x:rect.x+padding,y:rect.y+padding,width:rect.width-padding*2,height:rect.height-padding*2};
}
/** Map normalized source UV pairs into a normalized atlas rectangle with optional edge padding. */
export function mapUvsToAtlas(sourceUvs,rect){
 if(!sourceUvs||typeof sourceUvs.length!=='number'||sourceUvs.length%2!==0)throw Error('UV array must contain pairs');
 const target=validateRect(rect),out=new Float32Array(sourceUvs.length);
 for(let i=0;i<sourceUvs.length;i+=2){
  const u=sourceUvs[i],v=sourceUvs[i+1];
  if(!finite(u)||!finite(v)||u<0||u>1||v<0||v>1)throw Error('source UV coordinates must be finite and normalized');
  out[i]=target.x+u*target.width;out[i+1]=target.y+v*target.height;
 }
 return out;
}
/** Quantify cracks between two equally sampled tile edges; does not mutate either edge. */
export function measureTerrainSeam(edgeA,edgeB,{toleranceMeters=0.05}={}){
 if(!edgeA||!edgeB||edgeA.length<2||edgeA.length!==edgeB.length)throw Error('terrain seam edges require matching samples');
 if(!finite(toleranceMeters)||toleranceMeters<0)throw Error('invalid terrain seam tolerance');
 let sumSquares=0,maxGapMeters=0;
 for(let i=0;i<edgeA.length;i++){
  if(!finite(edgeA[i])||!finite(edgeB[i]))throw Error('terrain seam samples must be finite');
  const gap=Math.abs(edgeA[i]-edgeB[i]);maxGapMeters=Math.max(maxGapMeters,gap);sumSquares+=gap*gap;
 }
 const rmsGapMeters=Math.sqrt(sumSquares/edgeA.length);
 return Object.freeze({sampleCount:edgeA.length,maxGapMeters,rmsGapMeters,toleranceMeters,withinTolerance:maxGapMeters<=toleranceMeters});
}
/** Return a shared averaged edge profile suitable for assigning to both adjacent tiles. */
export function reconcileTerrainEdges(edgeA,edgeB){
 if(!edgeA||!edgeB||edgeA.length<2||edgeA.length!==edgeB.length)throw Error('terrain seam edges require matching samples');
 const result=new Float32Array(edgeA.length);
 for(let i=0;i<edgeA.length;i++){
  if(!finite(edgeA[i])||!finite(edgeB[i]))throw Error('terrain seam samples must be finite');
  result[i]=(edgeA[i]+edgeB[i])*0.5;
 }
 return result;
}
/** Independent visibility state for optional world layers; unknown IDs are never silently created. */
export function createLayerVisibility(layerIds){
 if(!Array.isArray(layerIds)||!layerIds.length||layerIds.some(id=>typeof id!=='string'||!id.trim())||
  new Set(layerIds).size!==layerIds.length)throw Error('unique world layer IDs required');
 const state=new Map(layerIds.map(id=>[id,true]));
 const requireLayer=id=>{if(!state.has(id))throw Error('unknown layer: '+id);};
 return Object.freeze({
  set(id,visible){requireLayer(id);if(typeof visible!=='boolean')throw Error('visibility must be boolean');state.set(id,visible);return visible;},
  setAll(visible){if(typeof visible!=='boolean')throw Error('visibility must be boolean');for(const id of state.keys())state.set(id,visible);},
  isVisible(id){requireLayer(id);return state.get(id);},
  snapshot(){return Object.freeze(Object.fromEntries(state));}
 });
}

/** Extract matching-order boundary height profiles from a regular row-major terrain grid. */
export function terrainEdgeProfiles(positions,resolution){
 if(!positions||positions.length!==resolution*resolution*3||!Number.isSafeInteger(resolution)||resolution<2)
  throw Error('terrain positions must describe a square grid');
 const north=new Float32Array(resolution),south=new Float32Array(resolution),
  west=new Float32Array(resolution),east=new Float32Array(resolution);
 for(let i=0;i<resolution;i++){
  const southIndex=i*3,northIndex=((resolution-1)*resolution+i)*3,
   westIndex=(i*resolution)*3,eastIndex=(i*resolution+resolution-1)*3;
  south[i]=positions[southIndex+1];north[i]=positions[northIndex+1];
  west[i]=positions[westIndex+1];east[i]=positions[eastIndex+1];
 }
 return Object.freeze({north,south,east,west});
}
