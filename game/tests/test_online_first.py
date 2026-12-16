import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class OnlineFirstTests(unittest.TestCase):
    def test_pages_builder_packages_vite_dist_before_offline_zip(self):
        source = (ROOT / "tools" / "build_pages.py").read_text(encoding="utf-8")
        self.assertIn("dist-babylon", source)
        self.assertIn("River_Valley_Babylon_Offline.zip", source)
        self.assertNotIn("River_Valley_Family_Adventure_OFFLINE.html", source)

    def test_online_vite_build_runs_before_pages_packaging(self):
        command = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"]["build"]
        self.assertLess(command.index("build:babylon-preview"), command.index("tools/build_pages.py"))

    def test_babylon_entry_uses_local_modules_without_remote_cdns(self):
        html = (ROOT / "babylon-preview.html").read_text(encoding="utf-8")
        self.assertIn('id="babylon-world"', html)
        self.assertIn("./babylon-ui.js", html)
        self.assertIn("./babylon-preview/main.js", html)
        self.assertNotIn("three.js", html.lower())


if __name__ == "__main__":
    unittest.main()
