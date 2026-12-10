# Babylon LOD + Havok SIMD Detection (2026-12-10)

## Havok SIMD detection

| Reference | What we took |
| --- | --- |
| [GoogleChromeLabs/wasm-feature-detect](https://github.com/GoogleChromeLabs/wasm-feature-detect) | Validate a minimal SIMD module with `WebAssembly.validate`; no UA sniffing |
| [Babylon Havok docs](https://doc.babylonjs.com/features/featuresDeepDive/physics/havokPlugin/) | Havok WASM requires fixed-width SIMD; iOS < 16.4 unsupported |
| [Forum: Supported Havok devices](https://forum.babylonjs.com/t/supported-havok-devices/50215) | SIMD table, not “all WASM browsers” |
| MDN `WebAssembly.validate` | Feature detection without instantiate |

**Implementation:** `game/babylon-preview/wasm-simd.mjs`  
**Consumed by:** `physics-runtime.mjs` → if probe fails, deterministic collision fallback.

Optional `supportsWasmSimdCompile()` exists for hosts that pass validate but fail compile (reported on some Windows Chrome builds in the Babylon forum).

## Babylon Levels of Detail

### Two production paths in this repo

1. **Town buildings (primary)** — tile thin-instances  
   - Detail: per-tile archetype thin instances with windows/roofs  
   - Shell: windowless unit-box + roof cap (~14 tris/building)  
   - Manager: `createTileLodManager` in `tile-buffers.mjs`  
   - Hysteresis: detail radius vs shell radius from `quality.mjs` `lodDetailM`  
   - Bounded swaps/frame to avoid mesh thrash

2. **Discrete meshes (hero, landmarks, props)** — Babylon `mesh.addLODLevel`  
   - Helper: `mesh-lod.mjs` → `applyDistanceLodLevels`  
   - Bands scale with `resolveMeshLodBands(lodDetailM)`  
   - Optional screen coverage (`useLODScreenCoverage`)  
   - Final band may be `null` (cull)

### Open methodology (techniques, not vendored code)

| Project / doc | Technique |
| --- | --- |
| [Babylon LOD docs](https://doc.babylonjs.com/features/featuresDeepDive/mesh/LOD) | Distance and screen-coverage LOD; instances inherit root LOD |
| [Thin instances](https://doc.babylonjs.com/divingDeeper/mesh/copies/thinInstances) | Static crowds; all-or-nothing culling → use *tile* splits |
| [AssetScattering](https://github.com/BarthPaleologue/AssetScattering) | PatchManager distance → LOD for instance patches |
| [babylonjs-mapping](https://www.npmjs.com/package/babylonjs-mapping) | Building LOD distance swap to simplified form |
| Forum lower-end best practices | LODs + thin instances + freeze static meshes |
| [dark-strands](https://github.com/VictorZakharov/dark-strands) | Thin-instanced trees/grass; zoned placement (pattern only) |

### Quality coupling

```text
quality.mjs resolveRung(rung).lodDetailM
  → resolveTileLodRadii(detailM) → createTileLodManager.setRadii
  → resolveMeshLodBands(detailM) → applyDistanceLodLevels
```

## Tests

```bash
npm --prefix game test -- --test-name-pattern="WASM SIMD|mesh LOD"
# or full suite
npm --prefix game test
```

Files: `game/tests/test-mesh-lod-and-simd.cjs`, existing tile LOD / character LOD tests.
