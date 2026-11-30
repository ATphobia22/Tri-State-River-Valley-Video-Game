# River Valley — A Family Adventure

[Play the browser game](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/) · [Detailed game guide](game/README.md) · [Babylon runtime notes](game/babylon-preview/README.md)

**River Valley — A Family Adventure** is an online-first, family-friendly 3D browser game inspired by Mount Vernon, Posey County, Indiana, and the Ohio–Wabash River Valley. Explore a stylized landscape with River Explorer and Scout, enjoy outdoor activities and local mini-games, and save progress in the browser.

**Published game version:** see `game/package.json`.  
**Production renderer (after PR #127):** **Babylon.js 9.37.2 — WebGL2 default, opt-in WebGPU** under `game/babylon-preview/`.  
**Three.js:** **retired** from the production homepage. Historical Three sources may remain for offline/legacy tooling only; they are not the Pages primary experience.

> **Geographic accuracy:** This is a fictional entertainment game, not a survey-certified digital twin. Approximate artistic placement is allowed. No survey, cadastral, navigation, or engineering authority is claimed.

## Play

| Experience | Entry | Notes |
| --- | --- | --- |
| Main browser game | [Play now](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/) | Online-first **Babylon** build packaged to Pages root |
| Babylon deep link | [babylon-preview.html](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/babylon/babylon-preview.html) | Same engine; mirrored path for stable links |
| Legacy Three offline | Source-tree offline HTML under `game/` when built | Not the production homepage |
| Auto-3D City Builder hub | [Builder hub](https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/auto-3d-city-builder/) | Spatial/art experiments; not certified world geometry |

The hosted site **does not register a service worker**. A cleanup worker may unregister old installs only.

## What is actually shipped (honest inventory)

**Playable Babylon baseline includes (game-art, approximate):**

- 1.6 km-class terrain patch from a 257×257 3DEP-derived heightmap, aerial drape, streets/buildings, LOD4-style roofs and vegetation instances
- Enterable courthouse + selected downtown interiors, 27-bone River Explorer, procedural wildlife and river fish responding to fishing rounds
- Shared activity rules (fishing / farming / cooking / hunting), local saves, mobile controls
- Havok Physics V2 when WebAssembly SIMD is available; deterministic fallback otherwise

**Dependencies that do *not* imply a complete streamed region:**

| Package | Role |
| --- | --- |
| `3d-tiles-renderer` + NASA AMMOS Babylon adapter | Optional local tileset admission for **game art** |
| `pmtiles` | Optional raster/vector tile packaging experiments |
| `h3-js` | Optional hexagonal indexing for cell budgets / research |

**No production regional 3D Tiles / PMTiles stream is mounted on Pages today.** Incomplete placeholder tilesets must not be reported as a usable world (see PR #128).

## Architecture

```text
GitHub Pages (online-first Babylon WebGL2 / opt-in WebGPU)
  game/babylon-preview/*  -->  Vite  -->  dist-babylon  -->  _site/

Optional legacy Three offline builders (retired from homepage)
  game/src/ + vendor/three.js  -->  build_hosted / build_offline

Optional geospatial tooling (not a deployed continuous county model)
  H3 / PMTiles / AMMOS adapter  -->  only when a complete licensed pack exists
```

### Performance posture (Babylon)

Prioritize: quality tiers + hardware scaling, `freezeWorldMatrix` on static meshes, thin instances for vegetation, bounded collider counts, Draco from the pinned `@babylonjs/core` package (no CDN), and (in the TS runtime foundation) floating-origin recentering for large offsets. Software-WebGL CI is **not** a physical iPhone/Windows GPU certificate.

### H3 hexagonal grids

H3 is useful for **uniform cell budgets**, streaming priority rings, and vegetation/scatter hashes. It is not a replacement for continuous terrain meshes and must not be presented as survey tiling.

## Local development

```bash
python -m pip install -r game/requirements.txt
npm --prefix game ci
npm --prefix game run build:babylon-preview
npm --prefix game test
npm --prefix game run test:babylon-preview
python game/tools/build_pages.py --output _site
```

Node **22** and Python **3.12** match CI. See [game/README.md](game/README.md) for activity systems and tests.

## Branches and merges (issue #96)

- Merge only **small, rebased** PRs with green exact-head CI.
- Do **not** bulk-merge historical feature tips into `main`.
- Open work: **#128** (tileset honesty), **#129** (quests/saves/seasons/Scout) — undraft after CI.
- Epic tracking: [issue #96](https://github.com/ATphobia22/Tri-State-River-Valley-Video-Game/issues/96).

## License

`UNLICENSED`. Public clone is not permission to redistribute original assets. Third-party data and open-source libraries keep their own terms.
