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


## Publisher-backed exterior and PBR import

The fixed ingestion plan in `ingestion-plan.json` selects six individual CC0 exterior buildings from [Grab3D's City Builder Pack](https://grab3d.com/packs/city-builder-pack/): corner shop, bookstore, pizzeria, cafe, suburban family house, and market hall. Their individual publisher API records, full GLB files, `LICENSE.txt`, source manifests, dimensions, PBR channel declarations, origin disclosures, byte lengths, and SHA-256 hashes are preserved under `imported/grab3d/`.

The same workflow downloads and safely extracts 1K-JPG PBR map sets for Bricks 097, Asphalt 033, Concrete 049, and Wood 099 from ambientCG's official API. The source ZIP checksums and every extracted texture/document checksum are recorded in `imported/manifest.json`. Source texture maps remain developer-side assets until a runtime material assignment explicitly uses them.

Run the publisher import locally from the repository root with:

```sh
node game/tools/ingest-external-assets.mjs
```

The GitHub Actions workflow `.github/workflows/ingest-external-game-assets.yml` runs on changes to the allowlist/import pipeline or by manual dispatch. It verifies the source files, tests safe extraction, builds the Babylon preview, runs the existing game regression/build pipeline, then commits only the imported asset directory. The generated commit is never force-pushed.

Babylon's `external-town-assets.mjs` loads only the allowlisted local GLBs, enforces same-origin requests, verifies SHA-256 before decode, selects footprint-compatible building placements, drapes them to the existing game terrain, and excludes substituted footprints from fallback massing. These are closed LOD4 exteriors, not enterable interiors. The project-original courthouse, characters, wildlife, and legacy runtime models are not replaced or deleted.
