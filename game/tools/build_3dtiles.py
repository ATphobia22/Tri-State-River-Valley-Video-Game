#!/usr/bin/env python3
"""Build and validate local OGC 3D Tiles 1.1 from a CityJSON dataset using 3DGI Tyler."""
from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
import hashlib
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import urlparse

DEFAULT_IMAGE = "3dgi/tyler:0.4.1"
REQUIRED_GLTF_EXTENSIONS = {"EXT_mesh_features", "EXT_structural_metadata"}


class TilesetError(ValueError):
    """Raised when a tileset package violates the local build contract."""


def _finite_number(value: Any) -> bool:
    return type(value) in (int, float) and math.isfinite(value)


def _safe_relative_uri(value: Any, label: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise TilesetError(f"{label}: nonempty relative URI required")
    parsed = urlparse(value)
    if parsed.scheme or parsed.netloc or parsed.query or parsed.fragment or value.startswith("/"):
        raise TilesetError(f"{label}: external, absolute, query, and fragment URIs are forbidden")
    normalized = value.replace("\\", "/")
    path = PurePosixPath(normalized)
    if "\\" in value or ":" in value or ".." in path.parts:
        raise TilesetError(f"{label}: unsafe URI path")
    return normalized


def _validate_bounding_volume(value: Any, label: str) -> str:
    if not isinstance(value, dict):
        raise TilesetError(f"{label}: boundingVolume object required")
    keys = [key for key in ("box", "region", "sphere") if key in value]
    if len(keys) != 1:
        raise TilesetError(f"{label}: exactly one box, region, or sphere is required")
    kind = keys[0]
    numbers = value[kind]
    expected = {"box": 12, "region": 6, "sphere": 4}[kind]
    if not isinstance(numbers, list) or len(numbers) != expected or any(not _finite_number(n) for n in numbers):
        raise TilesetError(f"{label}.{kind}: expected {expected} finite numbers")
    if kind == "region":
        west, south, east, north, minimum_height, maximum_height = numbers
        if not (-math.pi <= west <= math.pi and -math.pi <= east <= math.pi):
            raise TilesetError(f"{label}.region: longitude must be radians within [-pi, pi]")
        if not (-math.pi / 2 <= south <= math.pi / 2 and -math.pi / 2 <= north <= math.pi / 2):
            raise TilesetError(f"{label}.region: latitude must be radians within [-pi/2, pi/2]")
        if south > north or minimum_height > maximum_height:
            raise TilesetError(f"{label}.region: inverted latitude or height bounds")
        if west > east:
            raise TilesetError(f"{label}.region: antimeridian-crossing region requires explicit review")
    elif kind == "box":
        axes = (numbers[3:6], numbers[6:9], numbers[9:12])
        if any(sum(component * component for component in axis) <= 0 for axis in axes):
            raise TilesetError(f"{label}.box: degenerate half-axis")
    elif numbers[3] < 0:
        raise TilesetError(f"{label}.sphere: radius cannot be negative")
    return kind


def _validate_glb(path: Path) -> tuple[set[str], int]:
    payload = path.read_bytes()
    if len(payload) < 20:
        raise TilesetError(f"{path}: GLB is shorter than its header")
    magic, version, declared_length = struct.unpack_from("<4sII", payload, 0)
    if magic != b"glTF" or version != 2 or declared_length != len(payload):
        raise TilesetError(f"{path}: invalid GLB magic, version, or declared length")
    json_length, chunk_type = struct.unpack_from("<I4s", payload, 12)
    if chunk_type != b"JSON" or json_length < 2 or 20 + json_length > len(payload):
        raise TilesetError(f"{path}: first GLB chunk must be a bounded JSON chunk")
    try:
        document = json.loads(payload[20:20 + json_length].decode("utf-8").rstrip(" \t\r\n\0"))
    except (UnicodeError, json.JSONDecodeError) as exc:
        raise TilesetError(f"{path}: invalid GLB JSON chunk: {exc}") from exc
    if not isinstance(document, dict):
        raise TilesetError(f"{path}: GLB JSON chunk must contain an object")
    extensions = document.get("extensionsUsed", [])
    if not isinstance(extensions, list) or not all(isinstance(extension, str) for extension in extensions):
        raise TilesetError(f"{path}: extensionsUsed must be an array of strings")
    if not REQUIRED_GLTF_EXTENSIONS.issubset(set(extensions)):
        missing = sorted(REQUIRED_GLTF_EXTENSIONS.difference(extensions))
        raise TilesetError(f"{path}: missing 3D Tiles feature metadata extensions: {', '.join(missing)}")
    return set(extensions), len(payload)


def validate_tileset(tileset_path: Path) -> dict[str, Any]:
    """Validate 3D Tiles 1.1 references, tile bounds, implicit subtree, and GLB feature metadata."""
    errors: list[str] = []
    if not tileset_path.is_file():
        return {"ok": False, "errors": ["tileset.json does not exist"], "babylonStructuralCompatibility": False, "babylonRuntimeAccepted": False}
    root_dir = tileset_path.parent.resolve()
    try:
        document = json.loads(tileset_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        return {"ok": False, "errors": [f"cannot read tileset JSON: {exc}"], "babylonCompatible": False}

    if not isinstance(document, dict) or not isinstance(document.get("asset"), dict):
        return {"ok": False, "errors": ["asset metadata is missing"], "babylonStructuralCompatibility": False, "babylonRuntimeAccepted": False}
    if document["asset"].get("version") != "1.1":
        errors.append("asset.version must be 1.1")
    if not _finite_number(document.get("geometricError")) or document["geometricError"] < 0:
        errors.append("tileset.geometricError must be finite and nonnegative")
    tile_root = document.get("root")
    if not isinstance(tile_root, dict):
        errors.append("root tile is missing")
        return {"ok": False, "errors": errors, "babylonStructuralCompatibility": False, "babylonRuntimeAccepted": False}

    visited_contents: list[str] = []
    bound_kinds: set[str] = set()
    implicit = isinstance(tile_root.get("implicitTiling"), dict)

    def walk(tile: dict[str, Any], label: str) -> None:
        if not isinstance(tile, dict):
            errors.append(f"{label}: tile must be an object")
            return
        try:
            bound_kinds.add(_validate_bounding_volume(tile.get("boundingVolume"), label + ".boundingVolume"))
        except TilesetError as exc:
            errors.append(str(exc))
        error = tile.get("geometricError")
        if not _finite_number(error) or error < 0:
            errors.append(f"{label}.geometricError must be finite and nonnegative")
        content = tile.get("content")
        if content is not None:
            if not isinstance(content, dict):
                errors.append(f"{label}.content: expected object")
            else:
                uri = content.get("uri")
                try:
                    safe_uri = _safe_relative_uri(uri, label + ".content.uri")
                    visited_contents.append(safe_uri)
                    if "{" not in safe_uri:
                        resolved = (root_dir / safe_uri).resolve()
                        if not resolved.is_relative_to(root_dir) or not resolved.is_file():
                            errors.append(f"{label}.content.uri: missing or escaping asset {safe_uri}")
                except TilesetError as exc:
                    errors.append(str(exc))
        children = tile.get("children", [])
        if not isinstance(children, list):
            errors.append(f"{label}.children: expected array")
            return
        for index, child in enumerate(children):
            walk(child, f"{label}.children[{index}]")

    walk(tile_root, "root")

    if implicit:
        implicit_data = tile_root["implicitTiling"]
        if implicit_data.get("subdivisionScheme") not in ("QUADTREE", "OCTREE"):
            errors.append("root.implicitTiling.subdivisionScheme must be QUADTREE or OCTREE")
        for field in ("subtreeLevels", "availableLevels"):
            value = implicit_data.get(field)
            if type(value) is not int or value < 1:
                errors.append(f"root.implicitTiling.{field} must be a positive integer")
        try:
            subtree_uri = _safe_relative_uri(implicit_data.get("subtrees", {}).get("uri"), "root.implicitTiling.subtrees.uri")
            if "{" not in subtree_uri:
                errors.append("implicit subtree URI must contain a tile coordinate template")
        except (TilesetError, AttributeError) as exc:
            errors.append(str(exc))
        if not list(root_dir.rglob("*.subtree")) and not list(root_dir.rglob("*.subtree.json")):
            errors.append("implicit tileset contains no subtree payload files")

    glb_files = sorted(root_dir.rglob("*.glb"))
    if not glb_files:
        errors.append("tileset package contains no GLB tile payloads")
    glb_bytes = 0
    extensions_seen: set[str] = set()
    for glb in glb_files:
        try:
            extensions, size = _validate_glb(glb)
            extensions_seen.update(extensions)
            glb_bytes += size
        except (OSError, TilesetError) as exc:
            errors.append(str(exc))

    # The current Babylon.js renderer in 3d-tiles-renderer 0.5.4 does not
    # implement geographic region bounding volumes. Never mark Tyler's
    # region-based output as directly attachable to the Babylon scene.
    babylon_structural_compatibility = not implicit and "region" not in bound_kinds and not errors
    return {
        "ok": not errors,
        "format": "OGC 3D Tiles 1.1",
        "classification": "FORMAT_VALIDATED_GEOGRAPHIC_REGISTRATION_REQUIRES_SEPARATE_CONTROL",
        "babylonStructuralCompatibility": babylon_structural_compatibility,
        "babylonRuntimeAccepted": False,
        "babylonRuntimeGate": "Requires right-handed scene, supported bounding volumes, GLB extension decoding, and browser acceptance tests.",
        "usesImplicitTiling": implicit,
        "boundingVolumeKinds": sorted(bound_kinds),
        "referencedContentUris": len(visited_contents),
        "glbFiles": len(glb_files),
        "glbBytes": glb_bytes,
        "gltfExtensions": sorted(extensions_seen),
        "errors": errors,
    }


def _workspace_path(workspace: Path, value: str) -> tuple[Path, str]:
    root = workspace.resolve(strict=True)
    relative = Path(value)
    target = (root / relative).resolve()
    if relative.is_absolute() or not target.is_relative_to(root):
        raise TilesetError(f"path must remain inside workspace: {value}")
    return target, target.relative_to(root).as_posix()


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_build_provenance(input_files: list[Path], output_dir: Path, reference_systems: list[str]) -> Path:
    tile_files = sorted({
        path for pattern in ("*.glb", "*.subtree", "*.subtree.json", "tileset.json")
        for path in output_dir.rglob(pattern) if path.is_file()
    })
    document = {
        "schema": "tri-state-river-valley-3dtiles-build/v1",
        "createdAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "classification": "CANDIDATE",
        "tool": {"name": "3DGI Tyler", "version": "0.4.1", "containerImage": DEFAULT_IMAGE},
        "format": "OGC 3D Tiles 1.1",
        "sourceFiles": [
            {"path": path.name, "sha256": _sha256(path), "byteLength": path.stat().st_size}
            for path in input_files
        ],
        "sourceReferenceSystems": sorted(set(reference_systems)),
        "engineeringReference": {
            "horizontalCrs": "EPSG:2966",
            "verticalDatum": "NAVD88",
            "geoidModel": "GEOID18",
            "verticalStatus": "REQUIRES_SOURCE_SPECIFIC_VERIFICATION"
        },
        "outputFiles": [
            {"path": path.relative_to(output_dir).as_posix(), "sha256": _sha256(path), "byteLength": path.stat().st_size}
            for path in tile_files
        ],
        "licenseReviewRequiredBeforeRedistribution": True,
        "babylonRuntimeAccepted": False,
        "note": "Format validation does not certify geographic registration, vertical datum, source accuracy, or Babylon renderer compatibility."
    }
    provenance_path = output_dir / "tileset.provenance.json"
    provenance_path.write_text(json.dumps(document, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return provenance_path


def build_tileset(
    workspace: Path,
    input_relative: str,
    output_relative: str,
    image: str = DEFAULT_IMAGE,
    object_types: list[str] | None = None,
    implicit: bool = True,
) -> dict[str, Any]:
    workspace = workspace.resolve(strict=True)
    input_dir, input_rel = _workspace_path(workspace, input_relative)
    output_dir, output_rel = _workspace_path(workspace, output_relative)
    if not input_dir.is_dir():
        raise TilesetError("CityJSON input must be an existing directory")
    cityjson_documents = []
    reference_systems: list[str] = []
    candidates = sorted({path for pattern in ("*.city.json", "*.json") for path in input_dir.rglob(pattern) if path.is_file()})
    for candidate in candidates:
        try:
            document = json.loads(candidate.read_text(encoding="utf-8"))
        except (OSError, UnicodeError, json.JSONDecodeError) as exc:
            raise TilesetError(f"cannot inspect CityJSON input {candidate}: {exc}") from exc
        if isinstance(document, dict) and document.get("type") == "CityJSON":
            if document.get("version") != "2.0":
                raise TilesetError(f"{candidate}: CityJSON data version 2.0 is required")
            validator = Path(__file__).with_name("citygml_fabric.py")
            subprocess.run([sys.executable, str(validator), "validate-cityjson", str(candidate)], check=True)
            cityjson_documents.append(candidate)
            reference_system = document.get("metadata", {}).get("referenceSystem")
            if isinstance(reference_system, str):
                reference_systems.append(reference_system)
    if not cityjson_documents:
        raise TilesetError("input directory contains no CityJSON 2.0 documents")
    if output_dir == input_dir or output_dir.is_relative_to(input_dir) or input_dir.is_relative_to(output_dir):
        raise TilesetError("input and output directories must not contain one another")
    if output_dir.exists() and any(output_dir.iterdir()):
        raise TilesetError("output directory must be empty to prevent stale tile payloads")
    if image != DEFAULT_IMAGE:
        raise TilesetError(f"tyler image must be pinned to {DEFAULT_IMAGE}")
    runtime = shutil.which("docker")
    if runtime is None:
        raise TilesetError("Docker CLI is required to run the pinned Tyler container")
    output_dir.mkdir(parents=True, exist_ok=True)
    uid = os.getuid() if hasattr(os, "getuid") else 1000
    gid = os.getgid() if hasattr(os, "getgid") else 1000
    with tempfile.TemporaryDirectory(prefix=".tyler-cityjson-", dir=workspace) as staging_name:
        staging_dir = Path(staging_name)
        for source in cityjson_documents:
            relative = source.relative_to(input_dir)
            filename = relative.name
            if not filename.endswith(".city.json"):
                filename = filename[:-5] + ".city.json" if filename.endswith(".json") else filename + ".city.json"
            staged_file = staging_dir / relative.parent / filename
            staged_file.parent.mkdir(parents=True, exist_ok=True)
            try:
                os.link(source, staged_file)
            except OSError:
                shutil.copy2(source, staged_file)

        staging_relative = staging_dir.relative_to(workspace).as_posix()
        command = [
            runtime, "run", "--rm", "--network", "none", "--user", f"{uid}:{gid}",
            "-v", f"{workspace}:/work", "-w", "/work",
            image, "tyler", f"/work/{staging_relative}", "--output", f"/work/{output_rel}",
            "--include-parent-attributes",
        ]
        if implicit:
            command.append("--3dtiles-implicit")
        for object_type in object_types or []:
            if not object_type or not object_type[0].isupper() or not object_type.isalnum():
                raise TilesetError(f"invalid CityObject type filter: {object_type!r}")
            command.extend(["--object-type", object_type])
        subprocess.run(command, check=True)
    report = validate_tileset(output_dir / "tileset.json")
    if not report["ok"]:
        raise TilesetError("3D Tiles output failed validation: " + "; ".join(report["errors"]))
    report["provenanceFile"] = write_build_provenance(cityjson_documents, output_dir, reference_systems).name
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    validate_parser = subparsers.add_parser("validate", help="validate an existing 3D Tiles 1.1 package")
    validate_parser.add_argument("tileset", type=Path)
    build_parser = subparsers.add_parser("build", help="tile a CityJSON directory using pinned Tyler")
    build_parser.add_argument("--workspace", type=Path, required=True)
    build_parser.add_argument("--input", required=True, help="CityJSON directory relative to workspace")
    build_parser.add_argument("--output", required=True, help="tileset output directory relative to workspace")
    build_parser.add_argument("--object-type", action="append", default=[])
    build_parser.add_argument("--explicit", action="store_true", help="disable implicit tiling")
    build_parser.add_argument("--image", default=DEFAULT_IMAGE)
    args = parser.parse_args(argv)
    try:
        report = validate_tileset(args.tileset) if args.command == "validate" else build_tileset(
            args.workspace, args.input, args.output, args.image, args.object_type, not args.explicit
        )
        print(json.dumps(report, indent=2))
        return 0 if report["ok"] else 1
    except (OSError, subprocess.CalledProcessError, TilesetError) as exc:
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
