/** Keep Babylon's requestAnimationFrame callback alive after synchronous render faults.
 * Retries are bounded by frame cooldown; no asset admission or geographic claims.
 */
export function createFrameSupervisor({
 render,onFrame=()=>{},onError=()=>{},onRecovered=()=>{},maxBackoffFrames=120
}={}){
 if(typeof render!=='function')throw new TypeError('render callback required');
 for(const [name,callback] of Object.entries({onFrame,onError,onRecovered})){
  if(typeof callback!=='function')throw new TypeError(name+' callback required');
 }
 if(!Number.isSafeInteger(maxBackoffFrames)||maxBackoffFrames<1||maxBackoffFrames>600)
  throw new RangeError('invalid backoff frame budget');
 let tickNumber=0,failureCount=0,nextAttempt=1,lastError=null;
 function state(){
  return Object.freeze({failureCount,retryFrames:Math.max(0,nextAttempt-tickNumber),lastError});
 }
 return Object.freeze({
  tick(){
   tickNumber++;
   if(tickNumber<nextAttempt)return false;
   try{
    render();
    onFrame();
    const recovered=failureCount>0;
    failureCount=0;lastError=null;
    nextAttempt=tickNumber+1;
    if(recovered)onRecovered();
    return true;
   }catch(error){
    failureCount++;
    lastError=error instanceof Error?error.message:String(error);
    const backoff=Math.min(maxBackoffFrames,2**Math.min(20,failureCount-1));
    nextAttempt=tickNumber+backoff;
    try{onError(Object.freeze({message:lastError,failureCount,retryFrames:backoff}));}
    catch(reportingError){globalThis.console?.error?.('render failure reporter failed',reportingError);}
    return false;
   }
  },
  get state(){return state();}
 });
}

/**
 * Quality governor (Row 19, Nitro Legends / SolarTournament pattern, own
 * code). Measures an exponential moving average of frame time over ~60
 * frames — never instant fps, which spikes — and steps the ladder one rung
 * at a time with hysteresis: down after sustained <27-30 fps for ~2 s,
 * up only after sustained >55 fps for ~5 s. This prevents oscillation
 * ("yo-yoing"). Pure: feed it frame dt in seconds, it calls onRungChange.
 */
export function createQualityGovernor({
  rung = 6,
  onRungChange = () => {},
  downFps = 28,
  upFps = 55,
  downHoldMs = 2000,
  upHoldMs = 5000,
  now = () => performance.now(),
} = {}) {
  if (typeof onRungChange !== 'function') throw new TypeError('onRungChange callback required');
  let current = Math.max(0, Math.min(10, Math.round(rung)));
  let emaMs = 1000 / 60;
  let lowSince = null;
  let highSince = null;
  let lastNow = null;
  let lastChangeAt = now();
  function snapshot() {
    return Object.freeze({rung: current, emaMs: Math.round(emaMs * 10) / 10, emaFps: Math.round((1000 / Math.max(emaMs, 0.01)) * 10) / 10});
  }
  function sample(dtSeconds) {
    const t = now();
    const dtMs = Math.max(1, Math.min(500, dtSeconds * 1000));
    emaMs = emaMs * 0.95 + dtMs * 0.05;
    const fps = 1000 / Math.max(emaMs, 0.01);
    const sinceChange = t - lastChangeAt;
    if (fps < downFps) {
      if (lowSince === null) lowSince = t;
      highSince = null;
      if (current < 10 && t - lowSince >= downHoldMs && sinceChange >= 1000) {
        current++;
        lowSince = null;
        lastChangeAt = t;
        onRungChange(current, snapshot());
      }
    } else if (fps > upFps) {
      if (highSince === null) highSince = t;
      lowSince = null;
      if (current > 0 && t - highSince >= upHoldMs && sinceChange >= 1000) {
        current--;
        highSince = null;
        lastChangeAt = t;
        onRungChange(current, snapshot());
      }
    } else {
      lowSince = null;
      highSince = null;
    }
    lastNow = t;
    return snapshot();
  }
  function setRung(next) {
    const r = Math.max(0, Math.min(10, Math.round(next)));
    if (r === current) return snapshot();
    current = r;
    lowSince = null;
    highSince = null;
    lastChangeAt = now();
    onRungChange(current, snapshot());
    return snapshot();
  }
  return Object.freeze({
    sample, setRung,
    get rung() { return current; },
    get snapshot() { return snapshot(); },
    get lastSampleAt() { return lastNow; },
  });
}

/**
 * Fixed-timestep accumulator (Row 19): decouples simulation (day/night
 * clock, NPC/wildlife AI, quests, driving) from render rate, so a phone
 * at 30 fps plays the same 16-minute day as a desktop at 144 Hz. The
 * stepper calls `step(fixedDt)` at a fixed rate (default 30 Hz) and
 * returns the interpolation alpha (0..1) for render smoothing. Pure.
 */
export function createFixedStepper({rateHz = 30, maxStepsPerFrame = 4, step = () => {}} = {}) {
  if (!Number.isFinite(rateHz) || rateHz < 1 || rateHz > 240) throw new RangeError('invalid fixed-step rate');
  if (typeof step !== 'function') throw new TypeError('step callback required');
  const fixedDt = 1 / rateHz;
  let accumulator = 0;
  let stepsRun = 0;
  function advance(dtSeconds) {
    const dt = Math.max(0, Math.min(0.25, dtSeconds));
    accumulator += dt;
    let ran = 0;
    while (accumulator >= fixedDt && ran < maxStepsPerFrame) {
      step(fixedDt);
      accumulator -= fixedDt;
      ran++;
      stepsRun++;
    }
    if (ran === maxStepsPerFrame) accumulator = 0; // spiral-of-death guard
    return Object.freeze({steps: ran, alpha: accumulator / fixedDt, stepsRun});
  }
  function reset() { accumulator = 0; }
  return Object.freeze({advance, reset, get fixedDt() { return fixedDt; }, get stepsRun() { return stepsRun; }});
}
