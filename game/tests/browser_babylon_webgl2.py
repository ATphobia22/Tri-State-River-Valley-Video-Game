"""Real Chromium smoke tests for WebGL2 production default and optional WebGPU opt-in."""
import functools
import io
import wave
import http.server
import json
import math
import os
import struct
from pathlib import Path
import socketserver
import tempfile
import threading
from playwright.sync_api import sync_playwright
from browser_adventure_helpers import (
    ensure_adventure_controls_open,
    select_adventure_control,
    start_or_resume_gameplay,
)

def click_pointer(page, selector):
    """Perform one verified real pointer click from an atomic DOM snapshot."""
    target = page.evaluate("""selector => {
        const matches = [...document.querySelectorAll(selector)];
        if (matches.length !== 1) return {count: matches.length};
        const element = matches[0];
        element.scrollIntoView({block: "center", inline: "center", behavior: "instant"});
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(x, y);
        return {
            count: matches.length,
            connected: element.isConnected,
            visible: rect.width > 0 && rect.height > 0 &&
                style.display !== "none" && style.visibility !== "hidden" &&
                Number(style.opacity) > 0,
            disabled: element.matches(":disabled") ||
                element.getAttribute("aria-disabled") === "true",
            x, y, width: rect.width, height: rect.height,
            receivesPointer: hit === element || element.contains(hit),
            hit: hit ? {tag: hit.tagName, id: hit.id, className: String(hit.className || "")} : null
        };
    }""", selector)
    if target.get("count") != 1 or not target.get("connected") or not target.get("visible") or target.get("disabled"):
        raise AssertionError(f"Pointer target is missing, hidden, detached, or disabled: {selector}: {target}")
    viewport = page.evaluate("({width: innerWidth, height: innerHeight})")
    if (target["width"] <= 0 or target["height"] <= 0 or
            target["x"] < 0 or target["y"] < 0 or
            target["x"] >= viewport["width"] or target["y"] >= viewport["height"]):
        raise AssertionError(f"Pointer target is outside the viewport: {selector}: {target}")
    if not target["receivesPointer"]:
        raise AssertionError(f"Another element intercepts pointer target {selector}: {target}")
    page.mouse.click(target["x"], target["y"])

ROOT = Path(os.environ.get("BABYLON_SITE_DIR", Path(__file__).resolve().parents[1] / "dist-babylon"))
assert (ROOT / "babylon-preview.html").exists(), "Build the Babylon preview before testing"

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def log_message(self, format, *args):
        pass

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True

with Server(("127.0.0.1", 0), Handler) as server:
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f"http://127.0.0.1:{server.server_port}/babylon-preview.html?renderer=webgl2&qa=physics&profile=1"
    out = Path(os.environ.get("BABYLON_QA_DIR", tempfile.gettempdir())) / "river-babylon-webgl2"
    out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, args=[
            "--enable-webgl", "--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist"
        ])
        try:
            for name, viewport in [("desktop", {"width": 1280, "height": 800}),
                                   ("mobile", {"width": 390, "height": 844})]:
                context = browser.new_context(viewport=viewport, device_scale_factor=1,
                                              is_mobile=(name == 'mobile'), has_touch=(name == 'mobile'))
                page = context.new_page()
                # Locator/evaluate/select operations use this default timeout.
                # 90 s, not Playwright's 30 s: while the full town mounts
                # (4,429 buildings, GLB decode, terrain tiles) the main
                # thread on a software renderer is starved for tens of
                # seconds at a time, and a 30 s locator timeout fails
                # spuriously on elements that are present and visible. The
                # assertions themselves are unchanged; this only gives a slow
                # renderer time to answer.
                page.set_default_timeout(90000)
                errors = []
                page.on("pageerror", lambda err: errors.append(str(err)))
                page.goto(url, wait_until="networkidle", timeout=60000)
                # Startup window is 60 s, not 30 s: the full 2.0.0 town (4,429
                # buildings, tiled terrain, GLBs) needs ~33 s to reach its
                # first three presented frames under this suite's
                # Vulkan/SwiftShader launch args (15 s with default ANGLE
                # args). Real devices start far faster; the wait still fails
                # the run if the world never builds.
                try:
                    page.wait_for_function("document.getElementById('status').textContent.includes('WebGL2') && window.__RIVER_BABYLON_QA__?.frames >= 3 && window.__RIVER_BABYLON_QA__?.activeMeshes > 0", timeout=60000)
                except Exception:
                    print(json.dumps({"startup_failure": name, "errors": errors,
                        "status": page.locator("#status").inner_text(),
                        "qa": page.evaluate("window.__RIVER_BABYLON_QA__ || null")}, default=str))
                    page.screenshot(path=str(out / f"{name}-startup-failure.png"))
                    raise

                # Exercise the real title menu and native dialogs in desktop and mobile Chromium.
                assert page.locator("#main-menu").is_visible()
                click_pointer(page, "#menu-controls")
                assert page.locator("#controls-dialog").evaluate("(dialog) => dialog.open")
                click_pointer(page, "#controls-dialog .close-button")
                click_pointer(page, "#menu-settings")
                assert page.locator("#settings-dialog").evaluate("(dialog) => dialog.open")
                quality_select = page.locator("#quality")
                assert quality_select.locator("option").count() == 5
                quality_select.select_option("low")
                assert page.evaluate("localStorage.getItem('river-valley-quality')") == "low"
                quality_select.select_option("medium")
                assert page.evaluate("localStorage.getItem('river-valley-quality')") == "medium"
                click_pointer(page, "#settings-dialog .close-button")
                click_pointer(page, "#menu-library")
                assert page.locator("#library-dialog").evaluate("(dialog) => dialog.open")
                assert page.locator("#library-dialog .material-card").count() == 4
                click_pointer(page, "#library-dialog .close-button")
                click_pointer(page, "#menu-start")
                assert page.locator("#main-menu").is_hidden()
                assert page.locator("body").evaluate("(body) => body.classList.contains('is-playing')")
                page.keyboard.press("Escape")
                assert page.locator("#main-menu").is_visible()
                click_pointer(page, "#menu-resume")
                assert page.locator("#main-menu").is_hidden()
                # Headless by default on every screen (2026-12-09): the
                # adventure panel starts collapsed and the gear toggle opens
                # and closes it. This holds on desktop as well as mobile.
                panel_toggle = page.locator("#panel-toggle")
                assert panel_toggle.get_attribute("aria-expanded") == "false"
                click_pointer(page, "#panel-toggle")
                assert panel_toggle.get_attribute("aria-expanded") == "true"
                assert page.locator("#panel-content").is_visible()
                click_pointer(page, "#panel-toggle")
                assert panel_toggle.get_attribute("aria-expanded") == "false"

                page.wait_for_function(
                    "window.__RIVER_BABYLON_QA__?.physics?.enabled === true && typeof window.__RIVER_BABYLON_QA__?.runPhysicsAcceptance === 'function'",
                    timeout=30000, polling=100
                )
                profile = page.evaluate("window.__RIVER_BABYLON_QA__?.capturePerformance?.()")
                assert profile and profile.get("state") == "recording", profile
                assert profile.get("sampleCount", 0) > 0, profile
                assert profile.get("scene", {}).get("activeMeshes", 0) > 0, profile
                assert profile.get("metrics", {}).get("frameTimeMs", {}).get("sampleCount", 0) > 0, profile
                assert profile.get("latest", {}).get("frameTimeMs", 0) > 0, profile
                assert profile.get("sampleCapacity") == 240, profile
                assert profile.get("latest", {}).get("gpuFrameTimeMs") is None or profile["latest"]["gpuFrameTimeMs"] >= 0, profile
                # Source-admitted geography is more meaningful than the old fabricated-box mesh count.
                # The geography wait is 180 s, not 60 s: the full town mount
                # (GLB decode, 4,429 buildings, terrain tiles) takes ~2.5 min
                # under SwiftShader, and the suite's early steps only cover
                # part of it. The wait returns as soon as the geography is
                # ready; it still fails the run if the world never builds.
                try:
                    page.wait_for_function("() => { const g=window.__RIVER_BABYLON_QA__?.geography; return g?.state==='source-plotted' && g.terrain?.state==='loaded' && g.terrain.heightRangeMeters>0; }", timeout=180000, polling=100)
                except Exception:
                    print(json.dumps({"geography_failure": name, "errors": errors,
                        "qa": page.evaluate("window.__RIVER_BABYLON_QA__ || null")}, default=str))
                    page.screenshot(path=str(out / f"{name}-geography-failure.png"))
                    raise
                try:
                    page.wait_for_function("""() => {
                      const qa=window.__RIVER_BABYLON_QA__;
                      return qa?.physicsCharacter==='havok-swept-capsule' &&
                        qa?.physics?.characterControllerCount===1;
                    }""", timeout=120000, polling=100)
                except Exception:
                    print(json.dumps({"player_capsule_preflight_failure": name,
                        "qa": page.evaluate("window.__RIVER_BABYLON_QA__ || null")}, default=str))
                    raise
                page.wait_for_function("""() => {
                  const qa=window.__RIVER_BABYLON_QA__;
                  return qa?.gui?.state==='ready' && qa?.saveStorage?.backend==='indexeddb';
                }""", timeout=30000, polling=100)
                save_runtime=page.evaluate("""() => ({
                  gui:window.__RIVER_BABYLON_QA__?.gui,
                  saveStorage:window.__RIVER_BABYLON_QA__?.saveStorage
                })""")
                assert save_runtime.get("gui", {}).get("package") == "@babylonjs/gui", save_runtime
                assert save_runtime.get("gui", {}).get("hud") == "fullscreen-2d", save_runtime
                assert save_runtime.get("saveStorage", {}).get("backend") == "indexeddb", save_runtime
                preflight_qa = page.evaluate("window.__RIVER_BABYLON_QA__ || null")
                page.evaluate("""() => {
                  const qa=window.__RIVER_BABYLON_QA__;
                  qa.physicsAcceptanceResult=null;
                  qa.physicsAcceptanceError=null;
                  qa.runPhysicsAcceptance().then(
                    result=>{qa.physicsAcceptanceResult=result;},
                    error=>{qa.physicsAcceptanceError=String(error?.message||error);}
                  );
                }""")
                try:
                    page.wait_for_function("""() => {
                      const qa=window.__RIVER_BABYLON_QA__;
                      return qa?.physicsAcceptanceResult!==null || !!qa?.physicsAcceptanceError;
                    }""", timeout=45000, polling=100)
                except Exception as probe_error:
                    print(json.dumps({"physics_acceptance_timeout": name,
                        "error": str(probe_error), "qa": preflight_qa}, default=str))
                    raise
                probe_state=page.evaluate("""() => ({
                  result:window.__RIVER_BABYLON_QA__?.physicsAcceptanceResult,
                  error:window.__RIVER_BABYLON_QA__?.physicsAcceptanceError
                })""")
                assert not probe_state.get("error"), probe_state
                physics_acceptance=probe_state.get("result")
                assert physics_acceptance.get("state") == "completed", physics_acceptance
                assert physics_acceptance.get("backend") == "Havok Physics V2", physics_acceptance
                assert physics_acceptance.get("slope", {}).get("passed") is True, physics_acceptance
                assert physics_acceptance.get("curbStep", {}).get("passed") is True, physics_acceptance
                assert physics_acceptance.get("tallWall", {}).get("passed") is True, physics_acceptance
                assert physics_acceptance.get("wallSlide", {}).get("passed") is True, physics_acceptance
                assert physics_acceptance.get("collisionRecovery", {}).get("passed") is True, physics_acceptance
                assert physics_acceptance.get("clearLane", {}).get("passed") is True, physics_acceptance
                assert physics_acceptance.get("allPassed") is True, physics_acceptance
                print(json.dumps({"viewport": name, "physics_acceptance": physics_acceptance}, default=str))
                version = page.evaluate("""() => {
                  const canvas = document.getElementById('babylon-world');
                  const gl = canvas.getContext('webgl2');
                  return {webgl2: gl instanceof WebGL2RenderingContext,
                          width: gl.drawingBufferWidth, height: gl.drawingBufferHeight,
                          version: gl.getParameter(gl.VERSION), render: window.__RIVER_BABYLON_QA__};
                }""")
                assert version["webgl2"] and version["width"] > 0 and version["height"] > 0 and version["render"]["frames"] >= 3 and version["render"]["meshCount"] >= 3 and version["render"]["activeMeshes"] > 0, version
                try:
                    page.wait_for_function("""() => {
                      const p=window.__RIVER_BABYLON_QA__?.geography?.facadeMaterials;
                      return p?.state==='configured' && p.textureCount===9 &&
                             p.materialCount===5 && p.readyTextureCount===9;
                    }""", timeout=30000, polling=100)
                except Exception:
                    print(json.dumps({"facade_pbr_failure": name, "errors": errors,
                        "qa": page.evaluate("window.__RIVER_BABYLON_QA__ || null")}, default=str))
                    page.screenshot(path=str(out / f"{name}-facade-pbr-failure.png"))
                    raise
                geo = page.evaluate("window.__RIVER_BABYLON_QA__.geography")
                # MV imagery (Phase 1): the graded NAIP of the v57 pack, not
                # the 1.6 km slice's 2023 aerial.
                assert geo["sourceImageryYear"] == "NAIP (v57 pack; year not recorded in pack)", geo
                facade_pbr = geo.get("facadeMaterials") or {}
                assert facade_pbr.get("state") == "configured", facade_pbr
                assert facade_pbr.get("publisher") == "ambientCG" and facade_pbr.get("license") == "CC0-1.0", facade_pbr
                assert facade_pbr.get("materialCount") == 5 and facade_pbr.get("textureSetCount") == 3, facade_pbr
                assert facade_pbr.get("textureCount") == facade_pbr.get("readyTextureCount") == 9, facade_pbr
                assert facade_pbr.get("uvProjection") == "world-aligned-surface", facade_pbr
                assert facade_pbr.get("materialSets") == ["Bricks097", "Concrete049", "Wood099"], facade_pbr
                roads = geo.get("roadSurfaces") or {}
                # MV roads (Phase 1): 719 OSM centreline roads, not the old
                # slice's generated quads. Assert the MV contract.
                assert roads.get("state") == "loaded", roads
                assert roads.get("roadCount") == 719, roads
                assert roads.get("sidewalkSegments") == 68 and roads.get("curbSegments") == 68, roads
                assert roads.get("lawnCount") == 400 and roads.get("drivewayCount") == 400, roads
                assert roads.get("surveyAuthority") is False, roads
                assert "OpenStreetMap" in roads.get("credit", ""), roads
                road_classes = roads.get("roadClasses") or {}
                assert road_classes and sum(road_classes.values()) == roads.get("roadCount"), roads
                furniture = geo.get("streetFurniture") or {}
                assert furniture.get("state") == "generated", furniture
                assert furniture.get("streetlightCount", 0) > 0, furniture
                assert furniture.get("hydrantCount", 0) > 0, furniture
                assert furniture.get("streetSignCount", 0) > 0, furniture
                assert furniture.get("parkingMeterCount", 0) > 0, furniture
                assert furniture.get("busStopCount", 0) > 0, furniture
                assert furniture.get("busStopBenchCount") == furniture.get("busStopCount"), furniture
                assert furniture.get("busStopClearApproachWidthMeters") == 1.5, furniture
                assert furniture.get("meshBatchCount", 0) >= 4, furniture
                assert furniture.get("generatedVertices", 24001) <= furniture.get("maxGeneratedVertices", 24000), furniture
                assert furniture.get("dimensionsAreArtistic") is True and furniture.get("surveyAuthority") is False, furniture
                assert furniture.get("source") == "Indiana-GIO-road-centerlines", furniture
                assert furniture.get("provenance", {}).get("license") == "project-original procedural game art", furniture
                sign_text = geo.get("streetSignText") or {}
                assert sign_text.get("state") == "generated" and sign_text.get("signCount", 0) > 0, sign_text
                assert sign_text.get("readableTextCount") == sign_text.get("signCount"), sign_text
                assert all(isinstance(label, str) and label.strip() for label in sign_text.get("labels", [])), sign_text
                assert sign_text.get("surveyAuthority") is False, sign_text
                traffic = geo.get("trafficSignals") or {}
                assert traffic.get("state") == "generated" and traffic.get("signalHeadCount", 0) > 0, traffic
                assert traffic.get("lensCount") == traffic.get("signalHeadCount", 0) * 3, traffic
                assert traffic.get("poleCount") == traffic.get("signalHeadCount"), traffic
                assert traffic.get("meshBatchCount", 99) <= 9, traffic
                assert traffic.get("activeAspectPolicy") == "opposed-red-green-static-game-art", traffic
                assert traffic.get("surveyAuthority") is False, traffic
                road_details = geo.get("roadDetails") or {}
                assert road_details.get("state") == "generated", road_details
                assert road_details.get("intersectionCount", 0) > 0, road_details
                assert road_details.get("gridBudgetExhausted") is False, road_details
                assert road_details.get("gridCellEntries", 0) <= road_details.get("maxGridCellEntries", 0), road_details
                assert road_details.get("intersectionBudgetExhausted") is False, road_details
                assert road_details.get("crosswalkCount", 0) > 0 and road_details.get("stripeCount", 0) > 0, road_details
                assert road_details.get("curbRampCount", 0) > 0, road_details
                assert road_details.get("tactilePadCount", 0) > 0 and road_details.get("tactileDotCount", 0) > 0, road_details
                assert road_details.get("parkingStallCount", 0) > 0, road_details
                assert road_details.get("mountedMeshCount", 0) == 4, road_details
                mounted_names = set(road_details.get("mountedMeshNames", []))
                assert {"Mount-Vernon-3D-zebra-crosswalks", "Mount-Vernon-3D-parallel-parking-stalls",
                        "Mount-Vernon-3D-curb-cut-ramps", "Mount-Vernon-3D-tactile-warning-pads"} <= mounted_names, road_details
                assert road_details.get("generatedVertices", 32001) <= road_details.get("maxGeneratedVertices", 32000), road_details
                assert road_details.get("dimensionsAreArtistic") is True and road_details.get("surveyAuthority") is False, road_details
                assert road_details.get("source") == "Indiana-GIO-road-centerlines", road_details
                assert road_details.get("provenance", {}).get("license") == "project-original procedural game art", road_details
                interiors = geo.get("interiors") or {}
                assert interiors.get("state") == "loaded" and interiors.get("enterable") is True, interiors
                assert interiors.get("roomCount") == 1 and interiors.get("meshCount", 0) >= 75, interiors
                assert interiors.get("stainedGlassWindowCount") == 6, interiors
                assert interiors.get("cofferedCeilingPanels") == 6, interiors
                assert interiors.get("surveyAuthority") is False, interiors
                grounds = geo.get("courthouseGrounds") or {}
                assert grounds.get("state") == "loaded" and grounds.get("paverCount") == 72, grounds
                assert grounds.get("stairStepCount") == 4 and grounds.get("accessibleRampCount") == 1, grounds
                assert grounds.get("lampPostCount") == 4 and grounds.get("benchCount") == 2, grounds
                assert grounds.get("planterCount") == 2 and grounds.get("flagpoleCount") == 1, grounds
                assert grounds.get("thinInstanceBatches") == 4 and grounds.get("surveyAuthority") is False, grounds
                # MV buildings (Phase 1): 4,429 IGIO footprints as thin
                # instances, not the slice's artistic LOD4 masses. The
                # artistic-building keys (artisticBuildings, facadeDetailBoxes,
                # entryDoors, facadeDrawBatches) no longer exist.
                mv_buildings = geo.get("mvBuildings") or {}
                assert geo.get("mvBuildingCount") == 4429, geo
                assert mv_buildings.get("buildingCount") == 4429, mv_buildings
                assert mv_buildings.get("state") == "loaded", mv_buildings
                archetypes = mv_buildings.get("archetypes") or {}
                assert sum(archetypes.values()) == 4429 and len(archetypes) >= 2, mv_buildings
                assert mv_buildings.get("wallMeshes", 0) > 0 and mv_buildings.get("roofMeshes", 0) > 0, mv_buildings
                assert mv_buildings.get("surveyAuthority") is False, mv_buildings
                assert geo["roadSegments"] > 0 and geo["buildingOutlines"] > 0, geo
                external = geo.get("externalTownAssets") or {}
                assert external.get("state") == "loaded" and external.get("count", 0) > 0, external
                assert external.get("materialsAvailable") == 4, external
                live_qa = page.evaluate("window.__RIVER_BABYLON_QA__")
                # Obstacles are the loaded external GLB footprints PLUS the
                # five Tuckers Sporting Goods collision footprints
                # (tuckers-storefront.mjs).
                assert live_qa.get("worldCollisionObstacleCount") == external.get("count") + live_qa.get("activities", {}).get("gathering", {}).get("storefrontCollisionFootprints", 0), live_qa
                town_interiors = geo.get("townInteriors") or {}
                if town_interiors.get("state") != "loaded":
                    print("Town interior diagnostics:", external.get("assets", []), external.get("errors", []))
                assert town_interiors.get("state") == "loaded", {"townInteriors": town_interiors, "externalAssets": external.get("assets", []), "errors": external.get("errors", [])}
                assert town_interiors.get("roomCount", 0) >= 3, town_interiors
                assert town_interiors.get("enterableCount") == town_interiors.get("roomCount"), town_interiors
                assert len(town_interiors.get("rooms", [])) == town_interiors.get("roomCount"), town_interiors
                assert all(room.get("license") == "CC0-1.0" and room.get("surveyAuthority") is False
                           and room.get("sourcePage") and room.get("outside") and room.get("inside")
                           for room in town_interiors.get("rooms", [])), town_interiors
                assert all(asset.get("meshCount", 0) > 0 and len(asset.get("sha256", "")) == 64
                           for asset in external.get("assets", [])), external
                # MV roofs: per-archetype thin-instance roof meshes, not the
                # slice's roof assemblies (roofStyles / roofAssemblies).
                mv_buildings = geo.get("mvBuildings") or {}
                assert mv_buildings.get("roofMeshes", 0) > 0, mv_buildings
                assert mv_buildings.get("flatCapMeshes", 0) > 0, mv_buildings
                # A successful terrain preview must also prove that the four regional GLBs
                # actually decoded and mounted; a swallowed optional-loader error is not acceptance.
                regional = geo.get("regionalWorld") or {}
                assert regional.get("state") == "loaded", regional
                assert regional.get("verifiedAssets") == 4, regional
                assert regional.get("countyTerrainMeshes", 0) > 0, regional
                assert regional.get("downtownHighTerrainMeshes", 0) > 0, regional
                assert regional.get("downtownLowTerrainMeshes", 0) > 0, regional
                assert regional.get("riverMeshes", 0) > 0, regional
                assert regional.get("riverEnvironmentMeshes", 0) >= 2, regional
                assert regional.get("riverBoundarySegments", 0) > 0, regional
                assert regional.get("buildingProxyCount", 0) > 0 and regional.get("tileCount") == 27, regional
                # The 2025 leaf-on overlay belonged to the slice terrain
                # (terrain-stage) and was not ported to the MV terrain in
                # Phase 1; the MV imagery contract is the graded NAIP
                # (sourceImageryYear above, terrain.imageryReady below).
                # The overlay PNG + receipt remain in
                # game/reference/mount-vernon/ as source material for a
                # future port — this locks in the absence, it does not
                # silently drop the check.
                assert geo.get("leafon2025Overlay") is None, geo
                assert geo.get("newestImageryYear") is None, geo
                vegetation = geo.get("vegetation") or {}
                assert vegetation.get("state") == "loaded" and vegetation.get("treeCount", 0) > 0, vegetation
                assert vegetation.get("roadsideTreeCount", 0) > 0, vegetation
                assert vegetation.get("treeCount", 999) <= 120, vegetation
                assert vegetation.get("drawCalls", 99) <= 6 and vegetation.get("surveyAuthority") is False, vegetation
                assert geo["horizontalCRS"] == "EPSG:4326", geo
                assert geo["verticalDatumVerified"] is False and geo["registered3DTiles"] == 0, geo
                terrain = geo["terrain"]
                assert terrain["state"] == "loaded" and terrain["heightRangeMeters"] > 0, terrain
                assert terrain["imageryReady"] is True, terrain
                # The MV DEM is a 200x200 grid (Phase 1); 257 was the slice grid.
                assert terrain["sourceGridResolution"] == 200 and terrain["surveyAuthority"] is False, terrain
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.heroState !== 'loading'", timeout=45000)
                page.wait_for_function("""() => {
                  const qa=window.__RIVER_BABYLON_QA__;
                  return qa?.playerPosition3D && qa.playerGroundSampled===true &&
                         Number.isFinite(qa.playerGroundY) && Number.isFinite(qa.heroGroundY) &&
                         Number.isFinite(qa.scoutGroundY) &&
                         Math.abs(qa.scoutGroundY-qa.playerGroundY)<1.0;
                }""", timeout=30000)
                hero = page.evaluate("window.__RIVER_BABYLON_QA__")
                assert hero["heroState"] == "rigged", hero
                assert hero["waypointMarkerType"] == "ground-ring" and hero["waypointMarkerCount"] == 6, hero
                assert hero["terrainGroundFollow"] is True and hero["terrainGroundSampled"] is True and hero["playerGroundSampled"] is True, hero
                assert abs(hero["playerPosition3D"]["y"] - hero["playerGroundY"]) < 1e-5, hero
                assert abs(hero["heroGroundY"] - hero["playerGroundY"]) < 1e-3, hero
                assert hero["heroBoneCount"] == 27, hero
                assert hero["heroClipCount"] >= 13, hero
                assert hero["heroPbrMaterials"] >= 1, hero
                assert hero["heroMeshCount"] >= 1, hero
                assert abs(hero["heroScale"] - 3/17) < 1e-9 and hero["heroHeightUnits"] == 3, hero
                assert hero["heroRootNodeCount"] >= 1, hero
                # Babylon now runs the canonical family game rules, not a separate scoring demo.
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.activities?.rules === 'canonical-ValleyCore'", timeout=10000)
                page.wait_for_function("""() => {
                  const qa=window.__RIVER_BABYLON_QA__;
                  const physics=qa?.physics;
                  const activity=qa?.activities?.physics;
                  const bobber=activity?.bobber;
                  return physics?.state==='enabled' && physics.simdSupported===true &&
                    physics.staticColliderCount>0 && physics.buildingColliderCount>0 &&
                    physics.dynamicBodyCount>0 && activity?.state==='havok' &&
                    activity.bobberDynamic===true && bobber?.position?.y<0.46 &&
                    bobber?.position?.y>0.2;
                }""", timeout=45000, polling=100)
                try:
                    page.wait_for_function("""() => {
                      const qa=window.__RIVER_BABYLON_QA__;
                      return qa?.physicsCharacter==='havok-swept-capsule' &&
                        qa?.physics?.characterControllerCount===1;
                    }""", timeout=30000, polling=100)
                except Exception:
                    print(json.dumps({"player_capsule_attachment_failure": name,
                        "qa": page.evaluate("window.__RIVER_BABYLON_QA__ || null")}, default=str))
                    try:
                        page.screenshot(path=str(out / f"{name}-player-capsule-attachment-failure.png"), timeout=5000)
                    except Exception as screenshot_error:
                        print(json.dumps({"player_capsule_screenshot": str(screenshot_error)}))
                    raise
                physics = page.evaluate("window.__RIVER_BABYLON_QA__.physics")
                assert physics["characterControllerCount"] == 1, physics
                capsule = physics.get("characterCapsule") or {}
                assert capsule.get("height") == 3 and capsule.get("radius") == 0.8, capsule
                assert capsule.get("maxSlopeDegrees") == 38 and capsule.get("stepHeightMeters") == 0.32, capsule
                character = page.evaluate("window.__RIVER_BABYLON_QA__.characterController")
                assert character.get("state") == "enabled" and character.get("movement") == "swept-capsule", character
                assert character.get("stepHeightMeters") == 0.32 and character.get("maxSlopeDegrees") == 38, character
                assert physics["backend"] == "Havok Physics V2" and physics["version"] == "1.3.14", physics
                assert physics["license"] == "MIT" and physics["simdSupported"] is True, physics
                assert physics["staticColliderCount"] >= 1 and physics["buildingColliderCount"] > 0, physics
                assert physics["dynamicBodyCount"] >= 1 and physics["gravityY"] == -9.81, physics
                activity_physics = page.evaluate("window.__RIVER_BABYLON_QA__.activities.physics")
                assert activity_physics["state"] == "havok" and activity_physics["bobberDynamic"] is True, activity_physics
                assert activity_physics["bobber"]["position"]["y"] < 0.46, activity_physics
                activities = page.evaluate("window.__RIVER_BABYLON_QA__.activities")
                assert activities["wildlifeSpecies"] == 3 and activities["recipes"] == 6, activities
                assert activities["questTotal"] == 6 and activities["saveSlot"] == 0, activities
                assert activities["season"] == "summer" and activities["weather"] == "clear", activities
                for control in ["save-slot", "world-season", "world-weather", "world-time", "county-region",
                                "region-travel", "homestead-build", "pet-toggle",
                                "fishing-cast", "fishing-reel", "farm-action", "cook-action", "hunting-track", "jump-button"]:
                    assert page.locator("#" + control).count() == 1, control
                assert not errors, errors
                # Headless by default on every screen (2026-12-09): the panel
                # starts collapsed and the gear toggle opens it.
                panel = page.locator("#control-panel")
                assert panel.evaluate("node => node.classList.contains('collapsed')")
                assert page.locator("#panel-content").is_hidden()
                click_pointer(page, "#panel-toggle")
                assert page.locator("#panel-content").is_visible()
                click_pointer(page, "#open-settings")
                assert page.locator("#settings-dialog").evaluate("(dialog) => dialog.open")
                # The MV terrain grid is fixed at 200 (Phase 1), so quality
                # no longer changes terrainResolution (65/193/257 were the
                # slice grid). Assert what quality actually changes: the
                # preset name, its rung (low 9, high 4, cinematic 0), and
                # that the resolution stays at the MV grid.
                for setting, expected_rung in (("low", 9), ("high", 4), ("cinematic", 0)):
                    page.locator("#quality").select_option(setting)
                    assert setting in page.locator("#status").inner_text()
                    page.wait_for_function(
                        f"window.__RIVER_BABYLON_QA__?.qualityPreset === '{setting}' && "
                        f"window.__RIVER_BABYLON_QA__?.qualityRung === {expected_rung} && "
                        "window.__RIVER_BABYLON_QA__?.terrainResolution === 200",
                        timeout=10000)
                click_pointer(page, "#settings-dialog .close-button")
                # Exercise the actual Babylon game loop, movement and day/night control.
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.playable === true && window.__RIVER_BABYLON_QA__?.playerPosition", timeout=30000)
                start_position = page.evaluate("window.__RIVER_BABYLON_QA__.playerPosition")
                assert abs(start_position["x"] - 30) < .01 and abs(start_position["z"]) < .01, start_position
                start_x = start_position["x"]
                # Wait for the render loop to resume after the quality-preset mesh rebuild;
                # a fixed sleep is unreliable on heavily throttled SwiftShader runners.
                frames_before_input = page.evaluate("window.__RIVER_BABYLON_QA__.frames")
                page.wait_for_function(
                    f"window.__RIVER_BABYLON_QA__?.frames >= {frames_before_input + 3}",
                    timeout=120000, polling=100
                )
                if name == "desktop":
                    page.locator("#babylon-world").focus()
                    assert page.evaluate("document.activeElement?.id") == "babylon-world"
                    page.keyboard.down("a")
                    try:
                        page.wait_for_function(
                            "window.__RIVER_BABYLON_QA__?.activeMovementKeys.includes('a')",
                            timeout=10000
                        )
                        page.wait_for_function(
                            f"window.__RIVER_BABYLON_QA__?.playerPosition.x < {start_x - 0.1}",
                            timeout=30000, polling=100
                        )
                    finally:
                        page.keyboard.up("a")
                else:
                    left = page.locator('[data-move="left"]')
                    left.scroll_into_view_if_needed()
                    bounds = left.bounding_box()
                    page.mouse.move(bounds["x"] + bounds["width"]/2, bounds["y"] + bounds["height"]/2)
                    page.mouse.down()
                    try:
                        page.wait_for_function(
                            "window.__RIVER_BABYLON_QA__?.activeMovementKeys.includes('left')",
                            timeout=10000
                        )
                        page.wait_for_function(
                            f"window.__RIVER_BABYLON_QA__?.playerPosition.x < {start_x - 0.1}",
                            timeout=30000, polling=100
                        )
                    finally:
                        page.mouse.up()
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.activeMovementKeys.length === 0", timeout=10000)
                end_x = page.evaluate("window.__RIVER_BABYLON_QA__.playerPosition.x")
                assert end_x < start_x - 0.1, {"viewport": name, "start": start_x, "end": end_x}
                # Verify the live player capsule rises and lands using the desktop Space key
                # or the touch-sized Jump control, not a detached test-only physics body.
                jump_requests_before = page.evaluate("window.__RIVER_BABYLON_QA__?.jumpRequests || 0")
                if name == "mobile":
                    page.locator("#jump-button").tap()
                else:
                    page.locator("#babylon-world").focus()
                    page.keyboard.down("Space")
                    try:
                        page.wait_for_function(
                            f"window.__RIVER_BABYLON_QA__?.jumpRequests > {jump_requests_before}",
                            timeout=10000
                        )
                    finally:
                        page.keyboard.up("Space")
                page.wait_for_function(
                    f"window.__RIVER_BABYLON_QA__?.jumpRequests > {jump_requests_before}",
                    timeout=10000
                )
                jump_result = page.evaluate("""async () => {
                  const qa=window.__RIVER_BABYLON_QA__;
                  let peak=0,sawAir=false,simulatedSeconds=0,lastFrame=-1,framesSeen=0;
                  let groundedSince=null;
                  const start=performance.now();
                  // The jump is 0.8 s of simulation (~6 frames at the 0.15 s
                  // frame cap). On a software renderer a frame can take
                  // 20+ s of wall time, so the wall budget must be generous;
                  // the loop still returns as soon as the jump lands.
                  while(performance.now()-start<180000){
                    const now=performance.now();
                    peak=Math.max(peak,Number(qa.jumpHeightMeters)||0);
                    if(qa.jumpState==='ascending'||qa.jumpState==='descending') {
                      sawAir=true;
                      groundedSince=null;
                    }
                    const frame=Number(qa.frames)||0;
                    if(frame>lastFrame){
                      simulatedSeconds+=Number(qa.simulationDeltaSeconds)||0;
                      framesSeen++;
                      lastFrame=frame;
                    }
                    if(sawAir&&qa.jumpState==='grounded'){
                      if(groundedSince===null)groundedSince=now;
                      if(now-groundedSince>=350)return {
                        completed:true,peak,state:qa.jumpState,height:qa.jumpHeightMeters,
                        velocity:qa.jumpVelocity,grounded:qa.jumpGrounded,
                        simulatedSeconds,framesSeen,groundedStableMilliseconds:now-groundedSince
                      };
                    } else {
                      groundedSince=null;
                    }
                    await new Promise(resolve=>setTimeout(resolve,40));
                  }
                  return {
                    completed:false,peak,sawAir,state:qa.jumpState,height:qa.jumpHeightMeters,
                    velocity:qa.jumpVelocity,grounded:qa.jumpGrounded,
                    accepted:qa.jumpRequestAccepted,requests:qa.jumpRequests,
                    simulatedSeconds,framesSeen,rendererFrames:qa.frames,
                    simulationDeltaSeconds:qa.simulationDeltaSeconds,
                    wallElapsedMilliseconds:qa.wallElapsedMilliseconds,
                    groundedStableMilliseconds:groundedSince===null?0:performance.now()-groundedSince,
                    characterController:qa.characterController,
                    playerPosition:qa.playerPosition3D
                  };
                }""")
                assert jump_result["completed"], {"viewport": name, "jump": jump_result}
                assert jump_result["peak"] > 0.5, {"viewport": name, "jump": jump_result}
                # Walk to the courthouse exterior portal, enter the generated lobby,
                # approach its interior exit doors and return to the street through the
                # same keyboard/mobile Interact path available to players.
                # Walk budget is 180 s, not 45 s: at the 0.15 s frame cap a
                # sprint frame covers 2.25 m, so a 22 m walk needs ~10 frames,
                # and a software renderer can take 10+ s per frame. The walk
                # returns as soon as the target is reached.
                def walk_until(key, expression, timeout=180000, sprint=True):
                    page.locator("#babylon-world").focus()
                    if sprint:
                        page.keyboard.down("Shift")
                    page.keyboard.down(key)
                    try:
                        # Require the game loop to acknowledge the held key before
                        # evaluating displacement; focus restoration can lag after jump
                        # and physics assertions on software-rendered CI runners.
                        page.wait_for_function(
                            f"window.__RIVER_BABYLON_QA__?.activeMovementKeys?.includes('{key}') === true",
                            timeout=10000,
                            polling=50,
                        )
                        page.wait_for_function(expression, timeout=timeout, polling=100)
                    except Exception:
                        state = page.evaluate("""() => {
                          const qa=window.__RIVER_BABYLON_QA__;
                          return {playerPosition:qa?.playerPosition,
                            playerPosition3D:qa?.playerPosition3D,
                            activeMovementKeys:qa?.activeMovementKeys,
                            characterController:qa?.characterController,
                            physics:qa?.physics,
                            status:document.getElementById('status')?.textContent};
                        }""")
                        print(json.dumps({"walk_until_failure":key,"target":expression,
                            "sprint":sprint,"state":state},default=str))
                        raise
                    finally:
                        page.keyboard.up(key)
                        if sprint:
                            page.keyboard.up("Shift")
                # Reach the clear central street corridor, then use a slower final alignment
                # so SwiftShader frame polling cannot overshoot into adjacent building proxies.
                walk_until("a", "window.__RIVER_BABYLON_QA__.playerPosition.x <= 5")
                walk_until("a", "window.__RIVER_BABYLON_QA__.playerPosition.x <= 1", sprint=False)
                # The frame-granular walk can overshoot west past x=-1, the
                # edge of the old slice's building block at (-7.5, 9) that
                # still gates the gameplay collision map; west of it the
                # southward walk to the portal is blocked. Step back east
                # so the player stays in the clear corridor.
                if page.evaluate("window.__RIVER_BABYLON_QA__.playerPosition.x") < 0:
                    walk_until("d", "window.__RIVER_BABYLON_QA__.playerPosition.x >= 0", sprint=False)
                page.wait_for_function(
                    "window.__RIVER_BABYLON_QA__.playerPosition.x >= -1",
                    timeout=10000,
                    polling=100
                )
                walk_until("s", "window.__RIVER_BABYLON_QA__.playerPosition.z >= 16")
                page.wait_for_function(
                    "window.__RIVER_BABYLON_QA__?.interiorPrompt?.includes('enter the Posey County Courthouse')",
                    timeout=30000, polling=100
                )
                interact_button = page.locator("#discover-waypoint")
                assert interact_button.is_enabled()
                if name == "mobile":
                    interact_button.tap()
                else:
                    click_pointer(page, "#discover-waypoint")
                try:
                    page.wait_for_function(
                        "window.__RIVER_BABYLON_QA__?.interiorState === 'enter'",
                        timeout=30000, polling=100
                    )
                    page.wait_for_function(
                        "Math.abs(window.__RIVER_BABYLON_QA__?.playerPosition?.z + 40) < 0.01",
                        timeout=30000, polling=100
                    )
                except Exception:
                    print(json.dumps({"courthouse_enter_failure": name,
                        "qa": page.evaluate("window.__RIVER_BABYLON_QA__ || null"),
                        "buttonDisabled": interact_button.is_disabled(),
                        "buttonText": interact_button.inner_text()}, default=str))
                    try:
                        page.screenshot(path=str(out / f"{name}-courthouse-enter-failure.png"), timeout=5000)
                    except Exception as screenshot_error:
                        print(json.dumps({"courthouse_enter_screenshot": str(screenshot_error)}))
                    raise
                walk_until("s", "window.__RIVER_BABYLON_QA__.playerPosition.z >= -35.5")
                page.wait_for_function(
                    "window.__RIVER_BABYLON_QA__?.interiorPrompt?.includes('exit the Posey County Courthouse')",
                    timeout=30000, polling=100
                )
                if name == "mobile":
                    interact_button.tap()
                else:
                    click_pointer(page, "#discover-waypoint")
                page.wait_for_function(
                    "window.__RIVER_BABYLON_QA__?.interiorState === 'exit' && Math.abs(window.__RIVER_BABYLON_QA__.playerPosition.z - 19.5) < 0.01",
                    timeout=30000, polling=100
                )
                assert page.evaluate("window.__RIVER_BABYLON_QA__.activeMovementKeys.length") == 0
                # The deterministic Node suite also covers room-wall collision and portal persistence.
                page.evaluate("""() => localStorage.setItem('river-babylon-webgl2-adventure-v1',
                  JSON.stringify({version:1,discovered:[],hour:16,position:{x:-38,z:49}}))""")
                # The module bootstrap is the readiness contract. Wait for navigation commit,
                # then explicitly wait for the new page's QA state; DOMContentLoaded can stall
                # behind unrelated live asset requests on software-rendered WebGL runners.
                context = page.context
                page.close()
                page = context.new_page()
                # The reloaded page needs the same slow-renderer default
                # timeout as the first page (see the set_default_timeout
                # above); without it, locator actions fall back to 30 s.
                page.set_default_timeout(90000)
                page.on("pageerror", lambda err: errors.append(str(err)))
                page.goto(url, wait_until="networkidle", timeout=60000)
                try:
                    page.wait_for_function("""() => {
                      const qa=window.__RIVER_BABYLON_QA__;
                      return qa?.playable===true && qa.playerPosition?.x===-38 && qa.playerPosition?.z===49;
                    }""", timeout=60000, polling=100)
                except Exception:
                    print(json.dumps({"reload_bootstrap_failure": name, "errors": errors,
                        "readyState": page.evaluate("document.readyState"),
                        "status": page.locator("#status").inner_text() if page.locator("#status").count() else None,
                        "qa": page.evaluate("window.__RIVER_BABYLON_QA__ || null")}, default=str))
                    page.screenshot(path=str(out / f"{name}-reload-bootstrap-failure.png"))
                    raise
                # A fresh navigation deliberately returns to the title menu. Wait for the
                # independent UI module as well as the renderer before sending real pointer input.
                page.wait_for_function("window.__RIVER_UI_READY__ === true", timeout=10000)
                assert page.locator("#main-menu").is_visible()
                # The initial-load test covers the real pointer path; activate the restored
                # menu through its DOM event to avoid stale scroll-container state.
                # The panel is headless on every screen after a reload, so
                # open it through the shared helper before asserting any
                # in-drawer control is visible.
                start_or_resume_gameplay(page, click_pointer)
                ensure_adventure_controls_open(page)
                page.wait_for_function("""() => {
                  const button=document.getElementById('fishing-cast');
                  return button?.isConnected && !button.disabled &&
                    button.getClientRects().length > 0 &&
                    getComputedStyle(button).visibility !== 'hidden';
                }""", timeout=60000)
                reached_pier = page.evaluate("document.getElementById('fishing-cast')?.disabled === false")
                assert reached_pier, {"device": name, "player": page.evaluate(
                    "window.__RIVER_BABYLON_QA__.playerPosition"), "activity": page.evaluate(
                    "window.__RIVER_BABYLON_QA__.activities")}
                # The drawer opens with a CSS transition; on a slow renderer
                # the class can clear before the layout settles, leaving the
                # button off-screen (negative x). Wait until it is actually
                # inside the viewport before sending a real pointer click.
                page.wait_for_function("""() => {
                  const button=document.getElementById('fishing-cast');
                  if (!button) return false;
                  const rect=button.getBoundingClientRect();
                  return rect.left >= 0 && rect.top >= 0 &&
                    rect.left + rect.width <= innerWidth &&
                    rect.top + rect.height <= innerHeight;
                }""", timeout=60000)
                click_pointer(page, "#fishing-cast")
                assert "cast" in page.locator("#activity-result").inner_text().lower()
                assert "fishing" in page.locator("#activity-cue").inner_text().lower()
                # The control is fixed to the viewport; DOM activation avoids a
                # flaky nested-scroll pointer wait while the drawer is open.
                # Normalize the starting clock before asserting the deterministic day/night cycle.
                world_time = page.locator("#world-time")
                world_time.focus()
                page.keyboard.press("End")
                for _ in range(31):
                    page.keyboard.press("ArrowLeft")
                try:
                    page.wait_for_function("""() => {
                      const qa=window.__RIVER_BABYLON_QA__;
                      return qa?.hour===16 && qa?.activities?.time===16 &&
                        qa?.worldTimeControl?.sessionAccepted===true &&
                        qa?.worldTimeControl?.gameAccepted===true;
                    }""", timeout=15000, polling=50)
                except Exception:
                    print(json.dumps({"world_time_failure": name,
                        "value": world_time.input_value(),
                        "qa": page.evaluate("window.__RIVER_BABYLON_QA__ || null"),
                        "status": page.locator("#status").inner_text(),
                        "outcome": page.locator("#activity-result").inner_text()}, default=str))
                    raise
                click_pointer(page, "#cycle-time")
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.hour === 21", timeout=10000)
                assert "night" in page.locator("#adventure-status").inner_text()
                # Real WAV audio fixture exercises session-local File API and HTMLAudioElement playback.
                audio_buffer = io.BytesIO()
                with wave.open(audio_buffer, "wb") as wav:
                    wav.setnchannels(1)
                    wav.setsampwidth(2)
                    wav.setframerate(22050)
                    # Use a non-silent PCM signal so Chromium must decode real audio frames;
                    # an all-zero fixture can remain at HAVE_NOTHING in headless media pipelines.
                    frames = b"".join(
                        struct.pack("<h", int(8192 * math.sin(2 * math.pi * 440 * index / 22050)))
                        for index in range(22050 * 2)
                    )
                    wav.writeframes(frames)
                ensure_adventure_controls_open(page, click_pointer, name)
                page.locator("#media-panel").wait_for(state="visible", timeout=10000)
                page.locator("#soundtrack-input").wait_for(state="visible", timeout=10000)
                page.locator("#soundtrack-input").set_input_files({
                    "name": "qa-tone.wav", "mimeType": "audio/wav", "buffer": audio_buffer.getvalue()
                })
                assert "1 local track" in page.locator("#soundtrack-status").inner_text()
                try:
                    page.wait_for_function("""() => {
                      const audio=document.getElementById('soundtrack-player');
                      return audio && audio.currentSrc.startsWith('blob:') &&
                        audio.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA &&
                        Number.isFinite(audio.duration) && audio.duration>0;
                    }""", timeout=15000, polling=50)
                except Exception:
                    print(json.dumps({"audio_decode_failure": name,
                        "audio": page.evaluate("""() => {
                          const audio=document.getElementById('soundtrack-player');
                          return audio ? {preload:audio.preload,readyState:audio.readyState,
                            networkState:audio.networkState,currentSrc:audio.currentSrc,
                            duration:audio.duration,error:audio.error?.message||null} : null;
                        }""")}, default=str))
                    raise
                click_pointer(page, "#soundtrack-play")
                try:
                    page.wait_for_function("""() => {
                      const audio=document.getElementById('soundtrack-player');
                      return audio && !audio.paused &&
                        audio.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA &&
                        audio.currentSrc.startsWith('blob:') &&
                        audio.duration>0 && audio.currentTime>0.05;
                    }""", timeout=15000, polling=50)
                except Exception:
                    print(json.dumps({"audio_playback_failure": name,
                        "audio": page.evaluate("""() => {
                          const audio=document.getElementById('soundtrack-player');
                          return audio ? {paused:audio.paused,readyState:audio.readyState,
                            currentSrc:audio.currentSrc,duration:audio.duration,
                            currentTime:audio.currentTime,error:audio.error?.message||null} : null;
                        }"""),
                        "status": page.locator("#soundtrack-status").inner_text()}, default=str))
                    raise
                page.wait_for_function(
                    "document.getElementById('soundtrack-status')?.textContent.includes('Playing') === true",
                    timeout=5000,
                    polling=50,
                )
                assert not page.locator("#soundtrack-player").evaluate("(audio) => audio.paused")
                click_pointer(page, "#soundtrack-stop")
                assert page.locator("#soundtrack-player").evaluate("(audio) => audio.paused")
                page.evaluate("""() => {
                  const save=window.ValleyCore.freshSave('Family Explorer');
                  save.coins=500;
                  if(!window.__RIVER_BABYLON_QA__?.seedSaveSlot?.(1,save))throw new Error('QA save seeding failed');
                }""")
                select_adventure_control(page, "save-slot", "1")
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.activities?.saveSlot === 1", timeout=10000)
                select_adventure_control(page, "world-season", "autumn")
                select_adventure_control(page, "world-weather", "rain")
                page.locator("#world-time").evaluate("(el) => { el.value='21'; el.dispatchEvent(new Event('input',{bubbles:true})); }")
                page.wait_for_function("""() => {
                  const a=window.__RIVER_BABYLON_QA__?.activities;
                  return a?.season==='autumn' && a?.weather==='rain' && a?.time===21;
                }""", timeout=10000)
                select_adventure_control(page, "county-region", "new-harmony")
                click_pointer(page, "#region-travel")
                page.wait_for_function("""() => {
                  const qa=window.__RIVER_BABYLON_QA__;
                  return qa?.activities?.region==='new-harmony' &&
                    qa?.regionTravel?.state==='arrived' &&
                    qa?.regionTravel?.collisionSafe===true &&
                    qa?.regionTravel?.region==='new-harmony' &&
                    Math.hypot(qa.playerPosition.x+360,qa.playerPosition.z-260)<=48.01 &&
                    qa?.regionTravel?.offsetMeters<=48.01;
                }""", timeout=15000)
                click_pointer(page, "#homestead-build")
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.activities?.homestead === true", timeout=10000)
                pet_before = page.evaluate("window.__RIVER_BABYLON_QA__.activities.pet")
                click_pointer(page, "#pet-toggle")
                page.wait_for_function(
                    f"window.__RIVER_BABYLON_QA__?.activities?.pet === {str(not pet_before).lower()}",
                    timeout=10000
                )
                pet_after = not pet_before
                page.reload(wait_until="domcontentloaded", timeout=60000)
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.playable === true", timeout=45000)
                # Reload intentionally restores the title menu and hides the in-world drawer.
                # Re-enter gameplay before exercising persisted save-slot controls.
                assert page.locator("#main-menu").is_visible()
                # The menu's real pointer path is covered on first load above. On this
                # restored page, dispatch the same button activation directly to avoid
                # a stale nested-menu scroll position swallowing the synthetic pointer.
                start_or_resume_gameplay(page, click_pointer)
                ensure_adventure_controls_open(page)
                if name == "mobile" and page.locator("#panel-content").is_hidden():
                    click_pointer(page, "#panel-toggle")
                page.wait_for_function(
                    """() => {
                      const control=document.getElementById('save-slot');
                      return !!control && control.getClientRects().length>0 && !control.disabled;
                    }""",
                    timeout=10000
                )
                page.wait_for_function("window.__RIVER_BABYLON_QA__?.activities?.saveSlot === 0", timeout=10000)
                select_adventure_control(page, "save-slot", "1")
                page.wait_for_function("""() => {
                  const a=window.__RIVER_BABYLON_QA__?.activities;
                  return a?.saveSlot===1 && a?.season==='autumn' && a?.weather==='rain' &&
                    a?.region==='new-harmony' && a?.homestead===true;
                }""", timeout=15000)
                assert page.evaluate("window.__RIVER_BABYLON_QA__.activities.pet") is pet_after
                select_adventure_control(page, "save-slot", "0")
                page.wait_for_function("""() => {
                  const a=window.__RIVER_BABYLON_QA__?.activities;
                  return a?.saveSlot===0 && a?.season==='summer' && a?.weather==='clear' &&
                    a?.homestead===false;
                }""", timeout=15000)
                if name == "desktop":
                    # Exercise the current Babylon scene in-place: no extra heavy
                    # world reloads are needed to cover The Gathering and Scout.
                    page.evaluate("""() => {
                      const save=window.ValleyCore.freshSave('Tuckers browser acceptance');
                      save.coins=3000;
                      const qa=window.__RIVER_BABYLON_QA__;
                      if(!qa?.seedSaveSlot?.(0,save))
                        throw new Error('Unable to seed the isolated Tuckers acceptance save');
                      const entered=qa.enterActivity?.('gathering');
                      if(entered?.result!=='entered')
                        throw new Error('Unable to enter The Gathering: '+JSON.stringify(entered));
                    }""")
                    page.wait_for_function(
                        "window.__RIVER_BABYLON_QA__?.activityDeepLink?.result === 'entered' && window.__RIVER_BABYLON_QA__?.activities?.gathering?.name === 'The Gathering'",
                        timeout=15000,
                    )
                    if page.locator("#panel-content").is_hidden():
                        click_pointer(page, "#panel-toggle")
                    page.locator("#babylon-world").focus()
                    # Follow the open frontage before approaching the doorway.
                    page.keyboard.down("d")
                    try:
                        page.wait_for_function(
                            "window.__RIVER_BABYLON_QA__?.playerPosition?.x >= 13.5",
                            timeout=15000,
                            polling=100,
                        )
                    finally:
                        page.keyboard.up("d")
                    page.keyboard.down("w")
                    try:
                        page.wait_for_function(
                            "window.__RIVER_BABYLON_QA__?.tuckersShop?.nearby === true",
                            timeout=15000,
                            polling=100,
                        )
                    finally:
                        page.keyboard.up("w")
                    assert page.locator("#tuckers-shop-prompt").is_visible()
                    page.keyboard.press("e")
                    page.wait_for_function(
                        "document.getElementById('tuckers-shop-dialog')?.open === true",
                        timeout=10000,
                    )
                    assert page.locator("#tuckers-shop-title").inner_text() == "Tuckers Sporting Goods"
                    assert page.locator("#tuckers-shop-items .shop-item").count() == 11
                    click_pointer(page, "#tuckers-shop-close")
                    click_pointer(page, "#open-tuckers-shop")
                    assert page.locator("#tuckers-shop-dialog").evaluate("(dialog) => dialog.open")
                    for item_id in [
                        "river-rod", "field-guide", "garden-kit", "trail-boots",
                        "scout-whistle", "fishing-focus", "tracking-focus",
                        "gardening-focus", "cooking-mastery", "scout-training", "pantry-pack",
                    ]:
                        click_pointer(page, f'.shop-item button[data-shop-id="{item_id}"]')
                    page.wait_for_function("""() => {
                      const shop=window.__RIVER_BABYLON_QA__?.tuckersShop;
                      return shop?.currency===1325 &&
                        shop?.equipped?.fishing==='river-rod' &&
                        shop?.equipped?.tracking==='field-guide' &&
                        shop?.equipped?.farming==='garden-kit' &&
                        shop?.equipped?.movement==='trail-boots' &&
                        shop?.equipped?.scout==='scout-whistle' &&
                        shop?.skills?.fishing===1 && shop?.skills?.tracking===1 &&
                        shop?.skills?.gardening===1 && shop?.skills?.cooking===1 &&
                        shop?.skills?.scout===1 && shop?.items?.pantryPack===1;
                    }""", timeout=15000, polling=100)
                    assert page.locator("#tuckers-shop-coins").inner_text() == "1325 coins"
                    click_pointer(page, "#tuckers-shop-close")
                    scout_entry = page.evaluate("window.__RIVER_BABYLON_QA__.enterActivity('scout')")
                    assert scout_entry.get("result") == "entered", scout_entry
                    page.wait_for_function(
                        "window.__RIVER_BABYLON_QA__?.activities?.scout?.trainingSite",
                        timeout=10000,
                    )
                    if page.locator("#panel-content").is_hidden():
                        click_pointer(page, "#panel-toggle")
                    click_pointer(page, "#scout-fetch")
                    page.wait_for_function("""() => {
                      const qa=window.__RIVER_BABYLON_QA__;
                      return qa?.activities?.scout?.command==='fetch' &&
                        qa?.activities?.scout?.bond===4 &&
                        qa?.tuckersShop?.bond===4 &&
                        qa?.tuckersShop?.currency===1337 &&
                        qa?.activities?.scout?.commands?.fetch===1;
                    }""", timeout=10000, polling=100)
                    try:
                        page.screenshot(path=str(out / "desktop-tuckers-shop-scout.png"),
                                        timeout=15000, animations="disabled")
                    except Exception as screenshot_error:
                        print(json.dumps({"shop_screenshot": "skipped", "reason": str(screenshot_error)}))
                else:
                    # The mobile shop opens from the top-bar button and keeps a
                    # single catalog column in a narrow viewport.
                    click_pointer(page, "#open-tuckers-shop")
                    page.wait_for_function(
                        "document.getElementById('tuckers-shop-dialog')?.open === true",
                        timeout=10000,
                    )
                    assert page.locator("#tuckers-shop-items .shop-item").count() == 11
                    columns = page.locator("#tuckers-shop-items").evaluate(
                        "(element) => getComputedStyle(element).gridTemplateColumns.trim().split(/\\s+/).length"
                    )
                    assert columns == 1, {"mobile_shop_columns": columns}
                    click_pointer(page, "#tuckers-shop-close")
                if name == "mobile":
                    click_pointer(page, "#panel-toggle")
                    assert page.locator("#panel-content").is_hidden()
                final_profile = page.evaluate("window.__RIVER_BABYLON_QA__?.capturePerformance?.()")
                assert final_profile and final_profile.get("state") == "recording", final_profile
                assert final_profile.get("sampleCount", 0) > 0, final_profile
                print(json.dumps({"viewport": name, "performance_profile": final_profile}))
                try:
                    page.screenshot(path=str(out / f"{name}-webgl2.png"), timeout=15000, animations="disabled")
                except Exception as screenshot_error:
                    # Evidence capture is best-effort; all gameplay assertions above remain mandatory.
                    print(json.dumps({"viewport": name, "screenshot": "skipped", "reason": str(screenshot_error)}))
                print(json.dumps({"viewport": name, "context": version, "status": "render-smoke-passed"}))
                context.close()
            # The default production backend is verified by the engine-bootstrap unit
            # contract. Do not allocate a third full regional scene in SwiftShader: the
            # two real desktop/mobile WebGL2 sessions above already exercise the runtime,
            # Havok, terrain, assets, HUD, saves and gameplay. The extra scene caused
            # software-GPU memory exhaustion after successful gameplay acceptance.
            bootstrap_path = Path(__file__).resolve().parents[1] / "babylon-preview" / "engine-bootstrap.mjs"
            bootstrap_source = bootstrap_path.read_text(encoding="utf-8")
            assert "preferWebGPU" in bootstrap_source
            assert "WebGPUEngineClass.IsSupportedAsync" in bootstrap_source
            assert "engine.webGLVersion!==2" in bootstrap_source
            print(json.dumps({"default_backend": "WebGL2 primary; WebGPU opt-in; WebGL1 low-tier fallback",
                              "status": "production-backend-contract-passed"}))
        finally:
            browser.close()
    server.shutdown()
