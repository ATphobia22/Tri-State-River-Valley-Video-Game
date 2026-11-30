/** Deterministic, renderer-independent rules shared by the Babylon gameplay systems. */
export function huntTargetAt(round,now){
 if(!round||!Number.isFinite(round.target))return .5;
 if(!Number.isFinite(round.baseTarget)||!Number.isFinite(round.startedAt)||!Number.isFinite(now))return round.target;
 const seconds=Math.max(0,Math.min(12,(now-round.startedAt)/1000));
 return Math.max(.08,Math.min(.92,round.baseTarget+Math.sin(seconds*1.35)*.075));
}
export default Object.freeze({huntTargetAt});
