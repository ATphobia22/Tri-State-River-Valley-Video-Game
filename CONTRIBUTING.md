# Contributing to Tri-State River Valley Video Game

This repository is **UNLICENSED**. A public clone is not permission to copy, redistribute, or commercially use original code, art, character likenesses, or audio. Third-party dependencies and assets retain their own terms.

## Before opening a pull request

1. Branch from the current `main`.
2. Keep each PR focused on one fix or feature.
3. Inspect unique commits and changed files before reconciling an old branch.
4. Do not force-merge stale branches or overwrite newer production files.
5. Never commit secrets, private tokens, unlicensed assets, or unsupported real-world geographic claims.

## Local setup and verification

Use Node 22 and Python 3.12, matching CI:

```bash
python -m pip install -r game/requirements.txt
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run build
python -m unittest discover -s game/tests -p test_pages_build.py -v
python -m unittest discover -s game/tests -p test_branch_reconcile.py -v
python -m unittest discover -s game/tests -p test_browser_suite_integrity.py -v
```

For Babylon browser/runtime changes:

```bash
npm --prefix game run test:babylon-preview
npm --prefix game run build:babylon-preview
python -m playwright install chromium
python game/tests/browser_babylon_webgl2.py
```

## Production architecture rules

| Area | Requirement |
| --- | --- |
| Game runtime | Babylon.js is the production runtime under `game/babylon-preview/`. |
| Rendering | WebGL2 is mandatory fallback; WebGPU is optional and must not break WebGL2. |
| Browser acceptance | Exercise actual pointer/keyboard input, time control, local audio progress, collision-safe regional travel, persistence, desktop and mobile viewports. |
| Offline build | Keep the Pages game and downloadable offline package self-contained. |
| Assets | Admit only project-owned or explicitly licensed assets with provenance. |
| Geography | Game terrain and coordinates are illustrative, not survey, cadastral, or navigation authority. |
| Branch management | Merge only reviewed, tested changes. Delete only exact, verified merged refs through the branch-reconciliation policy. |

## Pull request checklist

- [ ] Describe the behavior change and user-visible effect.
- [ ] Add regression coverage for the changed behavior.
- [ ] Run the relevant Node and Python tests.
- [ ] Run desktop/mobile Chromium acceptance for browser-facing changes.
- [ ] Include asset provenance and license notes when importing assets.
- [ ] Confirm the production build and offline package remain deployable.
