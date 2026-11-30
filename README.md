# River Valley — A Family Adventure

[Play the Babylon.js production game](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/) · [Offline Babylon bundle](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/downloads/River_Valley_Babylon_Offline.zip) · [Detailed game guide](game/README.md)

**River Valley — A Family Adventure** is an online-first, family-friendly 3D browser game inspired by Mount Vernon, Posey County, Indiana, and the Ohio–Wabash River Valley. Explore a stylized landscape with River Explorer and Scout, enjoy non-graphic outdoor activities and local mini-games, and save progress in your browser. A separately built, single-file offline edition is provided.

**Published game version:** `1.13.0` (from `game/package.json`). **Production migration target:** Babylon.js 9.37.2 WebGL2 runtime, with Babylon GUI HUD and IndexedDB-first local saves. **Legacy Three.js build:** retained as a rollback artifact until full parity acceptance. **Babylon.js runtime:** WebGL2 is the default Babylon backend; WebGPU is an explicit opt-in via `?renderer=webgpu`, with WebGL2 fallback and WebGL1 disabled. The preview includes the 257 × 257-derived terrain source with adaptive 65–257 mesh resolutions, 2023 aerial imagery with the verified 2025 Indiana GIO leaf-on overlay covering approximately 98.5% of the Babylon preview imagery footprint, with 2023 fallback pixels elsewhere, regional Posey County and Ohio River GLBs with downtown LODs, PBR streets and detailed buildings, enterable courthouse and commercial interiors, the 27-bone River Explorer, procedural wildlife rigs, canonical fishing/farming/cooking/hunting progression, Havok Physics V2 terrain/building collision and a swept player capsule on WebAssembly-SIMD-capable browsers, a dynamic fishing bobber, and readable downtown street signs with 3D traffic signals. Unsupported SIMD devices retain deterministic movement/collision fallback. **Cutover status:** the Babylon runtime now has an integrated GUI HUD, IndexedDB-first save slots with localStorage migration, and the merged shoreline corridor pass. The default Pages entrypoint remains on the legacy runtime until the cutover acceptance PR passes.


## Current implementation status — November 30, 2026

- **Babylon.js is the active migration target; the legacy Three.js build is retained only as a rollback artifact until the production entrypoint cutover passes.** Do not delete legacy source or dependencies until Babylon passes gameplay parity, browser acceptance, save migration, offline packaging, and deployment.
- **Babylon renderer policy:** WebGL2 is the default and production-safe backend. WebGPU is opt-in with `?renderer=webgpu`; the backend is selected before Scene creation, partial WebGPU initialization is disposed on failure, and WebGL1 is disabled.
- **Babylon content already present:** local 3DEP-derived terrain, imagery draping, downtown/courthouse geometry and interiors, locally bundled PBR materials, character and wildlife rigs, fishing/farming/cooking/hunting activities, Havok Physics V2 where WebAssembly SIMD is supported, and desktop/mobile Chromium acceptance.
- **Newly implemented on the current branch:** Babylon GUI HUD and IndexedDB-first three-slot saves with transparent localStorage migration. They remain pending exact-head CI and merge. **Still outstanding:** complete cross-engine field parity, vehicle/drive and jump/locomotion parity, audio parity, countywide continuous world coverage, complete local 3D Tiles payload streaming, physical-device performance/memory qualification, and the production entrypoint cutover.
- **Regional 3D Tiles status:** the Pages catalog path contains no deployed binary payloads. The incomplete building/tree payload references and one-transform/80-instance placeholder have been retired. The viewer now rejects metadata-only tilesets and falls back to the playable local scene.
- **Latest merged renderer increment:** PR [#127](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/pull/127), merge commit `6eabeace5c50b516b745cc47cc159c86a2fadcd2`. Its checks passed on the merged PR head; main-branch CI and Pages deployment are separately tracked.
- **Merged gameplay increment:** [PR #129](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/pull/129) merged at `0350cbc8a6de87771e856956c484951f48d33795`, adding six landmark quests, three Babylon save slots, seasons/weather, regional destination vignettes, homestead construction and Scout. Stale PR #124 was closed without merging its old branch history. [PR #123](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/pull/123) added cinematic lighting and passed exact-head CI and desktop/mobile Chromium Havok acceptance.

Build and verify from the repository root:

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run test:babylon-preview
npm --prefix game run build:babylon-preview
npm --prefix game run build
python -m playwright install chromium
python game/tests/browser_babylon_webgl2.py
python game/tests/browser_live_babylon_qa.py
```

The Playwright commands require the repository's Python Playwright dependency and a local browser runtime. CI remains the authoritative recorded run; a successful build alone is not proof of live gameplay or physical-device performance.

> **Geographic accuracy:** This is a fictional game, not a survey-certified digital twin. Official-derived references are mixed with approximate terrain, buildings, river levels, town vignettes, animals and generated art. Game-art admission permits approximate placement and reconstruction but never establishes survey, cadastral, navigation or engineering authority.

## Play

| Experience | Entry point | Notes |
| --- | --- | --- |
| Main browser game | [Play now](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/) | Babylon.js root runtime; source under `game/babylon-preview/` |
| Game page | [game.html](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/game.html) | Same core playable experience |
| Standalone offline build | [Download Babylon offline ZIP](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/downloads/River_Valley_Babylon_Offline.zip) | Extract and serve with `python3 -m http.server 8000`; all runtime assets are local |
| Babylon runtime | [Babylon.js game](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/babylon-preview.html) | Same production bundle as the root route |
| Auto-3D City Builder | [Builder hub](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/auto-3d-city-builder/) | Spatial/art experimentation, not certified world geometry |

The hosted site intentionally **does not register a service worker**. An old cache-cleanup worker may still exist in the packaged distribution to unregister previous installations; it is not a re-enabled offline PWA. To play without a network connection, use the downloadable offline HTML. Local browser saves are not cloud backups.

## Gameplay

The current Three.js game includes a skinned River Explorer character, walking and driving with terrain-aware camera and collision handling, Scout's companion behavior, town discovery, hunting/tracking, fishing, crop planting and harvesting, cooking, character presentation and a photo mode. Seasonal/weather lighting, source-referenced map overlays, performance settings and local progress are also part of the current implementation. These are **gameplay mechanics**, not surveyed physical simulations.

The Posey County Atlas includes source-tagged county and settlement references and four **illustrative** regional destinations. These are themed scenes inside the existing local stage, not continuous reconstructed New Harmony, Griffin, Poseyville or Cynthiana geometry.

### Mini-games and shared progress

The City Builder hub links the hunting, fishing, cooking and scouting experiences. Shared progression uses the `rv-family-progress-v1` browser-storage key; clearing site data may remove it.

- [Hasting Lane Huntin](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/auto-3d-city-builder/minigames/mg-hunt/) — hunting mini-game entry linked from the hub; check its published route before relying on it as a standalone build.
- [Slim Pond Fishin](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/auto-3d-city-builder/minigames/mg-fish/) — fishing.
- [Cook](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/auto-3d-city-builder/minigames/mg-cook/) and [Scout](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/auto-3d-city-builder/minigames/mg-scout/) — companion activities.

## Architecture

```text
GitHub Pages (online-first playable Three.js game)
  game/index.html + game/src/ + game/data/
             |
  game/build_common.py
      +-- game/build_hosted.py --> game/game.html
      +-- game/build_offline.py --> standalone offline HTML
             |
  game/tools/build_pages.py --> _site/ (Pages artifact)

Babylon.js 9.37.2 / WebGL2 default / opt-in WebGPU migration runtime (production cutover pending parity)
  game/babylon-preview/main.js
  game/babylon-preview/playable.mjs
  game/babylon-preview/quality.mjs
  game/babylon-preview/georegistration.cjs
  game/babylon-preview/asset-transport.mjs
  game/babylon-preview/ion-3dtiles-adapter.mjs
             |
  Vite --> game/dist-babylon/ --> _site/babylon/

Preserved source datasets + licensed game-art assets
  reference/ + data/control/ + existing preview/terrain packs
             |
  source provenance + redistribution rights + file integrity + loader checks
             |
  game-art admission (no GCP, datum, survey or human-approval gate)
             |
  approximate artistic placement and generated geometry
```

| Area | Key paths | Responsibility |
| --- | --- | --- |
| Gameplay | [`game/src/`](game/src/), [`game/README.md`](game/README.md) | Existing world, character, wildlife, physics approximations, saving and activities |
| Babylon migration | [`game/babylon-preview/`](game/babylon-preview/) | WebGL2-default / opt-in WebGPU migration candidate, cameras, visual quality and isolated preview tests |
| Geographic source data | [`game/reference/mount-vernon/`](game/reference/mount-vernon/), [`game/data/control/posey/`](game/data/control/posey/) | Preserved source provenance and separate scientific validation; never a game-art admission gate |
| Processing | [`game/tools/`](game/tools/), [`auto-3d-city-builder/pipeline/`](auto-3d-city-builder/pipeline/) | Terrain, mesh, texture and packaging tools; many are opt-in or candidate-only |
| Tests | [`game/tests/`](game/tests/) | Node/Python contracts, WebGL Chromium checks and Pages QA |
| Deployment | [`.github/workflows/`](.github/workflows/) | CI, candidate gates, branch reconciliation and Pages publishing |

For full gameplay, art, asset and rig details, see the [game architecture and release guide](game/README.md). For the preview's limitations, see [Babylon migration documentation](game/babylon-preview/README.md).

### Geographic evidence boundaries

The game incorporates a source-derived USGS 3DEP 256 × 256 elevation snapshot and Indiana imagery reference, while **the transform to the game stage remains approximate**. The Three.js production view still uses **2023** downtown aerial imagery; the Babylon preview applies the verified **2025 Indiana GIO leaf-on overlay** to approximately 98.5% of its imagery footprint, with 2023 fallback pixels elsewhere. Ground elevation is not the same as measured roof height, and an orthometric height cannot be passed off as a WGS84 ellipsoidal height.

[Source and geographic validation notes](game/docs/GEOGRAPHIC_PRODUCTION_ADMISSION_2026-11-26.md) remain available for scientific source-data integrity and provenance. Those validators do **not** gate artistic game assets: usable, licensed preview geometry may be rendered with approximate placement and clearly labelled game-art provenance. No game asset is represented as survey-certified or navigationally authoritative. [USGS terrain notes](game/docs/MOUNT_VERNON_3DEP_WORLD_UPGRADE.md) describe the source DEM limitations.

### Planned vs implemented geospatial features

The project researches COLMAP, OpenMVS, Nerfstudio/gsplat, 3DCityDB v5, CityGML/CityJSON, PostGIS, Cesium, PDAL/EPT, H3, PMTiles and 3D Tiles. Some supporting scripts, metadata contracts, tests and candidate loaders exist; **that does not mean** a complete survey-aligned model, fully trained NeRF, CUDA deployment, 3DCityDB production import or public 3D Tiles stream has been verified.

[PR #80](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/pull/80) merged as `58429389766461d0daa12294e61c7bf7f039b8b0`, adding pinned `3d-tiles-renderer`, `pmtiles` and `h3-js` plus the official NASA AMMOS Babylon adapter. The adapter now admits a local tileset as fictional game art only after source, license, technical-usability and complete-pack integrity checks; it does not require survey/GCP/vertical-datum/human approval and never confers survey authority. No production 3D Tiles pack is currently mounted.

The separate [Tri-State Systems Manager](https://github.com/ATphobia22/Tri-State-Systems-Manager) is the engineering-digital-twin product. Its sovereign simulation, 120 Hz multi-physics, Vulkan, regulatory and cryptographic-audit plans are **not** shipped features of this game.

## Requirements and local development

- Node.js **22** recommended for parity with CI; `game/package.json` currently specifies Node `>=20`.
- Python **3.12+** recommended for parity with CI.
- Install dependencies from the committed `game/package-lock.json` when running the Babylon toolchain.
- Chromium/Playwright is required for repeatable browser QA; a software-WebGL CI run is **not** proof of physical iPhone Safari or Windows graphics performance.

From the repository root:

```bash
python -m pip install -r game/requirements.txt
npm --prefix game ci
npm --prefix game run build
npm --prefix game test
python game/tools/build_pages.py --output _site

# Babylon / WebGPU-first / WebGL2 preview
npm --prefix game run build:babylon-preview

# Software/package gates
python game/tools/audit_runtime_graph.py
python -m unittest discover -s game/tests -p test_pages_build.py -v

# Optional scientific-source audit (separate from game-art admission and Pages release)
python -m unittest discover -s game/tests -p test_local_earth_registration.py -v
python -m unittest discover -s game/tests -p test_geographic_release_gate.py -v
python -m unittest discover -s game/tests -p test_gcp_provenance_validator.py -v

# Optional real-browser tests after Playwright and Chromium installation
python -m pip install "playwright>=1.50,<2"
python -m playwright install chromium
python game/tests/browser_hero_smoke.py
```

The production deployment performs software CI, source/license/integrity checks, runtime, accessibility, package and Chromium QA. Scientific/geodetic source audits are available separately and do not gate game-art admission or Pages release. Scientific source-data validators remain separate from game-art admission. Use `npm --prefix game test` rather than assuming a root-level `npm test` script exists. Files under `_site/` and `game/dist-babylon/` are build outputs.

## Branches, pull requests and release checks

All changes should go through a small PR against `main`, pass exact-head CI and browser testing, and be merged without forcing stale branches into the release. The existing [verified branch cleanup workflow](.github/workflows/cleanup-merged-game-branches.yml) checks ancestry and merged PR-head evidence and deletes only safe, unprotected refs; divergent branches with unmerged work are retained.

**Reconciliation snapshot (2026-11-27, after PR #79):** 13 safe branch refs deleted with zero GitHub API errors; `main` plus 13 retained non-main refs were visible. This is a dated audit, not a continuously live branch counter. See [cleanup evidence](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/actions/runs/45957883019). This README should never be treated as proof that an outstanding PR is merged.

The automated pipeline produces build/test evidence and, on `main`, a Pages deployment. Successful CI means the tested scenario passed; it does not itself certify photorealism, map accuracy, iOS device performance or accessibility completeness.

## Roadmap

1. Establish **full Babylon.js gameplay parity**: character, camera, activities, local saves, input, fallback and quality controls before retiring Three.js.
2. Expand the artistic Mount Vernon/Posey County world using existing terrain, imagery, licensed preview assets, adaptive LOD and optional 3D Tiles/PMTiles/H3 streaming; keep scientific source-data checks independent from game-art admission.
3. Improve lighting, PBR geometry, character rigs, wildlife and environment materials using licensed source assets and reproducible visual QA.
4. Complete full browser/device acceptance: desktop, mobile, Safari/iOS, offline download, accessibility, motion, memory and performance budgets.
5. Continue safe branch reconciliation and protect public Pages from unreviewed candidate assets.

## License and contributions

The project declares **`UNLICENSED`**. A public repository is **not** permission to copy, redistribute or commercially use the original code, music, models, character likenesses or other game assets. Third-party governmental data and open-source dependencies carry their own source-specific terms.

Open focused issues and PRs with clear reproduction steps, source provenance, tests and browser evidence. Do not commit private data, API tokens, unlicensed assets or claimed survey coordinates without independent evidence and approval.
