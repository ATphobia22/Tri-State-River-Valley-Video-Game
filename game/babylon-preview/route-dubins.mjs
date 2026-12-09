/**
 * Dubins route solver — ported verbatim from the Classic ROUTE editor
 * (v57 RV:190-225). 2D ground plane: x = world x, y = world z; headings
 * in radians. Pure functions, no engine dependency.
 */
function dubMod2pi(a) { a = a % (Math.PI * 2); return a < 0 ? a + Math.PI * 2 : a; }
function dubCenter(px, py, th, side, R) {
  const lx = -Math.sin(th), ly = Math.cos(th);
  return side === 'L' ? [px + lx * R, py + ly * R] : [px - lx * R, py - ly * R];
}
function dubRadiusVec(th, side) {
  return side === 'L' ? [Math.sin(th), -Math.cos(th)] : [-Math.sin(th), Math.cos(th)];
}
function dubWord(a, b, R, s1, s2) {
  const Cs = dubCenter(a.x, a.y, a.th, s1, R), Ce = dubCenter(b.x, b.y, b.th, s2, R);
  const dx = Ce[0] - Cs[0], dy = Ce[1] - Cs[1], D = Math.hypot(dx, dy);
  if (D < 1e-9) return null;
  const ux = dx / D, uy = dy / D;
  let best = null;
  for (let sgn = -1; sgn <= 1; sgn += 2) {
    let r1;
    if (s1 === s2) { r1 = [-uy * sgn, ux * sgn]; }
    else {
      const c = 2 * R / D;
      if (c > 1) continue;
      const sq = Math.sqrt(Math.max(0, 1 - c * c));
      r1 = [c * ux + sgn * sq * (-uy), c * uy + sgn * sq * ux];
    }
    const h1 = s1 === 'L' ? [-r1[1], r1[0]] : [r1[1], -r1[0]];
    const depTh = Math.atan2(h1[1], h1[0]);
    const T1 = [Cs[0] + R * r1[0], Cs[1] + R * r1[1]];
    const r2 = (s1 === s2) ? r1 : [-r1[0], -r1[1]];
    const T2 = [Ce[0] + R * r2[0], Ce[1] + R * r2[1]];
    const sx = T2[0] - T1[0], sy = T2[1] - T1[1], sl = Math.hypot(sx, sy);
    if (sl < 1e-6) continue;
    if ((sx / sl) * h1[0] + (sy / sl) * h1[1] < 0.999) continue;
    const arc1 = s1 === 'L' ? dubMod2pi(depTh - a.th) : dubMod2pi(a.th - depTh);
    const arc2 = s2 === 'L' ? dubMod2pi(b.th - depTh) : dubMod2pi(depTh - b.th);
    const total = arc1 * R + sl + arc2 * R;
    if (!best || total < best.total) {
      best = {s1, s2, Cs, Ce, T1, T2, arc1, arc2, straight: sl, depTh, total};
    }
  }
  return best;
}
export function dubSolve(a, b, R) {
  const words = [['L', 'L'], ['R', 'R'], ['L', 'R'], ['R', 'L']];
  let best = null;
  for (const [s1, s2] of words) {
    const w = dubWord(a, b, R, s1, s2);
    if (w && (!best || w.total < best.total)) best = w;
  }
  return best;
}
export function dubSampleWord(w, a, R, ds, out = []) {
  let th = a.th;
  function arc(C, side, fromTh, delta) {
    const steps = Math.max(2, Math.ceil(Math.abs(delta) * R / ds));
    for (let i = 1; i <= steps; i++) {
      const t = fromTh + delta * i / steps;
      const rv = dubRadiusVec(t, side);
      out.push([C[0] + R * rv[0], C[1] + R * rv[1]]);
    }
  }
  arc(w.Cs, w.s1, th, w.s1 === 'L' ? w.arc1 : -w.arc1);
  th = w.depTh;
  const steps2 = Math.max(2, Math.ceil(w.straight / ds));
  for (let j = 1; j <= steps2; j++) {
    out.push([w.T1[0] + (w.T2[0] - w.T1[0]) * j / steps2, w.T1[1] + (w.T2[1] - w.T1[1]) * j / steps2]);
  }
  arc(w.Ce, w.s2, th, w.s2 === 'L' ? w.arc2 : -w.arc2);
  return out;
}
/** Poses for a waypoint list (v57 routePoses): heading between neighbours,
 * loop-aware. Points are {x, z}; poses are {x, y: z, th}. */
export function routePoses(points, loop = false) {
  const n = points.length, poses = [];
  for (let i = 0; i < n; i++) {
    const p = points[i], q = points[(i + 1) % n], pv = points[(i - 1 + n) % n];
    let th;
    if (n < 2) th = 0;
    else if (i === 0 && !loop) th = Math.atan2(q.z - p.z, q.x - p.x);
    else if (i === n - 1 && !loop) th = Math.atan2(p.z - pv.z, p.x - pv.x);
    else th = Math.atan2(q.z - pv.z, q.x - pv.x);
    poses.push({x: p.x, y: p.z, th});
  }
  return poses;
}
/** Solve a whole route; returns {lengthM, samples} with samples as [x, z]. */
export function solveRoute(points, radiusM = 40, loop = false, ds = 5) {
  if (!Array.isArray(points) || points.length < 2) return {lengthM: 0, samples: []};
  const poses = routePoses(points, loop);
  const pairs = loop ? poses.length : poses.length - 1;
  let lengthM = 0;
  const samples = [];
  for (let si = 0; si < pairs; si++) {
    const A = poses[si], B = poses[(si + 1) % poses.length];
    const w = dubSolve(A, B, radiusM);
    if (!w) continue;
    lengthM += w.total;
    const seg = [[A.x, A.y]];
    dubSampleWord(w, A, radiusM, ds, seg);
    for (let k = si === 0 ? 0 : 1; k < seg.length; k++) samples.push(seg[k]);
  }
  return {lengthM, samples};
}
