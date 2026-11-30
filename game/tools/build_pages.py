#!/usr/bin/env python3
"""Package the Babylon.js Vite build as the only GitHub Pages game runtime."""
from __future__ import annotations

import argparse
import json
import re
import shutil
import zipfile
from pathlib import Path


def _validate_runtime(dist: Path) -> tuple[Path, list[Path]]:
    entry = dist / "babylon-preview.html"
    if not entry.is_file():
        raise FileNotFoundError("Run npm run build:babylon-preview before packaging Pages")
    html = entry.read_text(encoding="utf-8")
    if 'id="babylon-world"' not in html or "babylon-preview/main.js" not in html and not re.search(r'<script[^>]+src=["\'][^"\']+\.js', html):
        raise ValueError("Babylon application shell is missing its canvas or bundled entry module")
    if re.search(r'<script[^>]+src=["\']https?://', html, re.I):
        raise ValueError("Babylon Pages runtime must not load remote scripts")
    scripts = list((dist / "assets").glob("*.js"))
    if not scripts:
        raise FileNotFoundError("Vite did not emit a local JavaScript runtime bundle")
    for script in scripts:
        source = script.read_text(encoding="utf-8", errors="replace")
        if re.search(r"(?:from|import)\\s*[\"'][^\"]*three(?:\.js)?[\"']|\\bTHREE\\.", source, re.I):
            raise ValueError(f"Three.js runtime reference found in production bundle: {script.name}")
    if any((dist / name).exists() for name in ("vendor", "src")):
        raise ValueError("Legacy runtime directories must not be present in the Babylon build")
    return entry, scripts


def build(game_root: Path, destination: Path) -> None:
    game_root = Path(game_root).resolve()
    destination = Path(destination).resolve()
    dist = game_root / "dist-babylon"
    entry, scripts = _validate_runtime(dist)
    manifest_path = game_root / "manifest.webmanifest"
    worker_path = game_root / "game-sw.js"
    if not manifest_path.is_file() or not worker_path.is_file():
        raise FileNotFoundError("Babylon release requires the local web manifest and worker-retirement script")

    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(parents=True)
    shutil.copytree(dist, destination, dirs_exist_ok=True)

    html = entry.read_text(encoding="utf-8")
    if 'id="offline-download"' not in html:
        link = '<p id="offline-download"><a href="./downloads/River_Valley_Babylon_Offline.zip">Download offline Babylon game bundle</a></p>'
        html = html.replace("</body>", link + "</body>")
    for alias in ("index.html", "game.html", "babylon-preview.html"):
        (destination / alias).write_text(html, encoding="utf-8")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["id"] = "./"
    manifest["start_url"] = "./"
    manifest["scope"] = "./"
    for icon in manifest.get("icons", []):
        name = Path(icon["src"]).name
        source = game_root / "assets" / name
        if not source.is_file():
            raise FileNotFoundError(f"Missing local Babylon release icon: {source}")
        icon["src"] = "./assets/" + name
        target = destination / "assets" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    (destination / "game.webmanifest").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    worker = worker_path.read_text(encoding="utf-8")
    if "registration.unregister()" not in worker or "addEventListener('fetch'" in worker:
        raise ValueError("Only the inert legacy service-worker retirement script may ship")
    (destination / "game-sw.js").write_text(worker, encoding="utf-8")

    downloads = destination / "downloads"
    downloads.mkdir(parents=True, exist_ok=True)
    archive_path = downloads / "River_Valley_Babylon_Offline.zip"
    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(destination.rglob("*")):
            if not path.is_file() or path == archive_path or path.name == "game-sw.js":
                continue
            archive.write(path, path.relative_to(destination).as_posix())
        archive.writestr(
            "OFFLINE-README.txt",
            "River Valley Babylon.js offline bundle\n"
            "Extract this archive, open a terminal in the extracted folder, and run:\n"
            "  python3 -m http.server 8000\n"
            "Then open http://localhost:8000/ in a modern WebGL2 browser.\n"
            "All runtime JavaScript, models, textures, decoders and physics WASM are bundled locally.\n"
            "Progress is stored in this browser on this device; it is not a cloud backup.\n",
        )

    if any((destination / name).exists() for name in ("vendor", "src", "offline.html")):
        raise ValueError("Legacy runtime files must not be included in the Pages release")
    for path in destination.rglob("*.js"):
        source = path.read_text(encoding="utf-8", errors="replace")
        if re.search(r"(?:from|import)\\s*[\"'][^\"]*three(?:\.js)?[\"']|\\bTHREE\\.", source, re.I):
            raise ValueError(f"Three.js reference found in packaged runtime: {path.relative_to(destination)}")
    print(f"GitHub Pages: Babylon.js root runtime packaged at {destination} ({len(scripts)} JS chunks)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--game-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--output", type=Path, default=Path("_site"))
    args = parser.parse_args()
    build(args.game_root, args.output)
