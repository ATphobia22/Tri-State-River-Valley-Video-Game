/** Babylon-native courthouse civic grounds: tiled plaza, steps, accessible ramp, lighting, benches and flag. */
import {
  MeshBuilder,Matrix,Quaternion,Vector3,Color3,PBRMaterial,Texture
} from '@babylonjs/core';
import {buildCourthouseGroundsPlan,COURTHOUSE_GROUNDS_SPEC} from './courthouse-grounds-contract.mjs';
import asphaltColorUrl from '../assets/external/imported/ambientcg/Asphalt033/Asphalt033_1K-JPG_Color.jpg?url';
import asphaltNormalUrl from '../assets/external/imported/ambientcg/Asphalt033/Asphalt033_1K-JPG_NormalGL.jpg?url';
import asphaltRoughnessUrl from '../assets/external/imported/ambientcg/Asphalt033/Asphalt033_1K-JPG_Roughness.jpg?url';
import concreteColorUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_Color.jpg?url';
import concreteNormalUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_NormalGL.jpg?url';
import concreteRoughnessUrl from '../assets/external/imported/ambientcg/Concrete049/Concrete049_1K-JPG_Roughness.jpg?url';
import bricksColorUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_Color.jpg?url';
import bricksNormalUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_NormalGL.jpg?url';
import bricksRoughnessUrl from '../assets/external/imported/ambientcg/Bricks097/Bricks097_1K-JPG_Roughness.jpg?url';
import woodColorUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_Color.jpg?url';
import woodNormalUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_NormalGL.jpg?url';
import woodRoughnessUrl from '../assets/external/imported/ambientcg/Wood099/Wood099_1K-JPG_Roughness.jpg?url';

const finite=value=>typeof value==='number'&&Number.isFinite(value);
const tint=(value)=>Math.max(.78,Math.min(1.12,value));

export function mountCourthouseGrounds(scene,{heightAtLocal=()=>0}={}){
  if(!scene)throw new TypeError('Babylon scene is required');
  const plan=buildCourthouseGroundsPlan({heightAtLocal});
  const meshes=[],materials=[],textures=[];
  const loadTexture=(url,name,tiling=1)=>{
    const texture=new Texture(url,scene,false,false,Texture.TRILINEAR_SAMPLINGMODE);
    texture.name=name;texture.uScale=tiling;texture.vScale=tiling;
    textures.push(texture);return texture;
  };
  const makeMaterial=(name,color,{roughness=.82,metallic=0,emissive=null}={})=>{
    const material=new PBRMaterial(name,scene);
    material.albedoColor=Color3.FromHexString(color);
    material.roughness=roughness;material.metallic=metallic;
    material.backFaceCulling=false;
    if(emissive)material.emissiveColor=Color3.FromHexString(emissive);
    materials.push(material);return material;
  };
  const asphalt=makeMaterial('courthouse-plaza-asphalt-pbr','#c3c0b8',{roughness:.92});
  asphalt.albedoTexture=loadTexture(asphaltColorUrl,'ambientCG-Asphalt033-color',2.6);
  asphalt.bumpTexture=loadTexture(asphaltNormalUrl,'ambientCG-Asphalt033-normalGL',2.6);
  asphalt.metallicTexture=loadTexture(asphaltRoughnessUrl,'ambientCG-Asphalt033-roughness',2.6);
  asphalt.useRoughnessFromMetallicTextureGreen=true;
  asphalt.useMetallnessFromMetallicTextureBlue=false;asphalt.metallic=0;
  asphalt.useVertexColors=true;

  const stone=makeMaterial('courthouse-plaza-cut-limestone-pbr','#c7c0b2',{roughness:.76});
  stone.albedoTexture=loadTexture(concreteColorUrl,'ambientCG-Concrete049-color',1.8);
  stone.bumpTexture=loadTexture(concreteNormalUrl,'ambientCG-Concrete049-normalGL',1.8);
  stone.metallicTexture=loadTexture(concreteRoughnessUrl,'ambientCG-Concrete049-roughness',1.8);
  stone.useRoughnessFromMetallicTextureGreen=true;
  stone.useMetallnessFromMetallicTextureBlue=false;stone.metallic=0;

  const brick=makeMaterial('courthouse-planter-brick-pbr','#b9a99a',{roughness:.9});
  brick.albedoTexture=loadTexture(bricksColorUrl,'ambientCG-Bricks097-color',1.3);
  brick.bumpTexture=loadTexture(bricksNormalUrl,'ambientCG-Bricks097-normalGL',1.3);
  brick.metallicTexture=loadTexture(bricksRoughnessUrl,'ambientCG-Bricks097-roughness',1.3);
  brick.useRoughnessFromMetallicTextureGreen=true;
  brick.useMetallnessFromMetallicTextureBlue=false;brick.metallic=0;

  const wood=makeMaterial('courthouse-plaza-bench-wood-pbr','#8b6545',{roughness:.58});
  wood.albedoTexture=loadTexture(woodColorUrl,'ambientCG-Wood099-color',1.2);
  wood.bumpTexture=loadTexture(woodNormalUrl,'ambientCG-Wood099-normalGL',1.2);
  wood.metallicTexture=loadTexture(woodRoughnessUrl,'ambientCG-Wood099-roughness',1.2);
  wood.useRoughnessFromMetallicTextureGreen=true;
  wood.useMetallnessFromMetallicTextureBlue=false;wood.metallic=0;

  const metal=makeMaterial('courthouse-plaza-painted-metal','#202c32',{roughness:.36,metallic:.68});
  const brass=makeMaterial('courthouse-plaza-aged-brass','#a47b3e',{roughness:.32,metallic:.7});
  const lampGlass=makeMaterial('courthouse-plaza-lantern-glow','#f5d89c',{roughness:.22,emissive:'#f5c36f'});
  const red=makeMaterial('courthouse-flag-red','#a82d2b',{roughness:.9});
  const white=makeMaterial('courthouse-flag-ivory','#eee8d9',{roughness:.9});
  const blue=makeMaterial('courthouse-flag-blue','#263d63',{roughness:.9});
  const gold=makeMaterial('courthouse-flag-star-gold','#d6b45b',{roughness:.38,metallic:.28});
  const foliage=makeMaterial('courthouse-planter-evergreen','#35583b',{roughness:.96});

  const track=mesh=>{
    mesh.isPickable=false;mesh.receiveShadows=true;
    mesh.metadata={...(mesh.metadata||{}),gameArt:true,detailTier:'LOD4-courthouse-civic-grounds',
      provenance:'project-original procedural civic-ground game art',surveyAuthority:false};
    meshes.push(mesh);return mesh;
  };
  const box=(name,width,height,depth,position,material,rotation={x:0,y:0,z:0})=>{
    const mesh=MeshBuilder.CreateBox(name,{width,height,depth},scene);
    mesh.position.set(position.x,position.y,position.z);
    mesh.rotation.set(rotation.x||0,rotation.y||0,rotation.z||0);
    mesh.material=material;return track(mesh);
  };
  const cylinder=(name,height,diameter,position,material)=>{
    const mesh=MeshBuilder.CreateCylinder(name,{height,diameter,tessellation:20},scene);
    mesh.position.set(position.x,position.y,position.z);mesh.material=material;return track(mesh);
  };
  const sphere=(name,diameter,position,material)=>{
    const mesh=MeshBuilder.CreateSphere(name,{diameter,segments:12},scene);
    mesh.position.set(position.x,position.y,position.z);mesh.material=material;return track(mesh);
  };
  const thinInstances=(name,mesh,items,transform,colorValues=null)=>{
    const matrices=new Float32Array(items.length*16);
    const colors=colorValues?new Float32Array(items.length*4):null;
    for(let i=0;i<items.length;i++){
      const item=items[i],value=transform(item);
      Matrix.Compose(value.scale||Vector3.One(),value.rotation||Quaternion.Identity(),
        value.translation).copyToArray(matrices,i*16);
      if(colors){
        const c=colorValues(item);
        colors.set([c[0],c[1],c[2],1],i*4);
      }
    }
    mesh.thinInstanceSetBuffer('matrix',matrices,16,true);
    if(colors)mesh.thinInstanceSetBuffer('color',colors,4,true);
    mesh.thinInstanceCount=items.length;
    mesh.thinInstanceRefreshBoundingInfo(true);
    mesh.metadata={...(mesh.metadata||{}),gameArt:true,instanceCount:items.length,
      detailTier:'LOD4-instanced-courthouse-grounds',surveyAuthority:false};
    return track(mesh);
  };

  // A real-height sampled, color-varied paver field forms the public square in front of the portico.
  const paverPrototype=MeshBuilder.CreateBox('courthouse-plaza-paver-prototype',
    {width:1,height:1,depth:1},scene);
  paverPrototype.material=asphalt;
  thinInstances('courthouse-plaza-paver-batch',paverPrototype,plan.pavers,item=>({
    scale:new Vector3(1.86,.16,1.86),
    translation:new Vector3(item.x,item.y,item.z)
  }),item=>{
    const shade=tint(.88+(item.variation%5)*.045);
    return [shade,shade*.99,shade*.96];
  });

  // Broad stone steps and a side ramp make the front entrance legible from the square.
  for(const step of plan.steps){
    box('courthouse-portico-stone-step',step.width,step.height,step.depth,
      {x:step.x,y:step.y,z:step.z},stone);
  }
  box('courthouse-portico-top-landing',plan.landing.width,plan.landing.height,plan.landing.depth,
    {x:plan.landing.x,y:plan.landing.y,z:plan.landing.z},stone);
  box('courthouse-portico-accessible-ramp',plan.ramp.width,plan.ramp.height,plan.ramp.length,
    {x:plan.ramp.x,y:plan.ramp.y,z:plan.ramp.z},stone,{x:plan.ramp.rotationX});
  for(const side of [-1,1]){
    box('courthouse-ramp-handrail-post',.12,1.02,.12,
      {x:plan.ramp.x+side*1.12,y:plan.ramp.y+.58,z:plan.ramp.z},metal,
      {x:plan.ramp.rotationX});
    box('courthouse-ramp-handrail',.12,.12,plan.ramp.length,
      {x:plan.ramp.x+side*1.12,y:plan.ramp.y+1.04,z:plan.ramp.z},metal,
      {x:plan.ramp.rotationX});
  }

  // Four period-style square lamp posts use three thin-instance batches rather than per-pole draw calls.
  const lampBase=MeshBuilder.CreateCylinder('courthouse-lamp-base-prototype',
    {height:.34,diameter:.78,tessellation:16},scene);
  lampBase.material=metal;
  thinInstances('courthouse-square-lamp-bases',lampBase,plan.lamps,item=>({
    translation:new Vector3(item.x,item.y+.17,item.z)
  }));
  const lampPole=MeshBuilder.CreateCylinder('courthouse-lamp-pole-prototype',
    {height:4.15,diameter:.13,tessellation:12},scene);
  lampPole.material=metal;
  thinInstances('courthouse-square-lamp-poles',lampPole,plan.lamps,item=>({
    translation:new Vector3(item.x,item.y+2.42,item.z)
  }));
  const lantern=MeshBuilder.CreateBox('courthouse-lantern-prototype',
    {width:.54,height:.66,depth:.54},scene);
  lantern.material=lampGlass;
  thinInstances('courthouse-square-lanterns',lantern,plan.lamps,item=>({
    translation:new Vector3(item.x,item.y+4.78,item.z)
  }));

  // Two public benches use textured walnut slats and restrained dark-metal supports.
  for(const bench of plan.benches){
    box('courthouse-bench-seat',3.1,.18,.64,
      {x:bench.x,y:bench.y+.52,z:bench.z},wood);
    box('courthouse-bench-back',3.1,1.02,.16,
      {x:bench.x,y:bench.y+1.08,z:bench.z+.23},wood);
    for(const offset of [-1.18,-.4,.4,1.18]){
      box('courthouse-bench-seat-slat',.68,.12,.66,
        {x:bench.x+offset,y:bench.y+.55,z:bench.z},wood);
    }
    for(const offset of [-1.2,1.2]){
      box('courthouse-bench-support',.16,.62,.56,
        {x:bench.x+offset,y:bench.y+.28,z:bench.z},metal);
      box('courthouse-bench-back-support',.12,1.1,.14,
        {x:bench.x+offset,y:bench.y+.9,z:bench.z+.24},metal);
    }
  }

  // Brick planters and low evergreen shrubs soften the hard plaza edges.
  for(const planter of plan.planters){
    box('courthouse-square-brick-planter',2.5,.68,1.25,
      {x:planter.x,y:planter.y+.34,z:planter.z},brick);
    box('courthouse-square-planter-soil',2.25,.08,1.02,
      {x:planter.x,y:planter.y+.72,z:planter.z},metal);
    for(const offset of [-.72,0,.72]){
      sphere('courthouse-square-evergreen-shrub',.9,
        {x:planter.x+offset,y:planter.y+1.12,z:planter.z},foliage);
    }
  }

  // A project-original US flag is assembled from simple geometry; no third-party image is embedded.
  const flag=plan.flagpole;
  cylinder('courthouse-square-flagpole-base',.3,.62,
    {x:flag.x,y:flag.y+.15,z:flag.z},brass);
  cylinder('courthouse-square-flagpole',flag.height,.12,
    {x:flag.x,y:flag.y+flag.height/2+.3,z:flag.z},metal);
  sphere('courthouse-square-flagpole-finial',.22,
    {x:flag.x,y:flag.y+flag.height+.42,z:flag.z},brass);
  const flagWidth=2.05,flagHeight=1.12,stripeHeight=flagHeight/13,flagX=flag.x+1.08,flagY=flag.y+4.35;
  for(let stripe=0;stripe<13;stripe++){
    const material=stripe%2===0?red:white;
    box('courthouse-us-flag-stripe',flagWidth,stripeHeight*.94,.045,
      {x:flagX,y:flagY+flagHeight/2-stripeHeight*(stripe+.5),z:flag.z},material);
  }
  box('courthouse-us-flag-canton',.82,stripeHeight*7,.065,
    {x:flagX-.615,y:flagY+flagHeight/2-stripeHeight*3.5,z:flag.z-.025},blue);
  for(let row=0;row<3;row++)for(let column=0;column<3;column++){
    sphere('courthouse-us-flag-star',.075,
      {x:flagX-.88+column*.25,y:flagY+.39-row*.19,z:flag.z-.07},gold);
  }

  const metadata=Object.freeze({
    state:'loaded',paverCount:plan.pavers.length,stairStepCount:plan.steps.length,
    accessibleRampCount:1,lampPostCount:plan.lamps.length,benchCount:plan.benches.length,
    planterCount:plan.planters.length,flagpoleCount:1,
    drawCalls:meshes.length,thinInstanceBatches:4,
    materialCount:materials.length,textureCount:textures.length,
    fallbackHeightSamples:plan.fallbackHeightSamples,
    materials:['ambientCG Asphalt033 CC0-1.0','ambientCG Concrete049 CC0-1.0',
      'ambientCG Bricks097 CC0-1.0','ambientCG Wood099 CC0-1.0'],
    provenance:plan.provenance,surveyAuthority:false
  });
  let disposed=false;
  function dispose(){
    if(disposed)return;disposed=true;
    for(const mesh of meshes)try{mesh.dispose(false,false);}catch{}
    for(const material of materials)try{material.dispose(false,false);}catch{}
    for(const texture of textures)try{texture.dispose();}catch{}
    meshes.length=0;materials.length=0;textures.length=0;
  }
  return Object.freeze({get meshes(){return meshes.slice();},metadata,dispose});
}
