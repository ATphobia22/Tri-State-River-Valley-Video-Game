# River Valley — A Family Adventure

[**Play now (Babylon.js production)**](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/) · [Offline ZIP](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/downloads/River_Valley_Babylon_Offline.zip) · [Game guide](game/README.md) · [Release 2.0.0 notes](game/docs/PRODUCTION_RELEASE_2.0.0.md)

Family-friendly 3D browser adventure inspired by **Mount Vernon, Posey County, Indiana** and the Ohio–Wabash River Valley. Play as River Explorer with Scout; fish, farm, gather at The Gathering, shop at Tuckers Sporting Goods, train Scout on the trail, hunt, and explore downtown and river landmarks. Shared family coins, skills and equipment persist across minigames in each save slot. Progress saves locally in the browser.

| | |
| --- | --- |
| **Version** | **2.0.0** (`game/package.json`) |
| **Runtime** | **Babylon.js 9.37.2** only |
| **Graphics** | WebGL2 primary · WebGPU opt-in · WebGL1 low-tier fallback |
| **Physics** | Havok V2 when WASM SIMD is available |
| **Three.js** | **Removed** from production build, test, and deploy |
| **Pages deploy** | [Deployment history and status](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/actions/workflows/deploy-pages.yml) |

> **Not a survey product.** Approximate game-art placement is intentional. No cadastral, navigation, or engineering authority.

## Play

| Route | URL |
| --- | --- |
| Production root | https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/ |
| Same bundle | `/game.html`, `/babylon-preview.html` |
| Offline | Download ZIP → extract → `python3 -m http.server 8000` |
| Minigame hub | `/auto-3d-city-builder/` |

Hosted site does **not** register a service worker. Use the offline ZIP for air-gapped play.

## What is in the production build

- Playable local stage: terrain, imagery, streets, buildings, interiors, vegetation
- Six quest landmarks, three save slots, seasons/weather, Scout, homestead
- Fishing, wildlife tracking, farming and The Gathering cooking minigames
- Walk-up Tuckers Sporting Goods storefront and UI shop with shared-wallet gear, skill upgrades and pantry items
- Shared save-slot progression and equipment effects across minigames
- Desktop + phone-sized Chromium acceptance in CI

## What is **not** claimed

- Complete countywide LOD4/LOD5 city model
- Live regional 3D Tiles stream (`tiles/mount-vernon` is catalog-only / not deployed)
- Physical-device performance certification from CI alone
- H3 / PMTiles / AMMOS deps ≠ a deployed continuous region

Epic tracking remaining world expansion: [issue #96](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/issues/96).

## Develop

```bash
npm --prefix game ci
npm --prefix game test
npm --prefix game run build
```

Node 22 + Python 3.12 recommended. Playwright Chromium for browser gates.

## Architecture

```text
game/babylon-preview/*  →  Vite  →  dist-babylon  →  build_pages.py  →  _site/
                                                                    →  GitHub Pages
```

## License

`UNLICENSED`. Public repository ≠ permission to redistribute original assets.
