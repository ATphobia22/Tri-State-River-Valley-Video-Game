import {Color3,Color4} from '@babylonjs/core/Maths/math.color.js';
import {Vector3} from '@babylonjs/core/Maths/math.vector.js';
import {ImageProcessingConfiguration} from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import {Scene} from '@babylonjs/core/scene.js';

const QUALITY=Object.freeze({
 low:Object.freeze({exposure:1.02,contrast:1.04,fogDensity:.00013,fogEnabled:false,vignetteEnabled:false,vignetteWeight:0}),
 medium:Object.freeze({exposure:1.05,contrast:1.08,fogDensity:.00018,fogEnabled:false,vignetteEnabled:false,vignetteWeight:0}),
 high:Object.freeze({exposure:1.08,contrast:1.10,fogDensity:.00021,fogEnabled:true,vignetteEnabled:true,vignetteWeight:.24}),
 ultra:Object.freeze({exposure:1.10,contrast:1.12,fogDensity:.00024,fogEnabled:true,vignetteEnabled:true,vignetteWeight:.30}),
 cinematic:Object.freeze({exposure:1.12,contrast:1.14,fogDensity:.00026,fogEnabled:true,vignetteEnabled:true,vignetteWeight:.36})
});
const NIGHT_SKY=new Color3(.018,.035,.075);
const DAY_SKY=new Color3(.34,.57,.75);
const SUNSET_SKY=new Color3(.82,.43,.25);
const NIGHT_FOG=new Color3(.025,.045,.085);
const DAY_FOG=new Color3(.58,.68,.75);
const SUNSET_FOG=new Color3(.78,.48,.34);
const NIGHT_LIGHT=new Color3(.16,.22,.38);
const DAY_LIGHT=new Color3(1,.95,.86);
const SUNSET_LIGHT=new Color3(1,.68,.44);
const NIGHT_AMBIENT=new Color3(.12,.16,.25);
const DAY_AMBIENT=new Color3(.68,.72,.78);
const NIGHT_GROUND=new Color3(.035,.05,.085);
const DAY_GROUND=new Color3(.24,.20,.16);

const clamp=(value,min=0,max=1)=>Math.min(max,Math.max(min,value));
function smoothstep(edge0,edge1,value){
 const t=clamp((value-edge0)/(edge1-edge0));
 return t*t*(3-2*t);
}
function normalizeHour(value){
 const hour=Number(value);
 return Number.isFinite(hour)?((hour%24)+24)%24:16;
}

/** A low-cost, time-aware lighting and atmospheric grade for the fictional game world. */
export function createCinematicLighting(scene,{sun,ambient}={}){
 if(!scene||!sun||!ambient||!sun.direction||!sun.position||!ambient.diffuse||!ambient.groundColor)
  throw new TypeError('scene, directional sun and hemispheric ambient light are required');
 const image=scene.imageProcessingConfiguration||null;
 const original={
  sun:{direction:sun.direction.clone(),position:sun.position.clone(),intensity:sun.intensity,diffuse:sun.diffuse.clone(),specular:sun.specular.clone()},
  ambient:{intensity:ambient.intensity,diffuse:ambient.diffuse.clone(),groundColor:ambient.groundColor.clone()},
  fogMode:scene.fogMode,fogDensity:scene.fogDensity,fogStart:scene.fogStart,fogEnd:scene.fogEnd,
  fogColor:scene.fogColor?.clone?.()||null,clearColor:scene.clearColor?.clone?.()||null,
  toneMappingEnabled:image?.toneMappingEnabled,toneMappingType:image?.toneMappingType,
  exposure:image?.exposure,contrast:image?.contrast,vignetteEnabled:image?.vignetteEnabled,
  vignetteWeight:image?.vignetteWeight,vignetteStretch:image?.vignetteStretch,
  vignetteColor:image?.vignetteColor?.clone?.()||null
 };
 let qualityName='medium',profile=QUALITY.medium,lastHour=16,lastState=null,disposed=false;

 function update(hour=lastHour){
  if(disposed)return lastState;
  const h=normalizeHour(hour);
  if(lastState&&Math.abs(h-lastHour)<1e-5&&lastState.quality===qualityName)return lastState;
  lastHour=h;
  const solarAngle=((h-6)/12)*Math.PI;
  const elevation=Math.sin(solarAngle);
  const horizontal=Math.sqrt(Math.max(0,1-elevation*elevation));
  const azimuth=((h-12)/12)*Math.PI;
  const direction=new Vector3(
   -Math.cos(azimuth)*horizontal,
   -elevation,
   -Math.sin(azimuth)*horizontal
  ).normalize();
  const daylight=smoothstep(-.12,.24,elevation);
  const twilight=1-clamp(Math.abs(elevation)/.32);
  const warmth=clamp((h-13)/5)*daylight*.55+twilight*daylight*.28;
  const sky=Color3.Lerp(NIGHT_SKY,DAY_SKY,daylight);
  sky.copyFrom(Color3.Lerp(sky,SUNSET_SKY,warmth));
  const fog=Color3.Lerp(NIGHT_FOG,DAY_FOG,daylight);
  fog.copyFrom(Color3.Lerp(fog,SUNSET_FOG,warmth*.55));
  const sunColor=Color3.Lerp(NIGHT_LIGHT,DAY_LIGHT,daylight);
  sunColor.copyFrom(Color3.Lerp(sunColor,SUNSET_LIGHT,warmth));
  const ambientColor=Color3.Lerp(NIGHT_AMBIENT,DAY_AMBIENT,daylight);
  const groundColor=Color3.Lerp(NIGHT_GROUND,DAY_GROUND,daylight);

  sun.direction.copyFrom(direction);
  sun.position.copyFrom(direction.scale(-220));
  sun.intensity=.015+1.45*daylight;
  sun.diffuse.copyFrom(sunColor);
  sun.specular.copyFrom(Color3.Lerp(NIGHT_LIGHT,DAY_LIGHT,daylight));
  ambient.intensity=.16+.52*daylight;
  ambient.diffuse.copyFrom(ambientColor);
  ambient.groundColor.copyFrom(groundColor);
  scene.clearColor.copyFrom(new Color4(sky.r,sky.g,sky.b,1));
  scene.fogColor.copyFrom(fog);
  scene.fogDensity=profile.fogDensity*(1+twilight*.2);
  if(image){
   image.exposure=profile.exposure*(.94+.06*daylight);
   image.contrast=profile.contrast;
  }
  lastState=Object.freeze({
   hour:h,mode:daylight<.08?'night':twilight>.35?'twilight':'day',
   daylight:Number(daylight.toFixed(4)),sunIntensity:Number(sun.intensity.toFixed(3)),
   ambientIntensity:Number(ambient.intensity.toFixed(3)),quality:qualityName,
   toneMapping:'ACES',fog:profile.fogEnabled?'exponential-squared':'disabled'
  });
  return lastState;
 }

 function setQuality(name){
  if(disposed)return Object.freeze({name:qualityName,...profile});
  qualityName=Object.hasOwn(QUALITY,name)?name:'medium';
  profile=QUALITY[qualityName];
  scene.fogMode=profile.fogEnabled?Scene.FOGMODE_EXP2:Scene.FOGMODE_NONE;
  scene.fogStart=120;
  scene.fogEnd=1100;
  scene.fogDensity=profile.fogDensity;
  if(image){
   image.toneMappingEnabled=true;
   image.toneMappingType=ImageProcessingConfiguration.TONEMAPPING_ACES;
   image.exposure=profile.exposure;
   image.contrast=profile.contrast;
   image.vignetteEnabled=profile.vignetteEnabled;
   image.vignetteWeight=profile.vignetteWeight;
   image.vignetteStretch=.12;
   image.vignetteColor=new Color4(.02,.035,.06,0);
  }
  if(lastState)update(lastHour);
  return Object.freeze({name:qualityName,...profile,toneMapping:'ACES'});
 }

 function dispose(){
  if(disposed)return;
  disposed=true;
  sun.direction.copyFrom(original.sun.direction);
  sun.position.copyFrom(original.sun.position);
  sun.intensity=original.sun.intensity;
  sun.diffuse.copyFrom(original.sun.diffuse);
  sun.specular.copyFrom(original.sun.specular);
  ambient.intensity=original.ambient.intensity;
  ambient.diffuse.copyFrom(original.ambient.diffuse);
  ambient.groundColor.copyFrom(original.ambient.groundColor);
  scene.fogMode=original.fogMode;
  scene.fogDensity=original.fogDensity;
  scene.fogStart=original.fogStart;
  scene.fogEnd=original.fogEnd;
  if(original.fogColor)scene.fogColor.copyFrom(original.fogColor);
  if(original.clearColor)scene.clearColor.copyFrom(original.clearColor);
  if(image){
   image.toneMappingEnabled=original.toneMappingEnabled;
   image.toneMappingType=original.toneMappingType;
   image.exposure=original.exposure;
   image.contrast=original.contrast;
   image.vignetteEnabled=original.vignetteEnabled;
   image.vignetteWeight=original.vignetteWeight;
   image.vignetteStretch=original.vignetteStretch;
   if(original.vignetteColor)image.vignetteColor.copyFrom(original.vignetteColor);
  }
 }

 setQuality('medium');
 update(16);
 return Object.freeze({setQuality,update,dispose,get snapshot(){return lastState;}});
}
