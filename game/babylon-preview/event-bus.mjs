/**
 * Tiny event bus shared by the HUD and the gameplay systems (Row 8).
 *
 * Pure module: no Babylon, no DOM, no imports — importable from Node unit
 * tests as well as from the Vite runtime modules. All cross-system talk
 * (coins, quests, time, weather, quality, share) goes through the bus
 * instead of direct method calls, so systems stay decoupled and the HUD
 * never reads the 3D scene directly.
 *
 * Event names (stable contract, see docs/PERF.md + CHANGELOG 2.0.0):
 *   coins-changed   {coins, delta, reason}
 *   quest-updated   {id, state, title}
 *   time-changed    {hour, day, phase, weather}
 *   quality-changed {rung, preset, name}
 *   share-ready     {kind, label}
 *   save-written    {reason, ok}
 *   landmark-visited {id, name}
 */
export function createEventBus() {
  const listeners = new Map();
  function on(event, fn) {
    if (typeof event !== 'string' || !event || typeof fn !== 'function') {
      throw new TypeError('event name and listener function are required');
    }
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return () => off(event, fn);
  }
  function once(event, fn) {
    const offFn = on(event, (...args) => {
      offFn();
      fn(...args);
    });
    return offFn;
  }
  function off(event, fn) {
    const set = listeners.get(event);
    if (set) {
      set.delete(fn);
      if (!set.size) listeners.delete(event);
    }
    return undefined;
  }
  function emit(event, payload) {
    const set = listeners.get(event);
    if (!set || !set.size) return 0;
    let delivered = 0;
    for (const fn of [...set]) {
      try {
        fn(payload);
        delivered++;
      } catch (error) {
        // One bad listener must never break the bus or the game loop.
        globalThis.console?.error?.('event bus listener failed', event, error);
      }
    }
    return delivered;
  }
  function listenerCount(event) {
    return listeners.get(event)?.size ?? 0;
  }
  return Object.freeze({on, once, off, emit, listenerCount});
}

/** Shared singleton for the live game. Tests should create their own bus. */
export const gameBus = createEventBus();
