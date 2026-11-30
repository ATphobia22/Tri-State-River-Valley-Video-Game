# Babylon.js production cutover implementation plan

**Date:** 2026-11-30  
**Branch:** `feat/babylon-gui-indexeddb-save-runtime-20261130`  
**Base:** `main`

## Work sequence

### 1. Package contract and TDD
- Replace the old Pages package tests with isolated fixture-based tests for a Vite Babylon bundle.
- Prove the tests reject missing Babylon output and built JavaScript containing Three.js imports.
- Verify RED against the current legacy-only Pages builder before changing production code.

### 2. Root and offline packaging
- Rewrite `game/tools/build_pages.py` to publish only `game/dist-babylon/` at the site root.
- Produce the three same-app HTML aliases, relative local assets, root web manifest and a static offline ZIP with run instructions.
- Retain only the inert legacy service-worker retirement file; never register a worker.
- Add visible offline download affordance to the Babylon application shell.

### 3. Renderer handoff
- Make WebGPU the default preference in engine bootstrap and production main.
- Keep WebGL2 fallback and the explicit WebGL2 test override; keep WebGL1 disabled.
- Update engine bootstrap contracts for default-WebGPU, forced-WebGL2, and failed-WebGPU disposal.

### 4. Canonical commands and CI/CD
- Change `npm test` to Babylon-only unit and packaging suites.
- Change `npm run build` to Vite build plus Babylon Pages packaging; remove legacy prebuild/pretest hooks from active commands.
- Replace legacy Pages and Game CI runtime steps with the Babylon root bundle, package validation, and real Chromium desktop/mobile acceptance.
- Make live Pages QA target the public root route rather than the former nested preview URL.

### 5. Documentation and source routing
- Update README, game guide and Babylon migration notes to describe the actual root runtime and offline ZIP.
- Remove the root source meta-refresh to the old game and replace it with an accurate non-legacy fallback landing page.
- State remaining geographic/gameplay/device limitations precisely; don't claim continuous county terrain or a mounted 3D Tiles pack.

### 6. Verification and handoff
- Run exact-head Node, Python packaging, build and browser suites on the PR head.
- Inspect workflow logs and final diff; use independent review evidence where available. Graphify's monthly PR-review quota is currently exhausted, so do not claim a Graphify review.
- Mark PR #132 ready only after exact-head CI is green, merge with an expected-head lease, and wait for the main-branch Pages deploy.
- Verify the published root HTTP response and live Babylon browser acceptance. Report exact commit/deployment run and remaining world/parity work.

## Acceptance gates

- Root `index.html` contains the Babylon app and local Vite assets, not a redirect.
- All three published aliases are identical.
- No Three.js vendor, old game source bundle, old valley-scene runtime, or remote runtime script ships in the Pages output or offline ZIP.
- WebGPU is preferred; unsupported/failed WebGPU is disposed before a WebGL2 engine and before any Scene is created.
- WebGL1 is disabled.
- Save migration remains enabled and old data is not overwritten by stale IndexedDB contents.
- Desktop/mobile Chromium verifies rendering, Havok acceptance, GUI, IndexedDB saves, gameplay, touch controls and asset loading against the root package.
- Production deployment is triggered from `main` only.

## Known constraints

- GitHub Pages remains the deployment target; no AWS/Render service or new secrets are required.
- Agent Reach search reported no usable credits, so no result is used from that connector.
- Graphify's PR review quota is exhausted for November; this is not a code-review pass.
- Continuous Posey County terrain, complete local 3D Tiles payload streaming, and physical iPhone/desktop GPU validation remain follow-on tasks.
