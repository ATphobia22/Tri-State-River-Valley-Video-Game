# SIMD + LOD wiring on main (2026-12-10)

## Havok / SIMD (live)

| Layer | Module | Behavior |
| --- | --- | --- |
| Probe | `babylon-preview/wasm-simd.mjs` | GoogleChromeLabs-style `WebAssembly.validate` of fixed-width SIMD bytes |
| Physics gate | `physics-runtime.mjs` | Imports probe; no SIMD → deterministic collision fallback |
| WASM load | Package ESM default asset URL + Vite `assetsInclude` / `optimizeDeps.exclude` | Vite rewrites the package-relative `import.meta.url` to the hashed same-origin asset; no `locateFile` override or CDN |
| Capabilities | `runtime-capabilities.mjs` | Accepts optional `simd: true\|false`; default `not-tested` |
| Tests | `test-mesh-lod-and-simd.cjs`, `test-babylon-runtime-capabilities-simd.cjs`, `test-babylon-physics-runtime.cjs` | Contract coverage |

## Building LOD (live)

| Layer | Module | Behavior |
| --- | --- | --- |
| Tile manager | `tile-buffers.mjs` `createTileLodManager` | detail vs shell with hysteresis, max swaps/frame |
| Shells | `mv-buildings.mjs` + worker | Thin-instance windowless shells per tile |
| Quality drive | `main.js` `applyQualityByRung` | `setLodRadii(p.lodDetailM, p.lodDetailM + 200)` — same math as `resolveTileLodRadii` |
| Discrete meshes | `mesh-lod.mjs` | `applyDistanceLodLevels` for hero/props (not used for 4k town tiles) |
| Ladder | `quality.mjs` | Each rung publishes `lodDetailM` (2600 → ~400) |

## Runtime loop

1. Quality governor / preset → `resolveRung(rung).lodDetailM`
2. `geography.buildings.setLodRadii(detail, detail+200)`
3. Render loop (≈500 ms) → `geography.buildings.updateLod(heroX, heroZ, {orbit})`
4. Manager swaps tile meshes between detail thin-instances and shells

## Verify

```bash
npm --prefix game test
```

Includes `tests/test-babylon-*.cjs` (physics, quality ladder, capabilities SIMD) and `tests/test-mesh-lod-and-simd.cjs`.
