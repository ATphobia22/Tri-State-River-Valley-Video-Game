import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "tools" / "build_pages.py"


def load_builder():
    spec = importlib.util.spec_from_file_location("babylon_build_pages", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class BabylonPagesBuildTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.project = Path(self.tmp.name) / "project"
        self.game = self.project / "game"
        self.city_builder = self.project / "auto-3d-city-builder"
        self.dist = self.game / "dist-babylon"
        self.assets = self.dist / "assets"
        self.output = Path(self.tmp.name) / "pages"
        self.assets.mkdir(parents=True)
        (self.dist / "babylon-preview.html").write_text(
            """<!doctype html><html><head><meta charset="utf-8">
<link rel="manifest" href="./game.webmanifest"></head><body>
<canvas id="babylon-world" tabindex="0"></canvas>
<a id="offline-download" href="./downloads/River_Valley_Babylon_Offline.zip">Download offline game bundle</a>
<script type="module" src="./assets/index-A1.js"></script></body></html>""",
            encoding="utf-8",
        )
        (self.assets / "index-A1.js").write_text(
            "window.__BABYLON_BUNDLE__ = true; // local bundled runtime\n",
            encoding="utf-8",
        )
        (self.assets / "physics.wasm").write_bytes(b"local-wasm-fixture")
        (self.game / "assets").mkdir()
        (self.game / "assets" / "icon192.png").write_bytes(b"icon-192")
        (self.game / "assets" / "icon512.png").write_bytes(b"icon-512")
        (self.game / "manifest.webmanifest").write_text(json.dumps({
            "name": "River Valley Family Adventure",
            "short_name": "River Valley",
            "description": "Babylon.js game",
            "icons": [
                {"src": "assets/icon192.png", "sizes": "192x192", "type": "image/png"},
                {"src": "assets/icon512.png", "sizes": "512x512", "type": "image/png"},
            ],
        }), encoding="utf-8")
        (self.game / "game-sw.js").write_text(
            "self.addEventListener('activate',()=>self.registration.unregister());\n",
            encoding="utf-8",
        )


        family_files = {
            "index.html": '<a href="../babylon-preview.html">Play</a><a href="minigames/mg-fish/index.html">Fish</a>',
            "shared/rv-family-progress.js": "window.RVFamilyProgress = {};\\n",
            "shared/character-roster.js": "window.RVCharacterRoster = {};\\n",
            "minigames/mg-fish/index.html": '<script src="../../shared/rv-family-progress.js"></script><script>const returnUrl = "../../";</script>',
            "minigames/mg-cook/index.html": '<script src="../../shared/rv-family-progress.js"></script><script>const returnUrl = "../../";</script>',
            "minigames/mg-scout/index.html": '<script src="../../shared/rv-family-progress.js"></script><script>const returnUrl = "../../";</script>',
        }
        for relative, content in family_files.items():
            target = self.city_builder / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
    def tearDown(self):
        self.tmp.cleanup()

    def build(self):
        load_builder().build(self.game, self.output)

    def test_publishes_babylon_at_root_and_all_aliases_share_same_bundle(self):
        self.build()
        entry = (self.output / "index.html").read_bytes()
        self.assertIn(b'id="babylon-world"', entry)
        self.assertIn(b'./assets/index-A1.js', entry)
        self.assertEqual((self.output / "game.html").read_bytes(), entry)
        self.assertEqual((self.output / "babylon-preview.html").read_bytes(), entry)
        self.assertTrue((self.output / "assets" / "index-A1.js").is_file())
        self.assertTrue((self.output / "assets" / "physics.wasm").is_file())
        self.assertFalse((self.output / "vendor" / "three.js").exists())
        self.assertFalse((self.output / "src" / "game.js").exists())
        self.assertFalse((self.output / "valley-scene").exists())
        self.assertFalse((self.output / "offline.html").exists())
        manifest = json.loads((self.output / "game.webmanifest").read_text())
        self.assertEqual(manifest["id"], "./")
        self.assertEqual(manifest["start_url"], "./")
        self.assertEqual(manifest["scope"], "./")
        for icon in manifest["icons"]:
            self.assertTrue(icon["src"].startswith("./assets/"))
            self.assertTrue((self.output / icon["src"]).is_file())
        self.assertIn("registration.unregister()", (self.output / "game-sw.js").read_text())
        self.assertNotIn("serviceWorker.register(", entry.decode())
        self.assertTrue((self.output / "downloads" / "River_Valley_Babylon_Offline.zip").is_file())
        with zipfile.ZipFile(self.output / "downloads" / "River_Valley_Babylon_Offline.zip") as archive:
            names = set(archive.namelist())
            self.assertIn("index.html", names)
            self.assertIn("assets/index-A1.js", names)
            self.assertIn("assets/physics.wasm", names)
            self.assertIn("game.webmanifest", names)
            self.assertIn("OFFLINE-README.txt", names)
            self.assertNotIn("vendor/three.js", names)
            self.assertNotIn("downloads/River_Valley_Babylon_Offline.zip", names)


    def test_publishes_babylon_family_hub_and_mini_games_online_and_offline(self):
        self.build()
        expected = [
            "auto-3d-city-builder/index.html",
            "auto-3d-city-builder/shared/rv-family-progress.js",
            "auto-3d-city-builder/shared/character-roster.js",
            "auto-3d-city-builder/minigames/mg-fish/index.html",
            "auto-3d-city-builder/minigames/mg-cook/index.html",
            "auto-3d-city-builder/minigames/mg-scout/index.html",
        ]
        for relative in expected:
            self.assertTrue((self.output / relative).is_file(), relative)
        self.assertFalse((self.output / "auto-3d-city-builder" / "viewer").exists())
        self.assertFalse((self.output / "auto-3d-city-builder" / "docker").exists())
        with zipfile.ZipFile(self.output / "downloads" / "River_Valley_Babylon_Offline.zip") as archive:
            names = set(archive.namelist())
            for relative in expected:
                self.assertIn(relative, names)
            self.assertFalse(any(name.startswith("auto-3d-city-builder/viewer/") for name in names))
            self.assertFalse(any(name.startswith("auto-3d-city-builder/docker/") for name in names))

    def test_pages_deployment_permissions_are_scoped_to_trusted_deploy_job(self):
        workflow = (ROOT.parent / ".github" / "workflows" / "deploy-pages.yml").read_text(encoding="utf-8")
        header = workflow.split("jobs:", 1)[0]
        build = workflow.split("  build:", 1)[1].split("\n  deploy:", 1)[0]
        deploy = workflow.split("  deploy:", 1)[1]
        self.assertIn("permissions:\n  contents: read", header)
        self.assertNotIn("pages: write", header)
        self.assertNotIn("id-token: write", header)
        self.assertNotIn("pages: write", build)
        self.assertNotIn("id-token: write", build)
        self.assertIn("pages: write", deploy)
        self.assertIn("id-token: write", deploy)
        self.assertIn("actions/configure-pages@v5", deploy)
        self.assertIn("actions/deploy-pages@v4", deploy)

    def test_pages_release_builds_all_optional_uastc_terrain_textures(self):
        workflow = (ROOT.parent / ".github" / "workflows" / "deploy-pages.yml").read_text(encoding="utf-8")
        self.assertIn("KTX-Software-4.4.2-Linux-x86_64.deb", workflow)
        self.assertIn("ca635ed489d8bf54fac8d7687056c651193de0740830a7738cc034adc63e3027", workflow)
        package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        self.assertIn("python3 tools/build_ktx2_naip.py", package["scripts"]["build:babylon-preview"])
        self.assertIn("command -v toktx", workflow)
        self.assertIn("Verify all UASTC terrain textures reached the production bundle", workflow)
        self.assertIn("assert len(assets) == 8", workflow)
        encoder = (ROOT / "tools" / "build_ktx2_naip.py").read_text(encoding="utf-8")
        self.assertIn('"--t2"', encoder)
        self.assertIn('"--zcmp", "18"', encoder)
        self.assertIn("if failures or converted != len(TILES):", encoder)
        self.assertIn("AB4B5458203230BB0D0A1A0A", encoder)

    def test_project_pages_base_path_and_asset_urls_are_relative(self):
        config = (ROOT / "babylon-preview" / "vite.config.mjs").read_text(encoding="utf-8")
        self.assertIn("base: './'", config)
        self.assertIn("modulePreload: false", config)
        self.build()
        for alias in ("index.html", "game.html", "babylon-preview.html"):
            html = (self.output / alias).read_text(encoding="utf-8")
            self.assertNotRegex(html, r"""(?:src|href)=[\\"']/(?!/)""",
                                f"{alias} must not escape the GitHub Pages project prefix")
            self.assertIn("./assets/index-A1.js", html)
        manifest = json.loads((self.output / "game.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(manifest["start_url"], "./")
        self.assertEqual(manifest["scope"], "./")

    def test_rejects_a_build_that_still_imports_three_js(self):
        (self.assets / "index-A1.js").write_text(
            "import * as THREE from 'three'; window.THREE = THREE;\n",
            encoding="utf-8",
        )
        with self.assertRaisesRegex(ValueError, "Three.js"):
            self.build()

    def test_rejects_a_non_babylon_or_incomplete_vite_build(self):
        (self.dist / "babylon-preview.html").write_text(
            "<!doctype html><html><body><canvas id='legacy-world'></canvas></body></html>",
            encoding="utf-8",
        )
        with self.assertRaisesRegex(ValueError, "Babylon"):
            self.build()

    def test_rejects_remote_runtime_script_dependencies(self):
        (self.dist / "babylon-preview.html").write_text(
            """<html><body><canvas id="babylon-world"></canvas>
<script type="module" src="https://cdn.example.invalid/engine.js"></script>
</body></html>""",
            encoding="utf-8",
        )
        with self.assertRaisesRegex(ValueError, "remote"):
            self.build()


if __name__ == "__main__":
    unittest.main()
