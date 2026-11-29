import {mapUvsToAtlas,terrainEdgeProfiles} from './terrain-atlas.mjs';
const RAD=Math.PI/180,EARTH_RADIUS=6371008.8;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function validateTerrainManifest(m){
 const n=m?.gridResolution,b=m?.boundsWgs84;
 if(!Number.isSafeInteger(n)||n<2||n>1025)throw Error('invalid terrain grid resolution');
 if(!finite(m?.heightMeters)||m.heightMeters<=0||m.heightMeters>2000)throw Error('invalid terrain height range');
 if(!b||![b.lonMin,b.lonMax,b.latMin,b.latMax].every(finite)||b.lonMin>=b.lonMax||b.latMin>=b.latMax||
  Math.abs(b.lonMin)>180||Math.abs(b.lonMax)>180||Math.abs(b.latMin)>90||Math.abs(b.latMax)>90)
  throw Error('invalid terrain WGS84 source bounds');
 if(!/unsigned 16-bit little-endian/i.test(m.heightmapFormat||''))throw Error('unsupported terrain heightmap encoding');
 if(!/rows south to north; columns west to east/i.test(m.heightmapOrientation||''))throw Error('unsupported terrain grid orientation');
 return Object.freeze({resolution:n,heightMeters:m.heightMeters,bounds:b});
}
export function decodeHeightmap(buffer,manifest){
 const meta=validateTerrainManifest(manifest);
 let bytes;
 if(buffer instanceof ArrayBuffer)bytes=new Uint8Array(buffer);
 else if(ArrayBuffer.isView(buffer))bytes=new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength);
 else throw new TypeError('heightmap bytes required');
 if(bytes.byteLength!==meta.resolution*meta.resolution*2)throw Error('heightmap byte length mismatch');
 const samples=new Uint16Array(meta.resolution*meta.resolution);
 for(let i=0;i<samples.length;i++)samples[i]=bytes[i*2]|(bytes[i*2+1]<<8);
 return Object.freeze({samples,resolution:meta.resolution,manifest});
}
export function sampleHeightMeters(grid,lon,lat){
 if(!grid?.samples||!grid?.manifest||!finite(lon)||!finite(lat))throw new TypeError('decoded heightmap and finite WGS84 coordinate required');
 const b=grid.manifest.boundsWgs84,n=grid.resolution,u=(lon-b.lonMin)/(b.lonMax-b.lonMin),v=(lat-b.latMin)/(b.latMax-b.latMin);
 if(u<0||u>1||v<0||v>1)return null;
 const x=u*(n-1),y=v*(n-1),x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(n-1,x0+1),y1=Math.min(n-1,y0+1),tx=x-x0,ty=y-y0;
 const at=(r,c)=>grid.samples[r*n+c],south=at(y0,x0)*(1-tx)+at(y0,x1)*tx,north=at(y1,x0)*(1-tx)+at(y1,x1)*tx;
 return ((south*(1-ty)+north*ty)/65535)*grid.manifest.heightMeters;
}
function localToWgs84(x,z,origin){const lat=origin[1]*RAD;return [origin[0]+x/(EARTH_RADIUS*Math.cos(lat))/RAD,origin[1]-z/EARTH_RADIUS/RAD];}
export function createTerrainSampler(grid,origin,{verticalScale=1}={}){
 if(!Array.isArray(origin)||origin.length<2||!finite(origin[0])||!finite(origin[1])||Math.abs(origin[0])>180||Math.abs(origin[1])>90||
  !finite(verticalScale)||verticalScale<=0||verticalScale>10)throw Error('invalid local terrain transform');
 const center=sampleHeightMeters(grid,origin[0],origin[1]);if(center===null)throw Error('terrain origin is outside the source DEM');
 function heightAtLocal(x,z){if(!finite(x)||!finite(z))return null;const [lon,lat]=localToWgs84(x,z,origin),h=sampleHeightMeters(grid,lon,lat);return h===null?null:(h-center)*verticalScale;}
 return Object.freeze({heightAtLocal,centerHeightMeters:center,verticalScale});
}
export function buildTerrainGeometry(grid,{origin,extentMeters=1600,resolution=129,textureBounds,verticalScale=1,atlasRect={x:0,y:0,width:1,height:1}}={}){
 if(!finite(extentMeters)||extentMeters<=0||extentMeters>20000||!Number.isSafeInteger(resolution)||resolution<2||resolution>257||
  !Array.isArray(textureBounds)||textureBounds.length!==4||!textureBounds.every(finite)||textureBounds[0]>=textureBounds[2]||textureBounds[1]>=textureBounds[3])
  throw Error('invalid terrain mesh budget or imagery bounds');
 const sampler=createTerrainSampler(grid,origin,{verticalScale}),positions=new Float32Array(resolution*resolution*3),
  uvs=new Float32Array(resolution*resolution*2),indices=new Uint32Array((resolution-1)*(resolution-1)*6);
 const half=extentMeters/2,[west,south,east,north]=textureBounds;let minimum=Infinity,maximum=-Infinity;
 for(let row=0;row<resolution;row++){const z=-half+row/(resolution-1)*extentMeters;
  for(let col=0;col<resolution;col++){const x=-half+col/(resolution-1)*extentMeters,[lon,lat]=localToWgs84(x,z,origin),h=sampler.heightAtLocal(x,z);
   if(h===null)throw Error('terrain extent exceeds source DEM coverage');
   const i=row*resolution+col,u=(lon-west)/(east-west),v=(lat-south)/(north-south);
   if(u<-.001||u>1.001||v<-.001||v>1.001)throw Error('terrain extent exceeds aerial texture bounds');
   positions[i*3]=x;positions[i*3+1]=h;positions[i*3+2]=z;uvs[i*2]=clamp(u,0,1);uvs[i*2+1]=clamp(v,0,1);
   minimum=Math.min(minimum,h);maximum=Math.max(maximum,h);
  }
 }
 let k=0;for(let row=0;row<resolution-1;row++)for(let col=0;col<resolution-1;col++){
  const a=row*resolution+col,b=a+1,c=a+resolution,d=c+1;
  indices[k++]=a;indices[k++]=c;indices[k++]=b;indices[k++]=b;indices[k++]=c;indices[k++]=d;
 }
 const atlasUvs=mapUvsToAtlas(uvs,atlasRect),edges=terrainEdgeProfiles(positions,resolution);
 return Object.freeze({positions,uvs:atlasUvs,sourceUvs:uvs,edges,indices,resolution,extentMeters,minHeightMeters:minimum,maxHeightMeters:maximum,
  heightRangeMeters:maximum-minimum,centerHeightMeters:sampler.centerHeightMeters});
}
