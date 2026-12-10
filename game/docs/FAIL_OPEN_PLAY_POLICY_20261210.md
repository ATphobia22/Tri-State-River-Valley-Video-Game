# Fail-open play policy (GitHub Pages) — 2026-12-10

Target: https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/

**Rule:** Nothing optional may fail-closed against a player. The valley keeps running.

## What always plays

| Path | Behavior |
| --- | --- |
| WebGL2 available | Full 3D town |
| WebGL1 only | 3D at lowest quality rung + warning |
| No WebGL | **2D map mode** with quests, shop, minigames — page does **not** throw away the UI |
| Engine bootstrap error | Same 2D map mode (fail-open) |
| Havok / WASM SIMD missing | Deterministic collision / ground sampling |
| Optional Cesium ion pack fails admission | Pack **skipped**; town continues |
| Optional official 3D Tiles pack fails admission | `mountOfficialTiles` returns `null`; town continues |
| Per-layer geo fetch failure | Layer error recorded; other layers still mount |

## What may still throw (developer contracts only)

- Invalid GLB/KTX2 bytes when a caller **explicitly** validates a file
- Missing required function arguments in unit tests (e.g. `scene` required)
- Abort / supersede on tile controller lifecycle (expected control flow)

Those errors must be caught at product boundaries so Pages users never see a blank screen.

## Verification

```bash
npm --prefix game test
```
