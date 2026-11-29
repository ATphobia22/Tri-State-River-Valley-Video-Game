/**
 * Procedural underwater fish life for the Mount Vernon river-pier activity.
 * The fish are original fictional game art; canonical fishing outcomes remain in ValleyGameplaySkills.
 */
import {
  Mesh,MeshBuilder,TransformNode,VertexData,Vector3,Color3,PBRMaterial
} from '@babylonjs/core';

const SPECIES=Object.freeze({
  bluegill:Object.freeze({length:1.28,width:.48,height:.34,body:[.49,.39,.17],fin:[.24,.29,.13],stripe:[.15,.13,.07],phase:0}),
  channelCatfish:Object.freeze({length:1.62,width:.38,height:.31,body:[.36,.40,.34],fin:[.22,.28,.24],stripe:[.18,.20,.17],phase:2.2}),
  bass:Object.freeze({length:1.52,width:.43,height:.32,body:[.34,.43,.19],fin:[.20,.31,.14],stripe:[.12,.17,.075],phase:4.1})
});
const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,value));
const finite=value=>typeof value==='number'&&Number.isFinite(value);

function triangle(name,parent,scene,positions,indices,material){
  const mesh=new Mesh(name,scene),data=new VertexData();
  data.positions=positions;data.indices=indices;data.normals=[];
  VertexData.ComputeNormals(data.positions,data.indices,data.normals);
  data.applyToMesh(mesh);mesh.parent=parent;mesh.material=material;
  mesh.isPickable=false;mesh.metadata={gameArt:true,kind:'procedural-fish-fin',surveyAuthority:false};
  return mesh;
}
function tube(name,parent,scene,path,radius,material){
  const mesh=MeshBuilder.CreateTube(name,{path,radius,tessellation:5,cap:Mesh.CAP_ROUND},scene);
  mesh.parent=parent;mesh.material=material;mesh.isPickable=false;
  mesh.metadata={gameArt:true,kind:'procedural-fish-detail',surveyAuthority:false};
  return mesh;
}
function makeFish(scene,kind,materials){
  const profile=SPECIES[kind],root=new TransformNode('river-fish-'+kind,scene);
  const body=MeshBuilder.CreateSphere('river-fish-'+kind+'-body',{diameter:1,segments:18},scene);
  body.parent=root;body.scaling.set(profile.width,profile.height,profile.length*.5);
  body.material=materials.body[kind];body.isPickable=false;
  body.metadata={gameArt:true,species:kind,detailTier:'LOD4-procedural-fish',surveyAuthority:false};

  const tail=new TransformNode('river-fish-'+kind+'-tail-pivot',scene);tail.parent=root;
  tail.position.z=-profile.length*.42;
  triangle('river-fish-'+kind+'-tail',tail,scene,
    [0,0,0,-.43,.37,-.18,.43,.37,-.18,0,-.38,-.18],
    [0,1,2,0,2,3],materials.fin[kind]);

  triangle('river-fish-'+kind+'-dorsal-fin',root,scene,
    [-.03,profile.height*.40,.18,0,profile.height*.40+.34,-.25,.03,profile.height*.40,-.63],
    [0,1,2],materials.fin[kind]);
  triangle('river-fish-'+kind+'-anal-fin',root,scene,
    [-.02,-profile.height*.39,-.28,0,-profile.height*.39-.23,-.62,.02,-profile.height*.39,.03],
    [0,1,2],materials.fin[kind]);

  const pectorals=[];
  for(const side of [-1,1]){
    const fin=triangle('river-fish-'+kind+'-pectoral-'+side,root,scene,
      [side*profile.width*.78,0,.12,side*(profile.width*.78+.31),.13,-.24,
       side*(profile.width*.78+.29),-.17,-.37],
      [0,1,2],materials.fin[kind]);
    pectorals.push(fin);
    const eye=MeshBuilder.CreateSphere('river-fish-'+kind+'-eye-'+side,{diameter:.105,segments:8},scene);
    eye.parent=root;eye.position.set(side*profile.width*.83,.075,profile.length*.31);
    eye.material=materials.eye;eye.isPickable=false;
    const pupil=MeshBuilder.CreateSphere('river-fish-'+kind+'-pupil-'+side,{diameter:.045,segments:8},scene);
    pupil.parent=root;pupil.position.set(side*(profile.width*.83+.035),.078,profile.length*.35);
    pupil.material=materials.pupil;pupil.isPickable=false;
    const gillX=side*profile.width*.87;
    tube('river-fish-'+kind+'-gill-'+side,root,scene,[
      new Vector3(gillX,-.20,.20),new Vector3(gillX*1.035,0,.28),
      new Vector3(gillX,.20,.20)
    ],.012,materials.detail);
  }

  if(kind==='bluegill'){
    for(const side of [-1,1])for(let stripe=0;stripe<5;stripe++){
      const z=-.25+stripe*.13,halfHeight=.20;
      const x=side*profile.width*.45*Math.sqrt(Math.max(.12,1-(z/(profile.length*.5))**2));
      tube('river-fish-bluegill-stripe-'+side+'-'+stripe,root,scene,[
        new Vector3(x,-halfHeight,z),new Vector3(x*1.08,0,z-.015),
        new Vector3(x,halfHeight,z)
      ],.013,materials.detail);
    }
  }else if(kind==='bass'){
    for(const side of [-1,1]){
      const x=side*profile.width*.40;
      tube('river-fish-bass-lateral-line-'+side,root,scene,[
        new Vector3(x,-.025,-.49),new Vector3(x*1.18,0,-.12),
        new Vector3(x*1.2,.015,.25),new Vector3(x*.86,.025,.54)
      ],.022,materials.detail);
    }
  }else{
    for(const side of [-1,1])for(let whisker=0;whisker<3;whisker++){
      const y=-.04-whisker*.07;
      tube('river-fish-catfish-barbel-'+side+'-'+whisker,root,scene,[
        new Vector3(side*.11,y,.69),new Vector3(side*(.22+whisker*.09),y-.05,.87),
        new Vector3(side*(.34+whisker*.12),y-.12,1.02)
      ],.012,materials.detail);
    }
  }
  root.metadata={gameArt:true,species:kind,rigType:'hierarchical-transform',animated:true,
    source:'project-original procedural freshwater fish',surveyAuthority:false};
  return {root,tail,body,pectorals,profile,phase:profile.phase};
}

function createMaterials(scene){
  const body={},fin={};
  for(const [kind,profile] of Object.entries(SPECIES)){
    body[kind]=new PBRMaterial('river-fish-'+kind+'-pbr',scene);
    body[kind].albedoColor=new Color3(...profile.body);
    body[kind].roughness=.3;body[kind].metallic=.04;
    body[kind].microSurface=.82;
    fin[kind]=new PBRMaterial('river-fish-'+kind+'-fin-pbr',scene);
    fin[kind].albedoColor=new Color3(...profile.fin);
    fin[kind].roughness=.38;fin[kind].metallic=.025;
  }
  const eye=new PBRMaterial('river-fish-eye-white',scene);
  eye.albedoColor=new Color3(.88,.91,.86);eye.roughness=.22;
  const pupil=new PBRMaterial('river-fish-pupil-black',scene);
  pupil.albedoColor=new Color3(.012,.018,.02);pupil.roughness=.12;
  const detail=new PBRMaterial('river-fish-scale-and-gill-detail',scene);
  detail.albedoColor=new Color3(.075,.105,.10);detail.roughness=.48;
  return {body,fin,eye,pupil,detail};
}

/** Three species swim beneath the pier and visually respond to the canonical fishing round. */
export function mountRiverFishStage(scene,{
  site={x:-38,z:49},waterY=-1.45,swimRadius=5.5,detailDistance=42
}={}){
  if(!scene||![site?.x,site?.z,waterY,swimRadius,detailDistance].every(finite)||
     swimRadius<2||swimRadius>16||detailDistance<8||detailDistance>120)
    throw new TypeError('scene and bounded river-fish placement are required');
  const materials=createMaterials(scene);
  const fish=new Map(Object.keys(SPECIES).map(kind=>[kind,makeFish(scene,kind,materials)]));
  let disposed=false,updates=0,lastState=Object.freeze({activeKind:null,phase:'none',visibleSpecies:3});
  const metadata=Object.freeze({
    state:'loaded',species:Object.freeze(Object.keys(SPECIES)),actorCount:fish.size,
    meshCount:[...fish.values()].reduce((sum,actor)=>sum+actor.root.getChildMeshes(false).length,0),
    rigType:'hierarchical-transform',animated:true,underwaterY:waterY,
    visualOnly:true,gameplayRules:'canonical-ValleyGameplaySkills',
    source:'project-original procedural freshwater fish',license:'project-original',
    surveyAuthority:false
  });
  function update(now=0,fishing=null,observerPosition={x:site.x,z:site.z}){
    if(disposed)return lastState;
    const t=(finite(now)?now:0)*.001;
    const activeKind=Object.hasOwn(SPECIES,fishing?.kind)?fishing.kind:null;
    const cue=fishing?.cue||null;
    for(const [kind,actor] of fish){
      const phase=actor.phase;
      const baseX=site.x+Math.sin(t*.31+phase)*swimRadius*.72;
      const baseZ=site.z+Math.cos(t*.24+phase)*swimRadius*.55;
      let x=baseX,z=baseZ,y=waterY+Math.sin(t*1.9+phase)*.07;
      let dx=Math.cos(t*.31+phase)*swimRadius*.72*.31;
      let dz=-Math.sin(t*.24+phase)*swimRadius*.55*.24;
      const targeted=kind===activeKind;
      let animation=1;
      if(targeted&&fishing?.phase==='waiting'){
        if(cue?.phase==='bite'){
          x=site.x;z=site.z+4.1;y=waterY+.56;animation=1.8;
        }else{
          const approach=1-clamp((cue?.remainingMs??1900)/1900);
          x=baseX+(site.x-baseX)*approach;
          z=baseZ+(site.z+4.1-baseZ)*approach;
          y=waterY+Math.sin(t*2.8+phase)*.1;
          dx=(site.x-baseX)*.001;dz=(site.z+4.1-baseZ)*.001;
        }
      }else if(targeted&&fishing?.phase==='fight'){
        const angle=t*3.7+phase;
        x=site.x+Math.cos(angle)*.85;z=site.z+4.1+Math.sin(angle)*1.1;
        y=waterY+.48+Math.sin(t*8+phase)*.14;
        dx=-Math.sin(angle)*3.7;dz=Math.cos(angle)*4.07;animation=2.2;
      }
      const distance=Math.hypot(x-(observerPosition?.x??site.x),z-(observerPosition?.z??site.z));
      actor.root.setEnabled(distance<=detailDistance||targeted);
      actor.root.position.set(x,y,z);
      actor.root.rotation.y=Math.atan2(dx,dz);
      actor.tail.rotation.y=Math.sin(t*5.2+phase)*.42*animation;
      actor.body.rotation.z=Math.sin(t*1.6+phase)*.035*animation;
      actor.pectorals.forEach((fin,index)=>{
        fin.rotation.y=(index===0?-1:1)*Math.sin(t*3.6+phase)*.12*animation;
      });
    }
    updates++;
    lastState=Object.freeze({activeKind,phase:fishing?.cue?.phase||fishing?.phase||'none',
      visibleSpecies:[...fish.values()].filter(actor=>actor.root.isEnabled()).length,updates});
    return lastState;
  }
  update(0,null,{x:site.x,z:site.z});
  return Object.freeze({
    update,metadata,getActor(kind){return fish.get(kind)?.root??null;},
    get snapshot(){return lastState;},
    dispose(){
      if(disposed)return;disposed=true;
      for(const actor of fish.values())actor.root.dispose(false,false);
      fish.clear();
      for(const material of Object.values(materials.body))material.dispose(false,false);
      for(const material of Object.values(materials.fin))material.dispose(false,false);
      materials.eye.dispose(false,false);materials.pupil.dispose(false,false);materials.detail.dispose(false,false);
    }
  });
}
