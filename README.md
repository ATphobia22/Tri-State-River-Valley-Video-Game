# River Valley — A Family Adventure

[Play the Babylon.js production game](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/) · [Offline Babylon bundle](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/downloads/River_Valley_Babylon_Offline.zip) · [Detailed game guide](game/README.md)

**River Valley — A Family Adventure** is an online-first, family-friendly 3D browser game inspired by Mount Vernon, Posey County, Indiana, and the Ohio–Wabash River Valley. Explore a stylized landscape with River Explorer and Scout, enjoy non-graphic outdoor activities and local mini-games, and save progress in your browser.

**Published game version:** `1.13.0` (from `game/package.json`).  
**Production runtime:** **Babylon.js 9.37.2** with Babylon GUI HUD and IndexedDB-first local saves. **WebGPU preferred** when supported; on failure the partial engine is disposed before **WebGL2** fallback. WebGL1 is disabled.  
**Three.js:** **retired** — inactive, not compiled, tested, or published by the production pipeline (PR [#132](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/pull/132)).

## Current implementation status — November 30, 2026

- **Babylon.js is the only runtime** in the production release pipeline and Pages root.
- **Content present:** 3DEP-derived terrain, imagery drape (2025 leaf-on overlay where verified), downtown/courthouse geometry and interiors, PBR materials, character and wildlife, fishing/farming/cooking/hunting, Havok Physics V2 when WebAssembly SIMD is available.
- **Merged gameplay:** PR [#129](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/pull/129) — six landmark quests, three save slots, seasons/weather, regional vignettes, homestead, Scout.
- **Tiles honesty:** incomplete Mount Vernon tileset placeholders retired; metadata-only tilesets are not reported as a usable world. **No regional binary 3D Tiles stream is deployed.**
- **Still outstanding (issue #96):** vehicle/drive and jump/locomotion parity, audio parity, countywide continuous coverage, complete local 3D Tiles payloads when packs exist, physical-device performance/memory QA.

### Optional geospatial libraries (not “world complete”)

Pinned `3d-tiles-renderer`, `pmtiles`, `h3-js`, and the NASA AMMOS Babylon adapter support **optional** game-art packs. Their presence does **not** mean a continuous streamed Posey County world is live on Pages.

Build and verify from the repository root:

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run build:babylon-preview
npm --prefix game run build
python -m playwright install chromium
python game/tests/browser_babylon_webgl2.py
python game/tests/browser_live_babylon_qa.py
```

> **Geographic accuracy:** Fictional entertainment game, not a survey-certified digital twin. Approximate artistic placement is allowed. No survey, cadastral, navigation, or engineering authority is claimed.

## Play

| Experience | Entry point | Notes |
| --- | --- | --- |
| Main browser game | [Play now](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/) | Babylon.js root runtime (`game/babylon-preview/`) |
| Game page | [game.html](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/game.html) | Same production bundle |
| Offline ZIP | [Download](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/downloads/River_Valley_Babylon_Offline.zip) | Serve locally; no CDN runtime fetches |
| Auto-3D City Builder | [Builder hub](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/auto-3d-city-builder/) | Experiments only, not certified geometry |

The hosted site **does not register a service worker**. Cleanup code may unregister old installs only.

## Gameplay

Babylon production play includes River Explorer, Scout, town discovery, hunting/tracking, fishing, farming, cooking, seasonal/weather presentation, quality settings, and local progress. Six landmark quest destinations and three family save slots are on main after #129. These are **gameplay mechanics**, not surveyed physical simulations.

Regional destinations (e.g. New Harmony-style vignettes) are **illustrative scenes** inside the local stage, not continuous site-accurate town reconstructions.

### Mini-games and shared progress

City Builder hub links hunting, fishing, cooking, and scouting experiences. Shared progression uses `rv-family-progress-v1` in browser storage.

## Architecture

```text
GitHub Pages (online-first Babylon WebGPU-preferred / WebGL2 fallback)
  game/babylon-preview/*  -->  Vite  -->  dist-babylon  -->  _site/ (root)

Legacy Three.js sources (retired)
  game/src/ + vendor/three.js  — not in production build/test/deploy

Optional geospatial tooling
  H3 / PMTiles / AMMOS adapter  — only when a complete licensed pack exists
```

| Area | Key paths | Responsibility |
| --- | --- | --- |
| Production gameplay | [`game/babylon-preview/`](game/babylon-preview/) | World, character, physics, activities, GUI, saves |
| Geographic source data | [`game/reference/mount-vernon/`](game/reference/mount-vernon/) | Provenance only; not a game-art admission gate |
| Processing | [`game/tools/`](game/tools/), [`auto-3d-city-builder/pipeline/`](auto-3d-city-builder/pipeline/) | Packaging and optional pipelines |
| Tests | [`game/tests/`](game/tests/) | Node contracts + Chromium QA |
| Deployment | [`.github/workflows/`](.github/workflows/) | CI and Pages |

### Performance posture

Quality tiers and hardware scaling, `freezeWorldMatrix` on static meshes, thin instances for vegetation, bounded Havok colliders, Draco from pinned `@babylonjs/core` (no CDN). Software-WebGL CI is **not** a physical device certificate.

### H3 hexagonal grids

Useful for cell budgets and scatter hashing. Not a substitute for continuous terrain meshes and not survey tiling.

## Requirements

- Node.js **22** recommended (`>=20` in package.json)
- Python **3.12+** recommended
- Playwright Chromium for browser QA

## Branches and merges

- Merge only small, rebased PRs with green exact-head CI.
- **Do not bulk-merge** historical feature tips into `main`.
- Epic: [issue #96](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/issues/96).

## Roadmap

1. Finish remaining locomotion/audio parity and device budgets.
2. Expand LOD4/LOD5 Mount Vernon coverage with licensed art and adaptive streaming.
3. Mount regional 3D Tiles/PMTiles **only** with complete binary packs and integrity tests.
4. Keep scientific geographic validators separate from game-art admission.

## License

`UNLICENSED`. Public clone is not permission to redistribute original assets.
