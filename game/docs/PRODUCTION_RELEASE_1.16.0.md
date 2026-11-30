# Production release 1.16.0 — 2026-11-30

## Live deployment

| Item | Value |
| --- | --- |
| Main commit | `498b8e976873a0eeb29a47972844c4dffa13c162` |
| Pages workflow | [Build and deploy run 46452523479](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/actions/runs/46452523479) — **success** |
| Public game | https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/ |
| Offline ZIP | `/downloads/River_Valley_Babylon_Offline.zip` |
| Runtime | Babylon.js **9.37.2** only; Three.js removed from active production build/test/deploy |
| Backend | WebGPU preferred → WebGL2 fallback; WebGL1 disabled |

## Shipped

- Playable Mount Vernon-area stage: 3DEP-derived terrain, aerial imagery, downtown streets/buildings, detailed roofs, and vegetation instances
- Enterable courthouse and selected commercial interiors
- River Explorer (27-bone), Scout, wildlife, and river fish stage
- Fishing, farming, cooking, and hunting progression; six landmark quests; three IndexedDB save slots; seasons and weather
- Havok Physics V2 where WebAssembly SIMD is available, with deterministic gameplay fallback otherwise
- Babylon GUI HUD; hosted site does not register a service worker
- Node/Babylon regression tests and desktop/mobile Chromium WebGL2 acceptance on the packaged Pages build

## Remaining game-development work

These are gameplay/art expansion priorities, not certification or human-approval gates:

- Countywide continuous LOD4/LOD5 game-art coverage
- A complete local regional 3D Tiles/PMTiles payload and runtime streaming path; current catalog marker contains no binary payloads
- Full vehicle/drive and audio parity
- Further real-device frame-time, memory, and graphics-tier tuning for the family device mix

Approximate game-art placement and generated detail are permitted. No survey, cadastral, navigation, or engineering authority is claimed or required.

## Rebuild

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run build
python -m playwright install chromium
BABYLON_SITE_DIR=_site python game/tests/browser_babylon_webgl2.py
```
