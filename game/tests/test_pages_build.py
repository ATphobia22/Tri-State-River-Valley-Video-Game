import json
import tempfile
import unittest
from pathlib import Path
from importlib.util import spec_from_file_location, module_from_spec

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'tools' / 'build_pages.py'


class PagesBuildTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name) / 'site'

    def tearDown(self):
        self.tmp.cleanup()

    def build(self):
        dist = ROOT / 'dist-babylon'
        if not (dist / 'babylon-preview.html').is_file():
            self.skipTest('dist-babylon missing; run npm run build:babylon first')
        spec = spec_from_file_location('build_pages', SCRIPT)
        mod = module_from_spec(spec)
        spec.loader.exec_module(mod)
        mod.build(ROOT, self.out)

    def test_babylon_production_root_not_redirect(self):
        self.build()
        html = (self.out / 'index.html').read_text(encoding='utf-8')
        self.assertLess(len(html), 500_000)
        self.assertIn('babylon-world', html)
        self.assertNotIn('serviceWorker.register(', html)
        self.assertNotIn('http-equiv="refresh"', html)
        self.assertNotIn('window.ValleyReference=', html)
        self.assertEqual(
            (self.out / 'game.html').read_text(encoding='utf-8'),
            html,
        )
        self.assertTrue((self.out / '.nojekyll').is_file())

    def test_legacy_three_parked_when_built(self):
        self.build()
        legacy = self.out / 'legacy' / 'three'
        if not (ROOT / 'game.html').is_file():
            self.skipTest('legacy Three hosted HTML not present')
        self.assertTrue(legacy.is_dir())
        leg = (legacy / 'index.html').read_text(encoding='utf-8')
        self.assertIn('window.ValleyReference=', leg)
        self.assertNotIn('serviceWorker.register(', leg)
        self.assertIn('serviceWorker.getRegistrations()', leg)
        self.assertTrue((legacy / 'vendor' / 'three.js').is_file())
        self.assertTrue((legacy / 'offline.html').stat().st_size > 1_000_000)

    def test_courthouse_review_is_opt_in_when_present(self):
        self.build()
        review_path = self.out / 'courthouse-review.html'
        if not review_path.is_file():
            self.skipTest('courthouse-review not packaged')
        review = review_path.read_text(encoding='utf-8')
        self.assertIn('type="file"', review)
        self.assertIn('REVIEW ONLY', review)
        self.assertNotIn('serviceWorker.register(', review)

    def test_manifest_and_retired_worker_when_present(self):
        self.build()
        manifest_path = self.out / 'game.webmanifest'
        if manifest_path.is_file():
            m = json.loads(manifest_path.read_text(encoding='utf-8'))
            self.assertEqual(m['start_url'], './')
            self.assertEqual(m['scope'], './')
            self.assertTrue(all(str(icon['src']).startswith('./assets/') for icon in m.get('icons', [])))
        sw_path = self.out / 'game-sw.js'
        if sw_path.is_file():
            sw = sw_path.read_text(encoding='utf-8')
            self.assertIn('registration.unregister()', sw)
            self.assertNotIn("addEventListener('fetch'", sw)


if __name__ == '__main__':
    unittest.main()
