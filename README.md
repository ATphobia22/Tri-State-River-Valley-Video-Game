# River Valley — A Family Adventure

[Play the game](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/) · [Download the offline game](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/downloads/River_Valley_Babylon_Offline.zip) · [Game guide](game/README.md)

River Valley is a family-friendly 3D browser adventure inspired by Mount Vernon, Posey County, Indiana, and the Ohio–Wabash River Valley. Explore with River Explorer and Scout, discover local landmarks, and play fishing, farming, cooking, hunting and exploration activities. Progress is stored locally in the browser.

## Production runtime

**Babylon.js 9.37.2 is the production renderer and the only game runtime published by GitHub Pages.** The legacy Three.js game entry points, compiled regional viewer and obsolete Three.js test suite have been removed. The regional GLB models, terrain, imagery, geospatial source files and art assets are retained for Babylon integration.

- WebGPU is selected by default when supported. If initialization fails, the partial engine is disposed before WebGL2 fallback. WebGL1 is disabled.
- Havok Physics V2 is locally bundled for supported browsers, with deterministic movement/collision fallback where required.
- Vite bundles Babylon modules, Havok WASM, models, textures and decoders locally.
- Babylon GUI and IndexedDB-first three-slot saves are integrated, with localStorage migration.
- The playable world includes source-derived local terrain, aerial imagery and the 2025 Indiana GIO overlay, regional Posey County and Ohio River GLBs, detailed downtown/courthouse geometry and interiors, the River Explorer character rig, Scout, wildlife and shared outdoor activities.
- The production package provides the same Babylon game at `/`, `/game.html` and `/babylon-preview.html`, plus a standalone offline ZIP.

## Current scope and remaining work

The public game is a stylized entertainment experience, not a survey-certified digital twin. Terrain, buildings, facade details, river levels and regional destination scenes include artistic reconstruction.

The Babylon cutover does not depend on finishing every future content phase. The current build is playable, but these enhancements remain separate follow-on work:

- Expand the continuous playable world across the full county and neighboring river communities.
- Complete vehicle/drive and audio parity.
- Add and validate complete local regional 3D Tiles payload streaming; no full 3D Tiles pack is currently mounted.
- Profile and tune performance and memory on physical desktop GPUs and iPhone Safari.

## Build, test and run locally

Requirements: Node.js 20+, Python 3.12+, and Chromium for browser acceptance.

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run build:babylon-preview
npm --prefix game run build
python -m pip install "playwright>=1.50,<2"
python -m playwright install chromium
python game/tests/browser_babylon_webgl2.py
```

The Pages package is written to `_site/`. The build includes an offline ZIP at `_site/downloads/River_Valley_Babylon_Offline.zip`. Extract the ZIP and serve its folder locally:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in a modern WebGL2 browser. Runtime assets are bundled locally. Browser saves remain on that device and are not cloud backups. The hosted site does not register a service worker.

## Project layout

- `game/babylon-preview.html` — production Babylon game shell.
- `game/babylon-preview/` — renderer bootstrap, scene composition, terrain, environment, gameplay, HUD, save storage and runtime modules.
- `game/reference/mount-vernon/` — source imagery, vectors, registration metadata and source receipts.
- `game/valley-scene/assets/` — retained regional GLB, terrain, imagery and geographic source assets; this directory is an asset workspace, not a separate renderer.
- `game/assets/` — local textures, models, icons and runtime assets.
- `game/tools/build_pages.py` — Babylon-only Pages and offline ZIP packager.
- `game/tests/` — Babylon runtime, gameplay, asset-admission and release-package tests.

See [the detailed game guide](game/README.md) for controls, activities, save behavior, asset provenance and known limitations.

## Geographic and licensing boundaries

Official-derived references are mixed with approximate terrain, buildings, river levels, wildlife and generated art. The game permits artistic reconstruction and does not claim survey, cadastral, navigation or engineering authority. Preserve source attribution, licenses and redistribution conditions for every imported asset. See [credits and data boundaries](game/CREDITS_AND_DATA.txt).
