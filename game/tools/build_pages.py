#!/usr/bin/env python3
"""Package the playable online-first family game for GitHub Pages.

Production homepage is the Babylon.js WebGL2 build (game/dist-babylon).
The legacy Three.js hosted/offline bundles are optional under legacy/three/.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path


def _copy_tree(src: Path, dst: Path) -> None:
    if not src.is_dir():
        raise FileNotFoundError(src)
    shutil.copytree(src, dst, dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))


def build(game_root: Path, destination: Path) -> None:
    game_root = Path(game_root)
    destination = Path(destination)
    babylon_dist = game_root / "dist-babylon"
    babylon_index = babylon_dist / "babylon-preview.html"
    if not babylon_index.is_file():
        raise FileNotFoundError(
            "Run npm --prefix game run build:babylon before packaging Pages "
            f"(missing {babylon_index})"
        )

    destination.mkdir(parents=True, exist_ok=True)
    # Production root = Babylon WebGL2 playable build.
    for item in babylon_dist.iterdir():
        target = destination / item.name
        if item.is_dir():
            _copy_tree(item, target)
        else:
            shutil.copy2(item, target)
    # Canonical entry names expected by Pages and smoke tests.
    root_html = (destination / "babylon-preview.html").read_text(encoding="utf-8")
    if "serviceWorker.register(" in root_html:
        raise ValueError("Babylon production entry must not register a service worker")
    (destination / "index.html").write_text(root_html, encoding="utf-8")
    (destination / "game.html").write_text(root_html, encoding="utf-8")

    # Legacy Three.js path (optional if build:legacy-three / npm run build produced them).
    hosted = game_root / "game.html"
    offline = game_root / "River_Valley_Family_Adventure_OFFLINE.html"
    legacy = destination / "legacy" / "three"
    if hosted.is_file() and offline.is_file():
        legacy.mkdir(parents=True, exist_ok=True)
        three_html = hosted.read_text(encoding="utf-8")
        if "serviceWorker.register(" in three_html:
            raise ValueError("Legacy Three hosted game must not register a service worker")
        if "serviceWorker.getRegistrations()" not in three_html:
            raise ValueError("Legacy Three hosted game lacks service-worker cleanup")
        (legacy / "index.html").write_text(three_html, encoding="utf-8")
        (legacy / "game.html").write_text(three_html, encoding="utf-8")
        shutil.copyfile(offline, legacy / "offline.html")
        if (game_root / "src").is_dir():
            _copy_tree(game_root / "src", legacy / "src")
        vendor_src = game_root / "vendor"
        if vendor_src.is_dir():
            vendor_destination = legacy / "vendor"
            vendor_destination.mkdir(parents=True, exist_ok=True)
            for vendor in ("three.js", "gltf-loader.js", "h3-js.umd.js",
                           "H3-LICENSE.txt", "H3-NOTICE.txt"):
                src = vendor_src / vendor
                if src.is_file():
                    shutil.copyfile(src, vendor_destination / vendor)
        sw = game_root / "game-sw.js"
        if sw.is_file():
            text = sw.read_text(encoding="utf-8")
            if "registration.unregister()" not in text or "addEventListener('fetch'" in text:
                raise ValueError("Legacy service worker must unregister and never intercept fetch")
            shutil.copyfile(sw, legacy / "game-sw.js")
            # Keep cleanup worker at site root so old installs still unregister.
            shutil.copyfile(sw, destination / "game-sw.js")

    # Optional companions (non-blocking if tools missing).
    review_tool = game_root / "tools" / "build_character_review.py"
    if review_tool.is_file():
        subprocess.run(
            [sys.executable, str(review_tool), str(destination / "character-review.html")],
            check=False,
        )
    valley_pkg = game_root / "valley-scene" / "tools" / "package_scene.py"
    if valley_pkg.is_file():
        subprocess.run(
            [sys.executable, str(valley_pkg), str(destination / "valley-scene")],
            check=False,
        )
    courthouse = game_root / "courthouse-review.html"
    if courthouse.is_file():
        shutil.copyfile(courthouse, destination / "courthouse-review.html")

    # PWA manifest points at Babylon root.
    manifest_path = game_root / "manifest.webmanifest"
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["id"] = "./"
        manifest["start_url"] = "./"
        manifest["scope"] = "./"
        manifest["name"] = manifest.get("name") or "River Valley Family Adventure"
        for icon in manifest.get("icons", []):
            icon["src"] = "./assets/" + Path(icon["src"]).name
            src = game_root / "assets" / Path(icon["src"]).name
            dst = destination / "assets" / Path(icon["src"]).name
            if src.is_file():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dst)
        (destination / "game.webmanifest").write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

    (destination / ".nojekyll").write_text("", encoding="utf-8")
    print(
        f"GitHub Pages: Babylon production root + optional legacy Three under "
        f"legacy/three/: {destination}"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--game-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--output", type=Path, default=Path("_site"))
    args = parser.parse_args()
    build(args.game_root, args.output)
