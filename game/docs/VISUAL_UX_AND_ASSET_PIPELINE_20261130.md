# Visual UX and rendering asset pipeline — 2026-11-30

## Product direction

The player-facing interface is a family adventure, not an engineering dashboard. Keep technical diagnostics, terrain metrics, asset hashes, physics tuning and renderer selection out of ordinary player screens. Present a cinematic title menu, concise settings, a keyboard/touch control guide, a compact in-world adventure panel, and a visual library that clearly distinguishes shipped content from catalogued candidates.

## Implemented in this change

- Full-screen title/pause menu with Explore/Resume, Settings, How to Play, and World & Art Library.
- Keyboard focus containment for the menu, native modal settings/help/library dialogs, Escape-to-pause, reduced-motion support and visible focus styling.
- Responsive in-world Valley Journal drawer; on small screens it starts collapsed and the existing directional pad, sprint, jump, interact and day/night controls remain available.
- Graphics presets retain the production quality.mjs contract but use player language: Performance, Balanced, High detail, Ultra and Cinematic.
- The help overlay is grounded in playable.mjs: WASD or arrows, Shift, Space, E and T. Touch actions remain the existing pointer-captured movement controls.
- Material library lists the active ambientCG CC0 PBR sets: Bricks097, Concrete049, Wood099 and Asphalt033. The swatches are illustrative UI samples, not screenshots or alternate texture assets.
- Environment library documents the actual shipped Ohio River, Posey County terrain, Mount Vernon downtown, courthouse/interiors and woodland/wildlife scene systems.
- External sources are labelled discovery candidates. Kenney, Quaternius, Poly Haven and ambientCG links do not imply that every linked pack has been downloaded or integrated.

## Rendering engine research and decision

| Candidate | Verified strengths | Project decision |
|---|---|---|
| Babylon.js 9.37.2 | Existing runtime; WebGPU preference with WebGL2 fallback; PBR, animation, Havok Physics V2, scene graph, procedural meshes, shader/material tools and profiling | Sole production game renderer |
| Three.js | Flexible low-level rendering and ecosystem for isolated shader/geometry experiments; project legacy runtime is inactive | Do not ship a second scene/runtime |
| PlayCanvas | WebGPU/WebGL2, PBR, animation, input, physics and editor workflows; useful benchmark for browser-first asset authoring | Reference/benchmark only |
| CesiumJS | Geospatial streaming and 3D Tiles at large regional scales | Optional world-data streaming complement; not gameplay/UI renderer |

Babylon official docs: https://doc.babylonjs.com/setup/support/webGPU/ and https://doc.babylonjs.com/setup/support/webGL2/
Three.js WebGPU renderer: https://threejs.org/docs/#api/en/renderers/webgpu/WebGPURenderer
PlayCanvas engine: https://developer.playcanvas.com/user-manual/engine/ and graphics: https://developer.playcanvas.com/user-manual/graphics/
CesiumJS platform and 3D Tiles: https://cesium.com/platform/ and https://cesium.com/learn/3d-tiling/

No public engine benchmark should be treated as a universal winner. Benchmark equivalent scenes, asset packs, camera paths, device/browser combinations and quality settings using the project's bounded profiler; record p50/p95 frame time, shader warm-up, draw calls, active meshes, GPU time when available, memory and first-interaction time. Use physical iPhone Safari and desktop GPU runs for release evidence.

## Asset and materials pipeline

1. Keep source masters and provenance in the external catalog; only promote assets after exact-pack licensing, SHA-256, GLB parsing, scale/origin, material, rig/clip and runtime checks.
2. Normalize approved models to glTF 2.0/GLB with metallic-roughness PBR. Keep albedo/base color in sRGB; normal, roughness, metallic and occlusion data linear.
3. Produce KTX2/Basis texture variants and compare actual target GPU transcodes. Prefer UASTC for normal/packed data and high-detail maps; use ETC1S selectively for color maps where visual comparison passes. Keep PNG/JPEG fallback only when the loader/browser contract requires it.
4. Evaluate Meshopt and Draco per asset. Do not stack compression blindly; measure transfer bytes, decode time, GPU upload and runtime memory.
5. Use shared PBR material families and world-aligned/triplanar projection where appropriate. Bake high-frequency detail into maps; reserve geometry for silhouette, collision and animation.
6. Stream terrain/world tiles with parent coverage retained until children are decoded and ready. Use camera-distance LOD, frustum/horizon culling, instancing, vegetation density budgets and deterministic placement.
7. Build seasonal atmosphere with the existing lighting rig and local procedural VFX: sun/time-of-day, fog, sky, wind-sway vegetation, water surface response, rain/mist and wildlife animation. Any new simulation must be bounded and dispose cleanly.

Khronos references: https://www.khronos.org/gltf/ ; https://www.khronos.org/gltf/pbr/ ; https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md ; https://github.com/KhronosGroup/glTF-Validator

## Physics and animation guardrails

The visual pass must preserve the existing Havok/deterministic fallback behavior and the tested slope, curb-step, tall-wall, slide and collision-recovery contracts. Visual polish may add animation-driven foot planting, grounded locomotion blending, wind/water response and non-gameplay rigid-body props, but must not change the authoritative player movement/save state or introduce decorative colliders that obstruct routes. Any added collision geometry must be bounded, named, layer-owned, tested on desktop/mobile and disposed with its stage.

## Remaining production gates

- Browser screenshot review of title menu, settings, library, desktop HUD and mobile controls at real device pixel ratios.
- Run Node suite including test-babylon-visual-ux.cjs, production build, desktop/mobile Chromium WebGL2 browser tests and live Pages QA.
- Verify actual WebGPU device rendering separately from SwiftShader/WebGL2 fallback.
- Validate keyboard focus, Escape behavior, touch pointer release, reduced-motion and settings on physical iOS Safari.
- Continue asset admission as discrete batches; do not bulk-install every catalogued pack.
