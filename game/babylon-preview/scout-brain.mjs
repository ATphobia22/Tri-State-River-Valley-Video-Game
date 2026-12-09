/**
 * Scout companion brain (v57 rv-companion.js + payload scout rules).
 * FSM: Follow / Sit / Stay / Fetch / Track / Sniff / Idle / Alert.
 * stay sets scoutStay + sit; track overrides for 30 s toward the nearest
 * animal within 220 m; sniff wanders to a random point 8 m away for 12 s
 * with a 2.6 s pause; idle >20 s + 60 s cooldown auto-triggers sniff.
 * Scent trail: <=80 points every 2.5 m; recovery teleports back along the
 * trail if >110 m away; teleport if >30 m / stuck.
 * Pure logic — the Babylon figure is driven from the returned pose.
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const SCOUT_STATES = Object.freeze(['follow', 'sit', 'stay', 'fetch', 'track', 'sniff', 'idle', 'alert', 'return']);

export function createScoutBrain({tuning = {}, rng = Math.random, now = () => Date.now()} = {}) {
  const heel = tuning.heelDistanceM ?? 3.1;
  const walkSpeed = tuning.walkSpeed ?? 10.5;
  const runSpeed = tuning.runSpeed ?? 24;
  const fetchBase = tuning.fetchRangeBaseM ?? 18;
  const fetchPerLevel = tuning.fetchRangePerLevelM ?? 7;
  const fetchMax = tuning.fetchRangeMaxM ?? 42;
  const trackRadius = tuning.trackRadiusM ?? 220;
  const trackSeconds = tuning.trackOverrideSeconds ?? 30;
  const sniffRadius = tuning.sniffRadiusM ?? 8;
  const sniffSeconds = tuning.sniffSeconds ?? 12;
  const sniffPause = tuning.sniffPauseSeconds ?? 2.6;
  const trailMax = tuning.scentTrailMaxPoints ?? 80;
  const trailSpacing = tuning.scentTrailSpacingM ?? 2.5;
  const recoveryM = tuning.recoveryDistanceM ?? 110;
  const teleportM = tuning.teleportDistanceM ?? 30;
  const idleSniffAfter = tuning.idleSniffAfterSeconds ?? 20;
  const idleSniffCooldown = tuning.idleSniffCooldownSeconds ?? 60;
  const petCooldownMs = tuning.petCooldownMs ?? 20000;
  const petBond = tuning.petBond ?? 1;
  const fetchBond = tuning.fetchBond ?? 2;
  const fetchXp = tuning.fetchXp ?? 12;
  const trackXp = tuning.trackXp ?? 15;

  let x = null, z = null, y = 0, heading = 0, phase = 0;
  let state = 'follow';
  let fetchTarget = null, completedFetch = 0;
  let stay = false;
  let trackTarget = null, trackUntil = 0;
  let sniffTarget = null, sniffUntil = 0, sniffPauseUntil = 0;
  let lastSniffAt = 0, idleSince = null, lastPlayerPos = null;
  let trail = [];
  let lastPetAt = 0, lastTrackDay = null, lastFetchDay = null;
  let stuckSince = null, lastPos = null;
  const events = [];
  function emit(type, detail) { events.push({type, ...detail}); }

  function fetchRange(trainingLevel) {
    return Math.min(fetchMax, fetchBase + Math.max(0, trainingLevel - 1) * fetchPerLevel);
  }
  /** command() accepts only come/sit/fetch at the companion level;
   * stay/track/sniff are brain commands layered on top (v57 payload). */
  function command(kind, {player = {x: 0, z: 0}, heading: yaw = 0, trainingLevel = 1, animals = []} = {}) {
    if (kind === 'come') { state = 'follow'; stay = false; fetchTarget = null; trackTarget = null; return true; }
    if (kind === 'sit') { state = 'sit'; fetchTarget = null; return true; }
    if (kind === 'fetch') {
      const r = fetchRange(trainingLevel);
      fetchTarget = {x: player.x + Math.sin(yaw) * r, z: player.z + Math.cos(yaw) * r};
      state = 'fetch'; return true;
    }
    if (kind === 'stay') { stay = true; state = 'stay'; fetchTarget = null; return true; }
    if (kind === 'track') {
      let best = null, bd = Infinity;
      for (const a of animals) {
        const d = Math.hypot(a.x - player.x, a.z - player.z);
        if (d < trackRadius && d < bd) { bd = d; best = a; }
      }
      if (!best) return false;
      trackTarget = {x: best.x, z: best.z, kind: best.kind};
      trackUntil = now() + trackSeconds * 1000;
      state = 'track';
      return true;
    }
    if (kind === 'sniff') {
      const a = rng() * Math.PI * 2;
      sniffTarget = {x: player.x + Math.sin(a) * sniffRadius, z: player.z + Math.cos(a) * sniffRadius};
      sniffUntil = now() + sniffSeconds * 1000;
      sniffPauseUntil = 0;
      state = 'sniff';
      return true;
    }
    return false;
  }
  function pet(dayKey) {
    const t = now();
    if (t - lastPetAt < petCooldownMs) return {result: 'cooldown'};
    lastPetAt = t;
    emit('pet', {bond: petBond, dayKey});
    return {result: 'petted', bond: petBond};
  }
  function update({dt = 0.016, player = {x: 0, z: 0}, heading: yaw = 0, groundAt = null,
    activity = null, trainingLevel = 1, animals = [], dayKey = null, stamp = 0} = {}) {
    const px = player.x, pz = player.z;
    const delta = clamp(dt, 0, 0.08);
    if (x === null || z === null) {
      x = px + Math.cos(yaw) * heel; z = pz - Math.sin(yaw) * heel; heading = yaw;
    }
    // Scent trail: a point every 2.5 m, capped at 80.
    const lastTrail = trail[trail.length - 1];
    if (!lastTrail || Math.hypot(px - lastTrail.x, pz - lastTrail.z) >= trailSpacing) {
      trail.push({x: px, z: pz});
      if (trail.length > trailMax) trail.shift();
    }
    // Recovery: >110 m away — teleport back along the trail.
    const away = Math.hypot(px - x, pz - z);
    if (away > recoveryM) {
      const back = trail[Math.max(0, trail.length - 2)] || {x: px, z: pz};
      x = back.x; z = back.z;
      state = 'follow'; fetchTarget = null; trackTarget = null;
      emit('recovered', {distanceM: Math.round(away)});
    } else if (away > teleportM) {
      x = px + Math.cos(yaw) * heel; z = pz - Math.sin(yaw) * heel;
      emit('teleported', {distanceM: Math.round(away)});
    }
    // Auto-sit at the fish site.
    if (activity === 'fish' && state === 'follow') state = 'sit';
    // Idle >20 s + 60 s cooldown auto-triggers sniff.
    const playerMoved = !lastPlayerPos || Math.hypot(px - lastPlayerPos.x, pz - lastPlayerPos.z) > 0.5;
    if (playerMoved) { idleSince = null; lastPlayerPos = {x: px, z: pz}; }
    else if (idleSince === null) idleSince = now();
    if (state === 'follow' && idleSince !== null && now() - idleSince > idleSniffAfter * 1000 &&
        now() - lastSniffAt > idleSniffCooldown * 1000) {
      lastSniffAt = now();
      command('sniff', {player});
    }
    // Track override expiry / arrival.
    if (state === 'track') {
      if (now() > trackUntil) { state = 'follow'; trackTarget = null; }
      else if (trackTarget && Math.hypot(trackTarget.x - x, trackTarget.z - z) < 3) {
        emit('track-arrived', {kind: trackTarget.kind, xp: trackXp, dayKey});
        state = 'follow'; trackTarget = null;
      }
    }
    // Sniff expiry / pause.
    if (state === 'sniff') {
      if (now() > sniffUntil) { state = 'follow'; sniffTarget = null; }
      else if (sniffTarget && Math.hypot(sniffTarget.x - x, sniffTarget.z - z) < 1.5 && !sniffPauseUntil) {
        sniffPauseUntil = now() + sniffPause * 1000;
      }
    }
    let goal;
    if (state === 'fetch' && fetchTarget) goal = fetchTarget;
    else if (state === 'track' && trackTarget) goal = trackTarget;
    else if (state === 'sniff' && sniffTarget) goal = sniffTarget;
    else if (state === 'return') goal = {x: px, z: pz};
    else if (state === 'sit' || state === 'stay') goal = {x, z};
    else goal = {x: px + Math.cos(yaw) * heel, z: pz - Math.sin(yaw) * heel};
    const vx = goal.x - x, vz = goal.z - z, d = Math.hypot(vx, vz);
    const paused = state === 'sniff' && sniffPauseUntil && now() < sniffPauseUntil;
    const speed = state === 'fetch' || state === 'return' || state === 'track' || d > 24 ? runSpeed : walkSpeed;
    const moved = !paused && state !== 'sit' && state !== 'stay' && d > 0.35 ? Math.min(d, speed * delta) : 0;
    if (moved) {
      x += vx / d * moved; z += vz / d * moved;
      const desired = Math.atan2(-vx, -vz);
      const turn = Math.atan2(Math.sin(desired - heading), Math.cos(desired - heading));
      heading += clamp(turn, -delta * 6, delta * 6);
      phase += moved * 0.32;
    }
    if (state === 'fetch' && d < 2) state = 'return';
    let didFinish = false;
    if (state === 'return' && Math.hypot(px - x, pz - z) < 3.2) {
      state = 'follow'; fetchTarget = null; completedFetch++; didFinish = true;
      emit('fetch-complete', {bond: fetchBond, xp: fetchXp, dayKey});
    }
    // Stuck detection: no movement while a goal is far away.
    if (d > 5 && moved < 0.01) {
      if (stuckSince === null) stuckSince = now();
      else if (now() - stuckSince > 4000) {
        x = px + Math.cos(yaw) * heel; z = pz - Math.sin(yaw) * heel; stuckSince = null;
        emit('teleported', {distanceM: Math.round(d), reason: 'stuck'});
      }
    } else stuckSince = null;
    lastPos = {x, z};
    y = typeof groundAt === 'function' ? groundAt(x, z) : 0;
    const pace = moved / Math.max(0.0001, delta);
    return {
      x, z, y, heading, action: state, phase,
      tailWag: Math.sin(stamp * 0.01 + phase) * 0.66,
      completedFetch: didFinish, pace,
      animation: state === 'sit' || state === 'stay' ? 'sit' : pace > 8 ? 'run' : pace > 0.5 ? 'walk' : 'idle',
    };
  }
  function drainEvents() { return events.splice(0, events.length); }
  function snapshot() {
    return {x, z, heading, action: state, stay, completedFetch,
      fetchTarget: fetchTarget ? {...fetchTarget} : null,
      trail: trail.map((p) => ({...p}))};
  }
  function reset() {
    x = null; z = null; y = 0; heading = 0; phase = 0; state = 'follow';
    fetchTarget = null; completedFetch = 0; stay = false;
    trackTarget = null; sniffTarget = null; trail = [];
  }
  return Object.freeze({
    command, pet, update, drainEvents, snapshot, reset, fetchRange,
    get state() { return state; },
    get stay() { return stay; },
    get trailLength() { return trail.length; },
    get completedFetch() { return completedFetch; },
  });
}
