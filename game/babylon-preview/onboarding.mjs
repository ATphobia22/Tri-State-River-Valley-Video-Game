/**
 * Onboarding — Quest 1 as the tutorial. Cold open, first input <5 s,
 * first talk <30 s, first coins <60 s; spawn at morning with an NPC and
 * a "!" metres away; the title is a pause overlay, not a gate; "?" re-shows
 * the objective; tutorial state persists in the save; skippable.
 * Pure state machine — the DOM overlay is driven by gameplay-systems.
 */
export const ONBOARDING_STEPS = Object.freeze([
  {id: 'move', label: 'Move with WASD, arrows, the stick, or a gamepad', deadlineSeconds: 5},
  {id: 'talk', label: 'Say hello to the person with the ! over their head', deadlineSeconds: 30},
  {id: 'coins', label: 'Earn your first family coins', deadlineSeconds: 60},
]);
export function createOnboarding({now = () => Date.now()} = {}) {
  let state = {seen: false, step: 0, skipped: false, startedAt: null, doneAt: null};
  let firstInputAt = null, firstTalkAt = null, firstCoinsAt = null;
  function start() {
    if (state.startedAt !== null) return state;
    state = {...state, startedAt: now(), step: 0};
    return state;
  }
  function markInput() {
    if (firstInputAt === null) firstInputAt = now();
    if (state.step === 0) state = {...state, step: 1};
    return state;
  }
  function markTalk() {
    if (firstTalkAt === null) firstTalkAt = now();
    if (state.step <= 1) state = {...state, step: 2};
    return state;
  }
  function markCoins() {
    if (firstCoinsAt === null) firstCoinsAt = now();
    if (state.step <= 2) state = {...state, step: 3, seen: true, doneAt: now()};
    return state;
  }
  function skip() { state = {...state, skipped: true, seen: true, doneAt: now()}; return state; }
  function currentStep() {
    if (state.skipped || state.step >= ONBOARDING_STEPS.length) return null;
    return ONBOARDING_STEPS[state.step];
  }
  function timings() {
    if (state.startedAt === null) return null;
    const s = (t) => (t === null ? null : Math.round((t - state.startedAt) / 100) / 10);
    return {
      firstInputSeconds: s(firstInputAt),
      firstTalkSeconds: s(firstTalkAt),
      firstCoinsSeconds: s(firstCoinsAt),
      withinTargets: {
        input: firstInputAt !== null && (firstInputAt - state.startedAt) <= 5000,
        talk: firstTalkAt !== null && (firstTalkAt - state.startedAt) <= 30000,
        coins: firstCoinsAt !== null && (firstCoinsAt - state.startedAt) <= 60000,
      },
    };
  }
  function restore(saved) {
    if (saved && typeof saved === 'object') {
      state = {
        seen: saved.seen === true, step: Number.isInteger(saved.step) ? saved.step : 0,
        skipped: saved.skipped === true, startedAt: null, doneAt: null,
      };
    }
    return state;
  }
  function snapshot() { return {...state}; }
  return Object.freeze({start, markInput, markTalk, markCoins, skip, currentStep, timings, restore, snapshot});
}
