---
name: river-babylon-rendering
description: Extend and verify Babylon.js rendering, regional assets, gameplay and browser performance in the River Valley family game. The production runtime is Babylon.js; do not add a legacy renderer.
---

The production entry is `game/babylon-preview.html`, which loads `game/babylon-preview/main.js`. WebGPU is preferred; initialization must dispose a failed partial engine before WebGL2 fallback. Do not add Three.js, WebGL1, CDN runtime scripts, a second renderer, or a separately published regional viewer.

Use the existing Babylon scene modules for terrain, geography, buildings, PBR materials, interiors, wildlife and gameplay. Keep regional source assets and GLBs in their current data locations; integrate them through Babylon loaders and preserve source/license metadata. The former regional viewer has been retired; `game/valley-scene/assets/` is an asset workspace.

Keep simulation updates deterministic and separate from rendering. Use fixed-step physics for Havok-backed motion, dispose observers, meshes, textures, materials, physics bodies and instrumentation with their owning scene, and keep optional profiling local and opt-in. Do not introduce remote telemetry or require cloud services for gameplay.

Run `npm --prefix game ci --no-audit --no-fund`, `npm --prefix game test`, and `npm --prefix game run build`. Run `python game/tests/browser_babylon_webgl2.py` against the packaged `_site/` output for desktop/mobile WebGL2, controls, gameplay and physics acceptance. Keep the Pages artifact self-contained and verify that it contains no legacy renderer, source tree or remote runtime script.
