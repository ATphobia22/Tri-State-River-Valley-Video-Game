import {AdvancedDynamicTexture} from '@babylonjs/gui/2D/advancedDynamicTexture.js';
import {Control} from '@babylonjs/gui/2D/controls/control.js';
import {Rectangle} from '@babylonjs/gui/2D/controls/rectangle.js';
import {StackPanel} from '@babylonjs/gui/2D/controls/stackPanel.js';
import {TextBlock} from '@babylonjs/gui/2D/controls/textBlock.js';

function label(name,text,size,color){
 const control=new TextBlock(name,text);
 control.color=color;control.fontFamily='system-ui, sans-serif';control.fontSize=size;
 control.textHorizontalAlignment=Control.HORIZONTAL_ALIGNMENT_LEFT;
 control.textVerticalAlignment=Control.VERTICAL_ALIGNMENT_CENTER;
 control.height=(size*1.65)+'px';control.resizeToFit=false;
 control.textWrapping=false;control.isPointerBlocker=false;
 return control;
}

/** Fullscreen Babylon GUI status HUD; all gameplay controls remain shared with touch/keyboard DOM controls. */
export function createBabylonHud(scene,qa){
 if(!scene||scene.isDisposed)throw new TypeError('a live Babylon scene is required');
 const texture=AdvancedDynamicTexture.CreateFullscreenUI('river-valley-babylon-hud',true,scene);
 texture.idealWidth=1600;texture.idealHeight=900;texture.renderScale=1;
 const panel=new Rectangle('river-valley-hud-panel');
 panel.width='340px';panel.height='174px';panel.cornerRadius=12;
 panel.thickness=1;panel.color='#b9ceae';panel.alpha=.96;
 panel.background='#0b2530';panel.horizontalAlignment=Control.HORIZONTAL_ALIGNMENT_RIGHT;
 panel.verticalAlignment=Control.VERTICAL_ALIGNMENT_TOP;panel.top='16px';panel.left='-16px';
 panel.paddingLeft='14px';panel.paddingRight='14px';panel.paddingTop='10px';panel.paddingBottom='10px';
 panel.isPointerBlocker=false;texture.addControl(panel);
 const stack=new StackPanel('river-valley-hud-stack');
 stack.isVertical=true;stack.spacing=3;stack.width='100%';stack.height='100%';
 panel.addControl(stack);
 const heading=label('river-valley-hud-heading','RIVER VALLEY  /  BABYLON',16,'#f1bd70');
 const objective=label('river-valley-hud-objective','Explore Posey County',14,'#eff5e5');
 const progress=label('river-valley-hud-progress','Quests 0/6  ·  Coins 0  ·  XP 0',13,'#d9e5c5');
 const world=label('river-valley-hud-world','Mount Vernon  ·  Summer  ·  Clear  ·  15:30',12,'#c2d4d0');
 const engine=label('river-valley-hud-engine','WebGL2  ·  Havok loading  ·  Save initializing',11,'#9eb9b1');
 for(const control of [heading,objective,progress,world,engine])stack.addControl(control);
 const crosshair=label('river-valley-hud-crosshair','+',24,'#f5f3df');
 crosshair.width='32px';crosshair.height='32px';crosshair.isPointerBlocker=false;
 crosshair.horizontalAlignment=Control.HORIZONTAL_ALIGNMENT_CENTER;
 crosshair.verticalAlignment=Control.VERTICAL_ALIGNMENT_CENTER;
 texture.addControl(crosshair);
 const formatTime=value=>{
  const hour=Number.isFinite(value)?Math.max(0,Math.min(23.99,value)):12;
  const h=Math.floor(hour),m=Math.floor((hour-h)*60);
  return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
 };
 function update(state=qa||{}){
  const activities=state.activities||{},save=activities.save||{};
  const quests=Number.isFinite(activities.quests)?activities.quests:0;
  const total=Number.isFinite(activities.questTotal)?activities.questTotal:6;
  const inventory=activities.inventory||{};
  const season=activities.season||state.environment?.season||'summer';
  const weather=activities.weather||state.environment?.weather||'clear';
  const region=activities.region||state.environment?.region||'mount-vernon';
  const time=Number.isFinite(activities.time)?activities.time:(state.worldTime??15.5);
  const regionName=String(region).replaceAll('-',' ').replace(/\b\w/g,c=>c.toUpperCase());
  const backend=state.rendererBackend||'WebGL2';
  const physics=state.physics?.enabled?'Havok active':state.physics?.state||'Havok loading';
  const storage=state.saveStorage?.backend||'initializing';
  heading.text='RIVER VALLEY  /  BABYLON';
  objective.text=state.gameplayObjective||state.adventureObjective||'Explore Posey County and discover all six landmarks';
  progress.text='Quests '+quests+'/'+total+'  ·  Coins '+(activities.coins??save.coins??0)+'  ·  XP '+(activities.xp??save.xp??0)+
   '  ·  Fish '+(inventory.fish??0);
  world.text=regionName+'  ·  '+season+'  ·  '+(state.gameplayWeather||weather)+'  ·  '+(state.gameplayClock||formatTime(time))+
   (state.gameplayMode?'  ·  '+state.gameplayMode:'');
  engine.text=backend+'  ·  '+physics+'  ·  Save '+storage;
 }
 update(qa);
 return Object.freeze({
  texture,
  update,
  dispose(){
   texture.dispose();
  }
 });
}
