#!/usr/bin/env python3
"""Reproducible CityGML 3.0 / CityJSON 2.0 ingestion and validation.

The converter runs in a pinned upstream Docker image. This module validates
the resulting CityJSON structure and never silently changes coordinates.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

CITYJSON_VERSION = "2.0"
CITYJSON_GEOMETRIES = {
    "MultiPoint", "MultiLineString", "MultiSurface", "CompositeSurface",
    "Solid", "MultiSolid", "CompositeSolid", "GeometryInstance",
}
DEFAULT_IMAGE = "citygml4j/citygml-tools:v2.5.0"
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")


class FabricError(ValueError):
    """Raised when a geospatial artifact violates the project contract."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _finite_triplet(value: Any, label: str, errors: list[str], integer_only: bool) -> None:
    if not isinstance(value, list) or len(value) != 3:
        errors.append(f"{label}: expected exactly three coordinates")
        return
    for axis, coordinate in enumerate(value):
        valid_type = type(coordinate) is int if integer_only else type(coordinate) in (int, float)
        if not valid_type or (not integer_only and not _is_finite_number(coordinate)):
            errors.append(f"{label}[{axis}]: invalid coordinate")
            return


def _is_finite_number(value: Any) -> bool:
    return type(value) in (int, float) and value == value and abs(value) != float("inf")


def _walk_indices(value: Any, output: list[int], label: str, errors: list[str]) -> None:
    if type(value) is int:
        output.append(value)
        return
    if isinstance(value, list):
        for child in value:
            _walk_indices(child, output, label, errors)
        return
    errors.append(f"{label}: boundary hierarchy contains a non-integer index")


def validate_cityjson(document: Any, expected_data_version: str = CITYJSON_VERSION) -> list[str]:
    """Validate CityJSON 2.0 core structure, geometry indices, and CRS metadata."""
    errors: list[str] = []
    if not isinstance(document, dict):
        return ["root: CityJSON document must be an object"]
    if document.get("type") != "CityJSON":
        errors.append("type: expected CityJSON")
    if document.get("version") != expected_data_version:
        errors.append(f"version: expected {expected_data_version}, got {document.get('version')!r}")

    transform = document.get("transform")
    if not isinstance(transform, dict):
        errors.append("transform: required object is missing")
    else:
        for key in ("scale", "translate"):
            values = transform.get(key)
            if not isinstance(values, list) or len(values) != 3:
                errors.append(f"transform.{key}: expected three finite numbers")
            elif any(not _is_finite_number(value) for value in values):
                errors.append(f"transform.{key}: expected three finite numbers")
        if isinstance(transform.get("scale"), list) and any(
            _is_finite_number(value) and value == 0 for value in transform["scale"]
        ):
            errors.append("transform.scale: zero scale is invalid")

    vertices = document.get("vertices")
    if not isinstance(vertices, list):
        errors.append("vertices: required array is missing")
        vertices = []
    for index, vertex in enumerate(vertices):
        _finite_triplet(vertex, f"vertices[{index}]", errors, integer_only=True)

    metadata = document.get("metadata")
    if not isinstance(metadata, dict):
        errors.append("metadata: project ingestion requires CRS metadata")
    else:
        reference_system = metadata.get("referenceSystem")
        parsed = urlparse(reference_system) if isinstance(reference_system, str) else None
        if parsed is None or parsed.scheme not in ("http", "https") or not parsed.netloc:
            errors.append("metadata.referenceSystem: expected an OGC CRS definition URL")
        elif parsed.path.rstrip("/").endswith("/2966"):
            errors.append("metadata.referenceSystem: EPSG:2966 is horizontal only; identify the actual 3D CRS")

    city_objects = document.get("CityObjects")
    if not isinstance(city_objects, dict):
        errors.append("CityObjects: required object map is missing")
        city_objects = {}
    for object_id, city_object in city_objects.items():
        label = f"CityObjects[{object_id!r}]"
        if not isinstance(object_id, str) or not object_id:
            errors.append("CityObjects: object identifiers must be nonempty strings")
        if not isinstance(city_object, dict):
            errors.append(f"{label}: expected object")
            continue
        if not isinstance(city_object.get("type"), str) or not city_object["type"]:
            errors.append(f"{label}.type: nonempty semantic type required")
        attributes = city_object.get("attributes", {})
        if not isinstance(attributes, dict):
            errors.append(f"{label}.attributes: expected object")
        geometries = city_object.get("geometry", [])
        if geometries is None:
            geometries = []
        if not isinstance(geometries, list):
            errors.append(f"{label}.geometry: expected array")
            continue
        for geometry_index, geometry in enumerate(geometries):
            geometry_label = f"{label}.geometry[{geometry_index}]"
            if not isinstance(geometry, dict):
                errors.append(f"{geometry_label}: expected object")
                continue
            if geometry.get("type") not in CITYJSON_GEOMETRIES:
                errors.append(f"{geometry_label}.type: unsupported CityJSON geometry type")
                continue
            lod = geometry.get("lod")
            if not isinstance(lod, str):
                errors.append(f"{geometry_label}.lod: string level of detail required")
            boundaries = geometry.get("boundaries")
            if not isinstance(boundaries, list):
                errors.append(f"{geometry_label}.boundaries: expected array")
                continue
            indices: list[int] = []
            _walk_indices(boundaries, indices, geometry_label, errors)
            for vertex_index in indices:
                if vertex_index < 0 or vertex_index >= len(vertices):
                    errors.append(f"{geometry_label}: vertex index {vertex_index} is out of range")
                    break
            semantics = geometry.get("semantics")
            if semantics is not None and not isinstance(semantics, dict):
                errors.append(f"{geometry_label}.semantics: expected object")
            if geometry.get("type") == "GeometryInstance":
                template_index = geometry.get("template")
                template_object = document.get("geometry-templates")
                templates = template_object.get("templates", []) if isinstance(template_object, dict) else []
                if type(template_index) is not int or not isinstance(templates, list) or not 0 <= template_index < len(templates):
                    errors.append(f"{geometry_label}.template: invalid geometry template reference")
                matrix = geometry.get("transformationMatrix")
                if not isinstance(matrix, list) or len(matrix) != 16 or any(not _is_finite_number(value) for value in matrix):
                    errors.append(f"{geometry_label}.transformationMatrix: sixteen finite numbers required")

    return errors


def validate_source_manifest(document: Any, repository_root: Path | None = None) -> list[str]:
    errors: list[str] = []
    if not isinstance(document, dict) or document.get("schema") != "tri-state-river-valley-source-manifest/v1":
        return ["manifest: unsupported source manifest schema"]
    engineering = document.get("engineeringReference")
    if not isinstance(engineering, dict):
        errors.append("engineeringReference: required object is missing")
    else:
        if engineering.get("horizontalCrs") != "EPSG:2966":
            errors.append("engineeringReference.horizontalCrs: expected EPSG:2966")
        if engineering.get("verticalDatum") != "NAVD88":
            errors.append("engineeringReference.verticalDatum: expected NAVD88")
        if engineering.get("geoidModel") != "GEOID18":
            errors.append("engineeringReference.geoidModel: expected GEOID18")
    datasets = document.get("datasets")
    if not isinstance(datasets, list):
        errors.append("datasets: expected array")
    else:
        seen: set[str] = set()
        for index, dataset in enumerate(datasets):
            label = f"datasets[{index}]"
            if not isinstance(dataset, dict):
                errors.append(f"{label}: expected object")
                continue
            dataset_id = dataset.get("id")
            if not isinstance(dataset_id, str) or not dataset_id or dataset_id in seen:
                errors.append(f"{label}.id: nonempty unique identifier required")
            else:
                seen.add(dataset_id)
            for field in ("provider", "upstreamUrl", "retrievedAt", "license", "sourceCrs", "verticalDatum", "classification"):
                if not isinstance(dataset.get(field), str) or not dataset[field].strip():
                    errors.append(f"{label}.{field}: nonempty string required")
            digest = dataset.get("sha256")
            if not isinstance(digest, str) or not SHA256_RE.fullmatch(digest):
                errors.append(f"{label}.sha256: valid lowercase SHA-256 required")
            if "byteLength" in dataset and (type(dataset["byteLength"]) is not int or dataset["byteLength"] <= 0):
                errors.append(f"{label}.byteLength: positive integer required")
            artifact_path = dataset.get("artifactPath")
            if artifact_path is not None:
                if not isinstance(artifact_path, str) or not artifact_path or "\\" in artifact_path or ":" in artifact_path:
                    errors.append(f"{label}.artifactPath: unsafe repository-relative path")
                elif repository_root is not None:
                    relative = Path(artifact_path)
                    try:
                        root = repository_root.resolve(strict=True)
                        target = (root / relative).resolve(strict=True)
                        if relative.is_absolute() or not target.is_relative_to(root) or (root / relative).is_symlink() or not target.is_file():
                            raise ValueError("path must be an existing non-symlink file under repository root")
                        if sha256_file(target) != digest:
                            errors.append(f"{label}.sha256: does not match materialized artifact")
                        if "byteLength" in dataset and target.stat().st_size != dataset["byteLength"]:
                            errors.append(f"{label}.byteLength: does not match materialized artifact")
                    except (OSError, RuntimeError, ValueError) as exc:
                        errors.append(f"{label}.artifactPath: {exc}")
            receipt_path = dataset.get("receiptPath")
            if receipt_path is not None and repository_root is not None:
                if not isinstance(receipt_path, str) or not receipt_path or "\\" in receipt_path or ":" in receipt_path:
                    errors.append(f"{label}.receiptPath: unsafe repository-relative path")
                else:
                    try:
                        root = repository_root.resolve(strict=True)
                        relative = Path(receipt_path)
                        target = (root / relative).resolve(strict=True)
                        if relative.is_absolute() or not target.is_relative_to(root) or (root / relative).is_symlink() or not target.is_file():
                            raise ValueError("receipt must be an existing non-symlink file under repository root")
                    except (OSError, RuntimeError, ValueError) as exc:
                        errors.append(f"{label}.receiptPath: {exc}")
            if dataset.get("classification") not in ("CANDIDATE", "VERIFIED", "REJECTED"):
                errors.append(f"{label}.classification: invalid classification")
    return errors


def _load_json(path: Path) -> Any:
    try:
        with path.open("r", encoding="utf-8") as stream:
            return json.load(stream)
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise FabricError(f"cannot read JSON file {path}: {exc}") from exc


def detect_citygml_version(path: Path) -> str:
    """Detect CityGML 1.0, 2.0, or 3.0 from the actual XML element namespaces."""
    versions: set[str] = set()
    try:
        for _, element in ET.iterparse(path, events=("start",)):
            tag = element.tag
            if isinstance(tag, str) and tag.startswith("{") and "}" in tag:
                namespace = tag[1:].split("}", 1)[0]
                for version in ("1.0", "2.0", "3.0"):
                    if namespace.endswith("/" + version):
                        versions.add(version)
            element.clear()
    except (ET.ParseError, OSError) as exc:
        raise FabricError(f"cannot inspect CityGML XML namespaces: {exc}") from exc
    if len(versions) != 1:
        raise FabricError("CityGML version is ambiguous or unsupported; expected one of 1.0, 2.0, or 3.0")
    return versions.pop()


def _workspace_path(workspace: Path, value: str) -> tuple[Path, str]:
    root = workspace.resolve(strict=True)
    candidate = (root / value).resolve()
    if not candidate.is_relative_to(root):
        raise FabricError(f"path escapes workspace: {value}")
    return candidate, candidate.relative_to(root).as_posix()


def _run_docker(image: str, workspace: Path, command: list[str]) -> None:
    runtime = shutil.which("docker")
    if runtime is None:
        raise FabricError("Docker is required for CityGML conversion; install Docker or Podman-compatible Docker CLI")
    uid = os.getuid() if hasattr(os, "getuid") else 1000
    gid = os.getgid() if hasattr(os, "getgid") else 1000
    invocation = [
        runtime, "run", "--rm", "-u", f"{uid}:{gid}",
        "-v", f"{workspace.resolve()}:/data", "-w", "/data",
        image, *command,
    ]
    subprocess.run(invocation, check=True)


def convert_citygml(input_relative: str, workspace: Path, output_relative: str, image: str = DEFAULT_IMAGE) -> Path:
    """Upgrade source GML to CityGML 3.0, convert to CityJSON, then validate."""
    workspace = workspace.resolve(strict=True)
    source, source_rel = _workspace_path(workspace, input_relative)
    output_dir, output_rel = _workspace_path(workspace, output_relative)
    if not source.is_file() or source.suffix.lower() not in (".gml", ".xml"):
        raise FabricError("input must be an existing CityGML .gml or .xml file")
    if not image.startswith("citygml4j/citygml-tools:v2.5.0"):
        raise FabricError("conversion image must be pinned to citygml-tools v2.5.0")
    citygml_dir = output_dir / "citygml3"
    cityjson_dir = output_dir / "cityjson"
    citygml_dir.mkdir(parents=True, exist_ok=True)
    cityjson_dir.mkdir(parents=True, exist_ok=True)
    citygml_rel = citygml_dir.relative_to(workspace).as_posix()
    cityjson_rel = cityjson_dir.relative_to(workspace).as_posix()

    _run_docker(image, workspace, ["validate", f"/data/{source_rel}"])
    source_version = detect_citygml_version(source)
    if source_version == "3.0":
        citygml_input_rel = source_rel
    else:
        _run_docker(image, workspace, ["upgrade", f"/data/{source_rel}", "--output", f"/data/{citygml_rel}"])
        upgraded = sorted(citygml_dir.rglob("*.gml")) + sorted(citygml_dir.rglob("*.xml"))
        if len(upgraded) != 1:
            raise FabricError(f"expected exactly one upgraded CityGML file, found {len(upgraded)}")
        citygml_input_rel = upgraded[0].relative_to(workspace).as_posix()
        _run_docker(image, workspace, ["validate", f"/data/{citygml_input_rel}"])

    _run_docker(image, workspace, ["to-cityjson", f"/data/{citygml_input_rel}", "--output", f"/data/{cityjson_rel}"])
    outputs = sorted({path for pattern in ("*.city.json", "*.json") for path in cityjson_dir.rglob(pattern) if path.is_file()})
    if len(outputs) != 1:
        raise FabricError(f"expected exactly one CityJSON output, found {len(outputs)}")
    output = outputs[0]
    errors = validate_cityjson(_load_json(output))
    if errors:
        raise FabricError("CityJSON validation failed:\n- " + "\n- ".join(errors))
    return output


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    cityjson_parser = commands.add_parser("validate-cityjson", help="validate a CityJSON 2.0 file")
    cityjson_parser.add_argument("input", type=Path)
    manifest_parser = commands.add_parser("validate-manifest", help="validate source provenance manifest")
    manifest_parser.add_argument("input", type=Path)
    convert_parser = commands.add_parser("convert", help="upgrade CityGML and convert it to CityJSON")
    convert_parser.add_argument("--workspace", type=Path, required=True)
    convert_parser.add_argument("--input", required=True, help="input path relative to workspace")
    convert_parser.add_argument("--output", required=True, help="output directory relative to workspace")
    convert_parser.add_argument("--image", default=DEFAULT_IMAGE)
    args = parser.parse_args(argv)

    try:
        if args.command == "validate-cityjson":
            errors = validate_cityjson(_load_json(args.input))
        elif args.command == "validate-manifest":
            errors = validate_source_manifest(_load_json(args.input), args.input.resolve().parents[2])
        else:
            output = convert_citygml(args.input, args.workspace, args.output, args.image)
            print(f"CityJSON validated: {output}")
            return 0
        if errors:
            print("\n".join(errors), file=sys.stderr)
            return 1
        print(f"PASS: {args.command}")
        return 0
    except (FabricError, OSError, subprocess.CalledProcessError) as exc:
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
