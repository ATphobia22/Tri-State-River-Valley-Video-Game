# Copilot instructions — Tri-State River Valley Video Game

## Production architecture
- The production game is the Babylon.js runtime under `game/babylon-preview/`.
- The Pages build is produced by `npm --prefix game run build`; the root game and offline package must use the same Babylon production runtime.
- Do not restore or reintroduce the retired Three.js runtime, legacy scene modules, or parallel gameplay implementations.
- Keep WebGL2 as the required browser fallback; WebGPU is optional and must retain a tested WebGL2 path.
- Game geography is illustrative, not surveyed, cadastral, or navigation-authoritative.

## Repository layout
- `game/babylon-preview/` — production Babylon engine, gameplay, environment, UI, assets, physics, and rendering.
- `game/tests/` — Node regression tests, Python build/packaging tests, and real Chromium Playwright acceptance.
- `game/tools/` — deterministic build, Pages packaging, asset admission, and branch-reconciliation utilities.
- `.github/workflows/` — production CI, WebGL2 browser acceptance, and Pages deployment.
- `auto-3d-city-builder/` — separate experimental tooling; not the live gameplay runtime.

## Required local verification
Run from the repository root:

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run build
python -m unittest discover -s game/tests -p test_pages_build.py -v
python -m unittest discover -s game/tests -p test_branch_reconcile.py -v
python -m unittest discover -s game/tests -p test_browser_suite_integrity.py -v
```

For browser/runtime changes, also run:

```bash
npm --prefix game run test:babylon-preview
npm --prefix game run build:babylon-preview
python -m playwright install chromium
python game/tests/browser_babylon_webgl2.py
```

CI targets Node 22 and Python 3.12. Do not claim browser acceptance from unit tests or static inspection alone.

## Engineering constraints
1. Make focused changes against current `main`; never merge stale branches without inspecting their unique commits and file-level conflicts.
2. Preserve real menu, input, audio, physics, regional travel, save-slot, and mobile browser acceptance. Never forge QA state to make a browser test pass.
3. Keep audio playback status tied to the resolved `HTMLMediaElement.play()` promise.
4. Regional teleports must resolve to a walkable position and synchronize the Babylon physics character controller.
5. Use only project-owned or license-admitted assets; retain provenance and avoid unlicensed binary imports.
6. Keep offline packaging self-contained. Do not add runtime CDN dependencies.
7. Never describe fictional game terrain as survey-grade or suitable for real-world navigation.
8. Use `game/tools/reconcile_merged_branches.py` only for its verified merged-branch cleanup policy; it must not delete branches with unique unmerged commits.
