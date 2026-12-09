# Reference projects — what was studied, borrowed, and NOT copied (Rows 41–52)

Every project below was checked against the real repo and the pinned
Babylon 9.37.2 / Havok 1.3.14 / Vite 8.3.8 before anything was applied.
Licences are recorded at the point of use; "study only" means the
structure was re-implemented in our own code, never pasted.

## Row 41 — Babylon.js *Optimizing Your Scene* docs (Apache-2.0)

Checklist run before the 2.0.0 release:

- [x] Freeze static meshes/materials (`freezeWorldMatrix`,
  `material.freeze`, `doNotSyncBoundingInfo`) — buildings, terrain,
  roads, street furniture.
- [x] Thin instances for repeated geometry (buildings, dressing,
  vegetation, rain) instead of one mesh per object.
- [x] `scene.blockMaterialDirtyMechanism` during batch changes
  (geographic stage mount).
- [x] `skipPointerMovePicking` — the scene does not pick on pointer
  move; interaction is proximity + button driven.
- [x] One directional + one hemisphere light; no SSAO2.
- [x] Texture atlases + vertex colours (facade atlas, wall palette).
- [x] Octree selection: not adopted — the town is 9 tiles and the
  per-tile LOD manager + frustum culling already bound the active
  set; recorded as evaluated, not needed.
- [x] `useDelayedTextureLoading` on the scene.

## Row 42 — SolarTournament (AGPL-3.0) — study only

The 14-rung quality ladder and baked-relief impostor structure were
studied and re-implemented in our own code (`quality.mjs` 11-rung
ladder, `tile-buffers.mjs` shells). No SolarTournament code was
copied, pasted, or vendored. AGPL code is never linked into this
repo.

## Row 43 — Nitro Legends — patterns only, NO licence stated

The governor cadence (down after <27–30 fps ~2 s, up after >55 fps
~5 s, one rung per check) and the GPU-string tiering pattern were
re-implemented in our own code (`frame-supervisor.mjs`). No Nitro
Legends code was copied — its licence is unstated, so nothing from
it may be reused verbatim.

## Row 44 — Grand Theft Austerity (MIT code + OSM ODbL data) — borrowable with attribution

The city-from-OSM structure (footprints → extruded buildings,
roads as merged meshes, POIs as landmarks) matches our own Phase 1
build; the "footing lesson" (ground every placement on the real DEM,
never on a visual estimate) is applied in `mv-data.mjs` and the
analytic ground sampler. OSM attribution appears in-game and in the
credits. MIT code may be borrowed with attribution; we borrowed
structure, not code.

## Row 45 — CosmosJourneyer (AGPL-3.0) — study only

The package split (sim never imports the renderer) is the rule our
modules follow: pure logic in `*.mjs` with no Babylon import
(quests, economy, clock, wildlife, scout, input, tuning), Babylon
only in the stage/mount modules. No code copied.

## Row 46 — openworld-blocks (MIT) — borrowable with attribution

Streaming / save / sky patterns studied: load ring > unload ring
hysteresis (our LOD manager), versioned JSON saves with a backup
slot (`save-migrations.mjs`), one day clock driving sky and
lighting. Its gh-pages-branch deploy was NOT adopted — this repo
deploys from `main` via `deploy-pages.yml` with the `_site`
assertions.

## Row 47 — Neon Engine (MIT, vendored three.js under PolyForm noncommercial)

Checked before reuse: its vendored three.js is under a noncommercial
licence, so nothing from Neon Engine may be imported into the
Babylon bundle. Zero Three.js ships in any `.js` (pipeline gate).
Not adopted.

## Row 48 — Terrain Studio — offline tool only, licence unverified

Not adopted as a dependency. Terrain work stays in our own offline
build tools (`build_mv_world_data.mjs`, `tile_mv_naip.py`).

## Row 49 — infterrain (ISC) — evaluated, NOT adopted

Evaluated on npm/GitHub: a terrain helper, but our tiled DEM terrain
(`mv-terrain.mjs`) is already built and verified against the real
USGS 3DEP grid. Adding a dependency for a solved problem was not
justified. Licence ISC noted for the record.

## Row 50 — VoxelForge — design study only

Voxel chunking and LOD-by-distance design studied at the level of
ideas; no C++ ported, no code copied.

## Row 51 — Cesium / OSM2World — tiling/extrusion IDEAS for the offline build only

The tiling and extrusion ideas informed the offline build step
(`build_mv_world_data.mjs` tiles the DEM and footprints into the
9-tile pack). Neither is the game engine, and no Cesium or
OSM2World code ships in the game. Each component licence was
verified at the point of use (Cesium: Apache-2.0; OSM2World: MIT).

## Row 52 — Three.js examples/guides, gltf-transform, vite-plugin-pwa

- Three.js examples/guides (MIT): second opinion on batching only,
  and for the Three.js minigames only — never in the Babylon bundle.
- gltf-transform (MIT): adopted for `npm run assets`
  (`@gltf-transform/cli 4.5.1`). Licence verified on npm before
  depending on it.
- vite-plugin-pwa (MIT): licence verified, but NOT adopted — blocked
  because it cannot coexist with the inert `game-sw.js` retirement
  script and the build assertion that only that script may ship.
  The offline story is the offline ZIP. Recorded as blocked with
  reason, not silently dropped.
