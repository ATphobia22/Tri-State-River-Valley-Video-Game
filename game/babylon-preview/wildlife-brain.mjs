/**
 * Wildlife brain (v57 wildlifeTick awareness/flee, ported as pure logic).
 * Per animal: awareness builds with proximity x noise (still < walk < run
 * < truck; sense radius = sight*(0.5+0.5*noise)), fades when you back off;
 * flee when awareness>=1 or inside flight radius; rabbits freeze first;
 * deer freeze head-up <30 m, bound off <17 m; fear decays, flee offset
 * decays so they drift home; herd alarm: on first flee, same-kind animals
 * within 65 m get awareness=1; rabbit zigzag flee.
 * AI tick 5-10 Hz; animation throttled beyond ~30 m (10 Hz far, 30 Hz near).
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createAnimal({id, kind, home, range = 10, heading = 0, phase = 0, species}) {
  return {
    id, kind, home: [...home], range, heading, phase,
    x: home[0], z: home[1], fleeX: 0, fleeZ: 0, fleeVx: 0, fleeVz: 0,
    awareness: 0, alert: 0, fear: 0, alarmAt: 0, spooked: false,
    walkPhase: 0, frozen: false, behavior: 'wander',
    species: species || null,
  };
}
export function noiseFor({mode = 'walk', speedMs = 0} = {}) {
  if (mode === 'drive') return clamp(Math.abs(speedMs) / 16, 0.5, 2.4);
  if (mode === 'walk') return clamp(Math.abs(speedMs) / 6, 0.22, 1.7);
  return 0.3;
}
/** One AI tick for one animal. Returns events (e.g. {type:'spooked'}). */
export function wildlifeTick(animal, {dt, t, actor, mode = 'walk', speedMs = 0, herd = []} = {}) {
  const events = [];
  const prof = animal.species;
  if (!prof) return {events, animal};
  const adx = animal.x + animal.fleeX - actor.x, adz = animal.z + animal.fleeZ - actor.z;
  const adist = Math.hypot(adx, adz);
  const noise = noiseFor({mode, speedMs});
  const senseR = prof.sight * (0.5 + 0.5 * noise);
  if (animal.alarmAt && t > animal.alarmAt) { animal.alarmAt = 0; animal.awareness = 1; }
  if ((mode === 'walk' || mode === 'drive') && adist < senseR) {
    animal.awareness = Math.min(1, animal.awareness + dt * (0.35 + 1.5 * (1 - adist / senseR)) * noise);
  } else {
    animal.awareness = Math.max(0, animal.awareness - dt * 0.22);
  }
  animal.alert = animal.awareness;
  animal.fear = Math.max(0, animal.fear - dt);
  let fleeNow = (animal.awareness >= 1 || adist < prof.flight) && (mode === 'walk' || mode === 'drive');
  if (prof.freeze && animal.awareness < 1 && adist >= prof.flight) fleeNow = false;
  animal.frozen = prof.freeze && animal.awareness > 0.05 && animal.fear <= 0 && !fleeNow;
  if (animal.kind === 'deer') {
    animal.frozen = animal.alert > 0.05 && adist < 30 && animal.fear <= 0;
  }
  if (fleeNow && adist > 0.01) {
    if (animal.fear <= 0) {
      animal.fear = 3.5;
      for (const other of herd) {
        if (other !== animal && other.kind === animal.kind &&
            Math.hypot(other.x - animal.x, other.z - animal.z) < 65) {
          other.alarmAt = t + 0.3 + 0.5; // deterministic midpoint; live run adds jitter in the caller
        }
      }
      if (!animal.spooked) {
        animal.spooked = true;
        events.push({type: 'spooked', kind: animal.kind, id: animal.id});
      }
    } else {
      animal.fear = Math.max(animal.fear, 1.2);
    }
  }
  if (animal.fear > 0 && adist > 0.01) {
    const zig = animal.kind === 'rabbit' ? Math.sin(t * 7 + animal.phase * 9) * 0.55 : 0;
    const fux = adx / adist, fuz = adz / adist;
    animal.fleeVx = fux * prof.fleeSpeed - fuz * zig * prof.fleeSpeed * 0.6;
    animal.fleeVz = fuz * prof.fleeSpeed + fux * zig * prof.fleeSpeed * 0.6;
  }
  if (adist > senseR * 1.9 && animal.fear <= 0) animal.spooked = false;
  animal.fleeX += animal.fleeVx * dt;
  animal.fleeZ += animal.fleeVz * dt;
  const fleeDecay = Math.exp(-dt * 0.55);
  animal.fleeVx *= fleeDecay; animal.fleeVz *= fleeDecay;
  if (Math.abs(animal.fleeVx) < 0.25 && Math.abs(animal.fleeVz) < 0.25) {
    animal.fleeX *= Math.exp(-dt * 0.10);
    animal.fleeZ *= Math.exp(-dt * 0.10);
  }
  animal.behavior = animal.fear > 0 ? 'flee' : animal.frozen ? 'freeze' : animal.awareness > 0.05 ? 'alert' : 'wander';
  return {events, animal, senseR, distanceM: adist, noise};
}
/** Animation throttle: 30 Hz near, 10 Hz beyond 30 m. Returns true when
 * this frame should animate the animal. */
export function shouldAnimate(distanceM, nowMs, lastAnimatedMs) {
  const interval = distanceM > 30 ? 100 : 33;
  return nowMs - lastAnimatedMs >= interval;
}
/** Spawn selection: keep ~10-15 animals near the hero; animals farther
 * than cullDistanceM are parked (not simulated). */
export function selectNearbyAnimals(animals, actor, {min = 10, max = 15, cullDistanceM = 400} = {}) {
  const sorted = animals
    .map((a) => ({a, d: Math.hypot(a.x - actor.x, a.z - actor.z)}))
    .sort((p, q) => p.d - q.d);
  const near = sorted.filter((p) => p.d <= cullDistanceM).slice(0, max).map((p) => p.a);
  return near.length < min ? sorted.slice(0, Math.min(min, sorted.length)).map((p) => p.a) : near;
}
