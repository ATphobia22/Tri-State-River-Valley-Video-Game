/** World-aligned UV projection and CC0 material profiles for generated Mount Vernon facade art.
 * UVs are projected per surface orientation so brick courses remain horizontal on every wall
 * and roof caps use the horizontal plane. All heights and material assignments are game art.
 */
export const FACADE_PBR_PROFILES=Object.freeze({
 'red-brick':Object.freeze({set:'Bricks097',tileMeters:1.9,tint:Object.freeze([1,.9,.88]),roughness:.88,metallic:.01,normalStrength:.82}),
 'warm-brick':Object.freeze({set:'Bricks097',tileMeters:2.1,tint:Object.freeze([1,.96,.91]),roughness:.86,metallic:.01,normalStrength:.82}),
 limestone:Object.freeze({set:'Concrete049',tileMeters:2.5,tint:Object.freeze([1,1,1]),roughness:.82,metallic:0,normalStrength:.68}),
 'cream-stucco':Object.freeze({set:'Concrete049',tileMeters:2.8,tint:Object.freeze([1,.98,.91]),roughness:.9,metallic:0,normalStrength:.52}),
 'painted-siding':Object.freeze({set:'Wood099',tileMeters:1.7,tint:Object.freeze([.82,.91,.85]),roughness:.76,metallic:.015,normalStrength:.58})
});

export const FACADE_PBR_SOURCE=Object.freeze({
 publisher:'ambientCG',
 license:'CC0-1.0',
 maps:Object.freeze(['Color','NormalGL','Roughness','AmbientOcclusion (brick and concrete)']),
 materialSets:Object.freeze(['Bricks097','Concrete049','Wood099'])
});

/** Generate repeatable world-aligned UVs from positions and face normals.
 * Vertical X-facing walls project Z/Y; Z-facing walls project X/Y; horizontal
 * surfaces project X/Z. The caller supplies Babylon-computed vertex normals.
 */
export function worldAlignedUvs(positions,normals,{tileMeters=2}={}){
 if(!positions||!normals||positions.length%3!==0||normals.length!==positions.length)
  throw new TypeError('positions and normals must be equal-length XYZ arrays');
 if(!Number.isFinite(tileMeters)||tileMeters<=0)
  throw new RangeError('tileMeters must be a positive finite number');
 const uvs=new Float32Array(positions.length/3*2);
 for(let i=0,j=0;i<positions.length;i+=3,j+=2){
  const x=positions[i],y=positions[i+1],z=positions[i+2];
  const nx=Math.abs(normals[i]),ny=Math.abs(normals[i+1]),nz=Math.abs(normals[i+2]);
  if(![x,y,z,nx,ny,nz].every(Number.isFinite))
   throw new TypeError('positions and normals must contain only finite numbers');
  let u,v;
  if(ny>=nx&&ny>=nz){u=x;v=z;}
  else if(nx>=nz){u=z;v=y;}
  else {u=x;v=y;}
  uvs[j]=u/tileMeters;uvs[j+1]=v/tileMeters;
 }
 return uvs;
}
