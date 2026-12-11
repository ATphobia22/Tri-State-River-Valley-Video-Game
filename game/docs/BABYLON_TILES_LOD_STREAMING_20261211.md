# Babylon tiles LOD + 3D Tiles streaming (game only) — 2026-12-11

Scope: **Tri-State River Valley Video Game** (Babylon.js). Not TSM.

## Research applied

| Source | Technique used in game |
| --- | --- |
| [Babylon LOD](https://doc.babylonjs.com/features/featuresDeepDive/mesh/LOD) | `addLODLevel` distance + screen-coverage modes |
| [Thin instances](https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/thinInstances) | Town tile shells already thin-instance; mesh-lod for discrete assets |
| [Loading 3D Tiles](https://doc.babylonjs.com/features/featuresDeepDive/geospatial/loading3dTiles/) | NASA AMMOS `3d-tiles-renderer` + right-handed scene |
| Cesium / loaders.gl SSE | `errorTarget` ↑ on cheap rungs, ↓ on high detail |
| AMMOS LRUCache | `maxSize` / `minSize` / `maxBytesSize` from quality ladder |
| PBR far materials | Freeze, drop bump, single light on shell/impostor mats |
| Texture paint/skin | Anisotropy + level hints via `applyTextureLodHints` |

## Modules

- `babylon-preview/tiles-streaming-lod.mjs` — `resolveTilesStreamingPolicy`, `applyTilesStreamingPolicy`, `snapshotTilesStreaming`
- `babylon-preview/mesh-lod.mjs` — distance + screen LOD, clear/reapply, far material + texture hints
- `babylon-preview/official-geostream.mjs` — `mountOfficialTiles({lodDetailM})`, `setLodDetailM`, `snapshot`

## Quality wiring

```js
import {resolveTilesStreamingPolicy, applyTilesStreamingPolicy} from './tiles-streaming-lod.mjs';
import {resolveMeshLodBands, applyDistanceLodLevels} from './mesh-lod.mjs';

const policy = resolveTilesStreamingPolicy(quality.lodDetailM);
applyTilesStreamingPolicy(tilesRenderer, policy);

const bands = resolveMeshLodBands(quality.lodDetailM);
applyDistanceLodLevels(heroRoot, {medium, low, impostor}, bands);
```

Optional official tiles:

```js
const handle = mountOfficialTiles({scene, url, asset, lodDetailM: 800, maxTiles: 70, ...});
handle?.setLodDetailM(1200); // after quality rung change
```

## Fail-open

Missing renderer fields, admission failure, or absent packs never block the town.
