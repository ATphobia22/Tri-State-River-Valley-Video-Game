# Open geospatial and 4D simulation fabric

## Scope

This implementation belongs to the Tri-State River Valley game repository. The browser runtime remains Babylon.js 9.37.2 with the existing Havok V2 integration. The static GitHub Pages deployment does not require PostgreSQL, PostGIS, a proprietary hosted GIS service, or a continuously running backend. 3DCityDB v5 (Apache-2.0) is catalogued as an optional local ETL/analysis store for full CityGML 3.0 conceptual-model management; it requires PostgreSQL 15+/PostGIS 3.3+ and is not installed or required by the game. Its current v5 export documentation covers CityGML and CityJSON; do not treat it as a released 3D Tiles exporter.

The reference catalog lives in `game/reference_db/sources_manifest.json`. It inventories the existing Mount Vernon IGIO roads, building footprints, imagery, derived control-point proxies, and the USGS 3DEP acquisition receipt, as well as the new standards and research portals. Checked-in artifacts with a materialized path are verified against their recorded SHA-256 during CI. The Posey 2013 USGS LiDAR EPT entry remains an unmaterialized candidate because its CRS and vertical datum are not yet verified. Source data are not considered production-ready merely because an upstream endpoint or dataset exists. Each materialized dataset must carry its upstream URL, retrieval timestamp, license, horizontal CRS, vertical datum, SHA-256 digest, and an explicit candidate/verified/rejected classification; byte length is recorded when the source artifact is available.

## CityGML and CityJSON pipeline

1. Preserve original CityGML source files and their license/provenance records.
2. Validate source CityGML with the pinned `citygml4j/citygml-tools:v2.5.0` image.
3. Upgrade CityGML 1.0/2.0 inputs to CityGML 3.0.
4. Convert CityGML 3.0 to CityJSON 2.0.
5. Run the project CityJSON structural validator before any rendering or downstream conversion.
6. Tile accepted CityJSON with 3DGI Tyler 0.4.1 into OGC 3D Tiles 1.1. Tyler writes GLB payloads, per-CityObject feature metadata, and optional implicit tiling.
7. Validate the tileset, local GLB payloads, and feature metadata before any publication.
8. Do not attach Tyler output directly to the current Babylon renderer: Tyler emits geographic `region` bounding volumes, while the Babylon implementation in the existing NASA AMMOS `3d-tiles-renderer` 0.5.4 dependency does not support `region` bounds and requires a right-handed scene. The game-side region-to-local-box adapter and browser acceptance test are a separate compatibility gate; a format-valid tileset is not yet a Babylon-runtime acceptance result.

The CityJSON specification's current published specification revision is 2.0.2; the `version` member in a CityJSON 2.0 data object remains `2.0`. CityJSON is a defined subset of the CityGML 3.0 conceptual model, not a lossless encoding of every CityGML module or ADE. Preserve the original CityGML 3.0 artifact as the semantic archive; test feature-by-feature conversion of storeys, building units, interior spaces, point clouds, appearances, versioning, and Dynamizers before treating the CityJSON/GLB output as equivalent. CityJSON vertices are integer triplets transformed by the document's scale and translate arrays. Geometry boundaries reference the shared vertex array by zero-based index. The validator checks these invariants and the project CRS metadata contract.

Example commands:

```bash
python game/tools/citygml_fabric.py validate-manifest game/reference_db/sources_manifest.json

python game/tools/citygml_fabric.py convert \
  --workspace data/citygml \
  --input raw/posey_buildings.gml \
  --output build/posey

python game/tools/citygml_fabric.py validate-cityjson \
  data/citygml/build/posey/cityjson/posey_buildings.city.json
```

The conversion command uses Docker and requires the workspace to exist. Its input and output paths are relative to that workspace. The pinned upstream image runs the `upgrade` and `to-cityjson` commands with an explicit output directory. The script fails if conversion produces zero or multiple output files or if CityJSON validation fails.

## Coordinate and vertical reference policy

- Engineering horizontal CRS: EPSG:2966, NAD83 / Indiana West (US survey feet).
- Engineering vertical datum: NAVD88.
- Geoid model: GEOID18, used only for supported NAD83(2011) ellipsoidal-to-orthometric height conversions.
- Babylon render coordinates: local east-north-up metres relative to an explicit origin.

EPSG:2966 is a horizontal projected CRS. It must not be treated as a complete 3D CRS. A CityJSON `metadata.referenceSystem` value must identify the actual CRS used by that CityJSON document; the source manifest separately records the project's horizontal and vertical reference. Every vertical conversion requires source-specific evidence. Unverified elevation data cannot be relabelled as NAVD88.

## 4D hydrology and hydraulics

The game consumes the canonical `tri-state-river-valley-hydrology-scenario/v1` contract. The schema is in `game/reference_db/hydrology-scenario.schema.json`; validation and feet-to-metres normalization are implemented by `game/tools/hydrology_scenario.py`. The Babylon timeline adapter is `game/babylon-preview/hydrology-timeline.mjs`.

A scenario contains:

- a stable scenario ID and classification (baseline, observed, forecast, design event, or hindcast);
- source provider, source URL, source license, retrieval timestamp, source CRS, and optional source-file SHA-256;
- model engine, exact engine version, model ID, and calibration status;
- explicit NAVD88/GEOID18 vertical reference and a vertical-transformation receipt when verified;
- strictly increasing RFC 3339 timestamps and water-surface elevations.

The scenario can also be exported as an OGC CityGML 3.0 Dynamizer property fragment. Small series use inline `GenericTimeseries` / `TimeValuePair` elements; larger series use an external CSV referenced by `TabulatedFileTimeseries`. The fragment is intended to be inserted under the target feature's `core:dynamizer` property. The supplied `--attribute-ref` must identify a real attribute on that CityGML feature; the exporter does not invent a CityGML property or a target feature.

```bash
python game/tools/hydrology_scenario.py export-citygml-dynamizer \
  game/babylon-preview/data/hydrology/posey-design-event.json \
  --attribute-ref waterSurfaceElevation \
  --output data/citygml/fragments/posey-water-dynamizer.xml

python game/tools/hydrology_scenario.py export-citygml-dynamizer \
  game/babylon-preview/data/hydrology/posey-design-event.json \
  --attribute-ref waterSurfaceElevation \
  --external-csv data/citygml/fragments/posey-water-stage.csv \
  --output data/citygml/fragments/posey-water-dynamizer.xml
```

The output is a GML property fragment, not a complete CityGML document. After embedding it in the correct CityGML 3.0 feature, validate the complete GML document with the pinned `citygml-tools validate` command. Keep the canonical JSON scenario as the runtime/provenance record because CityJSON conversion is not assumed to preserve every Dynamizer or other CityGML 3.0 module.

The JavaScript adapter converts feet to metres, samples exact timestamps, linearly interpolates between adjacent samples in O(log n), and refuses to extrapolate beyond the supplied time interval. It returns absolute NAVD88 elevation. Gauge height remains relative to its gauge datum; a feet-to-metres conversion changes units only and does not transform the gauge datum to NAVD88. The renderer must subtract an explicitly documented NAVD88 local origin before assigning Babylon Y coordinates; it must never mix absolute orthometric elevation with the current local game frame. The verified-only runtime bridge is exposed as `window.valleyHydrology.loadScenario(scenario, localOrigin)`, `window.valleyHydrology.scrub(timestamp)`, and `window.valleyHydrology.unload()`. A scenario and a separate local-origin control record must both carry SHA-256 provenance, source license, retrieval time, NAVD88/GEOID18 verification, and transformation receipts. The bridge computes one local Y value and asserts that the Babylon river meshes and Havok fishing-bobber buoyancy adapter accept that exact same value. The existing water footprint is moved vertically; this does not synthesize flood extents or wet/dry polygons. Havok applies a capped Archimedean displaced-volume impulse to the fishing bobber each render step; its 0.00045 m³ displacement calibration is a gameplay parameter, not a surveyed physical property. Devices without Havok retain the existing deterministic visual-float fallback. No live scenario is activated by default because the repository does not yet contain a verified NAVD88 elevation for the local game origin.

HEC-RAS HDF5 can be inspected and imported directly. The documented 2D output tree contains a `Water Surface` matrix under `Results/Unsteady/Output/Output Blocks/Base Output/Unsteady Time Series/2D Flow Areas/<area>/` and a shared `Time Date Stamp` vector. Select the exact area dataset and zero-based cell index; explicitly declare matrix orientation and model timezone offset rather than guessing either.

Run `inspect-hec-ras-hdf` against the actual HEC-RAS output file first. Then pass the exact WSE dataset path, time dataset path, zero-based cell index, and matrix orientation reported by inspection to `import-hec-ras-hdf`. These values are model-specific; the importer deliberately does not guess a 2D flow area or cell index. Supply the model's explicit timezone offset (or UTC) and metadata containing the source CRS, vertical datum, units, license, model ID, and retrieval time.

HDF5 support is optional and requires `python -m pip install h5py`. The importer records the HDF file's SHA-256 and byte length in scenario provenance. It does not infer vertical datum, CRS, model timezone, matrix orientation, cell identity, or regulatory validity; these must be supplied and reviewed in the metadata and extraction arguments.

To ingest a HEC-RAS Mapper CSV export instead, prepare a metadata JSON file containing all required scenario fields except `timeSeries`, then run:

```bash
python game/tools/hydrology_scenario.py import-csv \
  data/exports/posey_wse.csv \
  --metadata data/exports/posey_scenario_metadata.json \
  --output game/babylon-preview/data/hydrology/posey-design-event.json

python game/tools/hydrology_scenario.py validate \
  game/babylon-preview/data/hydrology/posey-design-event.json
```

HEC-RAS 2D HDF output includes time-series water-surface elevation and face-velocity datasets. Preserve the original HDF file and the exact HEC-RAS plan, geometry, projection, units, time window, and extraction method with the derived CSV. Do not infer vertical datum or station identity from the HDF filename.

HEC-HMS 4.14 is currently the stable reference in the USACE downloads listing. HEC-HMS 4.15 is tracked as beta until the official downloads page confirms a final stable release. Both HEC-HMS and HEC-RAS are free USACE software, not OSI open-source projects; the data-processing and game-side adapters remain open-source and do not require these applications at runtime.

## External live data

USGS Water Data APIs provide observed streamflow, gage height, and monitoring-location metadata. NOAA NWPS provides official forecast stage/flow products and gauge metadata. Live observations and official forecasts must remain separate from modelled design-event simulations. Store provider approval/provisional status, retrieval time, units, and license/attribution in each ingestion record. A live API value is not automatically a surveyed water-surface elevation or a FEMA regulatory profile.

## 3D Tiles and Babylon

OGC 3D Tiles 1.1 supports glTF 2.0 content, metadata, and implicit tiling. The existing game already includes a tile streaming/LOD stack and a `3d-tiles-renderer` dependency. A new tileset must pass the existing tileset/pack integrity gates, include valid bounds and transforms, preserve provenance, and load from the same-origin Pages asset tree. No Cesium ion token or remote proprietary runtime is required.

The CityGML/CityJSON conversion stage is followed by the pinned open-source Tyler 0.4.1 exporter. Tyler supports regular CityJSON and CityJSONSeq input and writes 3D Tiles 1.1 with GLB payloads and structural feature metadata. The Docker image's combined license metadata must be reviewed before redistribution. The OGC specification defines the streaming format, not a universal exporter.

Build a tileset from a validated CityJSON directory:

```bash
python game/tools/build_3dtiles.py build \
  --workspace data/citygml \
  --input build/posey/cityjson \
  --output build/posey/tiles
```

The builder runs the pinned `3dgi/tyler:0.4.1` image with networking disabled, validates the resulting 3D Tiles 1.1 manifest, checks every GLB header and required feature-metadata extension, and reports whether the output is directly compatible with the current Babylon renderer. The default implicit/geographic-region output is format-valid but intentionally reported as not directly Babylon-loadable until the renderer's region-bounds limitation is resolved.

## Validation

The new GitHub Actions workflow runs:

- CityJSON structural and geometry-index tests;
- source-manifest and provenance policy tests;
- hydrology scenario validation and unit-normalization tests;
- deterministic Babylon timeline sampling/interpolation tests.

The existing production build, desktop/mobile WebGL2 acceptance, asset admission, and Pages deployment gates remain independent and unchanged.


## Optional open-source tools and license boundaries

- **cjval 0.10.0 (MIT)** is the official CityJSON/CityJSONSeq schema and structural validator. The KIT fixture CI job runs it after conversion. It does not validate 3D primitive topology.
- **val3dity 2.7.0 (GPL-3.0)** is the separate ISO 19107 3D primitive validator. It is catalogued as optional QA only and is not linked into the game runtime.
- **cjio 0.10.1 (MIT)** provides optional CityJSON reprojection, filtering, merge, cleaning, and GLB export operators. The current conversion path does not depend on it.
- **FlatCityBuf 0.6.0 (MIT)** is the strongest future option for very large online-first city datasets: its TypeScript reader supports indexed HTTP Range access without a server. It is catalogued but not yet bundled into Babylon; benchmark its bundle size, browser memory, and semantics against the current 3D Tiles path before adoption.
- **etiles 0.0.2-alpha.1 (MIT OR Apache-2.0)** handles LAS, LAZ, E57, and XYZ point clouds to implicit 3D Tiles 1.1. It is early-stage and is kept separate from Tyler's CityJSON mesh conversion until its outputs pass the same CRS, GLB, metadata, and browser acceptance gates.
- **GEORES (MIT)** is an optional CityGML authoring bridge but requires SketchUp, so it is not part of the open-source runtime/build pipeline. **BIMserver (AGPL-3.0)** is not adopted because its plugin ecosystem has mixed licenses and its IFCEngine dependency is identified as non-open-source.
- **KITModelViewer/FZKViewer** is freeware rather than a source-licensed open-source dependency. **Aristoteles** remains an unverified legacy viewer reference because a current source license and maintained release could not be confirmed.

These tools are recorded in `reference_db/sources_manifest.json` with their roles and adoption status. No desktop freeware, proprietary GIS authoring application, AGPL server, or unverified legacy viewer is required to build or run the game.


## CityGML ADE preservation gate

The KIT Modellbahnbruecke fixture intentionally exercises an important conversion limitation. The upstream CityGML 2.5.0 upgrader reports that non-CityGML namespaces are skipped unless a matching ADE extension is loaded; the fixture includes WFS, SMIL, and German noise ADE namespaces. Its generated CityGML 3.0 and CityJSON outputs therefore prove core CityGML conversion, not lossless preservation of those ADE payloads.

For authoritative municipal ingestion, always retain the immutable source GML and its SHA-256. Treat any converter warning about unsupported namespaces, ADE modules, external references, or discarded content as a non-lossless conversion receipt. Do not promote the derived CityJSON/GLB/3D Tiles as a complete authoritative municipal model until the affected ADE data has been mapped into supported CityJSON extensions or a separately validated sidecar and the source-to-output semantic inventory has been reconciled. The KIT fixture CI is a conversion compatibility test only; it does not waive this production admission gate.
