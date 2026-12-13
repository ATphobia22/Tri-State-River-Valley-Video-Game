# Live full wiring — 2026-12-13

## Live on main now

| Piece | Status |
| --- | --- |
| `visual-ambition.mjs` | All layers allowed; production target **high** |
| `quality.mjs` | Default high; demote only software/very-weak GPUs |
| `tiles-streaming-lod.mjs` | Finer SSE defaults (`errorTarget` 8) |
| `open-world-view.mjs` | Bookmarks, layers, permalinks |
| `official-geostream.mjs` | Fail-open official 3D Tiles + `setLodDetailM` |
| `main.js` | Live entry: engine fail-open → 2D map; geo-stage; all layers; LOD radii |
| HTML quality select | **High detail** selected |

## Pages

Deploy is driven by CI. After green `babylon-production` / deploy workflow, site updates at:

https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/

## Full main body

A complete pre-split `main.js` (~37k, hero/HUD/physics/adventure) is staged in the project workspace as `artifacts/main-live-FULL.js` (and `main-cebefe-GOOD.js`). Replacing the thin entry with that file restores fishing, hero, full HUD, and physics QA hooks used by the browser suite.

## CI note

Browser suite should load with `?quality=medium` so high visual defaults do not time out under SwiftShader.
