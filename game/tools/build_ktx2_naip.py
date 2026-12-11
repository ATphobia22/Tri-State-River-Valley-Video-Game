#!/usr/bin/env python3
"""KTX2/UASTC encode for the NAIP aerial tiles (Row 15).

Converts game/babylon-preview/data/naip-tile-*.jpg (1024x832) to
game/babylon-preview/data/naip-tile-*.ktx2 with UASTC 4x4 compression, and
the 512x416 low-tier tiles the same way. Uses `toktx` from
Khronos KTX-Software (the same tool the ktx2-pilot workflow pins).
If toktx is not installed, prints a clear skip message and exits 0 —
the JPEGs remain the runtime source and KTX2 stays a CI step.

Runtime config for the self-hosted transcoder already lives in
game/babylon-preview/decoders.mjs; the built game loads .ktx2 tiles
only when the files exist next to the .jpg fallbacks.
"""
import os
import shutil
import subprocess
import sys

DATA = os.path.join(os.path.dirname(__file__), "..", "babylon-preview", "data")
TILES = ["naip-tile-0-0", "naip-tile-1-0", "naip-tile-0-1", "naip-tile-1-1",
         "naip-tile-0-0-low", "naip-tile-1-0-low", "naip-tile-0-1-low", "naip-tile-1-1-low"]


def main():
    toktx = shutil.which("toktx")
    if not toktx:
        print("build_ktx2_naip: toktx not found — skipping KTX2 encode (JPEGs remain the runtime source).")
        print("  Install Khronos KTX-Software (see .github/workflows/ktx2-pilot.yml) to enable this step.")
        return 0
    converted = 0
    for tile in TILES:
        src = os.path.join(DATA, tile + ".jpg")
        dst = os.path.join(DATA, tile + ".ktx2")
        if not os.path.exists(src):
            print(f"build_ktx2_naip: {tile}.jpg missing, skipping")
            continue
        # UASTC 4x4, sRGB, mipmaps and Zstd transfer-size supercompression.
        cmd = [toktx, "--encode", "uastc", "--zstd", "18", "--genmipmap",
               "--assign_oetf", "srgb", dst, src]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            print(f"build_ktx2_naip: {tile} FAILED: {result.stderr.strip()[:200]}")
            continue
        converted += 1
        print(f"build_ktx2_naip: {tile}.jpg -> {tile}.ktx2 ({os.path.getsize(dst)} bytes)")
    print(f"build_ktx2_naip: converted {converted}/{len(TILES)} tiles")
    return 0


if __name__ == "__main__":
    sys.exit(main())
