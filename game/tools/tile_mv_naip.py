#!/usr/bin/env python3
"""Tile the graded NAIP aerial into the 2x2 per-tile albedo pyramid.

Input : game/babylon-preview/data/naip-mount-vernon-rgb.jpg (2048x1664, graded USDA NAIP)
Output: naip-tile-{tx}-{ty}.jpg       1024x832 per tile (top row = north)
        naip-tile-{tx}-{ty}-low.jpg   512x416 low tier per tile

Usage: python3 game/tools/tile_mv_naip.py
Only needs re-running if the NAIP source changes; outputs are committed.
"""
from pathlib import Path

from PIL import Image

DATA_DIR = Path(__file__).resolve().parents[1] / "babylon-preview" / "data"


def main() -> None:
    src = DATA_DIR / "naip-mount-vernon-rgb.jpg"
    img = Image.open(src)
    if img.size != (2048, 1664):
        raise ValueError(f"unexpected NAIP size {img.size}, expected (2048, 1664)")
    w, h = img.size
    for ty in range(2):
        for tx in range(2):
            box = (tx * w // 2, ty * h // 2, (tx + 1) * w // 2, (ty + 1) * h // 2)
            tile = img.crop(box)
            tile.save(DATA_DIR / f"naip-tile-{tx}-{ty}.jpg", quality=88)
            low = tile.copy()
            low.thumbnail((512, 512))
            low.save(DATA_DIR / f"naip-tile-{tx}-{ty}-low.jpg", quality=85)
            print(f"tile {tx}-{ty}: {tile.size} + low {low.size}")


if __name__ == "__main__":
    main()
