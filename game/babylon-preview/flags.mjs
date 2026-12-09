/**
 * Feature flags (Row 22): data/flags.json is the single source of truth
 * for content toggles. Vite side only (bare JSON import) — the pure
 * rules live in flags-core.mjs so Node tests can import them.
 */
import flagsJson from './data/flags.json';
import {cleanFlags, isEnabled, DEFAULT_FLAGS} from './flags-core.mjs';

/** Flags bundled with this build (Vite JSON import). */
export const FLAGS = cleanFlags(flagsJson);
export {cleanFlags, isEnabled, DEFAULT_FLAGS};
