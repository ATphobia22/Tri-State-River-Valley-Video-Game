# Copilot instructions — Tri-State-River-Valley-Video-Game

## What this repo is

Family-friendly **online-first browser game** set in a stylized Mount Vernon / Ohio–Wabash River Valley. **Production gameplay is Three.js** under `game/`. **Babylon.js 9.37.2 WebGL2** under `game/babylon-preview/` is a **migration preview** until full parity is certified. Repo license is **UNLICENSED**.

## Layout

- `game/src/`, `game/data/` — production Three.js game
- `game/babylon-preview/` — Vite-built WebGL2 preview → `_site/babylon/`
- `game/tools/` — build, Pages packaging, admission, branch reconcile
- `game/tests/` — Node `test-*.cjs`, Python unittest, Playwright smokes
- `auto-3d-city-builder/` — experimental hub / minigames (not survey twin)
- `.github/workflows/` — `game-ci.yml`, `deploy-pages.yml`, Babylon, cleanup, GIS import jobs

## Always run (order)

```bash
python -m pip install -r game/requirements.txt
npm --prefix game ci --no-audit --no-fund
npm --prefix game run build
npm --prefix game test
python game/tools/build_pages.py --output _site
```

Babylon changes also:

```bash
npm --prefix game run build:babylon-preview
npm --prefix game run test:babylon-preview
```

CI uses **Node 22** and **Python 3.12**. `game/package.json` engines allow Node `>=20`.

## Non-negotiables

1. **Never** add `serviceWorker.register(` to hosted game HTML. Cleanup via `getRegistrations()` + `unregister` only. Builds fail if registration returns.
2. Do not claim survey / cadastral / navigation authority for game art or terrain transforms.
3. Do not remove Three.js production path while declaring Babylon parity incomplete.
4. Optional local AI: Web Worker + explicit consent; no silent model download; no save/world mutation; not inside a caching SW.
5. Prefer small PRs rebased on `main`. Branch cleanup deletes only fully merged unprotected refs (`reconcile_merged_branches.py`).

## Pages deploy contract (`deploy-pages.yml`)

- Builds hosted + offline HTML, runs unit tests, runtime graph audit, Pages packaging, online-first tests, Chromium hero + Babylon WebGL2 smokes, SW-disabled smoke.
- Deploys **only** on non-PR events to `main` (production concurrency group).
- PR runs validate the same build path but must not displace production deploy.

## When editing

- Touching visual Babylon features: keep NullEngine tests and Playwright probes green.
- Touching assets: follow `game/docs/GAME_ART_ADMISSION_CONTRACT.md` and geographic admission docs; scientific validators do not gate fictional art.
- Trust these instructions; search the tree only when something here is incomplete or wrong.
