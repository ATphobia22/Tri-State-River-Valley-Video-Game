# Auto-3D City Builder — Mount Vernon / Ohio–Wabash

Hub for **experimental** city-scale tooling, minigames, and **candidate** 3D Tiles packs related to Mount Vernon, Indiana (Posey County).

| Concern | Authority |
| --- | --- |
| **Playable family game (production)** | **Babylon.js 9.37.2** at repo Pages root — `game/babylon-preview/` (WebGPU preferred, WebGL2 fallback). Three.js is **retired** from production. |
| **This folder** | Builder hub, minigames, Docker/pipeline templates, **catalog-only** tiles marker |
| **Engineering digital twin (TSM)** | Separate repo [Tri-State Systems Manager](https://github.com/ATphobia22/Tri-State-Systems-Manager) — not shipped by this game |

**CRS target:** EPSG:26916 (UTM 16N NAD83) · **Vertical intent:** NAVD88 + GEOID18 (declared targets, not proof of georeferencing)  
**Mode:** online-first streaming research · offline diorama / minigame backup

---

## Regional 3D Tiles — honest status

`tiles/mount-vernon/tileset.json` is **`NOT_DEPLOYED_NO_RENDERABLE_CONTENT`** (metadata-only, empty `children`).  
**No complete Mount Vernon binary tile pack is published on Pages.** Incomplete GLB placeholders were retired. The Babylon game falls back to its **local** terrain/building scene.

Pinned `3d-tiles-renderer`, `pmtiles`, and `h3-js` in `game/package.json` do **not** mean a continuous county stream is live.

### Activating a future pack (checklist)

1. Stage complete pack + all transitive payloads  
2. Every content URI resolves; SHA-256/size receipts pass  
3. Redistribution rights + provenance recorded  
4. Tile intake, schema, Babylon AMMOS adapter, desktop/mobile browser checks  
5. Only then enable streaming candidate in the game runtime  

Approximate artistic placement is allowed for **game art**. Never claim survey certification.

## Quick start (pipeline templates)

```bash
# Optional local pipeline scripts when present
bash pipeline/cesium_ion_upload.sh   # requires CESIUM_ION_TOKEN

# Tile intake (preview archives only — not auto-published)
python -m unittest discover -s game/tests -p test_tile_intake.py
```

## Minigames

Shared progress key: `rv-family-progress-v1`

| Path | Activity |
| --- | --- |
| `minigames/mg-hunt/` | Hunting diorama |
| `minigames/mg-fish/` | Fishing |
| `minigames/mg-cook/` | Cooking |
| `minigames/mg-scout/` | Scout |

## Skill contract (agents)

When generating twin stack code for Mount Vernon, emit:

1. `docker/docker-compose.yml` — 3DCityDB with **SRID 26916 at create time**  
2. Import / OpenDRIVE→CityGML (rtron) / 3D Tiles 1.1 scripts  
3. Viewer config: **Babylon (game)** or Cesium (web-map); RTC recenter for large coords  
4. `schemas/city_manifest.json` — CRS, LoD, sources, hashes  
5. Mark CEII / restricted utilities **UNAVAILABLE** in public packs  

See agent skill `auto-3d-city-builder` for full hard rules (verticals `H = h - N`, ASCE 38-22 QL, Indiana 811 buffers).
