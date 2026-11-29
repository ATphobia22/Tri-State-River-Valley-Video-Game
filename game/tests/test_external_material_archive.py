import importlib.util
import tempfile
import unittest
import zipfile
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[1] / "tools" / "extract-material-bundles.py"
SPEC = importlib.util.spec_from_file_location("extract_material_bundles", MODULE_PATH)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ExternalMaterialArchiveTests(unittest.TestCase):
    def test_extracts_pbr_maps_and_material_description_from_current_bundle(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "material.zip"
            jpg = b"\xff\xd8\xff" + b"texture-data"
            png = b"\x89PNG\r\n\x1a\n" + b"preview-data"
            with zipfile.ZipFile(archive, "w") as zipped:
                zipped.writestr("Bricks097_1K-JPG_Color.jpg", jpg)
                zipped.writestr("Bricks097_1K-JPG_NormalGL.jpg", jpg)
                zipped.writestr("Bricks097.png", png)
                zipped.writestr("Bricks097_1K-JPG.mtlx", b"<materialx version='1.38'/>")
                zipped.writestr("Bricks097_1K-JPG.blend", b"BLENDER-binary-not-needed")
                zipped.writestr("Bricks097_1K-JPG.tres", b"[gd_resource]")
                zipped.writestr("Bricks097_1K-JPG.usdc", b"usd-binary-not-needed")
                zipped.writestr("LICENSE.txt", b"CC0 1.0")
            result = MODULE.extract_material_archive(archive, root / "out")
            self.assertEqual(len(result["files"]), 5)
            self.assertEqual(result["expandedBytes"], len(jpg) * 2 + len(png) +
                             len(b"<materialx version='1.38'/>") + len(b"CC0 1.0") +
                             len(b"BLENDER-binary-not-needed") + len(b"[gd_resource]") +
                             len(b"usd-binary-not-needed"))
            self.assertEqual(len(result["skippedArtifacts"]), 3)
            self.assertTrue((root / "out" / "bundle-manifest.json").is_file())
            self.assertFalse((root / "out" / "Bricks097_1K-JPG.blend").exists())

    def test_rejects_path_traversal_and_unrecognized_payloads(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "unsafe.zip"
            with zipfile.ZipFile(archive, "w") as zipped:
                zipped.writestr("../escape.jpg", b"\xff\xd8\xffpayload")
            with self.assertRaisesRegex(ValueError, "unsafe"):
                MODULE.extract_material_archive(archive, root / "out")
            archive2 = root / "unexpected.zip"
            with zipfile.ZipFile(archive2, "w") as zipped:
                zipped.writestr("payload.exe", b"bad")
            with self.assertRaisesRegex(ValueError, "unexpected"):
                MODULE.extract_material_archive(archive2, root / "out2")

    def test_rejects_invalid_image_signatures(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "bad.jpg.zip"
            with zipfile.ZipFile(archive, "w") as zipped:
                zipped.writestr("not-a-jpeg.jpg", b"not-jpeg")
            with self.assertRaisesRegex(ValueError, "JPEG"):
                MODULE.extract_material_archive(archive, root / "out")


if __name__ == "__main__":
    unittest.main()
