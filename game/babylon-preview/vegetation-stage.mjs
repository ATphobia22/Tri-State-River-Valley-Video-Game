/** Babylon-native, imagery-context street and riparian vegetation.
 * Tree positions are deterministic game dressing derived from existing road centerlines,
 * water mesh boundaries and building footprints. They are approximate art, not a tree survey.
 */
import {
  Mesh,MeshBuilder,Matrix,Quaternion,Vector3,Color3,PBRMaterial,VertexBuffer
} from '@babylonjs/core';
import {localMeters} from './geo-scene.mjs';

const RAD=Math.PI/180;
const SPECIES=Object.freeze([
  Object.freeze({id:'oak',height:9.2,branches:[[0,5.4,0,3.2,.22],[.8,5.8,.1,2.6,.18],[-.8,5.7,-.1,2.7,.18]],crown:[[0,8,0,3.1,2.6,3],[1.65,7.3,.25,2.35,2.1,2.35],[-1.6,7.4,-.2,2.4,2.15,2.45]]}),
  Object.freeze({id:'sycamore',height:11.4,branches:[[0,6.3,0,3.8,.24],[1.0,6.6,0,3.1,.19],[-1.0,6.6,0,3.2,.19]],crown:[[0,9.6,0,3.3,2.35,3.5],[2.0,8.9,.3,2.35,2.0,2.45],[-2.0,9.0,-.25,2.4,2.0,2.5]]}),
  Object.freeze({id:'cottonwood',height:13.1,branches:[[0,7.0,0,4.3,.24],[.7,7.4,.1,3.4,.18],[-.7,7.3,-.1,3.5,.18]],crown:[[0,11.1,0,2.6,2.7,2.8],[1.5,10.0,.2,2.0,2.1,2.0],[-1.4,10.1,-.2,2.0,2.15,2.1]]})
]);

const finite=n=>typeof n==='number'&&Number.isFinite(n);
function hash(x,z,salt=0){
  const v=Math.sin(x*12.9898+z*78.233+salt*37.719)*43758.5453;
  return v-Math.floor(v);
}
function polygonCoordinates(geometry){
  if(geometry?.type==='Polygon')return [geometry.coordinates?.[0]||[]];
  if(geometry?.type==='MultiPolygon')return (geometry.coordinates||[]).map(p=>p?.[0]||[]);
  return [];
}
function pointInRing(x,z,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if(((a[1]>z)!==(b[1]>z))&&(x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]))inside=!inside;
  }
  return inside;
}
function segmentDistance(x,z,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1],length=dx*dx+dz*dz;
  const t=length>1e-9?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/length)):0;
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}
function makeBuildingIndex(features,origin,{cellSize=48,margin=4,maxRadius=700}={}){
  const polygons=[],grid=new Map();
  for(const feature of features||[]){
    for(const coordinates of polygonCoordinates(feature?.geometry)){
      if(!Array.isArray(coordinates)||coordinates.length<4)continue;
      const points=[];
      for(const point of coordinates){
        try{points.push(localMeters(point,origin));}catch{points.length=0;break;}
      }
      if(points.length<4)continue;
      const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
      const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
      if(Math.hypot((minX+maxX)/2,(minZ+maxZ)/2)>maxRadius+Math.hypot(maxX-minX,maxZ-minZ))continue;
      const polygon={points,minX,maxX,minZ,maxZ,margin};
      const index=polygons.length;polygons.push(polygon);
      for(let gx=Math.floor((minX-margin)/cellSize);gx<=Math.floor((maxX+margin)/cellSize);gx++){
        for(let gz=Math.floor((minZ-margin)/cellSize);gz<=Math.floor((maxZ+margin)/cellSize);gz++){
          const key=gx+':'+gz,items=grid.get(key)||[];
          items.push(index);grid.set(key,items);
        }
      }
    }
  }
  return Object.freeze({polygons,grid,cellSize,margin});
}
function blockedByBuilding(x,z,index){
  const candidates=index.grid.get(Math.floor(x/index.cellSize)+':'+Math.floor(z/index.cellSize))||[];
  for(const id of candidates){
    const p=index.polygons[id];
    if(x<p.minX-p.margin||x>p.maxX+p.margin||z<p.minZ-p.margin||z>p.maxZ+p.margin)continue;
    if(pointInRing(x,z,p.points))return true;
    for(let i=0;i<p.points.length-1;i++)if(segmentDistance(x,z,p.points[i],p.points[i+1])<p.margin)return true;
  }
  return false;
}
function worldVertices(mesh){
  const source=mesh.getVerticesData?.(VertexBuffer.PositionKind);
  if(!source||source.length<9)return null;
  const matrix=mesh.computeWorldMatrix?.(true);
  const vertices=new Float32Array(source.length);
  for(let i=0;i<source.length;i+=3){
    const point=Vector3.TransformCoordinates(new Vector3(source[i],source[i+1],source[i+2]),matrix);
    vertices[i]=point.x;vertices[i+1]=point.y;vertices[i+2]=point.z;
  }
  return vertices;
}
function boundaryEdges(meshes){
  const result=[];
  for(const mesh of meshes||[]){
    const positions=worldVertices(mesh),indices=mesh.getIndices?.();
    if(!positions||!indices||indices.length<3)continue;
    let cx=0,cz=0,vertexCount=positions.length/3;
    for(let i=0;i<positions.length;i+=3){cx+=positions[i];cz+=positions[i+2];}
    cx/=vertexCount;cz/=vertexCount;
    const edges=new Map();
    for(let i=0;i+2<indices.length;i+=3){
      const tri=[indices[i],indices[i+1],indices[i+2]];
      for(let e=0;e<3;e++){
        const ai=tri[e]*3,bi=tri[(e+1)%3]*3;
        const a=[positions[ai],positions[ai+2]],b=[positions[bi],positions[bi+2]];
        if(!a.every(finite)||!b.every(finite))continue;
        const keyA=a.map(v=>Math.round(v*100)).join(':'),keyB=b.map(v=>Math.round(v*100)).join(':');
        const key=keyA<keyB?keyA+'|'+keyB:keyB+'|'+keyA;
        const prior=edges.get(key);
        if(prior)prior.count++;
        else edges.set(key,{a,b,count:1});
      }
    }
    let sampled=0;
    for(const edge of edges.values()){
      if(edge.count!==1||sampled++%3!==0)continue;
      const [ax,az]=edge.a,[bx,bz]=edge.b;
      if(![ax,az,bx,bz].every(finite))continue;
      result.push({x:(ax+bx)/2,z:(az+bz)/2,cx,cz,ax,az,bx,bz});
    }
  }
  return result;
}

/** Pure deterministic placement plan. Height sampler nulls exclude points outside DEM coverage. */
export function buildVegetationPlan({
  roadLines=[],riverMeshes=[],buildingFeatures=[],origin,heightAtLocal,
  maxTrees=620,roadSpacingMeters=42,riparianSpacingMeters=24,roadOffsetMeters=9,
  buildingMarginMeters=4
}={}){
  if(!Array.isArray(origin)||origin.length<2||!origin.every(finite)||typeof heightAtLocal!=='function')
    throw new TypeError('origin and local terrain sampler are required');
  if(!Number.isSafeInteger(maxTrees)||maxTrees<1||maxTrees>2000||
     !finite(roadSpacingMeters)||roadSpacingMeters<12||roadSpacingMeters>120||
     !finite(riparianSpacingMeters)||riparianSpacingMeters<8||riparianSpacingMeters>80||
     !finite(roadOffsetMeters)||roadOffsetMeters<5||roadOffsetMeters>25)
    throw new RangeError('invalid vegetation placement budget');
  const buildingIndex=makeBuildingIndex(buildingFeatures,origin,{margin:buildingMarginMeters});
  const placements=[],occupied=new Set(),counts={roadside:0,riparian:0};
  const add=(x,z,source)=>{
    const sourceLimit=source==='roadside'?Math.ceil(maxTrees*.62):Math.floor(maxTrees*.38);
    if(placements.length>=maxTrees||counts[source]>=sourceLimit||!finite(x)||!finite(z)||Math.hypot(x,z)>720)return false;
    const y=heightAtLocal(x,z);
    if(!finite(y)||blockedByBuilding(x,z,buildingIndex))return false;
    const cell=Math.floor(x/13)+':'+Math.floor(z/13);
    if(occupied.has(cell))return false;
    occupied.add(cell);
    const h=hash(x,z,source==='riparian'?31:17);
    const species=SPECIES[Math.min(SPECIES.length-1,Math.floor(h*SPECIES.length))].id;
    placements.push({x,y,z,yaw:hash(z,x,7)*Math.PI*2,scale:.82+hash(x,z,11)*.48,species,source});
    counts[source]++;
    return true;
  };

  // Trees follow real Mount Vernon road geometry but stay off the road and building footprints.
  for(const line of roadLines){
    if(!Array.isArray(line)||line.length<2||placements.length>=maxTrees)continue;
    for(let i=0;i<line.length-1&&placements.length<maxTrees;i++){
      const a=line[i],b=line[i+1],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
      if(!finite(length)||length<roadSpacingMeters*.55)continue;
      const steps=Math.max(1,Math.floor(length/roadSpacingMeters));
      for(let n=0;n<steps&&placements.length<maxTrees;n++){
        const t=(n+.5)/steps,cx=a[0]+dx*t,cz=a[2]+dz*t;
        const inv=1/length,px=-dz*inv,pz=dx*inv;
        for(const side of [-1,1]){
          const jitter=(hash(cx,cz,side+19)-.5)*4;
          const offset=roadOffsetMeters+hash(cx,cz,side+23)*3+jitter*.35;
          add(cx+px*offset*side+jitter,cz+pz*offset*side-jitter*.35,'roadside');
          if(placements.length>=maxTrees)break;
        }
      }
    }
  }

  // Water-mesh boundary edges provide a second placement source for natural riverbank belts.
  const edges=boundaryEdges(riverMeshes);
  let lastEdge=null;
  for(const edge of edges){
    if(placements.length>=maxTrees)break;
    const dx=edge.x-edge.cx,dz=edge.z-edge.cz,length=Math.hypot(dx,dz);
    if(length<1)continue;
    if(lastEdge&&Math.hypot(edge.x-lastEdge.x,edge.z-lastEdge.z)<riparianSpacingMeters)continue;
    const nx=dx/length,nz=dz/length,tx=-nz,tz=nx;
    const offset=12+hash(edge.x,edge.z,43)*16;
    const tangent=(hash(edge.z,edge.x,47)-.5)*8;
    if(add(edge.x+nx*offset+tx*tangent,edge.z+nz*offset+tz*tangent,'riparian')){
      lastEdge=edge;
    }
  }

  const speciesCounts=Object.fromEntries(SPECIES.map(s=>[s.id,placements.filter(p=>p.species===s.id).length]));
  return Object.freeze({
    placements:Object.freeze(placements.map(p=>Object.freeze(p))),
    counts:Object.freeze({...counts,total:placements.length}),
    speciesCounts:Object.freeze(speciesCounts),
    buildingFootprintsIndexed:buildingIndex.polygons.length,
    source:'Indiana GIO road centerlines and Census TIGER/Line water meshes; deterministic artistic placement',
    detailTier:'LOD4-instanced-street-and-riparian-vegetation',
    surveyAuthority:false
  });
}

function mergePrototype(name,parts,scene){
  for(const part of parts)part.computeWorldMatrix(true);
  const merged=Mesh.MergeMeshes(parts,true,true,undefined,false,true);
  if(!merged)throw Error('Could not merge procedural vegetation prototype: '+name);
  merged.name=name;merged.isPickable=false;merged.receiveShadows=true;
  return merged;
}
function createSpeciesPrototype(scene,species,barkMaterial,leafMaterial){
  const barkParts=[];
  const trunk=MeshBuilder.CreateCylinder(species.id+'-tree-trunk-source',{
    height:species.height*.76,diameterTop:.24,diameterBottom:.72,tessellation:9
  },scene);
  trunk.position.y=species.height*.38;barkParts.push(trunk);
  for(const [x,y,z,length,diameter] of species.branches){
    const branch=MeshBuilder.CreateCylinder(species.id+'-tree-branch-source',{
      height:length,diameterTop:diameter*.48,diameterBottom:diameter,tessellation:7
    },scene);
    branch.position.set(x,y,z);branch.rotation.z=x===0?-.42:(x>0?-.68:.68);
    branch.rotation.x=z===0?.28:(z>0?-.38:.38);barkParts.push(branch);
  }
  const leafParts=[];
  for(let i=0;i<species.crown.length;i++){
    const [x,y,z,sx,sy,sz]=species.crown[i];
    const cluster=MeshBuilder.CreateSphere(species.id+'-crown-source-'+i,{diameter:1,segments:8},scene);
    cluster.position.set(x,y,z);cluster.scaling.set(sx,sy,sz);leafParts.push(cluster);
  }
  const bark=mergePrototype(species.id+'-tree-bark-prototype',barkParts,scene);
  const canopy=mergePrototype(species.id+'-tree-canopy-prototype',leafParts,scene);
  bark.material=barkMaterial;canopy.material=leafMaterial;
  return {bark,canopy};
}
function setThinInstances(mesh,items,material,kind){
  if(!items.length){mesh.setEnabled(false);mesh.thinInstanceCount=0;return;}
  const matrices=new Float32Array(items.length*16),colors=new Float32Array(items.length*4);
  for(let i=0;i<items.length;i++){
    const item=items[i],scale=new Vector3(item.scale,item.scale,item.scale);
    const rotation=Quaternion.RotationYawPitchRoll(item.yaw,0,0);
    const translation=new Vector3(item.x,item.y,item.z);
    Matrix.Compose(scale,rotation,translation).copyToArray(matrices,i*16);
    const variation=kind==='leaf'?(.84+hash(item.x,item.z,59)*.3):(.88+hash(item.z,item.x,61)*.2);
    if(kind==='leaf')colors.set([variation,variation*.98,variation*.84,1],i*4);
    else colors.set([variation,variation*.91,variation*.8,1],i*4);
  }
  mesh.material=material;mesh.isPickable=false;mesh.thinInstanceSetBuffer('matrix',matrices,16,true);
  mesh.thinInstanceSetBuffer('color',colors,4,true);mesh.thinInstanceCount=items.length;
  mesh.thinInstanceRefreshBoundingInfo(true);
  mesh.metadata={gameArt:true,detailTier:'LOD4-instanced-tree-'+kind,instanceCount:items.length,
    source:'deterministic game dressing from existing Posey road/water geometry',surveyAuthority:false};
}

export function mountVegetationStage(scene,options={}){
  if(!scene)throw new TypeError('Babylon scene is required');
  const plan=buildVegetationPlan(options),barkMaterial=new PBRMaterial('posey-vegetation-bark-pbr',scene);
  barkMaterial.albedoColor=new Color3(.25,.15,.09);barkMaterial.roughness=.96;barkMaterial.metallic=0;
  barkMaterial.useVertexColors=true;
  const leafMaterial=new PBRMaterial('posey-vegetation-leaf-pbr',scene);
  leafMaterial.albedoColor=new Color3(.34,.48,.24);leafMaterial.roughness=.94;leafMaterial.metallic=0;
  leafMaterial.useVertexColors=true;
  const seasonPalette=Object.freeze({
    spring:new Color3(.43,.59,.29),summer:new Color3(.34,.48,.24),
    autumn:new Color3(.78,.37,.13),winter:new Color3(.66,.72,.75)
  });
  const barkSeasonPalette=Object.freeze({
    spring:new Color3(.25,.15,.09),summer:new Color3(.25,.15,.09),
    autumn:new Color3(.30,.16,.08),winter:new Color3(.34,.31,.28)
  });
  let activeSeason='summer';
  function setSeason(season){
    if(!Object.hasOwn(seasonPalette,season))return false;
    activeSeason=season;
    leafMaterial.albedoColor.copyFrom(seasonPalette[season]);
    barkMaterial.albedoColor.copyFrom(barkSeasonPalette[season]);
    leafMaterial.roughness=season==='winter'?.98:.94;
    return true;
  }
  const groups=new Map(SPECIES.map(species=>[species.id,plan.placements.filter(p=>p.species===species.id)]));
  const meshes=[];
  for(const species of SPECIES){
    const prototype=createSpeciesPrototype(scene,species,barkMaterial,leafMaterial);
    const items=groups.get(species.id)||[];
    setThinInstances(prototype.bark,items,barkMaterial,'bark');
    setThinInstances(prototype.canopy,items,leafMaterial,'leaf');
    meshes.push(prototype.bark,prototype.canopy);
  }
  let density=1,visibleTreeCount=0;
  function setDensity(value){
    if(!finite(value)||value<0||value>1)throw new RangeError('vegetation density must be between zero and one');
    density=value;
    let visibleInstances=0;
    for(const mesh of meshes){
      const count=Math.floor((mesh.metadata?.instanceCount||0)*density);
      mesh.thinInstanceCount=count;mesh.setEnabled(count>0);
      if(count)visibleInstances+=count;
    }
    visibleTreeCount=Math.floor(visibleInstances/2);
    return visibleTreeCount;
  }
  const metadata=()=>Object.freeze({
    state:plan.counts.total?'loaded':'empty',
    treeCount:plan.counts.total,roadsideTreeCount:plan.counts.roadside,
    riparianTreeCount:plan.counts.riparian,speciesCounts:plan.speciesCounts,
    drawCalls:plan.counts.total?6:0,visibleTreeCount,
    density,season:activeSeason,buildingFootprintsIndexed:plan.buildingFootprintsIndexed,
    source:plan.source,detailTier:plan.detailTier,surveyAuthority:false
  });
  setDensity(options.density??1);
  return Object.freeze({plan,setDensity,setSeason,get meshes(){return meshes.slice();},dispose(){for(const mesh of meshes)mesh.dispose(false,false);
    barkMaterial.dispose(false,false);leafMaterial.dispose(false,false);},
    get metadata(){return metadata();}});
}
