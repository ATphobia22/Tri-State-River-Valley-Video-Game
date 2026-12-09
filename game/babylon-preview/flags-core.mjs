/**
 * Feature-flag core (Row 22): pure, no JSON import, no DOM — importable
 * from Node unit tests. The bundled flags live in data/flags.json and
 * are loaded by flags.mjs (Vite side); this module holds the defaults
 * and the cleaning rules both sides share.
 */
export const DEFAULT_FLAGS = Object.freeze({
  harvestFair: true,
  dailyBoard: true,
  shareEnabled: true,
  familyGoals: true,
  offlineDownload: true,
  winterEvent: false,
  newQuestChain: false,
});

export function cleanFlags(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const [key, fallback] of Object.entries(DEFAULT_FLAGS)) {
    out[key] = typeof src[key] === 'boolean' ? src[key] : fallback;
  }
  return Object.freeze(out);
}

export function isEnabled(flags, name) {
  if (!flags || typeof flags !== 'object') return !!DEFAULT_FLAGS[name];
  if (typeof flags[name] === 'boolean') return flags[name];
  return !!DEFAULT_FLAGS[name];
}
