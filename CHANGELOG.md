# Changelog — Tri-State River Valley Video Game

All notable changes to the Vite Babylon full game. Versions follow
[Semantic Versioning](https://semver.org/) and this file follows
[Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Fixed

- GitHub Pages deploy was blocked before the production build: the physics
  QA save seed must stay a single expression the parity test can see;
  PMTiles range reads and H3 cells are exported under the names the
  geostream contract calls; an explicit `null` mesh LOD is registered
  instead of being dropped; an unknown graphics preset follows the
  production high target; unapproved 3D Tiles stay unmounted (the town
  still plays) instead of throwing.

### Changed

- Production HTML no longer modulepreloads the entire Babylon chunk
  graph. GitHub Pages cannot set long-lived cache headers (about 600
  seconds) and a project site lives under
  `/Tri-State-River-Valley-Video-Game/`, so the shell keeps relative
  `./` URLs, a canonical link, and VideoGame structured data. The game
  still boots from one deferred module. Threaded `SharedArrayBuffer`
  builds stay off — Pages cannot send COOP/COEP.

## [2.0.0] — 2026-12-09

The full game. Research application end to end (52-row checklist),
performance, robustness, polish and final verification.

### Save safety

- **v1 saves migrate automatically.** The save format is versioned
  (`SAVE_VERSION 3`); a v1 save is migrated v1 → v2 → v3 on load by
  `game/babylon-preview/save-migrations.mjs`, with a backup slot and a
  read-back verify after every write. No save is ever overwritten in
  place without a backup. Settings live under a separate key and are
  never wiped by a save reset.

### Added

- 11-rung quality ladder (`quality.mjs`) with a frame governor
  (down after ~2 s below 28 fps, up after ~5 s above 55 fps, one rung
  per change) and GPU-string initial tiering (weak GPUs start cheap).
- Per-tile building LOD shells built in a Web Worker
  (`tile-buffers.mjs`, `tile-builder.worker.mjs`, `tile-streamer.mjs`);
  Orbit mode forces every tile to shell.
- Merged roof skins (one PBR material + per-instance colour) and
  merged dressing (one mesh per tile); baked AO gradient on wall bases.
- Tamed CSM shadows (2 cascades low / 3 high, `autoCalcDepthBounds`
  off, tight `shadowMaxZ`, rung-driven refresh), blob shadows for the
  hero and Scout at night or on shadowless rungs.
- Water tiers: low = PBR + scrolling bump (no reflection pass);
  high = WaterMaterial with a terrain-only render list, loaded on
  demand from `@babylonjs/materials`.
- WebGL2-primary engine (probe before creation), WebGPU opt-in via
  `?renderer=webgpu`, WebGL1 low tier with a warning, playable 2D map
  fallback inside the same page when no WebGL exists.
- Self-hosted Draco / meshopt / KTX2 decoders (no CDN anywhere);
  `npm run assets` (gltf-transform optimize + Draco/meshopt + KTX2)
  writes optimized copies to `assets/models-optimized/`, never
  overwriting the verified originals.
- Determinate loading screen (terrain → buildings → hero → ready)
  with a "Play with low detail" button; per-asset failure isolation
  (timeout + 1 retry, per-asset status map) for the world pack and
  the external-town GLBs (AssetContainer background load,
  `addAllToScene` on entry, dispose on exit).
- Web Share API moments (festival / minigame result / Orbit photo
  with the HUD hidden, canvas captured immediately after a render);
  fallback download / clipboard; Family screen goals (visit all 8
  landmarks); OG tags (1200×630) and theme colour.
- `public/version.json` emitted at build; version shown in Settings;
  `data/flags.json` feature flags (harvestFair, dailyBoard,
  shareEnabled, familyGoals, offlineDownload, winterEvent,
  newQuestChain).
- Landmark navigation verified end to end (8 real OSM landmarks,
  Action+Direction+Landmark quest directions); honest About note
  about compressed distances; OSM attribution visible in-game.
- Accessibility Basic tier finished: WCAG 2.2 AA contrast ≥ 4.5:1 on
  all HTML UI (tested), remappable controls verified, game speed
  0.5×/1× verified, own-pace dialogue, no-fail activities.
- Context-loss recovery (overlay, procedural-texture rebuild,
  rung + tile state re-applied; never `doNotHandleContextLost`);
  low-memory handling (webglcontextlost → lowest rung + shell all
  tiles + toast); texture residency budget (w×h×4×1.33 mips);
  visibilitychange pause of render loop + day clock.
- Fixed 30 Hz stepper for wildlife AI; day clock already reads wall
  time (render-rate independent by construction).
- Screenshot regression (`game/tests/screenshot_regression.py`,
  clock/coins masked) and a 5-person think-aloud playtest script
  (`game/docs/PLAYTEST_SCRIPT.md`).

### Fixed

- **Quest targets were ~500 m off in z.** `quests.json` stores
  targets in the v57 frame; `gameplay-systems.mjs` now converts
  them to the repo frame at load (`mvToRepo`). The courthouse job
  now completes on the courthouse square, the camp-kitchen job at
  the Oak Grove camp kitchen, the farm job at the Valley Family Farm.
- `persist()` in `gameplay-systems.mjs` referenced `clock` before
  its declaration; the clock and environment coordinator are now
  created before `persist`.
- Browser acceptance suite `#quality` select race: the settings
  dialog now pauses the render loop while open, so the select no
  longer fights a shader-compiling loop for the main thread.

### Changed

- Version 1.17.0 → **2.0.0** (SemVer major: this is the full game).
- Menu footer: `WEBGL2 · WEBGPU`, `VERSION 2.0.0`.
- Quality presets keep their exact values (low 65 / high 193 /
  cinematic 257 terrainResolution — browser-suite contract).
- Offline story is the offline ZIP (PWA blocked: vite-plugin-pwa
  cannot coexist with the inert `game-sw.js` retirement script and
  the build assertion that only that script may ship).

### Performance (measured, headless Chromium / SwiftShader, method in `game/docs/PERF.md`)

- Buildings: static detail draw calls 177 → 123 (roof skins merged,
  dressing merged per tile); at spawn ~54 building draws active
  (detail core tile + 14 shell meshes for the 7 far tiles); orbit: 16.
- Scene draw calls p50 **414** (mean 415, max 422; second run 429) —
  the ≤ 150 hard budget is NOT met: the remaining ~360 draws are
  non-building content (regional world, vegetation, street furniture /
  signs / signals, GLB town assets, hero, Scout, wildlife), not yet
  merged. Recorded honestly in PERF.md.
- Triangles per frame p50 **497,916** — the ≤ 200k budget is NOT met
  (MV buildings ~267k + MV terrain 80k + regional + GLBs + hero /
  wildlife). Shells cut far-tile buildings from ~42 to ~14 tris each,
  but the detail core tile and the rest of the scene keep the total
  above budget.
- Entry chunk is now 334 kB / **90 kB gzip** (dynamic imports split the
  old 5,430 kB / 1,273 kB gzip entry chunk) — the ≤ 350 KB budget is
  met for the FIRST chunk. Total JS loaded is still above it (Babylon
  core chunk 4,053 kB / 885 kB gzip + geo-stage 352 kB / 124 kB gzip);
  the total-budget miss is recorded honestly in PERF.md.
- SwiftShader frame time p50 111.3 ms (instrumentation); governor EMA
  380.6 ms / 2.6 fps under SwiftShader — not a phone GPU measurement.
  The governor correctly drops to the cheapest rung (10).
- **Correction:** the Phase 1 baseline (397 draw calls) was measured
  while the real MV world silently failed to load (a `tilesData`
  naming bug, fixed this phase); Phase 3 numbers are the first true
  measurements of the full town. See PERF.md.

## [1.17.0] — 2026-12-08

- Rename Camp Cooking to The Gathering; walk-up Tuckers Sporting
  Goods storefront and UI shop; shared family wallet, persistent
  equipment, skills and pantry items with real minigame effects.
  See `game/docs/PRODUCTION_RELEASE_1.17.0.md`.
