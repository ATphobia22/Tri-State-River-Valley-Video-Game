# Performance budgets — River Valley Babylon runtime

Budgets are targets to measure against, NOT claimed facts. Every number in
the "Measured" section below is a real measurement with its method and
machine; anything unmeasured is marked unmeasured. Do not cite a budget as
an achieved result.

## Budgets (mobile-first)

| Metric | Target | Hard limit |
|---|---|---|
| Sustained frame rate (mobile) | ≥ 30 fps | — |
| Frame time | ≤ 33 ms | — |
| Draw calls | ≤ 100 | < 150 |
| Triangles per frame | ≤ 200,000 | — |
| Texture memory | ≤ 80 MB | — |
| JS bundle (gzip) | ≤ 350 KB | — |
| First frame on 4G | ≤ 3.5 s | — |

## How the world is built to fit the budgets

- **Buildings:** 4,429 footprints as thin instances split per 3×3 spatial
  tile and per archetype (9 archetypes): ~36 wall meshes + roof/cap/dressing
  meshes, so frustum culling skips whole tiles. One template extruded per
  archetype; instances carry the exact OBB, ground clamp, height and roof
  rule per building. All static meshes/materials frozen
  (`freezeWorldMatrix`, `material.freeze`, `doNotSyncBoundingInfo`).
- **Terrain:** 4 tiled heightmap meshes (101×101 verts each, 80,000 tris
  total) + 4 NAIP tiles (1024×832) + low tier via mipmaps, one grass-normal
  bump shared across tiles, 70 m skirt ring + far-ground apron.
- **Roads:** one merged mesh per OSM class (10 classes) + downtown
  sidewalks/curbs + dirt paths + lawns/driveways (capped).
- **Water:** channel-masked quads only where DEM < 346.5 ft (scenery only).

## Vertical-frame adaptation (Phase 1)

v57's `ftToY(ft) = (ft-342)*0.62` is a labelled visual exaggeration. The
shipped geometry uses true metres relative to the courthouse ground
(`Y = (ft-402.71)*0.3048`) because the baked GLB terrain/river/courthouse
layers, physics and interiors all share that one relative frame; rendering
terrain alone in 2×-exaggerated ftToY while GLB layers stay true-metre would
split the world into two incoherent height frames (up to ~39 m divergence
at the 497.8 ft max hill, ~10 m in the channel). `ftToY`/`POOL_FT` are
ported verbatim into `mv-data.mjs` with the exaggeration label and used
only for pool/BFE reporting in metadata. A whole-world reframe to absolute
ftToY must re-base the GLB layers together — deferred to a later phase.

## Measured baseline — Phase 1 (2026-12-09)

Method: headless Chromium (Playwright, SwiftShader software GL) serving
the built `_site` over local HTTP, `babylon-preview.html?renderer=webgl2&profile=1`,
desktop viewport 1280×800, sampled via
`window.__RIVER_BABYLON_QA__.capturePerformance()` after ≥3 frames.
SwiftShader is NOT a phone GPU: frame time / fps here measure the
software renderer, not device performance. Draw calls / triangle counts /
texture sizes are renderer-independent and are the comparable numbers.
Startup passed in 3 runs (browser suite ×2, probe ×1) with no page errors
reported at startup.

Headless probe, 28 samples over ~7 s after startup (2026-12-09):

| Metric | Measured | Budget | Verdict |
|---|---|---|---|
| Draw calls (scene, p50) | 397 (mean 297, max 398) | ≤100 target / <150 hard | MISS |
| MV-world draw calls (static count) | ~193 (177 building meshes + 4 terrain + skirt/apron + ~10 road meshes) | — | MISS on its own; the per-tile × per-archetype × per-skin split the task mandates is the driver |
| Triangles, MV buildings (static) | 187,170 (walls 106,472 / roofs 30,810 / flat caps 27,160 / dressing 22,728; 10,752 thin instances) | ≤200k whole scene | MISS when terrain is added |
| Triangles, MV terrain (static) | 80,000 (4 × 100×100×2) | — | — |
| Triangles, MV total (static) | ~267,000 before roads/vegetation/regionals | ≤200k | MISS |
| Frame time (SwiftShader, p50) | 94.2 ms (mean 1,371.7 ms, skewed by shader-compile frames up to 33.3 s; latest steady frame 23.2 ms) | ≤33 ms | MISS under SwiftShader; not a device measurement |
| Estimated fps (SwiftShader) | 10.6 | ≥30 | MISS under SwiftShader; not a device measurement |
| GPU frame time (SwiftShader, p50) | 176.8 ms (max 3,455 ms) | — | SwiftShader only |
| Scene totals | 1,094 meshes, 402 active, 266 materials, 89 textures, 4 lights | — | — |
| Shader compilation | ~150 ms/sample mean during warm-up | — | — |
| First frame on 4G | Unmeasured | ≤3.5 s | Unmeasured — no throttled-network run was done |

Read: the MV world is the largest single contributor (~193 draw calls,
~267k tris) but the scene total (397 draw calls, 1,094 meshes) is roughly
half non-MV stages (vegetation, regional world, street furniture, road
details, interiors, courthouse). Both the draw-call and triangle budgets
are missed in this build; reducing them (fewer building mesh splits, merged
roof skins, coarser far tiles, vegetation batching) is later-phase work —
Phase 1 kept the per-tile split the task specified so frustum culling can
skip whole tiles.

Bundle (Vite build, this phase): main chunk `babylon-preview-*.js`
5,370 kB / 1,249 kB gzip — OVER the ≤350 KB gzip budget. The chunk is the
whole Babylon ESM core + app code in one chunk; the MV data itself is NOT
in the JS (it loads as separate JSON/bin assets). Code-splitting the
Babylon chunk is out of scope for Phase 1 (later phase / build work).

## Per-suggestion status — Phase 1 rows

| Row | Suggestion | Status | Note |
|---|---|---|---|
| 9 | Data as real Vite assets (MV_DATA + MV_PLATFORM out of base64) | Applied | `game/babylon-preview/data/` + `mv-data.mjs`; roads discrepancy resolved (719 valid records; meta 708 is stale, recorded in provenance) |
| 10 | GIS build script + provenance | Applied | `game/tools/build_mv_world_data.mjs` (+ `--check`), `tile_mv_naip.py`, `mv-provenance.json`, `mv-tiles.json`; credits in `game/CREDITS_AND_DATA.txt` + in-game metadata |
| 11 | Terrain (full town, not the slice) | Applied | 2×2 tiled DEM, NAIP 1024×832/tile + low tier, terrainTint, grass bump, 70 m skirt + apron, channel-masked water, scenery only |
| 15 | Buildings (all 4,429, per-tile thin instances) | Applied | 9 archetypes, per-tile thin instances, real-polygon walls, gable/flat rules verbatim, 3 PBR roof skins, chimneys/ridge/fascia/awnings, frozen |
| 18 | Measure the baseline | Measured | See "Measured baseline" above (headless probe; method recorded) |
| 21 | Keep the pipeline green | Applied with one pre-existing exception (see below) | `npm ci`, `npm test` (235 pass / 6 pre-existing fail / 2 skip — same 6 as baseline on main 601c48d), `npm run build`, Python Pages-build (5/5) + browser-suite-integrity (4/4) tests, workflow verification heredoc all pass. Browser acceptance suite (`browser_babylon_webgl2.py`, headless Chromium/SwiftShader): FAILS at the `#quality` select step (30 s actionability timeout) — verified PRE-EXISTING by running the identical suite against a clean baseline worktree of main 601c48d, which fails at the exact same step; the same step succeeds in a direct probe that lets the dialog settle 500 ms. The dialog/select code was not touched by this phase. |

## Deliberately deferred / adapted (not in this phase)

- Absolute-ftToY whole-world reframe (see adaptation note above).
- `PLAYABLE_WORLD_BOUNDS` stays 560 m (gameplay phase owns the expansion).
- Cesium CDN viewer NOT ported (remote scripts forbidden in the Pages
  runtime); ion-3dtiles-adapter stays dormant, no tileset mounted; the
  broken baked-tileset path (tileset JSON references 24 GLBs that do not
  exist) is dropped; primitives fallback is the town.
- The 11.9 MB inert Babylon comment blob and the duplicated MV_DATA were
  NOT ported.
- Gameplay mechanics, dialogue/quests, Scout, wildlife, clock/weather, HUD
  loop, save migrations, quality ladder/governor beyond what exists, KTX2
  streaming, PWA, share/OG — later phases.
- The LOD4 `building-masses.mjs` module is retained and unit-tested but
  unmounted in geo-stage; the 2025 leaf-on overlay and 2023 aerial ground
  plane are retired from the live stage (reference files kept).
- External GLB footprints: the courthouse MV building (index 178) and the
  six external-town GLB footprints are hidden from the MV thin instances
  at runtime via `buildings.hideNear()` (geo-stage, after externals resolve).
