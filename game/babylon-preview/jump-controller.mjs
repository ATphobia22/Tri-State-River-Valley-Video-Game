/** Fixed-step, deterministic arcade jump state for the Babylon player controller. */
export const JUMP_FIXED_STEP_SECONDS=1/60;
export const JUMP_DEFAULTS=Object.freeze({initialVelocity:7.2,gravity:18,terminalVelocity:-22,maxFrameSeconds:.15});
export function createJumpController(options={}){
 const config={...JUMP_DEFAULTS,...options};
 if(!Number.isFinite(config.initialVelocity)||config.initialVelocity<=0||
    !Number.isFinite(config.gravity)||config.gravity<=0||
    !Number.isFinite(config.terminalVelocity)||config.terminalVelocity>=0||
    !Number.isFinite(config.maxFrameSeconds)||config.maxFrameSeconds<=0)
  throw new RangeError('jump controller configuration is invalid');
 let height=0,velocity=0,grounded=true,accumulator=0,state='grounded';
 const snapshot=()=>Object.freeze({state,height,velocity,grounded});
 function requestJump(){
  if(!grounded)return false;
  grounded=false;velocity=config.initialVelocity;accumulator=0;state='ascending';
  return true;
 }
 function step(deltaSeconds){
  if(!Number.isFinite(deltaSeconds)||deltaSeconds<=0||grounded)return snapshot();
  accumulator+=Math.min(deltaSeconds,config.maxFrameSeconds);
  while(accumulator+1e-10>=JUMP_FIXED_STEP_SECONDS&&!grounded){
   velocity=Math.max(config.terminalVelocity,velocity-config.gravity*JUMP_FIXED_STEP_SECONDS);
   height+=velocity*JUMP_FIXED_STEP_SECONDS;
   accumulator-=JUMP_FIXED_STEP_SECONDS;
   if(height<=0&&velocity<0){
    height=0;velocity=0;grounded=true;state='grounded';accumulator=0;
   }else state=velocity>0?'ascending':'descending';
  }
  return snapshot();
 }
 function land(){height=0;velocity=0;grounded=true;accumulator=0;state='grounded';return snapshot();}
 function reset(){return land();}
 return Object.freeze({requestJump,step,land,reset,snapshot});
}
