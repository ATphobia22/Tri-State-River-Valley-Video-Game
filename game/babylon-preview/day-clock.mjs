/**
 * 16-minute game-day clock + weather FSM (v57 applyRealTime, ported).
 * One clock t in 0-1 drives sun/sky/lights/NPC schedules/shop hours/
 * wildlife/fishing. Injectable clock + RNG so a 16-min day fast-forwards
 * in tests. Default time:'live' = real local clock; time:'game' = full
 * day in 16 real minutes; presets hold the sun (morning/noon/golden/night).
 */
export const GAME_DAY_MINUTES = 16;
export const WEATHER_KINDS = Object.freeze(['clear', 'cloudy', 'rain', 'mist', 'storm']);
export const WEATHER_DIM = Object.freeze({clear: 1, cloudy: 0.86, rain: 0.72, mist: 0.9, storm: 0.6});
/** v57 FSM: clear -> cloudy -> rain/mist (60/40) -> clear; spells 5-10 min. */
export function nextWeather(kind, rng = Math.random) {
  switch (kind) {
    case 'clear': return 'cloudy';
    case 'cloudy': return rng() < 0.6 ? 'rain' : 'mist';
    case 'rain': case 'mist': case 'storm': return 'clear';
    default: return 'clear';
  }
}
export function spellMs(rng = Math.random) { return (5 + rng() * 5) * 60000; }
export function phaseForHour(t) {
  if (t < 5) return 'Night';
  if (t < 7) return 'Sunrise over Kentucky';
  if (t < 11) return 'Morning';
  if (t < 15) return 'Afternoon';
  if (t < 17.5) return 'Late afternoon';
  if (t < 19.5) return 'Golden hour';
  if (t < 21) return 'Dusk — windows lit';
  return 'Night';
}
export function formatClock(hour, day = null) {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  const p2 = (n) => (n < 10 ? '0' : '') + n;
  return (day !== null ? 'Day ' + day + ' · ' : '') + p2(h) + ':' + p2(m);
}
/** Sun/sky factors for hour t and weather kind (v57 applyRealTime). */
export function sunFactors(hour, weatherKind = 'clear') {
  const wxDim = WEATHER_DIM[weatherKind] ?? 1;
  const ang = ((hour - 6.5) / 12.4) * Math.PI;
  const elev = Math.sin(ang), az = Math.cos(ang);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const dayF = clamp(elev * 2.1 + 0.38, 0, 1) * wxDim;
  const duskF = clamp(1 - Math.abs(elev) * 2.6, 0, 1) * (hour > 4 && hour < 20 ? 1 : 0);
  const nightF = clamp(1 - dayF * 1.35, 0, 1);
  return {elev, az, dayF, duskF, nightF, wxDim};
}

export function createDayClock({
  mode = 'live',
  hour = 8.2,
  day = 1,
  weather = 'clear',
  now = () => Date.now(),
  rng = Math.random,
  onPhaseChange = null,
  onDayRollover = null,
  onWeatherChange = null,
} = {}) {
  let timeMode = mode;
  let currentHour = hour;
  let currentDay = day;
  let wx = {kind: weather, until: now() + spellMs(rng)};
  let lastNow = now();
  let lastPhase = phaseForHour(currentHour);
  let paused = false;
  let listeners = [];
  function emitPhase(phase) {
    for (const fn of listeners) { try { fn(phase, snapshot()); } catch {} }
    if (typeof onPhaseChange === 'function') { try { onPhaseChange(phase, snapshot()); } catch {} }
  }
  function tick() {
    const nowMs = now();
    const dtMs = Math.max(0, nowMs - lastNow);
    lastNow = nowMs;
    if (timeMode === 'game' && !paused && dtMs > 0) {
      currentHour += (dtMs / 1000) * (24 / (GAME_DAY_MINUTES * 60));
      if (currentHour >= 24) {
        currentHour -= 24;
        currentDay++;
        if (typeof onDayRollover === 'function') { try { onDayRollover(currentDay, snapshot()); } catch {} }
      }
    }
    if (nowMs > wx.until) {
      const prev = wx.kind;
      wx = {kind: nextWeather(prev, rng), until: nowMs + spellMs(rng)};
      if (typeof onWeatherChange === 'function') { try { onWeatherChange(wx.kind, prev, snapshot()); } catch {} }
    }
    const phase = phaseForHour(currentHour);
    if (phase !== lastPhase) { lastPhase = phase; emitPhase(phase); }
    return snapshot();
  }
  function liveHour() {
    const d = new Date(now());
    return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  }
  function snapshot() {
    let t = currentHour;
    if (timeMode === 'live') t = liveHour();
    else if (timeMode === 'morning') t = 8.2;
    else if (timeMode === 'noon') t = 12.4;
    else if (timeMode === 'golden') t = 18.1;
    else if (timeMode === 'night') t = 22.3;
    const factors = sunFactors(t, wx.kind);
    return {
      mode: timeMode, hour: t, day: currentDay, t: t / 24,
      phase: phaseForHour(t), weather: wx.kind, weatherUntilMs: wx.until,
      ...factors,
      paused,
    };
  }
  return Object.freeze({
    tick, snapshot,
    setMode(m) { timeMode = m; lastNow = now(); },
    setHour(h) { currentHour = ((h % 24) + 24) % 24; lastNow = now(); },
    setPaused(p) { paused = !!p; lastNow = now(); },
    setWeather(kind, durationMs = null) {
      if (!WEATHER_KINDS.includes(kind)) return false;
      wx = {kind, until: now() + (durationMs ?? spellMs(rng))};
      return true;
    },
    get paused() { return paused; },
    get day() { return currentDay; },
    get hour() { return currentHour; },
    onPhaseChange(fn) { if (typeof fn === 'function') listeners.push(fn); },
  });
}
