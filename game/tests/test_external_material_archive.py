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
    def test_extracts_safe_jpeg_material_maps_and_hash_manifest(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "material.zip"
            jpg = b"\xff\xd8\xff" + b"texture-data"
            with zipfile.ZipFile(archive, "w") as zipped:
                zipped.writestr("Bricks097_Color.jpg", jpg)
                zipped.writestr("Bricks097_Roughness.jpg", jpg)
                zipped.writestr("LICENSE.txt", b"CC0 1.0")
            result = MODULE.extract_material_archive(archive, root / "out")
            self.assertEqual(len(result["files"]), 3)
            self.assertEqual(result["extractedBytes"], len(jpg) * 2 + len(b"CC0 1.0"))
            self.assertTrue((root / "out" / "bundle-manifest.json").is_file())

    def test_rejects_path_traversal_and_non_image_payloads(self):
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

    def test_rejects_non_jpeg_texture_signatures(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            archive = root / "bad.zip"
            with zipfile.ZipFile(archive, "w") as zipped:
                zipped.writestr("not-a-jpeg.jpg", b"not-jpeg")
            with self.assertRaisesRegex(ValueError, "signature"):
                MODULE.extract_material_archive(archive, root / "out")


if __name__ == "__main__":
    unittest.main()
