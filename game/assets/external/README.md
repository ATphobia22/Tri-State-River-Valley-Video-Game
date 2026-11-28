# External asset integration

This directory is the source-of-truth registry for third-party building, environment, creature, character, animation, material, and texture assets used by the game.

## Status

The catalog distinguishes **integrated project assets** from **external sources catalogued for ingestion**. A source marked `catalogued-not-ingested` is not yet present in the repository or runtime. Do not represent a source link as a downloaded model.

The repository already contains project-original GLBs for the courthouse, barn, oak cottage, fishing pier, riverboat, River Explorer, and Scout. Existing procedural wildlife includes deer, turkey, and rabbit. Preserve those assets while external additions are evaluated.

## External source shortlist

- [Kenney](https://kenney.nl/assets): modular city/building, road, prop, and nature kits. Pack pages and included license files must be checked.
- [Quaternius](https://quaternius.com/): buildings, nature, animated animals, characters, and animation packs. Verify the exact pack's license; do not assume every item has identical terms.
- [Quaternius Universal Animation Library](https://opengameart.org/content/universal-animation-library): character and creature animation source; verify the downloaded archive's license.
- [Poly Haven](https://polyhaven.com/): PBR materials, HDRIs, and models under CC0; retain each asset's source identifier.
- [ambientCG](https://ambientcg.com/): CC0 1.0 PBR materials and decals.
- [Smithsonian Open Access](https://www.si.edu/openaccess): historical objects and artifacts; ingest only records explicitly marked CC0.

The [3D Valley CC0 library](https://3dvalley.com/library) is a discovery index for assets from multiple upstream publishers. Use the upstream asset page and license as the evidence of record; the aggregator's general statement is not a substitute for per-asset review.

## Required ingest record

Every external file committed to the game must have:
- exact title, creator/publisher, source page and retrieval date;
- license identifier and a URL/evidence file proving the terms for that exact pack/item;
- original filename, byte length and SHA-256;
- conversion and optimization history;
- asset category, scene usage, rig/skeleton compatibility, and LOD tier;
- preserved license/attribution text.

No external file is promoted from staging until license, integrity, GLB parse, material/texture references, scale/origin, skeleton/animation, and runtime loading checks pass.

## LOD4 / LOD5 project tiers

These are internal game-art quality tiers, not official CityGML labels.

- **LOD4:** detailed exterior buildings and environment assets, including roof/facade assemblies, doors, windows, trim, UVs, PBR maps, decals, and close-range collision.
- **LOD5:** hero and enterable buildings/characters/creatures with detailed interiors or rigged close-up detail, furnishings/props, interaction anchors, collision/navigation, and high-quality materials.
- Runtime distance LODs, instancing, Meshopt and KTX2/Basis remain required for performance.

See [catalog.json](./catalog.json) for source records and ingestion rules.

## Newly researched, pack-specific candidates

These are exact source pages, not generic publisher homepages:

- [Kenney City Kit (Suburban) 2.0](https://kenney.nl/assets/city-kit-suburban) — 40-piece residential kit; the publisher page identifies CC0 and provides GLTF/FBX/OBJ options.
- [Quaternius Ultimate Animated Animal Pack](https://quaternius.com/packs/ultimateanimatedanimals.html) — 12 animated animals with 12+ clips each; publisher page identifies CC0 and glTF/FBX/OBJ/Blend formats.
- [Quaternius Medieval Village MegaKit](https://quaternius.com/packs/medievalvillagemegakit.html) — modular walls, roofs, doors, windows and interior pieces; CC0. Treat as a construction kit only, then restyle assets for the modern local setting.
- [Poly Haven Tree Stump 02](https://polyhaven.com/a/tree_stump_02) — detailed forest prop, CC0, with multiple model and texture download formats.
- [ambientCG license and API](https://docs.ambientcg.com/license/) — all assets are CC0 1.0; use its [asset API](https://docs.ambientcg.com/api/v3/assets/) to select individual materials and map sets.

The catalog records these sources as candidates only. No model archive or texture set is considered integrated until the original download bytes, license file, SHA-256, and runtime validation are committed.

## Legacy asset retirement

Do not delete or relocate the current courthouse, barn, cottage, pier, boat, River Explorer, Scout, or procedural wildlife while live code still references them. Replacement is staged side-by-side. After replacement models and behaviors load in the game, pass character/creature animation and interaction regression tests, and receive a visual parity review, move the superseded originals to `game/assets/archive/` with their provenance and hashes. This keeps a rollback path and prevents missing models or broken gameplay.

## Player-facing presentation

Player menus should use familiar options such as **Performance**, **Balanced**, and **Cinematic**. Do not expose internal mesh counts, triangle budgets, coordinate math, scientific terminology, frame timings, or build-pipeline details in normal gameplay screens. Keep detailed diagnostics in developer-only QA output.
