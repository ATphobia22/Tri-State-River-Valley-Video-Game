"""Independent HTTPS-site Chromium smoke test; no geographic admission implied."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

URL = "https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/babylon/babylon-preview.html?renderer=webgl2&profile=1"


def validate_url(value):
    parsed = urlsplit(value)
    expected = urlsplit(URL)
    if (parsed.scheme, parsed.netloc, parsed.path, parsed.query, parsed.fragment) != (
        expected.scheme, expected.netloc, expected.path, expected.query, ""
    ):
        raise ValueError("QA target must be the known public Babylon Pages URL")
    return value


def verify(page, device, output):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    response = page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    assert response is not None and response.status == 200, "Public preview must return HTTP 200"
    page.wait_for_function("""() => {
        const q = window.__RIVER_BABYLON_QA__;
        return q?.frames >= 5 && q.activeMeshes > 0 && q.playable === true && q.playerPosition;
    }""", timeout=45000)
    # The prior 25-mesh gate depended on invented blocks removed by PR #87.
    # Assert that the authoritative source imagery and recorded 2D overlays are loaded instead.
    page.wait_for_function(
        "() => { const g = window.__RIVER_BABYLON_QA__?.geography; return g?.state === 'source-plotted' && g.terrain?.state === 'loaded' && g.terrain.heightRangeMeters > 0; }",
        timeout=45000,
    )
    profile = page.evaluate("window.__RIVER_BABYLON_QA__?.capturePerformance?.()")
    assert profile and profile.get("state") == "recording", (device, profile)
    assert profile.get("sampleCount", 0) > 0, (device, profile)
    assert profile.get("metrics", {}).get("frameTimeMs", {}).get("sampleCount", 0) > 0, (device, profile)
    assert profile.get("latest", {}).get("frameTimeMs", 0) > 0, (device, profile)
    assert profile.get("latest", {}).get("gpuFrameTimeMs") is None or profile["latest"]["gpuFrameTimeMs"] >= 0, (device, profile)
    data = page.evaluate("""() => {
        const gl = document.getElementById('babylon-world')?.getContext('webgl2');
        const q = window.__RIVER_BABYLON_QA__;
        return { webgl2: gl instanceof WebGL2RenderingContext, frames: q.frames,
          activeMeshes: q.activeMeshes, meshCount: q.meshCount,
          playerPosition: q.playerPosition, geography: q.geography,
          worldCollisionObstacleCount: q.worldCollisionObstacleCount, performanceProfile: q.capturePerformance(),
          status: document.getElementById('status')?.textContent };
    }""")
    assert data["webgl2"] and data["meshCount"] >= 3, (device, data)
    geo = data["geography"]
    assert geo["state"] == "source-plotted", (device, geo)
    assert geo["sourceImageryYear"] == 2023, (device, geo)
    assert geo["artisticBuildings"] > 0 and geo["facadeDetailBoxes"] > 0, (device, geo)
    assert geo["entryDoors"] > 0 and 0 < geo["facadeDrawBatches"] <= 15, (device, geo)
    assert geo["horizontalCRS"] == "EPSG:4326", (device, geo)
    assert geo["roadSegments"] > 0 and geo["buildingOutlines"] > 0, (device, geo)
    interiors = geo.get("interiors") or {}
    assert interiors.get("state") == "loaded" and interiors.get("enterable") is True, (device, interiors)
    assert interiors.get("stainedGlassWindowCount") == 6 and interiors.get("cofferedCeilingPanels") == 6, (device, interiors)
    grounds = geo.get("courthouseGrounds") or {}
    assert grounds.get("state") == "loaded" and grounds.get("paverCount") == 72, (device, grounds)
    assert grounds.get("accessibleRampCount") == 1 and grounds.get("surveyAuthority") is False, (device, grounds)
    external = geo.get("externalTownAssets") or {}
    assert data["worldCollisionObstacleCount"] == external.get("count", 0), (device, data, external)
    town_interiors = geo.get("townInteriors") or {}
    assert town_interiors.get("state") == "loaded" and town_interiors.get("roomCount", 0) >= 3, (device, town_interiors)
    assert town_interiors.get("enterableCount") == town_interiors.get("roomCount"), (device, town_interiors)
    assert all(room.get("license") == "CC0-1.0" and room.get("surveyAuthority") is False
               for room in town_interiors.get("rooms", [])), (device, town_interiors)
    terrain = geo["terrain"]
    assert terrain["state"] == "loaded" and terrain["heightRangeMeters"] > 0, (device, terrain)
    assert terrain["imageryReady"] is True, (device, terrain)
    # MV DEM is a 200x200 grid (Phase 1); 257 was the slice grid. The MV
    # DEM is real USGS 3DEP data with no inpainting (the slice's 8.4% fill).
    assert terrain["sourceGridResolution"] == 200 and terrain["surveyAuthority"] is False, (device, terrain)
    assert terrain["verticalDatumVerified"] is False and terrain.get("inpaintedFillPct") is None, (device, terrain)
    assert geo["verticalDatumVerified"] is False, (device, geo)
    assert geo["registered3DTiles"] == 0, (device, geo)
    assert "terrain loaded" in data["status"], "Relative-height terrain must be mounted"
    assert "registered tiles: 0" in data["status"], "No 3D Tiles pack is mounted in this preview"
    start = data["playerPosition"]["x"]
    if device == "mobile":
        button = page.locator('[data-move="left"]')
        button.scroll_into_view_if_needed()
        bounds = button.bounding_box()
        assert bounds is not None
        x, y = bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2
        cdp = page.context.new_cdp_session(page)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"id": 1, "x": x, "y": y}]})
        try:
            page.wait_for_timeout(1100)
        finally:
            cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    else:
        page.locator("#babylon-world").click(position={"x": 700, "y": 500})
        page.keyboard.down("a")
        try:
            page.wait_for_timeout(1100)
        finally:
            page.keyboard.up("a")
    end = page.evaluate("window.__RIVER_BABYLON_QA__.playerPosition.x")
    assert end < start - 0.1, (device, start, end)
    page.locator("#cycle-time").click()
    page.wait_for_function("window.__RIVER_BABYLON_QA__?.hour === 21", timeout=10000)
    assert "night" in page.locator("#adventure-status").inner_text()
    assert not errors, (device, errors)
    output.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(output / (device + "-live-webgl2.png")), full_page=True)
    return {"device": device, "url": URL, "http": response.status, "renderer": data,
            "movement_delta_x": end - start, "night": True, "performance_profile": profile, "errors": errors}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=URL)
    parser.add_argument("--output", default="live-babylon-evidence")
    args = parser.parse_args()
    validate_url(args.url)
    output = Path(args.output)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=[
            "--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist"
        ])
        try:
            records = []
            for name, viewport in [("desktop", {"width": 1280, "height": 800}),
                                   ("mobile", {"width": 390, "height": 844})]:
                context = browser.new_context(viewport=viewport, is_mobile=name == "mobile",
                                              has_touch=name == "mobile")
                try:
                    records.append(verify(context.new_page(), name, output))
                finally:
                    context.close()
            (output / "report.json").write_text(json.dumps(records, indent=2))
            print(json.dumps({"status": "passed", "devices": [r["device"] for r in records]}))
        finally:
            browser.close()


if __name__ == "__main__":
    main()
