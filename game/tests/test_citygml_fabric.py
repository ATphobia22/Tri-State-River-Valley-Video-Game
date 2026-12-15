from __future__ import annotations

import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("citygml_fabric", ROOT / "tools" / "citygml_fabric.py")
MODULE = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(MODULE)


def valid_cityjson():
    return {
        "type": "CityJSON",
        "version": "2.0",
        "transform": {"scale": [0.001, 0.001, 0.001], "translate": [0.0, 0.0, 0.0]},
        "metadata": {"referenceSystem": "https://www.opengis.net/def/crs/EPSG/0/7415"},
        "CityObjects": {
            "building-1": {
                "type": "Building",
                "attributes": {"function": "residential"},
                "geometry": [{"type": "MultiSurface", "lod": "2", "boundaries": [[[0, 1, 2, 3]]]}],
            }
        },
        "vertices": [[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]],
    }


class CityJsonFabricTests(unittest.TestCase):
    def test_detects_legacy_citygml_20_and_citygml_30(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "source.gml"
            source.write_text('<core:CityModel xmlns:core="http://www.opengis.net/citygml/3.0"/>', encoding="utf-8")
            self.assertEqual(MODULE.detect_citygml_version(source), "3.0")
            source.write_text('<core:CityModel xmlns:core="http://www.opengis.net/citygml/2.0"/>', encoding="utf-8")
            self.assertEqual(MODULE.detect_citygml_version(source), "2.0")

    def test_valid_cityjson_20_passes(self):
        self.assertEqual(MODULE.validate_cityjson(valid_cityjson()), [])

    def test_rejects_wrong_cityjson_version(self):
        document = valid_cityjson()
        document["version"] = "1.1"
        self.assertTrue(any("version" in error for error in MODULE.validate_cityjson(document)))

    def test_rejects_missing_crs_reference(self):
        document = valid_cityjson()
        document["metadata"] = {}
        self.assertTrue(any("referenceSystem" in error for error in MODULE.validate_cityjson(document)))

    def test_rejects_zero_transform_scale(self):
        document = valid_cityjson()
        document["transform"]["scale"][1] = 0
        self.assertTrue(any("zero scale" in error for error in MODULE.validate_cityjson(document)))

    def test_rejects_out_of_range_geometry_vertex(self):
        document = valid_cityjson()
        document["CityObjects"]["building-1"]["geometry"][0]["boundaries"][0][0][-1] = 99
        self.assertTrue(any("out of range" in error for error in MODULE.validate_cityjson(document)))

    def test_rejects_float_vertex_coordinate(self):
        document = valid_cityjson()
        document["vertices"][0][0] = 0.25
        self.assertTrue(any("vertices[0]" in error for error in MODULE.validate_cityjson(document)))

    def test_rejects_horizontal_only_epsg_2966_as_cityjson_3d_reference(self):
        document = valid_cityjson()
        document["metadata"]["referenceSystem"] = "https://www.opengis.net/def/crs/EPSG/0/2966"
        self.assertTrue(any("horizontal only" in error for error in MODULE.validate_cityjson(document)))

    def test_validates_geometry_instance_template_and_matrix(self):
        document = valid_cityjson()
        document["geometry-templates"] = {
            "templates": [{"type": "MultiSurface", "lod": "2", "boundaries": [[[0, 1, 2]]]}],
            "vertices-templates": [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]
        }
        document["CityObjects"]["building-1"]["geometry"] = [{
            "type": "GeometryInstance",
            "lod": "2",
            "template": 0,
            "boundaries": [0],
            "transformationMatrix": [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
        }]
        self.assertEqual(MODULE.validate_cityjson(document), [])

    def test_rejects_non_object_city_feature(self):
        document = valid_cityjson()
        document["CityObjects"]["building-1"] = "not-an-object"
        self.assertTrue(any("expected object" in error for error in MODULE.validate_cityjson(document)))

    def test_source_manifest_has_explicit_horizontal_and_vertical_reference(self):
        manifest = json.loads((ROOT / "reference_db" / "sources_manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(MODULE.validate_source_manifest(manifest, ROOT.parent), [])
        self.assertEqual(manifest["engineeringReference"]["horizontalCrs"], "EPSG:2966")
        self.assertEqual(manifest["engineeringReference"]["verticalDatum"], "NAVD88")
        self.assertEqual(manifest["engineeringReference"]["geoidModel"], "GEOID18")

    def test_manifest_verifies_local_artifact_sha256(self):
        manifest = json.loads((ROOT / "reference_db" / "sources_manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(MODULE.validate_source_manifest(manifest, ROOT.parent), [])
        manifest["datasets"][0]["sha256"] = "0" * 64
        self.assertTrue(any("does not match materialized artifact" in error for error in MODULE.validate_source_manifest(manifest, ROOT.parent)))

    def test_manifest_rejects_missing_dataset_hash(self):
        manifest = json.loads((ROOT / "reference_db" / "sources_manifest.json").read_text(encoding="utf-8"))
        manifest["datasets"] = [{
            "id": "unhashed",
            "provider": "test",
            "upstreamUrl": "https://example.org/data",
            "retrievedAt": "2026-12-15T00:00:00Z",
            "license": "CC0-1.0",
            "sourceCrs": "EPSG:2966",
            "verticalDatum": "NAVD88",
            "byteLength": 10,
            "classification": "CANDIDATE"
        }]
        self.assertTrue(any("sha256" in error for error in MODULE.validate_source_manifest(manifest)))


if __name__ == "__main__":
    unittest.main()
