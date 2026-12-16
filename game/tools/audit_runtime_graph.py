#!/usr/bin/env python3
"""Headless, dependency-aware preflight for the Babylon.js v2.0.0 runtime."""
from __future__ import annotations

import json
import re
import struct
from html.parser import HTMLParser
from pathlib import Path


class ScriptIndex(HTMLParser):
    def __init__(self):
        super().__init__()
        self.sources: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            src = dict(attrs).get("src")
            if src:
                self.sources.append(src)


def audit(root: Path) -> dict:
    root = Path(root).resolve()
    errors: list[str] = []
    html = root / "babylon-preview.html"
    service_worker = root / "game-sw.js"
    if not html.exists() or not service_worker.exists():
        return {"ok": False, "errors": ["Missing game/babylon-preview.html or game/game-sw.js"], "scripts": 0, "models": 0}

    parser = ScriptIndex()
    parser.feed(html.read_text(encoding="utf-8"))
    sources = parser.sources
    if not sources:
        errors.append("No runtime scripts found in babylon-preview.html")
    if len(sources) != len(set(sources)):
        errors.append("Duplicate script reference in babylon-preview.html")

    cache = service_worker.read_text(encoding="utf-8")
    if "registration.unregister()" not in cache or "addEventListener('fetch'" in cache:
        errors.append("Legacy service worker must unregister without fetch interception")

    normalized_sources: list[str] = []
    for src in sources:
        rel = Path(src)
        if rel.is_absolute() or ".." in rel.parts or ":" in src or src.startswith("//") or not (root / rel).resolve().is_relative_to(root):
            errors.append(f"Unsafe or remote runtime dependency: {src}")
            continue
        if not (root / rel).is_file():
            errors.append(f"Missing runtime dependency: {src}")
            continue
        normalized_sources.append(rel.as_posix())
        text = (root / rel).read_text(encoding="utf-8", errors="replace")
        if re.search(r"(?:from|import)\s*[\"'][^\"']*three(?:\.js)?[\"']|\bTHREE\.", text, re.I):
            errors.append(f"Retired Three.js runtime reference in {src}")

    if "babylon-ui.js" not in normalized_sources:
        errors.append("Missing Babylon UI shell script (babylon-ui.js)")
    if "babylon-preview/main.js" not in normalized_sources:
        errors.append("Missing Babylon runtime entry point (babylon-preview/main.js)")

    model_dir = root / "assets" / "models"
    models = sorted(model_dir.glob("*.glb"))
    if len(models) < 5:
        errors.append("Expected original runtime GLB models in assets/models")
    for p in models:
        try:
            with p.open("rb") as f:
                header = f.read(12)
            if len(header) != 12 or header[:4] != b"glTF":
                raise ValueError("Invalid GLB header, version or byte length")
            magic, version, length = struct.unpack("<4sII", header)
            if magic != b"glTF" or version != 2 or length < 20 or length != p.stat().st_size:
                raise ValueError("Invalid GLB header, version or byte length")
        except (OSError, ValueError, struct.error) as exc:
            errors.append(f"{p.name}: {exc}")

    return {"ok": not errors, "errors": errors, "scripts": len(sources), "models": len(models),
            "release_gate": "babylon-runtime-assets-and-disabled-worker"}


def main() -> int:
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", nargs="?", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    result = audit(args.root)
    print(json.dumps(result, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
