#!/usr/bin/env python3
"""Safely extract runtime PBR maps from current ambientCG material ZIP archives."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import zipfile

MAX_ARCHIVE_BYTES = 12 * 1024 * 1024
MAX_EXTRACTED_BYTES = 64 * 1024 * 1024
MAX_FILES = 64
# ambientCG updated surface-material bundles to include these non-runtime assets.
# We validate and record them, but keep only browser/game-usable maps and descriptions.
ALLOWED_SUFFIXES = {
    ".jpg", ".jpeg", ".png", ".txt", ".mtlx",
    ".blend", ".tres", ".usdc", ".usd", ".usda",
}
EXTRACT_SUFFIXES = {".jpg", ".jpeg", ".png", ".txt", ".mtlx"}


def safe_member_name(name: str) -> bool:
    if not isinstance(name, str) or not name or "\\" in name or "\x00" in name:
        return False
    path = PurePosixPath(name)
    return (
        not path.is_absolute()
        and all(part not in ("", ".", "..") for part in path.parts)
        and all(":" not in part for part in path.parts)
    )


def extract_material_archive(archive_path: Path, output_dir: Path) -> dict:
    archive_path = Path(archive_path)
    output_dir = Path(output_dir)
    archive_size = archive_path.stat().st_size
    if archive_size < 22 or archive_size > MAX_ARCHIVE_BYTES:
        raise ValueError("material archive outside byte limits")
    output_dir.mkdir(parents=True, exist_ok=True)
    records = []
    skipped = []
    total = 0
    seen_names = set()
    with zipfile.ZipFile(archive_path) as archive:
        infos = [info for info in archive.infolist() if not info.is_dir()]
        if not infos or len(infos) > MAX_FILES:
            raise ValueError("material archive file count outside limits")
        for info in infos:
            if not safe_member_name(info.filename):
                raise ValueError("unsafe ZIP member path")
            if info.filename in seen_names:
                raise ValueError("duplicate ZIP member path")
            seen_names.add(info.filename)
            mode = (info.external_attr >> 16) & 0xFFFF
            if stat.S_ISLNK(mode):
                raise ValueError("symbolic links are prohibited in material archives")
            if info.flag_bits & 0x1:
                raise ValueError("encrypted ZIP members are prohibited")
            suffix = Path(info.filename).suffix.lower()
            if suffix not in ALLOWED_SUFFIXES:
                raise ValueError("unexpected file type in ambientCG material archive")
            if info.file_size < 1:
                raise ValueError("empty archive member")
            total += info.file_size
            if total > MAX_EXTRACTED_BYTES:
                raise ValueError("material archive expands beyond configured size limit")

            if suffix not in EXTRACT_SUFFIXES:
                skipped.append({
                    "path": PurePosixPath(info.filename).as_posix(),
                    "bytes": info.file_size,
                    "kind": "publisher-source-artifact-not-needed-by-browser-runtime",
                })
                continue

            target = output_dir.joinpath(*PurePosixPath(info.filename).parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            data = archive.read(info)
            if len(data) != info.file_size:
                raise ValueError("ZIP member byte length mismatch")
            if suffix in (".jpg", ".jpeg") and not data.startswith(b"\xff\xd8\xff"):
                raise ValueError("JPEG texture signature mismatch")
            if suffix == ".png" and not data.startswith(b"\x89PNG\r\n\x1a\n"):
                raise ValueError("PNG texture signature mismatch")
            if suffix in (".txt", ".mtlx") and (b"\x00" in data[:4096] or len(data) > 2 * 1024 * 1024):
                raise ValueError("material description/source document is not safe text")
            target.write_bytes(data)
            if suffix in (".jpg", ".jpeg"):
                kind = "pbr-texture"
            elif suffix == ".png":
                kind = "preview"
            elif suffix == ".mtlx":
                kind = "material-description"
            else:
                kind = "source-document"
            records.append({
                "path": target.relative_to(output_dir).as_posix(),
                "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "kind": kind,
            })
    if not any(record["kind"] == "pbr-texture" for record in records):
        raise ValueError("ambientCG archive contains no JPEG PBR textures")
    result = {
        "schemaVersion": 2,
        "archiveBytes": archive_size,
        "expandedBytes": total,
        "extractedBytes": sum(record["bytes"] for record in records),
        "files": records,
        "skippedArtifacts": skipped,
    }
    (output_dir / "bundle-manifest.json").write_text(
        json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    return result


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = extract_material_archive(args.archive, args.output)
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
