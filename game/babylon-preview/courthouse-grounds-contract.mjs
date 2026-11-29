/** Deterministic, approximate civic-ground layout for the project-original Posey County Courthouse game art. */
const finite=value=>typeof value==='number'&&Number.isFinite(value);

export const COURTHOUSE_GROUNDS_SPEC=Object.freeze({
  plaza:Object.freeze({columns:12,rows:6,spacing:2,tileSize:1.86,firstX:-11,firstZ:20}),
  steps:Object.freeze({count:4,width:9.6,depth:.62,height:.16,firstZ:19,spacing:.72}),
  landing:Object.freeze({width:10,depth:1.1,z:16.15,rise:.64}),
  ramp:Object.freeze({x:6.7,z:18.1,width:2,length:3.45,rise:.64}),
  lamps:Object.freeze([
    Object.freeze({x:-13,z:21}),Object.freeze({x:13,z:21}),
    Object.freeze({x:-13,z:30}),Object.freeze({x:13,z:30})
  ]),
  benches:Object.freeze([
    Object.freeze({x:-9,z:26}),Object.freeze({x:9,z:26})
  ]),
  planters:Object.freeze([
    Object.freeze({x:-10,z:22.2}),Object.freeze({x:10,z:22.2})
  ]),
  flagpole:Object.freeze({x:0,z:25.2,height:6})
});

/** Build a stable placement plan. Missing terrain samples fall back to relative game height zero. */
export function buildCourthouseGroundsPlan({heightAtLocal=()=>0}={}){
  if(typeof heightAtLocal!=='function')throw new TypeError('courthouse grounds terrain sampler is required');
  let fallbackHeightSamples=0;
  const sample=(x,z)=>{
    const value=heightAtLocal(x,z);
    if(finite(value))return value;
    fallbackHeightSamples++;
    return 0;
  };
  const pavers=[];
  const plaza=COURTHOUSE_GROUNDS_SPEC.plaza;
  for(let row=0;row<plaza.rows;row++)for(let column=0;column<plaza.columns;column++){
    const x=plaza.firstX+column*plaza.spacing,z=plaza.firstZ+row*plaza.spacing;
    pavers.push(Object.freeze({x,y:sample(x,z)+.08,z,variation:(row*7+column*11)%5}));
  }
  const stepSpec=COURTHOUSE_GROUNDS_SPEC.steps,steps=[];
  for(let index=0;index<stepSpec.count;index++){
    const z=stepSpec.firstZ-index*stepSpec.spacing;
    const base=sample(0,z);
    steps.push(Object.freeze({
      x:0,y:base+(index+.5)*stepSpec.height,z,
      width:stepSpec.width,depth:stepSpec.depth,height:stepSpec.height,index
    }));
  }
  const landingSpec=COURTHOUSE_GROUNDS_SPEC.landing;
  const landingBase=sample(0,landingSpec.z);
  const landing=Object.freeze({
    x:0,y:landingBase+landingSpec.rise+.08,z:landingSpec.z,
    width:landingSpec.width,depth:landingSpec.depth,height:.16
  });
  const rampSpec=COURTHOUSE_GROUNDS_SPEC.ramp;
  const rampBase=sample(rampSpec.x,rampSpec.z);
  const ramp=Object.freeze({
    x:rampSpec.x,y:rampBase+rampSpec.rise/2+.08,z:rampSpec.z,
    width:rampSpec.width,length:rampSpec.length,height:.16,rise:rampSpec.rise,
    rotationX:Math.atan2(rampSpec.rise,rampSpec.length)
  });
  const lamps=COURTHOUSE_GROUNDS_SPEC.lamps.map(point=>Object.freeze({...point,y:sample(point.x,point.z)}));
  const benches=COURTHOUSE_GROUNDS_SPEC.benches.map(point=>Object.freeze({...point,y:sample(point.x,point.z)}));
  const planters=COURTHOUSE_GROUNDS_SPEC.planters.map(point=>Object.freeze({...point,y:sample(point.x,point.z)}));
  const flag=COURTHOUSE_GROUNDS_SPEC.flagpole;
  const flagpole=Object.freeze({...flag,y:sample(flag.x,flag.z)});
  return Object.freeze({
    pavers:Object.freeze(pavers),steps:Object.freeze(steps),landing,ramp,
    lamps:Object.freeze(lamps),benches:Object.freeze(benches),
    planters:Object.freeze(planters),flagpole,fallbackHeightSamples,
    provenance:'project-original approximate courthouse civic-ground game art',
    surveyAuthority:false
  });
}
