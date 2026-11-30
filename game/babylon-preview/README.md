# Babylon.js production runtime (WebGL2 default, opt-in WebGPU)

This directory is the **production** River Valley family-adventure renderer: **Babylon.js 9.37.2**, WebGL2 by default, WebGPU when explicitly selected/supported per `engine-bootstrap.mjs`. It is entertainment game software, **not** a survey-certified digital twin.

**Three.js is retired** from the GitHub Pages homepage (PR #127 era). Do not document Three as the live production baseline.

## Rendering backend

`engine-bootstrap.mjs` selects the engine **before** constructing a `Scene`. WebGL1 is disabled. Use `?renderer=webgl2` only for troubleshooting when WebGPU is the experiment path in a given build.

The [NASA-AMMOS 3D Tiles Babylon adapter](https://github.com/NASA-AMMOS/3DTilesRendererJS/tree/master/src/babylonjs/renderer) may load a **local, complete, licensed** tileset as game art. Constraints include right-handed scenes, one active camera, limited tile types. **No regional production tileset is mounted by default.** Incomplete catalogs that reference missing GLBs must not report a usable streamed world (see PR #128).

## Shipped playable content (approximate game art)

- ~1.6 km terrain from 257×257 3DEP-derived heights, aerial drape, streets, building masses, LOD4-style roofs, instanced vegetation
- Enterable courthouse and selected downtown interiors; 27-bone River Explorer; wildlife and river fish stages
- Canonical fishing/farming/cooking/hunting rules, local saves, mobile controls
- Havok Physics V2 (SIMD) or deterministic movement fallback
- Cinematic lighting rig (ACES, quality-tier exposure, day/night from saved hour)

Elevations, footprints, and placements are **artistic**. They are not survey, ROW, or building-code claims.

## Optional libraries (not “world complete”)

| Library | Use |
| --- | --- |
| `h3-js` | Cell budgets / scatter hashing research |
| `pmtiles` | Optional offline tile archives |
| `3d-tiles-renderer` | Optional AMMOS path when a full pack exists |

## Performance checklist

1. Quality presets via `quality.mjs` (hardware scaling, shadow maps, terrain resolution).
2. `freezeWorldMatrix()` on static architecture.
3. Thin instances for trees/props; dispose instance buffers on unload.
4. Bounded Havok static building colliders; mesh collider for terrain only.
5. Draco decoder from pinned `@babylonjs/core` assets (Vite-emitted), never CDN.
6. Prefer texture atlases / shared ambientCG sets to limit GPU texture count.

## Developer commands

```sh
cd game
npm ci
npm run test:babylon-preview
npm run build:babylon-preview
```

## Migration / parity backlog (issue #96)

- Expand LOD4 exteriors and LOD5 enterable heroes across more parcels
- Finish quest/save/season/Scout increments (PR #129) under current main
- Vehicle, full audio, and continuous county streaming **only** when real packs + CI evidence exist
- Keep scientific geographic validators **separate** from game-art admission
