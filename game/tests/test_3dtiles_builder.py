from __future__ import annotations

import importlib.util
import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("build_3dtiles", ROOT / "tools" / "build_3dtiles.py")
MODULE = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(MODULE)


def write_glb(path: Path, extensions=None):
    document = {"asset": {"version": "2.0"}, "extensionsUsed": extensions or ["EXT_mesh_features", "EXT_structural_metadata"]}
    chunk = json.dumps(document, separators=(",", ":")).encode("utf-8")
    chunk += b" " * ((4 - len(chunk) % 4) % 4)
    total_length = 12 + 8 + len(chunk)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, total_length) + struct.pack("<I4s", len(chunk), b"JSON") + chunk)


def explicit_tileset():
    return {
        "asset": {"version": "1.1"},
        "geometricError": 100,
        "root": {
            "boundingVolume": {"box": [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10]},
            "geometricError": 0,
            "refine": "REPLACE",
            "content": {"uri": "tile.glb"},
            "children": []
        }
    }


class TilesetBuilderTests(unittest.TestCase):
    def test_validates_explicit_3dtiles_11_box_and_glb_metadata(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "tileset.json").write_text(json.dumps(explicit_tileset()), encoding="utf-8")
            write_glb(root / "tile.glb")
            report = MODULE.validate_tileset(root / "tileset.json")
            self.assertTrue(report["ok"], report["errors"])
            self.assertTrue(report["babylonStructuralCompatibility"])
            self.assertFalse(report["babylonRuntimeAccepted"])
            self.assertEqual(report["format"], "OGC 3D Tiles 1.1")

    def test_implicit_region_tileset_is_valid_but_not_direct_babylon_compatible(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            document = {
                "asset": {"version": "1.1"},
                "geometricError": 100,
                "root": {
                    "boundingVolume": {"region": [-1.0, -1.0, 1.0, 1.0, 0.0, 100.0]},
                    "geometricError": 100,
                    "refine": "ADD",
                    "content": {"uri": "t/{level}/{x}/{y}.glb"},
                    "implicitTiling": {
                        "subdivisionScheme": "QUADTREE",
                        "subtreeLevels": 2,
                        "availableLevels": 4,
                        "subtrees": {"uri": "subtrees/{level}/{x}/{y}.subtree"}
                    }
                }
            }
            (root / "tileset.json").write_text(json.dumps(document), encoding="utf-8")
            (root / "subtrees" / "0" / "0").mkdir(parents=True)
            (root / "subtrees" / "0" / "0" / "0.subtree").write_bytes(b"subtree-fixture")
            write_glb(root / "t" / "0" / "0" / "0.glb")
            report = MODULE.validate_tileset(root / "tileset.json")
            self.assertTrue(report["ok"], report["errors"])
            self.assertFalse(report["babylonStructuralCompatibility"])
            self.assertTrue(report["usesImplicitTiling"])
            self.assertIn("region", report["boundingVolumeKinds"])

    def test_rejects_external_content_uri(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            document = explicit_tileset()
            document["root"]["content"]["uri"] = "https://example.org/tile.glb"
            (root / "tileset.json").write_text(json.dumps(document), encoding="utf-8")
            write_glb(root / "tile.glb")
            report = MODULE.validate_tileset(root / "tileset.json")
            self.assertFalse(report["ok"])
            self.assertTrue(any("external" in error for error in report["errors"]))

    def test_rejects_invalid_glb_feature_metadata(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "tileset.json").write_text(json.dumps(explicit_tileset()), encoding="utf-8")
            write_glb(root / "tile.glb", ["KHR_mesh_quantization"])
            report = MODULE.validate_tileset(root / "tileset.json")
            self.assertFalse(report["ok"])
            self.assertTrue(any("feature metadata extensions" in error for error in report["errors"]))

    def test_rejects_unsupported_3dtiles_version(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            document = explicit_tileset()
            document["asset"]["version"] = "1.0"
            (root / "tileset.json").write_text(json.dumps(document), encoding="utf-8")
            write_glb(root / "tile.glb")
            report = MODULE.validate_tileset(root / "tileset.json")
            self.assertFalse(report["ok"])
            self.assertTrue(any("version must be 1.1" in error for error in report["errors"]))

    def test_build_provenance_hashes_cityjson_and_tile_outputs(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "source.city.json"
            output = root / "tiles"
            output.mkdir()
            source.write_text('{"type":"CityJSON","version":"2.0"}', encoding="utf-8")
            (output / "tileset.json").write_text('{"asset":{"version":"1.1"}}', encoding="utf-8")
            write_glb(output / "tile.glb")
            provenance_path = MODULE.write_build_provenance([source], output, ["https://www.opengis.net/def/crs/EPSG/0/7415"])
            provenance = json.loads(provenance_path.read_text(encoding="utf-8"))
            self.assertEqual(provenance["classification"], "CANDIDATE")
            self.assertEqual(provenance["sourceFiles"][0]["sha256"], __import__("hashlib").sha256(source.read_bytes()).hexdigest())
            self.assertEqual(len(provenance["outputFiles"]), 2)
            self.assertFalse(provenance["babylonRuntimeAccepted"])

    def test_build_invokes_tyler_executable_before_cityjson_input_directory(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            input_dir = root / "cityjson"
            input_dir.mkdir()
            source = input_dir / "sample.json"
            source.write_text(json.dumps({
                "type": "CityJSON",
                "version": "2.0",
                "metadata": {"referenceSystem": "https://www.opengis.net/def/crs/EPSG/0/7415"},
            }), encoding="utf-8")
            docker_commands = []
            staged_input_snapshots = []

            def fake_run(command, check):
                if command[0] == "/usr/bin/docker":
                    docker_commands.append(command)
                    image_index = command.index(MODULE.DEFAULT_IMAGE)
                    staged_input = root / command[image_index + 2].removeprefix("/work/")
                    staged_input_snapshots.append(sorted(
                        path.relative_to(staged_input).as_posix()
                        for path in staged_input.rglob("*.city.json")
                    ))
                    output_dir = root / "tiles"
                    output_dir.mkdir(exist_ok=True)
                    (output_dir / "tileset.json").write_text(json.dumps(explicit_tileset()), encoding="utf-8")
                    write_glb(output_dir / "tile.glb")
                return None

            with patch.object(MODULE.shutil, "which", return_value="/usr/bin/docker"), patch.object(
                MODULE.subprocess, "run", side_effect=fake_run
            ):
                report = MODULE.build_tileset(root, "cityjson", "tiles", implicit=False)

            self.assertTrue(report["ok"], report["errors"])
            self.assertEqual(len(docker_commands), 1)
            command = docker_commands[0]
            image_index = command.index(MODULE.DEFAULT_IMAGE)
            self.assertEqual(command[image_index + 1], "tyler")
            self.assertTrue(command[image_index + 2].startswith("/work/.tyler-cityjson-"))
            self.assertEqual(staged_input_snapshots, [["sample.city.json"]])

    def test_rejects_unsafe_relative_uri(self):
        with self.assertRaises(MODULE.TilesetError):
            MODULE._safe_relative_uri("../outside.glb", "fixture")


if __name__ == "__main__":
    unittest.main()
