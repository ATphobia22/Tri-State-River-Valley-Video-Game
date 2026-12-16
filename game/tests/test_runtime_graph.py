import struct
import tempfile
import unittest
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = spec_from_file_location("audit_runtime_graph", ROOT / "tools" / "audit_runtime_graph.py")
mod = module_from_spec(spec)
spec.loader.exec_module(mod)


class RuntimeGraphAudit(unittest.TestCase):
    def test_actual_repository_dependency_graph_is_closed(self):
        result = mod.audit(ROOT)
        self.assertEqual(result["errors"], [])
        self.assertTrue(result["ok"])
        self.assertGreaterEqual(result["scripts"], 2)
        self.assertEqual(result["models"], 8)  # Six existing game models plus two skinned character LODs

    def test_rejects_untrusted_remote_and_missing_scripts(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "babylon-preview.html").write_text(
                '<script type="module" src="https://cdn.example/evil.js"></script>'
                '<script type="module" src="./babylon-preview/main.js"></script>',
                encoding="utf-8",
            )
            (root / "game-sw.js").write_text(
                "self.addEventListener('activate', () => self.registration.unregister());",
                encoding="utf-8",
            )
            result = mod.audit(root)
            self.assertFalse(result["ok"])
            self.assertTrue(any("Unsafe or remote" in x for x in result["errors"]))
            self.assertTrue(any("Missing runtime dependency" in x for x in result["errors"]))

    def test_rejects_active_service_worker_handlers(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "babylon-preview.html").write_text(
                '<script type="module" src="./babylon-ui.js"></script>'
                '<script type="module" src="./babylon-preview/main.js"></script>',
                encoding="utf-8",
            )
            (root / "game-sw.js").write_text(
                "self.addEventListener('fetch', () => {});",
                encoding="utf-8",
            )
            result = mod.audit(root)
            self.assertFalse(result["ok"])
            self.assertTrue(any("Legacy service worker must unregister" in err for err in result["errors"]))

    def test_missing_files_are_not_an_empty_success(self):
        with tempfile.TemporaryDirectory() as folder:
            result = mod.audit(Path(folder))
            self.assertFalse(result["ok"])
            self.assertTrue(result["errors"])


if __name__ == "__main__":
    unittest.main()
