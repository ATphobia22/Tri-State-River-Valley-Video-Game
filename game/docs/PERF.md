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

## Measured — Phase 3 (2026-12-09, version 2.0.0)

Method: same as Phase 1 (headless Chromium/Playwright SwiftShader,
`_site` over local HTTP, `babylon-preview.html?renderer=webgl2&profile=1`,
1280×800, `capturePerformance()` after ≥3 frames, 28 samples), plus a
150 s settle run and a mesh-breakdown read. Probe script:
`game/tests/perf_probe_phase3.py`.

**Correction to the Phase 1 baseline — read before comparing numbers.**
The Phase 1 baseline above (397 draw calls, 1,094 meshes, ~267k MV
triangles) was measured while the real MV world was silently NOT loading:
`loadMvPack` in `mv-world.mjs` destructured `results.tilesData`, but the
pack assets are keyed `results.tiles`, so `tilesData` was `undefined`,
`mountMvTerrain` threw on `tilesData.demTileIndex`, `mountMvWorld`
rejected, and the geo-stage swallowed the failure into `terrainError`
while reporting the stage ready. Every Phase 1/2 number was therefore
measured on the regional world + GLBs + geo-stage plotting only — no DEM
terrain, no 4,429 buildings, no OSM roads from the pack. Phase 3 fixed
the destructure (`tiles: tilesData`), exposed the failure on qa
(`qa.terrainError`) and the loading screen, and re-measured with the
real town mounted. Do NOT compare Phase 3 draw calls / triangles to the
Phase 1 row as if both measured the same scene — the Phase 3 numbers
are the first true measurements of the full town.

Headless probe, 28 samples (2026-12-09, build with the fix):

| Metric | Measured | Budget | Verdict |
|---|---|---|---|
| Draw calls (scene, p50) | 414 (mean 415, max 422; second run 429) | ≤100 target / <150 hard | MISS |
| Active meshes (p50) | 435 | — | — |
| Triangles per frame (p50) | 497,916 | ≤200k | MISS |
| Frame time, instrumentation (p50) | 111.3 ms (mean 108.0 ms) | ≤33 ms | MISS under SwiftShader; not a device measurement |
| Governor EMA frame time / fps | 380.6 ms / 2.6 fps (SwiftShader) | — | SwiftShader only; governor correctly drops to rung 10 (cheapest) |
| Scene totals | 1,245 meshes, 435 active, 264 materials, 87 textures, 4 lights | — | — |
| Page errors / failed requests | 0 / 0 | 0 | PASS |
| Gameplay systems | installed (quests/dialogues/wildlife/shop/scout all load) | — | PASS — see the data-JSON fix below |
| MV world | mounted, `terrainError: null` | — | PASS |
| Building LOD | ready, 16 shell meshes, 7 tiles shell / 1 detail (town core [1,1]), 7 swaps, worker builds 15 / main-thread 1, worker available | — | PASS |
| Render faults | 0 | 0 | PASS |

**Where the 414 draw calls come from.** The building work landed:
static building detail draw calls 177 → 123 (roof skins merged to one
PBR material + per-instance tint; 4 dressing meshes per tile merged to
1), and at spawn only the town-core tile is detail with the other 7
tiles as shells — about 54 building draws active (detail tile ~40 +
14 shells). The remaining ~360 draws are NON-building content that
Phase 3 did not merge: regional world, vegetation, street furniture /
signs / signals, road details, interiors, courthouse + six external-town
GLBs, hero, Scout, wildlife, HUD. The ≤150 hard target cannot be met
by building merges alone; merging the GLB/street-furniture/vegetation
content is a further work item, not landed here. Triangles are likewise
dominated by the full town in view (MV buildings ~267k + MV terrain
80k + regional + GLBs + hero/wildlife ≈ 498k); the shells cut far-tile
buildings from ~42 to ~14 tris each, but the detail core tile and the
rest of the scene keep the total above 200k.

**Bundle (Vite build, this phase).** The entry chunk is now
`babylon-preview-*.js` 334 kB / **90 kB gzip** — the dynamic imports
(geo-stage, activities, gameplay-systems after first frame) split the
old 5,430 kB / 1,273 kB gzip entry chunk apart, so the FIRST chunk now
meets the ≤350 KB gzip budget. The total JS the game loads is still
above it: Babylon core chunk 4,053 kB / 885 kB gzip + geo-stage 352 kB
/ 124 kB gzip + the entry + on-demand shader chunks. Total JS gzip is
not claimed as meeting the budget; only the entry chunk is. The 350 KB
total-budget miss is recorded honestly here, with the mitigation being
time-to-first-frame (small first chunk), not total bytes.

**Two more Phase 3 correctness fixes found by the probes (not perf).**
1. Gameplay data JSONs 404'd in the built site: `gameplay-systems.mjs`
   fetched them via `new URL('./data/', import.meta.url)`, which resolves
   to `dist/assets/data/` in the build — a path Vite never emits — so
   quests/dialogues/wildlife/shop/scout all failed and the gameplay
   systems never installed in the shipped build. Fixed by static JSON
   imports (bundled by Vite); the probe now reports
   `gameplaySystemsState: installed` with zero failed requests.
2. The tile-builder worker was never emitted (bare URL passed as an
   option; Vite only emits the direct `new Worker(new URL(...))`
   pattern), so shell buffers never built and every tile stayed detail.
   Fixed with a `createWorker` factory using the direct pattern; the
   worker now emits (`tile-builder.worker-*.js`) and builds 15 of 16
   shell tiles, with main-thread fallback for the 16th. The streamer
   also falls pending jobs back to the main thread when the worker
   errors, instead of rejecting them.

## Per-suggestion status — Phase 3 rows

| Row | Suggestion | Status | Note |
|---|---|---|---|
| 4 | Landmark-first radial town | Applied | 8 real OSM landmarks + shop, Action+Direction+Landmark directions verified live, About note + OSM attribution in the library dialog and adventure panel |
| 7 | Accessibility finish | Applied | 4.5:1 contrast verified on 4 HTML UI pairs, remap via keyMap verified, game-speed verified, own-pace dialogue, no-fail activities; features documented on the game page |
| 8 | Architecture rules inside the real layout | Applied | Pure modules, shared event bus, tuners in tuning module, deep core imports; no src/ restructure (forbidden by pipeline) |
| 12 | GLB pipeline (`npm run assets`) | Applied | gltf-transform 4.5.1 (MIT) optimize, Draco static / meshopt animated, KTX2 when the encoder is available; self-hosted decoders, no CDN; AssetContainer background load for shop/minigame containers; optimized barn.glb verified (6,888 → 2,012 bytes, KHR_draco_mesh_compression) |
| 13 | LOD | Applied | Per-tile building LOD (detail/shell, 7 shell / 1 detail at spawn), worker streamer + main-thread fallback, hero/NPC/vehicle pre-authored LODs, vegetation tiers, terrain chunk LOD, animation culling beyond ~30 m, orbit = lowest LOD |
| 15 | Texture streaming finish | Applied | KTX2/ETC1S via toktx script (skips cleanly when toktx is absent), self-hosted transcoder, useDelayedTextureLoading, distance-ring loading with per-frame budget + LRU far-first eviction, low-res placeholder, source JPEGs build-only |
| 16 | Lighting/shadows | Applied | 1 dir sun + hemisphere, CSM tamed (autoCalcDepthBounds=false, 1024²/2 cascades low, 2048²/3 high, shadowMaxZ 900), AO baked into wall vertex colours, no SSAO2, shadow re-render throttled, freeze at night, blob shadows |
| 17 | Water tiers | Applied | Low = PBR + scrolling bump (no reflection pass); high = WaterMaterial, rungs 0–2, render list = terrain tiles; river is a separate skippable tile |
| 18 | Perf budgets enforced | Applied (budgets missed — see above) | This PERF.md section + `test-babylon-perf-budgets.cjs` (fails on regression of the entry-chunk ceiling and the static draw-call budget) |
| 19 | Quality ladder + governor | Applied | 11-rung ladder, preset→rung mapping, hysteresis (down <28 fps ~2 s, up >55 fps ~5 s, one rung per check), GPU-string initial tier, fixed 30 Hz stepper + render interpolation; SceneOptimizer not used (governor covers it) |
| 20 | Testing | Applied | Data tests for quests/npcs/shop/dialogues/wildlife JSON, node --test style (no Vitest), screenshot regression masking the clock, 5-person think-aloud playtest script as a doc |
| 21 | Deploy | Applied | base './' kept, PR preview job verified in deploy-pages.yml, trigger paths extended for the new files (babylon-preview.html, babylon-ui.js, public/**, tools/**, CHANGELOG.md) |
| 22 | Versioning | Applied | 1.17.0 → 2.0.0 in all five pinned places + PRODUCTION_RELEASE_2.0.0.md, CHANGELOG.md with save-safety statement, public/version.json emitted at build, version in Settings, data/flags.json |
| 32 | Social/share | Applied | Web Share API with canShare check, canvas→File right after render (no preserveDrawingBuffer), share moments with HUD hidden, download/clipboard fallback, Family screen, OG tags 1200×630 + theme-color (verified locally; crawler check not possible until push) |
| 33 | Robust loading | Applied | WebGL2 primary (probe before engine creation), WebGPU opt-in, WebGL1 low tier + warning, typed NoWebGLError → playable 2D map fallback inside babylon-preview.html |
| 34 | Context loss | Applied | URL-based textures, CPU copies of procedural textures, "Graphics restarted — reloading…" overlay, rung + tile state re-applied on restore, rebuild path for Raw/Dynamic/RenderTarget/revoked-blob assets, no doNotHandleContextLost |
| 35 | Per-asset failure isolation | Applied | try/catch + timeout + 1 retry per asset, Promise.allSettled + per-asset status map, honest determinate loading screen + "Play with low detail" button; found and fixed the gameplay-JSON 404 and the MV-world silent failure in this phase |
| 36 | Progressive loading/streaming | Applied | Shell + low-res town → hero/dog/current tile → neighbours → NPCs/wildlife/shop/minigames (background, good connection only), Web Worker tile build, bounded mesh uploads/frame, load/unload ring hysteresis, 3-cycle load/unload test, visibilitychange pause |
| 37 | Offline PWA | Blocked (recorded) | vite-plugin-pwa cannot coexist with the inert game-sw.js retirement script + build_pages.py fetch-handler assertion; the offline ZIP path (already in build_pages.py) is the offline story. MIT licence verified, moot given the block. |
| 38 | Low-memory | Applied | webglcontextlost → lowest rung + dispose far tiles + toast; texture residency tracked (w×h×4×1.33) with refusal over budget; no large Raw/DynamicTexture |
| 41 | Babylon Optimizing Your Scene checklist | Applied | Checklist run before release; see game/docs/REFERENCE_PROJECTS.md |
| 42–52 | Reference projects (licences) | Applied / study-only as noted | See game/docs/REFERENCE_PROJECTS.md: SolarTournament + CosmosJourneyer AGPL study-only; Nitro Legends patterns only (no licence stated); Grand Theft Austerity MIT + OSM ODbL; openworld-blocks MIT (no gh-pages deploy); Neon Engine MIT (vendored three.js PolyForm noncommercial — never imported); Terrain Studio licence unverified (offline tool only); infterrain ISC evaluated, not adopted; VoxelForge design study only; Cesium/OSM2World ideas for offline build only; Three.js guides for minigames only; gltf-transform MIT + vite-plugin-pwa MIT verified |
