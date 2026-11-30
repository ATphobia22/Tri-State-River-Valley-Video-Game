# Production release 1.16.0 — 2026-11-30

## Evidence of live deployment

| Item | Value |
| --- | --- |
| Main tip at packaging | `4d8fb781f6ff453b11051ef1e2ece55bfdc75684` |
| Pages workflow | [Deploy run 668](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/actions/runs/46437747055) **success** |
| Public game | https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/ |
| Offline ZIP | `/downloads/River_Valley_Babylon_Offline.zip` |
| Runtime | Babylon.js **9.37.2** only (Three.js removed from pipeline) |
| Backend | WebGPU preferred → WebGL2 fallback; WebGL1 disabled |

## Shipped in production

- Local Mount Vernon–area playable stage: 3DEP-derived terrain, aerial drape, downtown streets/buildings, LOD4-style roofs, vegetation instances
- Enterable courthouse + selected commercial interiors
- River Explorer (27-bone), Scout, wildlife, river fish stage
- Fishing / farming / cooking / hunting rules; six landmark quests; three IndexedDB save slots; seasons/weather
- Havok Physics V2 when WASM SIMD available; deterministic fallback otherwise
- Babylon GUI HUD; no service-worker register on hosted site
- CI: Node Babylon tests + desktop/mobile Chromium WebGL2 acceptance on Pages package

## Explicitly **not** shipped (issue #96 backlog)

- Countywide continuous LOD4/LOD5 coverage of all parcels
- Deployed regional 3D Tiles / PMTiles binary stream (catalog is metadata-only)
- Full vehicle/drive + complete audio parity
- Physical iPhone Safari / Windows GPU certification (CI uses software WebGL Chromium)
- Survey-certified geometry (never claimed)

## Operator commands

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
npm --prefix game run build
python -m playwright install chromium
BABYLON_SITE_DIR=_site python game/tests/browser_babylon_webgl2.py
```

After merging this release branch, confirm a green **Deploy River Valley Babylon.js Production Release** run on `main` before announcing the version string to players.
