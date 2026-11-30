# River Valley: PDAL EPT, Cesium ion and optional 3D Tiles research

This document describes optional source-data acquisition and renderer research for
the fictional River Valley entertainment game. It is not a survey-certified digital
twin or a civil/geodetic production authority. The existing Three.js game remains
the gameplay baseline while Babylon.js 9.37.2 parity is verified.

**Game-art release policy:** usable game assets may use approximate placement,
estimated elevations, artistic dimensions and unregistered preview geometry.
Missing GCPs, survey control, vertical-datum verification or human geographic
approval do not block game-art admission or game deployment. Admission still
requires a supported asset type, a compatible license/redistribution right,
truthful source attribution, technical usability and complete asset integrity.
Never describe approximate game art as surveyed or authoritative.

Scientific source metadata may retain CRS, datum, acquisition and registration
fields for provenance or a separate scientific workflow. Those fields do not
override the game-art admission contract. Tri-State Systems Manager is a
separate repository and is not part of this game integration.

## Optional source-data pipeline

USGS EPT source -> optional PDAL DEM/DSM/building-point extraction ->
SHA-256 source receipt -> optional footprint reconstruction -> local game-art
mesh/tileset -> license, payload-integrity and renderer compatibility checks.
Cesium ion is optional discovery/hosting research, never an offline requirement.

The candidate inventory is `game/data/geographic/source-registry.json`.
It records source URL, source/output CRS, source bounds, metadata digest,
generated digest and acquisition details. Scientific CRS/datum fields are
provenance metadata, not game-art admission gates. Class-6 points alone do not
reconstruct complete buildings; any generated building geometry remains an
artistic estimate unless independently established otherwise.

## PDAL acquisition (explicit opt-in)

From repository root, without network access (dry run):

    python3 game/tools/build_pdal_ept_pipelines.py dem artifacts/mv-dem.tif
    python3 game/tools/build_pdal_ept_pipelines.py dsm artifacts/mv-dsm.tif
    python3 game/tools/build_pdal_ept_pipelines.py buildings artifacts/mv-class6.laz

Use `--execute` only after checking source license, permitted use and geographic
window. The tool verifies the declared source EPSG:3857 and Classification
dimensions in live EPT metadata before launching PDAL. If the live source CRS
differs, acquisition stops rather than applying an unchecked projection.
Outputs use EPSG:26916. This optional pipeline does not certify the output or
make survey verification a prerequisite for game presentation.

## Cesium ion credential boundary

Set `CESIUM_ION_TOKEN` in a local environment or CI secret, never in source.
Use a read-only scoped token:

    python3 game/tools/verify_ion_assets.py --asset-id 6204792
    python3 game/tools/verify_ion_assets.py --asset-id 6155964

Metadata-only discovery checks expected asset types and COMPLETE state, and
redacts signed endpoint URLs. Do not delete unresolved ion asset IDs
6204790, 6155963, 6155967 automatically. No upload, asset deletion, public
token insertion or production admission is performed by this metadata check.

## Babylon 3D Tiles status

The repository contains the official NASA-AMMOS Babylon renderer adapter and
same-origin bounded asset transport. The adapter is not mounted into the live
scene because the currently tracked slim Mount Vernon tileset references payloads
that are not present in that slim directory, and the full archive has not yet
been admitted as a complete, licensed, integrity-verified, browser-tested pack.
This is a payload/compatibility limitation, not a survey or registration gate.

Before mounting a pack:
- Provide every referenced tile payload and a complete immutable file manifest.
- Verify redistribution license, attribution and SHA-256/byte lengths.
- Verify supported 3D Tiles/glTF extensions, local URLs and scene lifecycle.
- Exercise loading, cancellation, disposal, memory budgets and WebGL2 rendering
  in desktop/mobile Chromium.
- Preserve the existing regional GLBs and terrain as fallback coverage.

Do not paste CesiumJS `fromIonAssetId` calls into Babylon.js directly. PMTiles
is a separate range-addressable vector-map format, not a 3D mesh tileset; it
requires a real region-specific archive, immutable HTTP 206 range hosting,
CORS/Content-Range support, a valid layer schema and a dedicated map view.

## Tests, delivery and monitoring

Run:

    cd game
    python3 -m unittest discover -s tests -p 'test_pdal_ept_pipelines.py'
    python3 -m unittest discover -s tests -p 'test_verify_ion_assets.py'
    node --test tests/test-ion-3dtiles-adapter.cjs
    npm ci
    npm run test:babylon-preview
    npm run build:babylon-preview

CI must validate source/license/integrity contracts, asset transport, actual
Chromium WebGL2 rendering, gameplay parity, offline/hosted packaging, browser
performance and Pages deployment. Geographic registration approval is not a
game release gate. Monitor source hashes, schema drift, failed PDAL jobs, ion
status, renderer request bytes, frame pacing, memory and token redaction.

## Optional future scientific work

If a separate scientific product later requires authoritative outputs, it may
independently validate survey control, CRS transformations, vertical datum,
geoid models, authoritative footprints and registration. Keep those claims and
records separate from the entertainment game's approximate art pipeline.
