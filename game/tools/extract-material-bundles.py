#!/usr/bin/env python3
"""Safely extract CC0 ambientCG JPG texture sets from publisher ZIP archives."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import zipfile

MAX_ARCHIVE_BYTES = 12 * 1024 * 1024
MAX_EXTRACTED_BYTES = 40 * 1024 * 1024
MAX_FILES = 32
ALLOWED_SUFFIXES = {".jpg", ".jpeg", ".txt"}


def safe_member_name(name: str) -> bool:
    if not isinstance(name, str) or not name or "\\" in name or "\x00" in name:
        return False
    path = PurePosixPath(name)
    return not path.is_absolute() and all(part not in ("", ".", "..") for part in path.parts) and ":" not in path.parts[0]


def extract_material_archive(archive_path: Path, output_dir: Path) -> dict:
    archive_path = Path(archive_path)
    output_dir = Path(output_dir)
    archive_size = archive_path.stat().st_size
    if archive_size < 22 or archive_size > MAX_ARCHIVE_BYTES:
        raise ValueError("material archive outside byte limits")
    output_dir.mkdir(parents=True, exist_ok=True)
    records = []
    total = 0
    with zipfile.ZipFile(archive_path) as archive:
        infos = [info for info in archive.infolist() if not info.is_dir()]
        if not infos or len(infos) > MAX_FILES:
            raise ValueError("material archive file count outside limits")
        for info in infos:
            if not safe_member_name(info.filename):
                raise ValueError("unsafe ZIP member path")
            mode = (info.external_attr >> 16) & 0xFFFF
            if stat.S_ISLNK(mode):
                raise ValueError("symbolic links are prohibited in material archives")
            suffix = Path(info.filename).suffix.lower()
            if suffix not in ALLOWED_SUFFIXES:
                raise ValueError("unexpected file type in ambientCG JPG archive")
            if info.file_size < 1:
                raise ValueError("empty archive member")
            total += info.file_size
            if total > MAX_EXTRACTED_BYTES:
                raise ValueError("material archive expands beyond configured size limit")
            target = output_dir.joinpath(*PurePosixPath(info.filename).parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            data = archive.read(info)
            if len(data) != info.file_size:
                raise ValueError("ZIP member byte length mismatch")
            if suffix in (".jpg", ".jpeg") and not data.startswith(b"\xff\xd8\xff"):
                raise ValueError("JPEG texture signature mismatch")
            if suffix == ".txt" and b"\x00" in data[:4096]:
                raise ValueError("text license/readme file is not valid text")
            target.write_bytes(data)
            records.append({
                "path": target.relative_to(output_dir).as_posix(),
                "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "kind": "texture" if suffix in (".jpg", ".jpeg") else "source-document",
            })
    if not any(record["kind"] == "texture" for record in records):
        raise ValueError("ambientCG archive contains no texture images")
    result = {
        "schemaVersion": 1,
        "archiveBytes": archive_size,
        "extractedBytes": total,
        "files": records,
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
