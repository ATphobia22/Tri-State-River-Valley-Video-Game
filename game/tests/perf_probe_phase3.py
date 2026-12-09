#!/usr/bin/env python3
"""Phase 3 perf probe (Phase 1 method): headless Chromium/Playwright
SwiftShader, _site over local HTTP, babylon-preview.html?renderer=webgl2&profile=1,
1280x800, capturePerformance() after >=3 frames, 28 samples.

Draw calls / triangles are renderer-independent and are the numbers to move;
SwiftShader frame time is NOT a phone GPU measurement.
"""
import json
import statistics
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]  # repo root (this file lives in game/tests/)
SITE = ROOT / "_site"
URL = "/babylon-preview.html?renderer=webgl2&profile=1"


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def main():
    from playwright.sync_api import sync_playwright

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(SITE)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_address[1]
    samples = []
    qa_tail = {}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader",
                      "--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 1280, "height": 800})
            errors = []
            failed_requests = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("requestfailed", lambda r: failed_requests.append(r.url))
            page.on("response", lambda r: failed_requests.append(r.url) if r.status >= 400 else None)
            page.goto(f"http://127.0.0.1:{port}{URL}", wait_until="load", timeout=120000)
            # Fixed settle wait: wait_for_function with rAF polling can
            # starve while SwiftShader compiles shaders on the main thread.
            page.wait_for_timeout(90000)
            frames = page.evaluate(
                "() => window.__RIVER_BABYLON_QA__ ? window.__RIVER_BABYLON_QA__.frames : -1")
            if frames < 3:
                page.wait_for_timeout(60000)
                frames = page.evaluate(
                    "() => window.__RIVER_BABYLON_QA__ ? window.__RIVER_BABYLON_QA__.frames : -1")
            assert frames >= 3, f"render loop never reached 3 frames (frames={frames})"
            for _ in range(28):
                s = page.evaluate(
                    "() => { const q = window.__RIVER_BABYLON_QA__; "
                    "return { p: q.capturePerformance ? q.capturePerformance() : null,"
                    " activeMeshes: q.activeMeshes, frames: q.frames,"
                    " terrainResolution: q.terrainResolution,"
                    " governor: q.governor || null,"
                    " triangles: q.triangles || null }; }")
                samples.append(s)
                page.wait_for_timeout(250)
            qa_tail = page.evaluate(
                "() => { const q = window.__RIVER_BABYLON_QA__;"
                " const p = q.capturePerformance ? q.capturePerformance() : null;"
                " return { scene: p ? p.scene : null,"
                " lod: q.lod || null,"
                " triangles: q.triangles || null,"
                " meshBreakdown: q.meshBreakdown || null,"
                " gameplaySystemsState: q.gameplaySystemsState || null,"
                " governor: q.governor || null,"
                " waterTier: q.waterTier || null,"
                " errors: window.__RIVER_BABYLON_QA__.errors || [] }; }")
            print("page errors:", errors[:5], file=sys.stderr)
            print("failed requests:", failed_requests[:10], file=sys.stderr)
            browser.close()
    finally:
        server.shutdown()

    draws = [s["p"]["metrics"]["drawCalls"]["p50"] for s in samples
             if s["p"] and s["p"].get("metrics") and s["p"]["metrics"].get("drawCalls")
             and s["p"]["metrics"]["drawCalls"].get("p50") is not None]
    frames = [s["p"]["metrics"]["frameTimeMs"]["p50"] for s in samples
              if s["p"] and s["p"].get("metrics") and s["p"]["metrics"].get("frameTimeMs")
              and s["p"]["metrics"]["frameTimeMs"].get("p50") is not None]
    meshes = [s["activeMeshes"] for s in samples if s["activeMeshes"] is not None]
    tris = [s["triangles"] for s in samples if s.get("triangles")]
    out = {
        "method": "headless Chromium/Playwright SwiftShader, _site over local HTTP, "
                  "babylon-preview.html?renderer=webgl2&profile=1, 1280x800, 28 samples of "
                  "capturePerformance() after >=3 frames",
        "drawCalls": {"p50": statistics.median(draws), "mean": statistics.mean(draws),
                      "max": max(draws), "min": min(draws)} if draws else None,
        "frameTimeMs": {"p50": statistics.median(frames), "mean": statistics.mean(frames),
                        "max": max(frames)} if frames else None,
        "activeMeshes": {"p50": statistics.median(meshes), "max": max(meshes)} if meshes else None,
        "triangles": {"p50": statistics.median(tris), "mean": statistics.mean(tris),
                      "max": max(tris)} if tris else None,
        "samples": len(samples),
        "qaTail": qa_tail,
    }
    print(json.dumps(out, indent=2, default=str))
    Path("/tmp/perf-phase3.json").write_text(json.dumps(out, indent=2, default=str))


if __name__ == "__main__":
    main()
