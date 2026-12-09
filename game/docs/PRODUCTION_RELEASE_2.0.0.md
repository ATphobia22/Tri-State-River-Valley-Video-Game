# Production release 2.0.0 — 2026-12-09

The full game. Phase 3 of 3: research application, performance,
robustness, polish and final verification for the Vite Babylon build.

## Status

- **Candidate:** local main, built and verified on 2026-12-09.
  This record does not claim that the candidate has merged or deployed.
- **Previous release:** 1.17.0 is superseded by 2.0.0 (see
  `PRODUCTION_RELEASE_1.17.0.md`, status updated below).

## Version pins

- `game/package.json`: **2.0.0**
- `game/package-lock.json` and root package entry: **2.0.0**
- Repository README, game guide and in-game title screen: **2.0.0**
- `game/babylon-preview.html` menu footer: `WEBGL2 · WEBGPU`,
  `VERSION 2.0.0`
- Runtime: `@babylonjs/core 9.37.2`, `@babylonjs/gui 9.35.0`,
  `@babylonjs/havok 1.3.14`, `@babylonjs/loaders 9.37.2`,
  `babylonjs-ktx2decoder 9.37.2`, `@babylonjs/materials 9.37.2`,
  Vite 8.3.8.

## Save safety

v1 saves migrate automatically via `save-migrations.mjs`
(SAVE_VERSION 3, v1 → v2 → v3, backup slot + read-back verify).
Settings live under a separate key and are never wiped by a save
reset. See `CHANGELOG.md` for the full statement.

## What landed

- 11-rung quality ladder + governor + GPU-string initial tier.
- Per-tile building LOD shells (Web Worker) — static building detail
  draw calls 177 → 123; at spawn ~54 building draws active (detail
  core tile + 14 shells for the 7 far tiles); orbit 16. Scene draw
  calls p50 414 and triangles p50 497,916: the ≤ 150 / ≤ 200k budgets
  are NOT met — the remainder is non-building content (regional world,
  vegetation, street furniture, GLB town assets, hero/Scout/wildlife),
  recorded honestly in `game/docs/PERF.md` with the method.
- Correctness fixes found by the probes: the real MV world was
  silently not loading (a `tilesData` naming bug in `loadMvPack`) —
  fixed, and the failure is now surfaced on qa + the loading screen;
  the gameplay data JSONs 404'd in the built site (runtime fetch to a
  path Vite never emits) — fixed with static imports, gameplay
  systems now install; the tile-builder worker was never emitted
  (bare URL) — fixed with a direct `new Worker(new URL(...))` factory,
  shells now build (15 worker / 1 main-thread).
- Merged roof skins + dressing; baked AO; tamed CSM shadows; blob
  shadows; water tiers (low PBR + scrolling bump, high WaterMaterial
  on demand).
- WebGL2 primary, WebGPU opt-in, WebGL1 low tier, playable 2D map
  fallback. Self-hosted Draco/meshopt/KTX2 decoders (no CDN).
- `npm run assets` (gltf-transform, MIT) — optimized copies only,
  verified originals untouched.
- Determinate loading screen; per-asset failure isolation; context-
  loss recovery; low-memory handling; visibilitychange pause.
- Share moments + Family goals + OG tags (1200×630).
- Quest-target frame fix (v57 → repo at load); persist/clock wart
  fixed; `#quality` select race fixed (settings pauses the loop).
- Accessibility Basic tier finished and tested (contrast ≥ 4.5:1).
- Version 2.0.0 everywhere, `CHANGELOG.md`, `version.json` at build,
  `data/flags.json` feature flags.
- Offline story is the offline ZIP. PWA is BLOCKED: vite-plugin-pwa
  cannot coexist with the inert `game-sw.js` retirement script and
  the build assertion that only that script may ship.
- Entry chunk is now 334 kB / 90 kB gzip (dynamic imports split the
  old 5,430 kB / 1,273 kB gzip entry chunk) — the ≤ 350 KB budget is
  met for the FIRST chunk. Total JS loaded is still above it (Babylon
  core chunk 4,053 kB / 885 kB gzip + geo-stage 352 kB / 124 kB gzip);
  the total-budget miss is recorded honestly in `game/docs/PERF.md`,
  with a regression guard in the perf test.

## Browser acceptance and release gates

- `npm ci`, `npm test`, `npm run build`: green except the 6
  pre-existing npm failures on main 601c48d (unchanged).
- Python `test_pages_build.py` 5/5, `test_browser_suite_integrity.py`
  4/4, workflow verification: pass.
- Browser acceptance suite (`browser_babylon_webgl2.py`): see
  `game/docs/PERF.md` for the post-phase result.
- Live Pages check: the new build cannot be live until a push
  happens (no token in the Phase 3 context); the local `_site` is
  deploy-ready and the live site still serves the previous build.

## GitHub Pages deployment workflow

- `deploy-pages.yml`: PR build job exists (build runs on PRs);
  the deploy job is gated to non-PR events. Trigger paths extended
  for this phase: `game/babylon-preview.html`, `game/babylon-ui.js`,
  `game/public/**`, `game/tools/**`, `CHANGELOG.md`.
- Base stays `'./'` (the report's `/<REPO>/` advice would break the
  offline bundle). `dist-babylon/babylon-preview.html` is the only
  Pages runtime.
