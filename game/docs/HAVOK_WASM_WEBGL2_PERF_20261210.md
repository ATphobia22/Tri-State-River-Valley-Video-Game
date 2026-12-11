# Havok WASM + WebGL2 Performance (2026-12-10)

Production notes for the Babylon.js 9.37.2 / `@babylonjs/havok` 1.3.14 runtime on `main`.

## References applied (open methodology, not copy-paste of third-party code)

| Source | Technique taken |
| --- | --- |
| [Babylon Havok plugin docs](https://doc.babylonjs.com/features/featuresDeepDive/physics/havokPlugin/) | Pass Havok instance into `HavokPlugin(true, havok)`; require WASM SIMD; MIT npm package |
| [eldinor/bp800 Vite + Havok template](https://forum.babylonjs.com/t/babylon-js-8-vite-6-typescript-template-with-havok-physics/57460) | `optimizeDeps.exclude: ['@babylonjs/havok']`, `assetsInclude: **/*.wasm` |
| [Vite/Nuxt Havok locateFile patterns](https://forum.babylonjs.com/t/how-to-properly-load-havokphysics-wasm-in-a-nuxt-vite-project/56921) | Explicit `locateFile` → same-origin WASM URL, never CDN |
| [Babylon scene optimization docs](https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene) | `freezeWorldMatrix`, `doNotSyncBoundingInfo`, material freeze for static meshes |
| [Forum: best practices lower-end devices](https://forum.babylonjs.com/t/best-practices-for-optimizing-babylon-js-scenes-not-just-on-lower-end-devices/58688) | `powerPreference: 'high-performance'`, thin/instances already in quality ladder |
| Existing repo quality ladder + governor | 11-rung adaptive quality, fixed timestep, bounded building colliders |

## What landed on main

### Havok WASM

- SIMD feature probe remains the only gate (`supportsWasmSimd`); iOS < 16.4 falls back to deterministic gameplay collision.
- `HavokPhysics()` uses the package ESM module's own relative WASM URL; Vite rewrites that `import.meta.url` reference to the emitted, hashed same-origin asset. Do not override it with an unhashed `HavokPhysics.wasm` path.
- Vite: `optimizeDeps.exclude: ['@babylonjs/havok']`, `assetsInclude: ['**/*.wasm']`, `build.target: 'esnext'`, `assetsInlineLimit: 0`.
- Still **no** `cdn.babylonjs.com` and **no** runtime network fetch for physics.

### Static collider WebGL2 cost

- Owned invisible box colliders and terrain mesh aggregates call `applyStaticMeshPerf` → `freezeWorldMatrix` + `doNotSyncBoundingInfo` + `isPickable = false`.
- Building collider budget remains capped (`maxBuildingColliders`, default 128).

### Engine bootstrap

- WebGL2 / WebGL1 / WebGPU options set `powerPreference: 'high-performance'`.
- Helpers exported: `applyStaticMeshPerf`, `applyScenePerformancePriority` for town static art.

### Already in production (unchanged this pass)

- Quality ladder + EMA governor (down ~28 fps, up ~55 fps with hysteresis).
- Fixed-step simulation vs render rate.
- Tile LOD shells via worker, shadow cascade refresh rates, hardware scaling.
- Character capsule on Havok with step height 0.32 m and slope limit 38°.

## Verification

```bash
npm --prefix game ci --no-audit --no-fund
npm --prefix game test
# Includes test-babylon-physics-runtime.cjs: SIMD policy, locateFile, Vite exclude, freeze helpers
```

Browser acceptance remains gated by `game-ci.yml` Playwright WebGL2 suite.

## Not claimed

- Multithreaded Havok worlds (upstream does not expose independent parallel worlds for this npm build).
- Meeting the historical ≤150 draw-call / ≤200k triangle budgets on the full Mount Vernon town (see `PERF.md`).
- Physical-device certification from CI alone.
