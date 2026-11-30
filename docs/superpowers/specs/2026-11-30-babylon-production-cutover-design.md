# Babylon.js production cutover design

**Date:** 2026-11-30  
**Status:** Approved for implementation from the owner's explicit cutover request  
**Target:** GitHub Pages root route for River Valley Family Adventure

## Decision

Make Babylon.js 9.37.2 the only runtime assembled, tested, and published by the production build. The root URL, `/game.html`, and `/babylon-preview.html` aliases serve the same Vite-built Babylon application. The production renderer prefers WebGPU and selects WebGL2 before scene creation whenever WebGPU is unavailable or fails initialization. WebGL1 is never an accepted fallback.

The old Three.js source may remain in Git history and inactive source directories for rollback and data preservation, but it is not imported, compiled, tested as a shipped runtime, copied into the Pages artifact, or linked from the shipped interface. No new route may silently redirect into the old runtime.

## Runtime and handoffs

1. `game/babylon-preview.html` is the Babylon application shell.
2. `game/babylon-preview/main.js` is the sole production bootstrap and composes the Babylon engine, scene, geography, character, Havok physics, GUI HUD, shared activities, local media, input and frame recovery.
3. `game/babylon-preview/vite.config.mjs` produces a self-contained relative-path build in `game/dist-babylon/`.
4. `game/tools/build_pages.py` packages that compiled output directly at the Pages root. It rejects missing Babylon bundles, remote runtime script references, and Three.js imports/references in built JavaScript.
5. The package also publishes a standalone ZIP containing the same static bundle and offline instructions. The application does not require a service worker or a runtime CDN.
6. `game/package.json`, the Pages workflow and the Game CI workflow invoke Babylon-only build/test commands. Old builders and old test suites may remain in the repository but are not release dependencies.

## Renderer lifecycle

Use the pinned Babylon `WebGPUEngine` when supported. Await support detection and `initAsync()`; dispose a partially initialized WebGPU engine if initialization fails. Only then construct a `Scene`. Otherwise construct the pinned WebGL2 `Engine` with WebGL1 disabled. An explicit `?renderer=webgl2` override remains for compatibility tests and diagnosis. This order follows Babylon's documented engine lifecycle and prevents post-scene backend swapping.

## Player data and runtime behavior

Keep the existing Babylon save migration: import the legacy localStorage payload format into the three Babylon save slots, prefer a newer synchronous backup over a stale IndexedDB record, and reconcile durable IndexedDB state. Preserve player saves; do not build new progression on top of a second legacy game runtime.

The Babylon shell continues to expose its existing character, Scout, quests and shared activity rules, fishing/farming/hunting/cooking, seasonal and weather state, local soundtrack/intro input, quality controls, keyboard and touch controls, interior portals, regional vignettes, and frame-level render recovery. Continue using locally bundled assets and pinned dependencies; no cloud account or external asset service is introduced.

## Offline and deployment

The Pages build produces `index.html`, `game.html`, and `babylon-preview.html` as aliases of the same compiled app, its local assets, the web manifest, and an offline ZIP. The ZIP is served over localhost (for example `python3 -m http.server 8000`) so ES modules and WASM load with normal browser origin rules. Do not register a service worker. Retain only the inert worker-retirement file needed to remove previously registered versions and old caches.

The Pages workflow deploys only from `main` and only after the exact commit's Babylon tests, package tests, and real Chromium desktop/mobile gameplay acceptance pass. Pull-request workflow runs build and test the artifact but never deploy it.

## Scope boundaries and honest completion criteria

This cutover removes legacy runtime use from release pipelines; it does **not** claim countywide terrain completeness or a mounted county-scale 3D Tiles payload. The current Babylon world still includes a first local terrain patch, regional vignettes, downtown/courthouse content and interiors; the complete external 3D Tiles payload is not mounted. Countywide continuous terrain/streaming, full vehicle parity, full device/browser matrix and physical-device performance qualification remain follow-on work until implemented and tested.

No survey, geodetic, cadastral, engineering or navigational accuracy certification is implied. Artistic reconstruction remains permissible under the game's content policy.

## Security and rollback

- Use lockfile-verified dependencies and bundled WASM/texture/model assets.
- Reject remote runtime script references and Three.js dependencies in the production bundle.
- Keep save migration and a safe renderer fallback.
- Keep legacy source only as inactive rollback material; do not delete or publish it as runtime content in this change.
- Do not provision AWS, Render, external storage, credentials, or paid asset services for a static GitHub Pages game without a demonstrated requirement.
