#!/usr/bin/env python3
"""Screenshot regression (Row 20): load the built site, mask the clock
(HUD time changes every frame), and compare against a baseline PNG with
an RMS threshold. First run creates the baseline and reports that.

Usage:
  BABYLON_SITE_DIR=_site python3 game/tests/screenshot_regression.py [--update-baseline]

Baseline lives at game/tests/baseline-main-view.png (committed). The
comparison masks #hud-clock and #hud-coins (coin count changes) by
painting their bounding boxes over the screenshot before diffing.
"""
import argparse
import io
import math
import os
import sys
from pathlib import Path

SITE = Path(os.environ.get("BABYLON_SITE_DIR", "_site")).resolve()
BASELINE = Path(__file__).resolve().parent / "baseline-main-view.png"
URL = "http://127.0.0.1:8765/babylon-preview.html?renderer=webgl2&profile=1"


def rms_diff(a, b):
    from PIL import Image, ImageChops
    if a.size != b.size:
        b = b.resize(a.size)
    diff = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
    hist = diff.histogram()
    total = sum(hist)
    if total == 0:
        return 0.0
    sq = sum(value * ((i % 256) ** 2) for i, value in enumerate(hist))
    return math.sqrt(sq / total)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--update-baseline", action="store_true")
    args = ap.parse_args()
    if not SITE.exists():
        print(f"screenshot_regression: site dir {SITE} does not exist — run npm run build first")
        return 2
    try:
        from playwright.sync_api import sync_playwright
        from PIL import Image, ImageDraw
    except ImportError as exc:
        print(f"screenshot_regression: missing dependency: {exc}")
        return 2
    import http.server
    import threading
    import functools

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(SITE))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 8765), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            page.goto(URL, wait_until="load", timeout=60000)
            page.wait_for_timeout(8000)
            shot = page.screenshot(full_page=False)
            browser.close()
    finally:
        httpd.shutdown()
    img = Image.open(io.BytesIO(shot)).convert("RGB")
    # Mask the clock and coin count (they change every run).
    draw = ImageDraw.Draw(img)
    # HUD sits top-left; mask a generous box over the clock/coins area.
    draw.rectangle([12, 64, 572, 150], fill=(14, 42, 36))
    if args.update_baseline or not BASELINE.exists():
        img.save(BASELINE)
        print(f"screenshot_regression: baseline created at {BASELINE}")
        return 0
    baseline = Image.open(BASELINE).convert("RGB")
    rms = rms_diff(img, baseline)
    print(f"screenshot_regression: RMS diff {rms:.2f} (threshold 12.0)")
    if rms > 12.0:
        img.save(Path(__file__).resolve().parent / "regression-diff.png")
        print("screenshot_regression: REGRESSION — diff saved to regression-diff.png")
        return 1
    print("screenshot_regression: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
