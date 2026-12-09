/**
 * Save versioning for the shared family save (rv-family-progress-v1).
 * KEEPS the key (never renamed) and localStorage while the save stays
 * under ~500 KB; IndexedDB only if it grows beyond that. Decision:
 * localStorage stays — a family save is a few KB of JSON; the existing
 * save-storage.mjs already mirrors slots to IndexedDB for durability.
 *
 * Versions: v1 = rv-progress.js DEFAULT shape (inventory/scout/stats/
 * party/outfit, hank-bramble party ids). v2 = + quests/npcBond/skills/
 * daily/clock/metCast (Phase 2 quest state). v3 = + settings key split,
 * tutorial state, minigame daily earnings, saveVersion stamp.
 */
export const SAVE_KEY = 'rv-family-progress-v1';
export const SETTINGS_KEY = 'rv-family-settings-v1';
export const SAVE_VERSION = 3;
export const LOCAL_STORAGE_LIMIT_BYTES = 500 * 1024;

export const DEFAULT_V3 = Object.freeze({
  version: 3,
  inventory: Object.freeze({venison: 0, hides: 0, fish: 0, fishFillet: 0, crops: 0, corn: 0, soy: 0, pumpkin: 0, tomato: 0, meals: 0, coins: 0}),
  artifacts: [], lore: [],
  scout: Object.freeze({bond: 0, trackingLevel: 1, relicSense: 1, commands: Object.freeze({sit: 0, stay: 0, fetch: 0, track: 0})}),
  stats: Object.freeze({deerTagged: 0, fishCaught: 0, dishesCooked: 0, harvests: 0, artifactsFound: 0, scoutSessions: 0, photos: 0}),
  party: Object.freeze({activeHero: 'river-explorer', unlocked: ['river-explorer', 'bill-tucker', 'scout']}),
  outfit: null,
  lastMiniGame: null,
  lastUpdated: null,
  quests: {},
  npcBond: {},
  skills: {fishing: 0, hunting: 0, cooking: 0, training: 0},
  daily: null,
  clock: {hour: 8.2, day: 1},
  metCast: {},
  tutorial: {seen: false, step: 0, skipped: false},
  minigameEarnings: {},
  coreV3: null,
});

function deepMerge(base, patch) {
  const out = Array.isArray(base) ? base.slice() : {...base};
  if (!patch || typeof patch !== 'object') return out;
  for (const k of Object.keys(patch)) {
    if (patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k])) {
      out[k] = deepMerge(base[k] || {}, patch[k]);
    } else out[k] = patch[k];
  }
  return out;
}
function migrateParty(unlocked) {
  if (!Array.isArray(unlocked)) return ['river-explorer', 'bill-tucker', 'scout'];
  return unlocked.map((u) => (u === 'hank-bramble' ? 'bill-tucker' : u));
}
export const MIGRATIONS = Object.freeze({
  1: (save) => {
    // v1 -> v2: add Phase 2 quest state; migrate hank-bramble party id.
    const next = {...save, version: 2};
    next.quests = save.quests && typeof save.quests === 'object' ? save.quests : {};
    next.npcBond = save.npcBond && typeof save.npcBond === 'object' ? save.npcBond : {};
    next.skills = save.skills && typeof save.skills === 'object'
      ? {fishing: 0, hunting: 0, cooking: 0, training: 0, ...save.skills} : {fishing: 0, hunting: 0, cooking: 0, training: 0};
    next.daily = save.daily ?? null;
    next.clock = save.clock && typeof save.clock === 'object' ? save.clock : {hour: 8.2, day: 1};
    next.metCast = save.metCast && typeof save.metCast === 'object' ? save.metCast : {};
    if (next.party) next.party = {...next.party, unlocked: migrateParty(next.party.unlocked)};
    return next;
  },
  2: (save) => {
    // v2 -> v3: tutorial state, minigame daily earnings, version stamp.
    return {
      ...save, version: 3,
      tutorial: save.tutorial && typeof save.tutorial === 'object'
        ? {seen: false, step: 0, skipped: false, ...save.tutorial} : {seen: false, step: 0, skipped: false},
      minigameEarnings: save.minigameEarnings && typeof save.minigameEarnings === 'object' ? save.minigameEarnings : {},
    };
  },
});
/** Migrate any parsed save (or null) to the current version over defaults. */
export function migrateSave(raw) {
  let save = deepMerge(DEFAULT_V3, raw && typeof raw === 'object' ? raw : {});
  const from = Number.isInteger(raw?.version) && raw.version >= 1 && raw.version < SAVE_VERSION ? raw.version : 1;
  if (!raw || typeof raw !== 'object') return {...deepMerge(DEFAULT_V3, {}), version: SAVE_VERSION};
  save = {...save, version: from};
  if (save.party) save.party = {...save.party, unlocked: migrateParty(save.party.unlocked)};
  for (let v = from; v < SAVE_VERSION; v++) {
    save = MIGRATIONS[v](save);
  }
  save.version = SAVE_VERSION;
  return save;
}
export function serializeSave(save) { return JSON.stringify(migrateSave(save)); }
export function parseSave(text) {
  try { return migrateSave(JSON.parse(text)); }
  catch { return migrateSave(null); }
}
/** Backup slot + read-back verify. storage is a Storage-like {getItem,setItem}. */
export function backupKey() { return SAVE_KEY + '-backup'; }
export function writeSave(storage, save) {
  const text = serializeSave(save);
  const prev = (() => { try { return storage?.getItem(SAVE_KEY); } catch { return null; } })();
  if (prev !== null) { try { storage?.setItem(backupKey(), prev); } catch {} }
  try { storage?.setItem(SAVE_KEY, text); } catch { return {ok: false, reason: 'write-failed'}; }
  let readBack = null;
  try { readBack = storage?.getItem(SAVE_KEY); } catch {}
  if (readBack !== text) return {ok: false, reason: 'read-back-mismatch'};
  return {ok: true, bytes: text.length, needsIndexedDb: text.length > LOCAL_STORAGE_LIMIT_BYTES};
}
export function readSave(storage) {
  let text = null;
  try { text = storage?.getItem(SAVE_KEY); } catch {}
  if (text === null) {
    try { text = storage?.getItem(backupKey()); } catch {}
  }
  return parseSave(text);
}
/** Autosave triggers (Phase 2): quest, coins>=10, upgrade, minigame
 * return, 60 s interval, visibilitychange, pagehide. Returns true when
 * the event should trigger a save. */
export function shouldAutosave(event, {coinsDelta = 0, lastSaveAt = 0, now = Date.now()} = {}) {
  switch (event) {
    case 'quest': case 'upgrade': case 'minigame-return': return true;
    case 'coins': return coinsDelta >= 10;
    case 'interval': return now - lastSaveAt >= 60000;
    case 'visibilitychange': case 'pagehide': return true;
    default: return false;
  }
}
