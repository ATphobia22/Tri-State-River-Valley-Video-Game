# River Valley game guide

## Runtime and release

The production game is built with **Babylon.js 9.37.2**. GitHub Pages publishes one Babylon runtime at the site root and aliases it at `game.html` and `babylon-preview.html`. The release pipeline does not compile or publish a second renderer. The legacy Three.js game and compiled regional viewer have been removed; regional GLBs and source datasets remain available for Babylon.

WebGPU is preferred. Unsupported or failed WebGPU initialization is disposed before WebGL2 fallback, and WebGL1 is disabled. Babylon modules, Havok WASM, Draco/KTX2 decoders, models and textures are bundled locally by Vite. No gameplay runtime script is loaded from a CDN.

The production Pages build also creates `downloads/River_Valley_Babylon_Offline.zip`. Extract it and serve the folder with `python3 -m http.server 8000`; then open `http://localhost:8000/`. Browser saves are local to the device and browser profile. The hosted site intentionally does not register a service worker.

## Gameplay

The Babylon game provides:

- River Explorer and Scout, character movement, camera controls and jump.
- Landmark discovery and regional destination progression.
- Fishing, farming, harvesting, cooking, hunting and wildlife interactions.
- Seasonal and day/night presentation, weather and local environment layers.
- Downtown/courthouse geometry, readable street signs, traffic signals and enterable interiors.
- Three local save slots with IndexedDB-first storage and migration from the earlier localStorage format.

Controls are shown in the game HUD. Keyboard and pointer controls are available on desktop; touch controls are provided for mobile layouts. The exact input mapping may vary with the active gameplay mode.

## World and assets

The Babylon scene combines a local 3DEP-derived terrain patch, source aerial imagery and a 2025 Indiana GIO leaf-on overlay, regional Posey County and Ohio River GLB assets, detailed downtown building proxies and facade materials, the project-original courthouse, the River Explorer rig and procedural wildlife.

The regional asset workspace at `valley-scene/assets/` retains terrain, GLB models, roads, parcel and building footprints, water geometry and source imagery for integration into Babylon. It is not a separate published renderer. Source records and licenses remain attached to imported assets.

The current scene is an artistic game world, not a survey-certified digital twin. Facade details, building heights, river levels and some regional destination geometry are illustrative.

## Current limitations

The Babylon production cutover is in place; it does not claim every future regional or gameplay phase is complete.

- Continuous playable terrain and detailed content across all of Posey County and adjacent river communities remain in progress.
- Full vehicle/drive and audio parity remain follow-on work.
- No complete regional 3D Tiles payload pack is currently mounted.
- Physical desktop GPU and iPhone Safari performance/memory profiling remains to be completed.
- Local saves are not synchronized to the cloud or shared across devices.

## Build and test

Requirements: Node.js 20+, Python 3.12+, and Chromium for browser tests.

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run build:babylon-preview
npm --prefix game run build
python -m pip install "playwright>=1.50,<2"
python -m playwright install chromium
python game/tests/browser_babylon_webgl2.py
```

The Pages package is generated at `_site/`. The release packaging tests also verify that the output does not contain the retired renderer, legacy source directories or remote script dependencies.

## Data and licensing

See [CREDITS_AND_DATA.txt](CREDITS_AND_DATA.txt). This project is an entertainment game. Preserve original source metadata and license conditions, and do not represent approximate game geometry as survey, engineering or cadastral authority.
