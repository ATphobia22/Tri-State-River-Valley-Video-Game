/**
 * Per-skill XP + coins + economy (v57 skillLevel/addSkill + shop data).
 * ONE currency (family coins). Price curve base x tier^1.5 — strictly
 * increasing in tier, so T1 < T2 < T3 for the same base. Capped sources:
 * quests / daily board / minigames per day / dog finds per day.
 * Cosmetic sink only after functional upgrades are exhausted.
 */
import {skillLevel} from './quests.mjs';
export {skillLevel};

export const SKILL_AWARDS = Object.freeze({
  quest: (xp) => xp, // quest complete awards its own xp
  huntHit: {skill: 'hunting', xp: 20},
  fishLanded: {skill: 'fishing', xp: 20},
  cook: {skill: 'cooking', xp: 15},
  track: {skill: 'training', xp: 15},
  fetch: {skill: 'training', xp: 12},
});

/** Price for a shop item at a given level (level 1 for equipment). */
export function priceFor(item, level = 1) {
  const base = Number(item?.base) || 0;
  const tier = Number(item?.tier) || 1;
  const lvl = Math.max(1, Math.floor(level));
  return Math.round(base * Math.pow(tier, 1.5) * (lvl > 1 ? 1 + 0.25 * (lvl - 1) : 1));
}
/** Next locked upgrade that is still affordable-progressing: the cheapest
 * unowned functional item, else the cheapest cosmetic. */
export function nextLockedUpgrade(items, ownedIds = []) {
  const owned = new Set(ownedIds);
  const remaining = (items || []).filter((i) => !owned.has(i.id));
  const functional = remaining.filter((i) => i.category !== 'cosmetic');
  const pool = functional.length ? functional : remaining;
  if (!pool.length) return null;
  return pool.slice().sort((a, b) => priceFor(a) - priceFor(b))[0] || null;
}
/** Daily earnings caps: returns {allowed, cappedAt} for a source. */
export function capEarnings(source, earnedToday, amount, caps) {
  const cap = caps?.[source];
  if (cap === undefined || cap === null) return {allowed: amount, cappedAt: null};
  const allowed = Math.max(0, Math.min(amount, cap - Math.max(0, earnedToday)));
  return {allowed, cappedAt: allowed < amount ? cap : null};
}
export function isCosmeticSinkAllowed(items, ownedIds = []) {
  const functional = (items || []).filter((i) => i.category !== 'cosmetic');
  return functional.every((i) => ownedIds.includes(i.id));
}
export const CORE_LOOP = 'Explore → earn family coins → buy an upgrade → explore further';
