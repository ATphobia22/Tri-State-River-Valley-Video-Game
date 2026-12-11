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
    failures = []
    for tile in TILES:
        src = os.path.join(DATA, tile + ".jpg")
        dst = os.path.join(DATA, tile + ".ktx2")
        if not os.path.exists(src):
            failures.append(f"{tile}: source JPEG missing")
            print(f"build_ktx2_naip: {tile}.jpg missing")
            continue
        # Explicit KTX2 container, UASTC 4x4, sRGB, mipmaps and Zstd.
        cmd = [toktx, "--t2", "--encode", "uastc", "--zcmp", "18", "--uastc_quality", "3", "--genmipmap",
               "--assign_oetf", "srgb", dst, src]
        if os.path.exists(dst):
            os.remove(dst)
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            if os.path.exists(dst):
                os.remove(dst)
            detail = "\\n".join(part.strip() for part in (result.stdout, result.stderr) if part and part.strip())
            failures.append(f"{tile}: encoder exit {result.returncode}")
            print(f"build_ktx2_naip: {tile} FAILED: command={cmd!r}\\n{detail[-1200:]}")
            continue
        try:
            with open(dst, "rb") as encoded:
                if encoded.read(12) != bytes.fromhex("AB4B5458203230BB0D0A1A0A"):
                    raise ValueError("invalid KTX2 file identifier")
            validator = shutil.which("ktx")
            if validator:
                checked = subprocess.run([validator, "validate", dst], capture_output=True, text=True)
                if checked.returncode != 0:
                    raise ValueError(checked.stderr.strip()[:240] or checked.stdout.strip()[:240])
        except (OSError, ValueError) as error:
            if os.path.exists(dst):
                os.remove(dst)
            failures.append(f"{tile}: validation failed")
            print(f"build_ktx2_naip: {tile} validation failed; JPEG fallback retained: {error}")
            continue
        converted += 1
        print(f"build_ktx2_naip: {tile}.jpg -> {tile}.ktx2 ({os.path.getsize(dst)} bytes)")
    print(f"build_ktx2_naip: converted {converted}/{len(TILES)} tiles")
    if failures or converted != len(TILES):
        print("build_ktx2_naip: production KTX2 build incomplete: " + "; ".join(failures))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
