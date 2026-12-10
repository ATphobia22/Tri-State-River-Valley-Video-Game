# Babylon.js production runtime — WebGL2 primary, WebGPU opt-in, WebGL1 low tier

This directory contains the Babylon.js 9.37.2 production runtime for the fictional River Valley family adventure. WebGL2 is the default backend. WebGPU is opt-in through `?renderer=webgpu`; WebGL1 is a last-tier compatibility fallback with reduced quality and a warning. The legacy Three.js source is inactive and is not part of the release artifact. This is game software, not a survey-certified digital twin.


## Rendering backend selection

`engine-bootstrap.mjs` probes WebGL2 before constructing the runtime. By default it creates a WebGL2 `Engine` directly. With `?renderer=webgpu`, it checks `WebGPUEngine.IsSupportedAsync` and attempts initialization before `Scene` construction; if that attempt fails, the partial WebGPU engine is disposed and WebGL2 is created. WebGL1 is attempted only when WebGL2 cannot be created, and the UI receives a low-tier warning. `?renderer=webgl2` explicitly selects WebGL2 for browser acceptance and troubleshooting.

The official [NASA-AMMOS 3D Tiles Babylon renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS/tree/master/src/babylonjs/renderer) is the selected adapter, but a local tileset is not currently mounted. Its documented constraints include right-handed scenes, one active camera, no `boundingRegion` support, and no I3DM/PNTS or hardware/thin-instance rendering. Do not claim complete 3D Tiles 1.1 coverage; mount only compatible, licensed game-art packs and keep the existing local terrain/building scene as the playable baseline.

## Current production arrangement

- Babylon.js is the sole runtime packaged and published by the production pipeline. Legacy Three.js source is retained but inactive and excluded from build/test/deploy artifacts.
- Babylon.js is the forward rendering/runtime target; dependencies are pinned in `game/package.json` and `game/package-lock.json`.
- The GitHub Pages build packages Babylon at the root, with `/game.html` and `/babylon-preview.html` aliases and a standalone offline ZIP.
- The full game includes source-linked regional scene loading, a first 1.6 km Babylon terrain patch from the existing 257 × 257 3DEP-derived heightmap, aerial-image draping, terrain-draped streets/buildings, artistic building masses, six locally bundled CC0 exterior town GLBs, deterministic LOD4 roof assemblies with hip/gable/parapet forms, fascia, gutters, dormers and rooftop fittings, LOD4-style instanced oak/sycamore/cottonwood roadside and riparian vegetation, articulated PBR deer/turkey/rabbit rigs, three animated underwater bluegill/channel-catfish/bass actors that visually respond to the canonical fishing round, a playable 27-bone River Explorer, an enterable Posey County Courthouse lobby/courtroom, a PBR civic square, and up to four enterable downtown bookstore/café/pizzeria/market-hall interiors paired with licensed local exterior assets. Interior props use local ambientCG CC0 PBR maps, thin-instanced book spines, room-specific counters, seating, ovens, displays and produce, collision-aware doorways, reversible exterior visibility and ordinary saved player positions. The Babylon controller now traverses a ±560 m local game-art region so imported downtown buildings at their source-derived placements are reachable; verified GLB footprints register rotated conservative collision bounds, and portal placement rejects all imported footprints. Existing saves that load inside a newly registered exterior can move outward rather than becoming trapped. The runtime also includes local media, a collision-free street-side downtown new-game spawn, responsive mobile controls, shared activity/progression rules and bounded verified-asset transport.
- Approximate elevations, footprint-derived dimensions, artistic registration and generated geometry are permitted for game presentation. They are not survey claims.
- Generated downtown facade batches now use local ambientCG CC0-1.0 Bricks097, Concrete049 and Wood099 color/normal/roughness maps with surface-normal-aware world-aligned UV projection. Five facade styles share three texture sets (nine GPU textures total); the desktop/mobile Chromium gate waits for all nine maps to decode before accepting the game. No runtime third-party texture requests are required.

## Game-art intake

The regional Posey GLBs require `KHR_draco_mesh_compression`. `draco-config.mjs` configures the pinned Babylon decoder from the matching `@babylonjs/core` package assets and Vite emits those files with the full game build; the runtime does not depend on the Babylon CDN for Draco decoding. Downtown GLB materials retain PBR lighting while only the imagery-draped county terrain uses an unlit material.

Use `game-art-admission.mjs` for mesh/texture/character art and `assessTilesetGameArt` for complete 3D Tiles packs. Art can be admitted without GCP, vertical-datum, survey registration, control points or human engineering approval. Require practical runtime usability, source/provenance, pack-wide content integrity and distribution-compatible licensing. Preserve separate scientific source-data validators; they do not control game-art admission.

The admission helper is a policy contract, not a replacement for verifying actual file bytes, licensing evidence or loader compatibility. The external town-art workflow (`.github/workflows/ingest-external-game-assets.yml`) re-fetches the publisher packages, checks redistribution terms, validates the imported model/material manifests and SHA-256 digests, rebuilds the full Babylon game, and commits only the imported asset bundle. The manifest creation timestamp is provenance metadata, not geographic registration or a survey-approval gate. `asset-transport.mjs` verifies complete GLB/KTX2/PMTiles/tileset bytes against a supplied SHA-256 and size, with bounded same-origin requests. The NASA AMMOS adapter requires a pack-wide receipt and does not itself hash every child tile. A digest proves byte identity only, not geographic accuracy or ownership. The first terrain patch uses relative heights around the courthouse, preserves the source manifest's 8.4% inpainted-cell note, and makes no vertical-datum or survey claim.

## Opt-in runtime performance profiling

Append `?profile=1` to the Babylon route (for example, `/babylon/babylon-preview.html?profile=1`) to enable local runtime profiling. The browser exposes `window.__RIVER_BABYLON_QA__.capturePerformance()` for an on-demand snapshot containing bounded frame-time, render-time, active-mesh evaluation, physics, draw-call, shader-compilation and scene-object metrics, including rolling p50/p95 summaries. The default 240-sample window is held in page memory and discarded when the page closes.

GPU frame time is reported only when the browser and driver expose a usable timer-query result; `null` means unavailable, not zero and not a CPU-time estimate. Software Chromium results are regression evidence, not a substitute for physical desktop GPU or iPhone Safari measurements. Profiling is disabled during ordinary play and does not upload telemetry.

## Developer workflow

From `game/`:

```sh
npm ci
npm test
npm run build:babylon-preview
npm run build
```

The suite includes Node regression tests and repository CI browser tests. Verify the current commit's workflow runs and actual Pages gameplay before calling a release complete.

## Migration completion criteria

1. Maintain pinned Babylon.js 9.37.2 with WebGL2 as the default backend, opt-in WebGPU, and WebGL1 as a warned lowest-tier fallback.
2. Expand 3D world presentation beyond the first enterable courthouse room and civic square: more enterable downtown interiors, detailed civic/commercial building variations, countywide vegetation, additional wildlife species and higher-detail skinned animal/character GLBs. Current deer/turkey/rabbit wildlife models are procedural hierarchical-transform rigs, not skinned animal GLBs.
3. Preserve fishing, farming, cooking, hunting, quests, inventory/progression and local saves with full gameplay parity.
4. Use adaptive LOD, instancing, KTX2/Meshopt, H3, PMTiles and the official NASA AMMOS Babylon 3D Tiles adapter where they demonstrably improve the shipped game.
5. Validate desktop/mobile browser stability, rendering, interaction, asset licensing/integrity, load time and memory budgets.
6. Keep Three.js inactive and excluded from shipped artifacts; continue parity expansion and verify each main-branch Pages deployment.

No deleted issue is required or recreated. No survey authority, regulatory certification or geographic accuracy guarantee is claimed.
- The downtown building-art pass now adds deterministic LOD4 roof assemblies (gable, hip, shed, flat and parapet), a closed local PBR roof-material palette, and bounded rooftop HVAC/chimney details. Roof form and height remain artistic game geometry, not building-record or survey claims.

- Downtown street context is now rendered as bounded 3D terrain-draped asphalt corridors with class-based artistic widths, paired concrete sidewalks, raised curb/gutter edges and dashed markings on numbered routes. The road surface uses the locally bundled ambientCG Asphalt033 CC0 color/normal/roughness maps; sidewalks and curbs reuse the local Concrete049 maps. Source centerlines remain the alignment input and vegetation-clearance guide, but are no longer the visible street surface. Road widths are game-art estimates, not measured right-of-way or engineering dimensions.
- The downtown street pass now adds bounded project-original 3D streetlights with warm emissive lenses, red fire hydrants and green street-name sign assemblies along named Indiana GIO road corridors. Placement is clipped to the local game radius, sampled against the relative terrain surface, alternated across sidewalk sides and capped by explicit feature/vertex budgets. The dimensions and placement are artistic presentation estimates; no right-of-way or engineering claim is made.

- Downtown intersections now receive bounded zebra-crosswalk geometry, sloped sidewalk curb cuts, raised tactile warning-pad dots and painted parallel-parking stall boundaries. Crosswalk placement is derived from intersecting local road centerlines with a spatial grid, deduplicated by intersection and limited to the nearest game-area intersections; parking is generated only on eligible named local streets. All dimensions remain artistic estimates, and geometry has explicit intersection, feature and vertex budgets.


## Babylon Physics V2 — Havok

The full Babylon game now initializes the pinned `@babylonjs/havok@1.3.14` MIT runtime from the npm bundle; it does not fetch a physics engine from a CDN. WebAssembly SIMD is feature-tested before initialization. Browsers without SIMD retain the existing deterministic game movement, collision and terrain-grounding path instead of failing to boot (Havok's web build requires SIMD; the documented iOS baseline is 16.4).

The physics scene uses one static mesh collider for the relative-height terrain, a bounded set of low-poly static boxes for imported town-building footprints, and a dynamic rigid-body fishing bobber colliding with a small water-surface game-art proxy. These are gameplay collision approximations, not engineering or survey geometry. On WebAssembly-SIMD-capable browsers, player movement is driven by Babylon's Physics V2 `PhysicsCharacterController` swept capsule (3 m height, 0.8 m radius); the canonical adventure state still owns save/progression and validates resulting positions. Interior portal transitions recreate the capsule at the destination. Browsers without SIMD retain the deterministic movement and collision path. The capsule uses a 38° game-art slope threshold and a 0.32 m arcade step-up attempt; the Node Havok integration test exercises a 0.28 m curb step separately from tall-wall blocking/sliding. The CI browser acceptance has exercised slope traversal, a 0.28 m curb step, tall-wall blocking, wall sliding and collision recovery in desktop- and mobile-sized Chromium sessions. Physical iOS/Android device qualification remains separate; these settings are game-art tuning, not building-code or accessibility dimensions.

- The downtown streetscape now adds readable, locally rendered street-name text faces over the existing batched green sign boards, plus bounded three-aspect 3D traffic signal heads at deduplicated road intersections. Signal poles, arms, housings and red/amber/green lenses are terrain-positioned and merged into a small number of meshes; text sign and signal layers remain independently disposed with the street-context stage. Road names and intersection placement are presentation inputs only, not official traffic-control or wayfinding claims.


## Cinematic lighting and time of day

The full Babylon game uses a shared, adaptive lighting rig: ACES tone mapping, quality-tier exposure/contrast, exponential-squared atmospheric depth, a warm late-afternoon sun, and a low-intensity cool night state. The rig follows the existing saved gameplay hour (16:00 / 21:00), scales its vignette and fog budget with the selected graphics quality, and restores the scene's prior image-processing and fog settings when disposed. It is presentation-only and does not alter gameplay time, source data, or geographic claims. The Node regression test uses Babylon's NullEngine to verify the actual light and scene configuration without requiring a GPU.
