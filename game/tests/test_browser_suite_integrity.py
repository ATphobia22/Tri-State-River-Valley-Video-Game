"""Guard the production Chromium acceptance suite against accidental truncation."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SUITE = ROOT / "tests" / "browser_babylon_webgl2.py"
HELPERS = ROOT / "tests" / "browser_adventure_helpers.py"
REPAIR = ROOT / "tests" / "patch_browser_visibility.py"


class BrowserSuiteIntegrityTests(unittest.TestCase):
    def test_full_desktop_mobile_acceptance_suite_is_checked_in(self):
        source = SUITE.read_text(encoding="utf-8")
        self.assertGreaterEqual(len(source), 50_000)
        self.assertIn("from browser_adventure_helpers import", source)
        self.assertIn("world_time.focus()", source)
        self.assertIn("ArrowLeft", source)
        self.assertIn("audio.currentTime>0.05", source)
        self.assertIn("collisionSafe===true", source)
        self.assertIn("performance_profile", source)
        self.assertIn("PROJECT_PREFIX = \"/Tri-State-River-Valley-Video-Game\"", source)
        self.assertIn("def translate_path(self, path):", source)
        self.assertIn("{PROJECT_PREFIX}/babylon-preview.html", source)
        self.assertIn("route = route[len(PROJECT_PREFIX):]", source)

    def test_menu_acceptance_requires_a_real_start_or_resume_action(self):
        source = HELPERS.read_text(encoding="utf-8")
        self.assertIn("click_pointer(page, visible[0])", source)
        self.assertIn("qa?.playable === true", source)
        self.assertNotIn("document.body.classList.add('is-playing')", source)

    def test_hidden_resume_button_is_not_exposed_by_flex_button_styles(self):
        styles = (ROOT / "babylon-ui.css").read_text(encoding="utf-8")
        self.assertRegex(
            styles,
            r"\.secondary-action\[hidden\]\s*\{[^}]*display\s*:\s*none\b",
        )

    def test_ci_repair_uses_a_pinned_known_good_suite_revision(self):
        source = REPAIR.read_text(encoding="utf-8")
        self.assertIn(
            "fda04b8e71b15d4f1d17cdc683cb7a77caa5df9b:game/tests/browser_babylon_webgl2.py",
            source,
        )
        self.assertIn("def _restore_full_suite()", source)


if __name__ == "__main__":
    unittest.main()
