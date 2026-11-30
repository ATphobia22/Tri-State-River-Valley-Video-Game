# LOD2 optimization & geometry tools (Babylon production)

## What LOD2 means here

In **CityGML**, LOD2 is the building shell: footprint extruded to eaves plus a **roof shape** (gable, hip, flat). No interiors. Appropriate fidelity for town-scale open world on GitHub Pages.

In **runtime engines**, LOD also means **Level of Detail**: swap or drop geometry by distance for frame budget (especially mobile).

This project uses both:

1. **Semantic LOD2** — gable/hip meshes from `roof_type` when pipeline scripts emit GLB tiles.
2. **Runtime LOD** — Babylon quality tiers, thin instances, frozen static matrices; optional 3D Tiles `errorTarget` when a **complete** pack exists.

## Production game runtime

| Item | Choice |
|------|--------|
| Engine | **Babylon.js 9.37.2** |
| Backend | WebGPU preferred → WebGL2 fallback; WebGL1 disabled |
| Physics | `@babylonjs/havok` when WASM SIMD available |
| Three.js | **Retired** from production Pages (legacy sources only) |

## WebGPU / WebGL constraints on Pages

| Issue | Mitigation |
|-------|------------|
| Float32 precision at UTM (EPSG:26916) | **RTC / floating origin** — keep focus near origin |
| Fill-rate / heat on mobile | hardware scaling clamp, quality presets |
| Draw-call count | thin instances; merge/batch static shells |
| Decoders | Draco/KTX from **pinned npm** assets — no CDN |

## Geometry toolkit (Babylon path)

| Tool | Role |
|------|------|
| `MeshBuilder` / `VertexData` | Terrain patches, LOD2 shells |
| Thin instances | Trees, props |
| `freezeWorldMatrix()` | Static architecture |
| Havok mesh/box aggregates | Gameplay collision (not survey solids) |
| NASA AMMOS Babylon tiles adapter | Optional complete local packs only |

Module references: `game/babylon-preview/*`, optional `viewer/lod2_geometry.js` for hub experiments.

## Pipeline

```
footprints.geojson → (optional) build_lod2_tiles → tileset + GLB
complete pack + receipts → Babylon adapter admission
otherwise → local playable Babylon scene (default)
```

Never replace surveyed footprints or gage data with generative geometry in **TSM** engineering contexts. Game art may use approximate placement with honest provenance.
