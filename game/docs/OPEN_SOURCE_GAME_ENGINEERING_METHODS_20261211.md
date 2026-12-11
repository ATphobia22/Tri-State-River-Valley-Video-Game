# Open-Source Game Engineering Methods Applied to the River Valley Game

**Research and implementation date:** 2026-12-11  
**Repository scope:** `ATphobia22/Tri-State-River-Valley-Video-Game` only  
**Renderer:** Babylon.js 9.37.2, WebGL2 primary, WebGPU opt-in, local Havok Physics V2 WASM

## Engineering decisions

The goal is a complete, detailed local game world on capable hardware without making world availability depend on GPU class. The renderer adapts the representation and cost of the world; it does not remove required world layers, gameplay systems, or interactions to meet a frame budget.

| Production concern | Applied design in this repository |
|---|---|
| World availability | All registered world layers are visible by default. Quality changes do not toggle terrain, buildings, river, vegetation, courthouse, interiors, or the optional tiles layer. |
| Quality initialization | High is the normal visual target. Renderer capability detection may start weak/software devices at a lower rung; the quality governor receives the same initial rung the renderer actually applies. |
| Adaptive quality | Existing 11-rung governor and hysteresis remain the single authority. It adjusts hardware scale, shadow workload, terrain/vegetation density, texture detail and tile budgets rather than failing to boot or hiding the world. |
| Buildings | Mount Vernon's 4,429 footprint records are represented with archetype geometry, thin-instance batches, spatial tiles, worker-built far shells and a main-thread fallback. Near detail transitions to cheaper shell geometry; source records remain represented. |
| LOD semantics | An explicit `null` cull LOD is retained as Babylon's stop-drawing band. Omitted LOD entries are treated as absent rather than conflated with explicit null. |
| Terrain textures | NAIP aerial maps retain JPEG as the guaranteed immediate/failure fallback. Optional high and low UASTC KTX2 variants are generated at build time, verified, self-hosted and selected using the adaptive quality rung. |
| Texture memory | Texture residency estimates are bounded and the budget's `{ok}` result is checked correctly. Reservations are released on replacement; pending and resident textures are disposed on teardown. |
| Physics/runtime | Havok WASM is loaded locally. Emscripten's `scriptDirectory` is used as the authoritative base for `locateFile`, avoiding the wrong URL when Vite splits the wrapper and package loader. A deterministic gameplay fallback remains for browsers without the required SIMD capability. |
| Optional regional tiles | The layer and adapter are wired fail-open. Unavailable, unverified or unlicensed optional tile packs do not block the playable local town. The current runtime does not claim a countywide tileset is mounted. |

## Research references and transferable methods

### Open-source games and terrain systems

- [Veloren](https://github.com/veloren/veloren) — real-time open-source game with terrain LOD, horizon-map distant representation and configurable view distance. Useful source examples: [LOD scene](https://github.com/veloren/veloren/blob/754dc94c/voxygen/src/scene/lod.rs), [terrain meshing](https://github.com/veloren/veloren/blob/754dc94c/voxygen/src/mesh/terrain.rs), and [LOD terrain render pipeline](https://github.com/veloren/veloren/blob/754dc94c/voxygen/src/render/pipelines/lod_terrain.rs). Applied principle: full-resolution near geometry transitions to a cheaper far representation; distant quality is a representation choice, not missing world data.
- [Godot Voxel by Zylann](https://github.com/Zylann/godot_voxel) — variable-LOD octree streaming, asynchronous chunk meshing, worker queues and transition stitching. Applied principle: keep streaming bounded, produce coarse data first, avoid doing all mesh work on the main thread, and preserve seam continuity. Godot APIs are not copied into Babylon.
- [Luanti](https://github.com/luanti-org/luanti) — open voxel-world implementation with chunk-based mesh construction and draw-call reduction work. Applied principle: batch geometry by region/material and validate batching against the actual content and GPU rather than assuming one universal win.
- [Babylon AssetScattering](https://github.com/BarthPaleologue/AssetScattering) — thin-instance scattering approach for large counts of static vegetation. Applied principle: use instance buffers for repeated static scenery rather than creating a separate mesh/material draw for every tree. Interactive/collidable objects remain individually addressable where gameplay needs them.

### Babylon.js and Khronos implementation guides

- [Babylon scene optimization](https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene/) — freeze static world matrices/materials, reduce draw calls, use instances, and profile scene/engine work. Existing terrain and static render geometry already use frozen transforms where safe; the restored building renderer uses thin-instance batches.
- [Babylon mesh LOD](https://doc.babylonjs.com/features/featuresDeepDive/mesh/LOD) — distance and screen-coverage LOD levels, including the explicit null stop-drawing level. The implementation preserves null cull entries instead of accidentally dropping the far-cull band.
- [Babylon thin instances](https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/thinInstances) — GPU-friendly repeated mesh representation. Used by the restored Mount Vernon building renderer for archetype walls, roofs and distant shells.
- [Babylon HDR environment textures](https://doc.babylonjs.com/features/featuresDeepDive/materials/using/HDREnvironment) — prefiltered environment maps and irradiance for physically based reflections and ambient response. The project's current facade/road materials use local PBR maps, but the repository does not currently contain an authored `.env`/HDR environment asset wired to `scene.environmentTexture`. This remains an asset/integration gap; the current sun/sky and direct lighting are not represented as full HDR image-based lighting.
- [Babylon KTX2 compression](https://doc.babylonjs.com/features/featuresDeepDive/materials/using/ktx2Compression) — self-hosted Basis/KTX2 transcoding with hardware-supported compressed formats. This build uses UASTC 4x4 for high-quality NAIP color imagery, generates mipmaps, and keeps JPEG immediately available as a fallback. UASTC is chosen for detail retention; Zstd reduces transfer bytes but does not by itself reduce decoded GPU residency.
- [Khronos KTX-Software](https://github.com/KhronosGroup/KTX-Software) — pinned v4.4.2 command-line encoder/validator in CI. The exact package checksum is verified before installation. The legacy `toktx` tool is used by the current NAIP build script; upgrading KTX-Software requires verifying CLI compatibility because newer releases may change/remove legacy tools.

### Research papers and technical methodology

- [Six Ways to Draw Vangers with WebGPU: Real-Time Rendering of Editable Multi-Layer Height Fields](https://arxiv.org/abs/2608.17390) (2026) — evaluates several terrain representations against the same heightfield data and camera. Its results reinforce that geometry, GPU memory and CPU memory must be compared together; no single terrain representation is universally best. Applied methodology: keep the current terrain grid until an identical-data, identical-camera benchmark on representative devices proves a replacement is better.
- [Magpie: Real-Time World Renderer for Interactive Games](https://arxiv.org/abs/2608.27168) (2026) — explores separating deterministic simulation/gameplay state from generated rendering output. Applied principle: keep game state, collision and player interaction authoritative even when rendering detail changes. This is an architectural reference, not a drop-in Babylon dependency.
- Neural texture compression, Gaussian-splat rendering and learned scene reconstruction remain research candidates. They are not enabled in the production path because the present browser/WebGL2 decoder, authoring, memory, and deterministic-interaction requirements have not been demonstrated for this game.

### Production QA and profiling practices

- Use a repeatable scene, camera, content set, quality preset and device class for every comparison. Record CPU frame time, GPU frame time where timer queries are available, active meshes, draw calls, triangles, texture residency estimates, asset load latency and input-to-frame response.
- Do not add `gl.finish()` to normal rendering to obtain timings; use asynchronous GPU timer queries when supported and label CPU submission time separately from GPU execution time.
- Treat WebGL unpack, pixel-store and sampler parameters as stateful global rendering state. A render pass that changes upload state must restore the state it owns before another system uploads or samples textures. Skip zero-length GPU buffer updates rather than allowing stale buffer contents to stand in for valid geometry.
- Use paired measurements and repeated samples, not one FPS screenshot. Compare median and tail frame times, warm/cold loads, memory growth and context restoration. Retest on physical desktop and mobile GPUs; software rendering is useful for correctness but not representative of mobile performance.
- Unity Profiler/Frame Debugger concepts are transferable for CPU/GPU breakdown and render-pass inspection, but this repository is a Babylon.js web game and does not import Unity runtime or editor dependencies.
- Postman API test workflows are not applicable to the local renderer unless a game-owned network API is introduced. There is no artificial service or API backend added merely to use an API testing tool.

## Existing performance evidence and release criteria

The repository's [performance record](../docs/PERF.md) contains a headless Chromium/SwiftShader baseline of **414 draw calls, 497,916 triangles, 435 active meshes and 111.3 ms frame time**, with zero page errors and zero failed asset requests in that recorded run. This is a software-rendering diagnostic baseline, not a physical GPU result, a mobile acceptance result, or a claim of 60 FPS. The relatively high draw/triangle counts make regional batching, tile culling and shell reuse ongoing priorities.

A release is accepted only when:
1. Game unit and contract tests pass without disabling or weakening meaningful assertions.
2. The Babylon production bundle and root GitHub Pages/offline package build.
3. Chromium verifies actual WebGL2 renderer initialization, local Havok initialization where SIMD is supported, player capsule attachment, loaded local geography, HUD and persistence.
4. Browser evidence is inspected for startup/physics/geography failures; software-WebGL results are labelled accordingly.
5. Deployment completes and the published Pages URL is checked for the new runtime/version.
6. Physical desktop and iPhone/iPad Safari performance is tested separately before claiming device-specific frame-rate targets.

## Known data and asset limits (do not overclaim)

- The present fully integrated playable geographic stage is the local Mount Vernon world. Regional/countywide streaming is not complete merely because the optional tiles layer and renderer adapter exist.
- Current geospatial elevation is a game-art/terrain proxy. It is not a certified survey surface, authoritative vertical datum or engineering-grade elevation claim.
- Optional 3D Tiles content is accepted only after license and integrity checks. Missing/unapproved content is ignored without blocking the local world.
- KTX2 is an optional generated build artifact. If the encoder is unavailable or an individual image fails validation, the JPEG path remains the playable fallback.
- Full HDR image-based lighting remains incomplete until a licensed, authored and tested `.env`/HDR asset is added and wired. PBR material maps alone do not constitute HDR IBL.

## Source implementation map

- Runtime and visual governor: `game/babylon-preview/main.js`, `visual-ambition.mjs`, `quality.mjs`, `environment-coordinator.mjs`
- World layers/bookmarks: `open-world-view.mjs`
- Building tiles/worker LOD: `mv-buildings.mjs`, `tile-buffers.mjs`, `tile-streamer.mjs`, `tile-builder.worker.mjs`
- Terrain/imagery: `mv-terrain.mjs`, `mv-world.mjs`, `texture-stream.mjs`, `tools/build_ktx2_naip.py`
- Material and quality wiring: `geo-stage.mjs`, `facade-materials.mjs`, `mesh-lod.mjs`
- Tileset admission/streaming: `official-geostream.mjs`, `tiles-streaming-lod.mjs`
- Local decoders and physics: `decoders.mjs`, `physics-runtime.mjs`
- Acceptance: `tests/test-babylon-*.cjs`, `tests/browser_babylon_webgl2.py`, `.github/workflows/deploy-pages.yml`
