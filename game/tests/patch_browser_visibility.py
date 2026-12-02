#!/usr/bin/env python3
"""Apply browser acceptance hardening in CI before running the Playwright suite."""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "tests" / "browser_babylon_webgl2.py"
# Last known full suite on main before the truncated tip landed.
KNOWN_GOOD = "fda04b8e71b15d4f1d17cdc683cb7a77caa5df9b:game/tests/browser_babylon_webgl2.py"


def _git_show(spec: str) -> str:
    return subprocess.check_output(["git", "show", spec], text=True)


def _restore_full_suite() -> str:
    candidates = [
        "HEAD^1:game/tests/browser_babylon_webgl2.py",
        "HEAD~1:game/tests/browser_babylon_webgl2.py",
        KNOWN_GOOD,
        "origin/main^1:game/tests/browser_babylon_webgl2.py",
    ]
    errors = []
    for spec in candidates:
        try:
            blob = _git_show(spec)
            if "def click_pointer" in blob and len(blob) >= 20000:
                TARGET.write_text(blob, encoding="utf-8")
                print(f"restored full suite from {spec} ({len(blob)} bytes)", file=sys.stderr)
                return blob
            errors.append(f"{spec}: too small ({len(blob)} bytes)")
        except subprocess.CalledProcessError as exc:
            errors.append(f"{spec}: {exc}")
    raise RuntimeError("Could not restore full browser suite:\n" + "\n".join(errors))


def main():
    text = TARGET.read_text(encoding="utf-8") if TARGET.exists() else ""
    if "def click_pointer" not in text or len(text) < 20000:
        print("browser suite looks truncated; restoring full history copy", file=sys.stderr)
        text = _restore_full_suite()

    if "from browser_adventure_helpers import" in text:
        print("already patched")
        return 0

    insert = (
        "from browser_adventure_helpers import (\n"
        "    ensure_adventure_controls_open,\n"
        "    select_adventure_control,\n"
        "    start_or_resume_gameplay,\n"
        ")\n"
    )
    text = text.replace(
        "from playwright.sync_api import sync_playwright\n",
        "from playwright.sync_api import sync_playwright\n" + insert,
        1,
    )

    text = text.replace(
        'click_pointer(page, "#menu-start")\n'
        '                page.wait_for_function("document.body.classList.contains(\'is-playing\') && document.getElementById(\'main-menu\').hidden", timeout=10000)',
        "start_or_resume_gameplay(page, click_pointer)",
    )
    text = text.replace(
        'click_pointer(page, "#menu-start")\n'
        "                page.wait_for_function(\n"
        '                    "document.body.classList.contains(\'is-playing\') && document.getElementById(\'main-menu\').hidden",\n'
        "                    timeout=10000\n"
        "                )",
        "start_or_resume_gameplay(page, click_pointer)",
    )

    for a, b in [
        ('page.locator("#save-slot").select_option("1")', 'select_adventure_control(page, "save-slot", "1")'),
        ('page.locator("#save-slot").select_option("0")', 'select_adventure_control(page, "save-slot", "0")'),
        ('page.locator("#world-season").select_option("autumn")', 'select_adventure_control(page, "world-season", "autumn")'),
        ('page.locator("#world-weather").select_option("rain")', 'select_adventure_control(page, "world-weather", "rain")'),
        ('page.locator("#county-region").select_option("new-harmony")', 'select_adventure_control(page, "county-region", "new-harmony")'),
    ]:
        text = text.replace(a, b)

    text = text.replace(
        'page.locator("#gameplay-panel").evaluate("(panel) => panel.open = true")',
        'ensure_adventure_controls_open(page)',
    )
    text = text.replace(
        'page.locator("#gameplay-panel").evaluate("(panel) => { panel.open = true; }")',
        'ensure_adventure_controls_open(page)',
    )

    TARGET.write_text(text, encoding="utf-8")
    print(f"patched {TARGET} ({len(text)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
