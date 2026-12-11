# Visual ambition (game only) — 2026-12-11

**Rule:** Architecture never refuses layers, materials, particles, water, sky, or town detail. The player is never left with a blank page. Adaptive quality may step down under **measured** frame pressure only — never as a permanent design gate.

## Production target

| Setting | Value |
| --- | --- |
| Default graphics preset | **High detail** |
| Ladder rung | 4 (`lodDetailM` ~1800) |
| Ceiling (menu) | Cinematic (rung 0) |
| Domain layers | All on by default |
| 3D Tiles SSE bias | Finer (`errorTarget` lower at high detail) |
| Materials / textures | Full PBR near; far shells may freeze/drop bump only for LOD |

## LOD stack (still active — for performance, not content bans)

- Babylon `addLODLevel` distance + optional screen coverage
- Town tile thin-instance detail vs shell
- AMMOS 3D Tiles `errorTarget` + LRU sized from `lodDetailM`
- Far materials: freeze / no bump / one light
- Texture anisotropy hints for paint & skin

## Never

- Permanent “this layer is not allowed”
- Fail-closed admission that blocks the whole town
- Blank screen when an optional pack is missing

## Module

`game/babylon-preview/visual-ambition.mjs` — `enableAllDomainLayers`, `preferVisualRung`, `VISUAL_AMBITION_POLICY`
