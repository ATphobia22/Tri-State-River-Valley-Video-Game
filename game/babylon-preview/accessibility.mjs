/**
 * Accessibility basics: settings model + quest markers that never rely
 * on colour alone. Settings live in their own key (rv-family-settings-v1)
 * so a save reset never wipes them. Full WCAG 2.2 AA audit polish is
 * Phase 3; the settings, markers and cues land here.
 */
export const SETTINGS_KEY = 'rv-family-settings-v1';
export const DEFAULT_SETTINGS = Object.freeze({
  gameSpeed: 1,
  joystickSensitivity: 1,
  fontSize: 'medium',
  highContrast: false,
  haptics: true,
  keyRemap: Object.freeze({}),
  sound: 'on',
  graphics: 'auto',
});
const GAME_SPEEDS = [0.5, 1];
const FONT_SIZES = ['small', 'medium', 'large'];
export function cleanSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const remap = s.keyRemap && typeof s.keyRemap === 'object' ? s.keyRemap : {};
  return {
    gameSpeed: GAME_SPEEDS.includes(s.gameSpeed) ? s.gameSpeed : 1,
    joystickSensitivity: Number.isFinite(s.joystickSensitivity)
      ? Math.max(0.3, Math.min(2.2, s.joystickSensitivity)) : 1,
    fontSize: FONT_SIZES.includes(s.fontSize) ? s.fontSize : 'medium',
    highContrast: s.highContrast === true,
    haptics: s.haptics !== false,
    keyRemap: Object.fromEntries(Object.entries(remap).slice(0, 32)
      .filter(([k, v]) => typeof k === 'string' && typeof v === 'string')),
    sound: s.sound === 'off' ? 'off' : 'on',
    graphics: ['auto', 'low', 'standard', 'high'].includes(s.graphics) ? s.graphics : 'auto',
  };
}
/** Quest markers are shape + colour + label — never colour alone. */
export const MARKER_SHAPES = Object.freeze({
  active: {shape: 'diamond', colour: '#e8c766', label: 'Job here'},
  'return': {shape: 'star', colour: '#7fd08a', label: 'Return here'},
  done: {shape: 'check', colour: '#9eb9b1', label: 'Done'},
  daily: {shape: 'circle', colour: '#4d80bf', label: 'Today'},
  shop: {shape: 'square', colour: '#c9a227', label: 'Shop'},
});
export function markerFor(state) {
  return MARKER_SHAPES[state] || MARKER_SHAPES.active;
}
export function loadSettings(storage) {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    return cleanSettings(raw ? JSON.parse(raw) : null);
  } catch { return cleanSettings(null); }
}
export function saveSettings(storage, settings) {
  const clean = cleanSettings(settings);
  try { storage?.setItem(SETTINGS_KEY, JSON.stringify(clean)); return {ok: true, settings: clean}; }
  catch { return {ok: false, settings: clean}; }
}
