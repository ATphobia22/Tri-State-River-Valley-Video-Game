/**
 * Minigame handoff contract, shared by the repo hub minigames
 * (mg-fish, mg-cook, mg-scout). Out: {coins, questId, returnUrl};
 * back: {coinsEarned, questProgress, badge} with a daily cap.
 * The hub minigames live in the repo root; this module is the contract
 * both sides validate against. Hunting has NO hub minigame — it stays
 * in-world, so no hunt handoff is ever produced here.
 */
export const MINIGAME_IDS = Object.freeze(['mg-fish', 'mg-cook', 'mg-scout']);
export const DAILY_MINIGAME_CAP = 300;

export function createHandoff({coins = 0, questId = null, returnUrl, minigameId} = {}) {
  if (!MINIGAME_IDS.includes(minigameId)) return {result: 'invalid', reason: 'unknown-minigame'};
  if (typeof returnUrl !== 'string' || !returnUrl) return {result: 'invalid', reason: 'return-url-required'};
  return {
    result: 'ok',
    handoff: Object.freeze({
      minigameId, coins: Math.max(0, Math.floor(coins) || 0),
      questId: typeof questId === 'string' ? questId : null,
      returnUrl,
      issuedAt: Date.now(),
    }),
  };
}
export function validateReturn(raw, {earnedToday = 0, cap = DAILY_MINIGAME_CAP} = {}) {
  if (!raw || typeof raw !== 'object') return {result: 'invalid', reason: 'not-an-object'};
  if (!MINIGAME_IDS.includes(raw.minigameId)) return {result: 'invalid', reason: 'unknown-minigame'};
  const coinsEarned = Math.max(0, Math.floor(raw.coinsEarned) || 0);
  const allowed = Math.max(0, Math.min(coinsEarned, cap - Math.max(0, earnedToday)));
  return {
    result: 'ok',
    coinsEarned: allowed,
    capped: allowed < coinsEarned,
    questProgress: typeof raw.questProgress === 'string' ? raw.questProgress : null,
    badge: typeof raw.badge === 'string' ? raw.badge : null,
    minigameId: raw.minigameId,
  };
}
export function returnSummary(validated) {
  if (!validated || validated.result !== 'ok') return 'Minigame return was not accepted.';
  const parts = [];
  if (validated.coinsEarned > 0) parts.push('+' + validated.coinsEarned + ' coins');
  if (validated.capped) parts.push('(daily minigame cap reached)');
  if (validated.questProgress) parts.push('quest: ' + validated.questProgress);
  if (validated.badge) parts.push('badge: ' + validated.badge);
  return parts.length ? 'Minigame: ' + parts.join(' · ') : 'Minigame finished — no coins this time.';
}
