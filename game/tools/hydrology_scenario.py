#!/usr/bin/env python3
"""Validate and normalize observed or modelled river-stage time series."""
from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

SCHEMA = "tri-state-river-valley-hydrology-scenario/v1"
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")
FOOT_TO_METRE = 0.304800609601219


class ScenarioError(ValueError):
    """Raised for invalid temporal, provenance, or vertical-reference data."""


def _parse_time(value: Any, label: str) -> datetime:
    if not isinstance(value, str) or not value.strip():
        raise ScenarioError(f"{label}: RFC 3339 timestamp required")
    normalized = value[:-1] + "+00:00" if value.endswith("Z") else value
    try:
        result = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise ScenarioError(f"{label}: invalid ISO-8601 timestamp") from exc
    if result.tzinfo is None or result.utcoffset() is None:
        raise ScenarioError(f"{label}: timestamp must include an explicit UTC offset")
    return result.astimezone(timezone.utc)


def validate_scenario(value: Any) -> list[str]:
    errors: list[str] = []
    if not isinstance(value, dict):
        return ["scenario: expected JSON object"]
    if value.get("schema") != SCHEMA:
        errors.append("schema: unsupported hydrology scenario contract")
    for field in ("id", "name", "createdAt"):
        if not isinstance(value.get(field), str) or not value[field].strip():
            errors.append(f"{field}: nonempty string required")
    if not isinstance(value.get("id"), str) or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{2,63}", value.get("id", "")):
        errors.append("id: use 3-64 lowercase letters, digits, underscores, or hyphens")
    if value.get("kind") not in ("baseline", "observed", "forecast", "design-event", "hindcast"):
        errors.append("kind: unsupported scenario kind")
    if value.get("status") not in ("candidate", "verified", "rejected"):
        errors.append("status: unsupported scenario status")
    try:
        _parse_time(value.get("createdAt"), "createdAt")
    except ScenarioError as exc:
        errors.append(str(exc))

    vertical = value.get("verticalReference")
    if not isinstance(vertical, dict):
        errors.append("verticalReference: required object")
    else:
        if vertical.get("datum") != "NAVD88":
            errors.append("verticalReference.datum: only NAVD88 is accepted by this scenario contract")
        if vertical.get("geoidModel") != "GEOID18":
            errors.append("verticalReference.geoidModel: GEOID18 must be explicit")
        if vertical.get("unit") not in ("m", "ft"):
            errors.append("verticalReference.unit: expected m or ft")
        if vertical.get("verification") not in ("verified", "unverified"):
            errors.append("verticalReference.verification: expected verified or unverified")
        if vertical.get("verification") == "verified" and not (
            isinstance(vertical.get("transformationReceipt"), str) and vertical["transformationReceipt"].strip()
        ):
            errors.append("verticalReference.transformationReceipt: required for verified vertical conversion")
        if value.get("status") == "verified":
            if vertical.get("verification") != "verified":
                errors.append("status: verified scenarios require a verified vertical reference")
            if not isinstance(vertical.get("transformationReceipt"), str) or not vertical["transformationReceipt"].strip():
                errors.append("status: verified scenarios require verticalReference.transformationReceipt")

    source = value.get("source")
    if not isinstance(source, dict):
        errors.append("source: required provenance object")
    else:
        for field in ("provider", "kind", "upstreamUrl", "license", "sourceCrs", "retrievedAt"):
            if not isinstance(source.get(field), str) or not source[field].strip():
                errors.append(f"source.{field}: nonempty string required")
        parsed = urlparse(source.get("upstreamUrl", "")) if isinstance(source.get("upstreamUrl"), str) else None
        if parsed is None or parsed.scheme not in ("http", "https") or not parsed.netloc:
            errors.append("source.upstreamUrl: absolute HTTP(S) URL required")
        if source.get("kind") not in ("observed", "modelled", "forecast", "derived"):
            errors.append("source.kind: unsupported provenance kind")
        try:
            _parse_time(source.get("retrievedAt"), "source.retrievedAt")
        except ScenarioError as exc:
            errors.append(str(exc))
        if "sha256" in source and (not isinstance(source["sha256"], str) or not SHA256_RE.fullmatch(source["sha256"])):
            errors.append("source.sha256: expected lowercase SHA-256")
        if "byteLength" in source and (type(source["byteLength"]) is not int or source["byteLength"] <= 0):
            errors.append("source.byteLength: expected positive integer")
        if value.get("status") == "verified":
            if not isinstance(source.get("sha256"), str) or not SHA256_RE.fullmatch(source["sha256"]):
                errors.append("source.sha256: required for verified scenarios")
            if type(source.get("byteLength")) is not int or source["byteLength"] <= 0:
                errors.append("source.byteLength: required for verified scenarios")

    engine = value.get("engine")
    if not isinstance(engine, dict):
        errors.append("engine: required model/source engine object")
    else:
        if engine.get("name") not in ("HEC-HMS", "HEC-RAS", "USGS-Water-Data", "NOAA-NWPS", "other"):
            errors.append("engine.name: unsupported engine")
        for field in ("version", "modelId"):
            if not isinstance(engine.get(field), str) or not engine[field].strip():
                errors.append(f"engine.{field}: nonempty string required")

    series = value.get("timeSeries")
    if not isinstance(series, list) or not series:
        errors.append("timeSeries: at least one observation is required")
    else:
        previous: datetime | None = None
        for index, sample in enumerate(series):
            label = f"timeSeries[{index}]"
            if not isinstance(sample, dict):
                errors.append(f"{label}: expected object")
                continue
            try:
                instant = _parse_time(sample.get("time"), label + ".time")
                if previous is not None and instant <= previous:
                    errors.append(f"{label}.time: timestamps must be strictly increasing")
                previous = instant
            except ScenarioError as exc:
                errors.append(str(exc))
            elevation = sample.get("waterSurfaceElevation")
            if type(elevation) not in (int, float) or not math.isfinite(elevation):
                errors.append(f"{label}.waterSurfaceElevation: finite numeric elevation required")
            for optional in ("discharge", "gageHeight"):
                if optional in sample and (
                    type(sample[optional]) not in (int, float) or not math.isfinite(sample[optional])
                ):
                    errors.append(f"{label}.{optional}: finite numeric value required")
    return errors


def normalize_to_metres(scenario: dict[str, Any]) -> dict[str, Any]:
    errors = validate_scenario(scenario)
    if errors:
        raise ScenarioError("\n".join(errors))
    factor = FOOT_TO_METRE if scenario["verticalReference"]["unit"] == "ft" else 1.0
    normalized = {
        "schema": SCHEMA,
        "id": scenario["id"],
        "name": scenario["name"],
        "kind": scenario["kind"],
        "status": scenario["status"],
        "createdAt": scenario["createdAt"],
        "verticalReference": {
            "datum": "NAVD88",
            "geoidModel": "GEOID18",
            "unit": "m",
            "verification": scenario["verticalReference"]["verification"],
            **({"transformationReceipt": scenario["verticalReference"]["transformationReceipt"]}
               if "transformationReceipt" in scenario["verticalReference"] else {}),
        },
        "source": dict(scenario["source"]),
        "engine": dict(scenario["engine"]),
        "timeSeries": [
            {
                "time": sample["time"],
                "waterSurfaceElevation": sample["waterSurfaceElevation"] * factor,
                **({"discharge": sample["discharge"]} if "discharge" in sample else {}),
                **({"gageHeight": sample["gageHeight"] * factor} if "gageHeight" in sample else {}),
            }
            for sample in scenario["timeSeries"]
        ],
        **({"notes": scenario["notes"]} if isinstance(scenario.get("notes"), str) else {}),
    }
    return normalized


def import_stage_csv(input_path: Path, output_path: Path, metadata: dict[str, Any]) -> None:
    """Convert a documented CSV export to the canonical scenario JSON contract."""
    samples: list[dict[str, Any]] = []
    with input_path.open("r", encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        required = {"time", "waterSurfaceElevation"}
        if reader.fieldnames is None or not required.issubset(set(reader.fieldnames)):
            raise ScenarioError("CSV requires columns: time,waterSurfaceElevation")
        for row_number, row in enumerate(reader, start=2):
            try:
                sample: dict[str, Any] = {
                    "time": row["time"].strip(),
                    "waterSurfaceElevation": float(row["waterSurfaceElevation"]),
                }
                if row.get("discharge", "").strip():
                    sample["discharge"] = float(row["discharge"])
                if row.get("gageHeight", "").strip():
                    sample["gageHeight"] = float(row["gageHeight"])
            except (TypeError, ValueError) as exc:
                raise ScenarioError(f"CSV row {row_number}: invalid numeric sample") from exc
            samples.append(sample)
    scenario = {**metadata, "timeSeries": samples}
    normalized = normalize_to_metres(scenario)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(normalized, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    validate_parser = subparsers.add_parser("validate")
    validate_parser.add_argument("input", type=Path)
    normalize_parser = subparsers.add_parser("normalize")
    normalize_parser.add_argument("input", type=Path)
    normalize_parser.add_argument("--output", type=Path, required=True)
    csv_parser = subparsers.add_parser("import-csv")
    csv_parser.add_argument("input", type=Path)
    csv_parser.add_argument("--output", type=Path, required=True)
    csv_parser.add_argument("--metadata", type=Path, required=True, help="JSON metadata excluding timeSeries")
    args = parser.parse_args(argv)
    try:
        if args.command == "import-csv":
            metadata = json.loads(args.metadata.read_text(encoding="utf-8"))
            if not isinstance(metadata, dict):
                raise ScenarioError("metadata file must contain a JSON object")
            import_stage_csv(args.input, args.output, metadata)
            print(f"PASS: normalized scenario written to {args.output}")
            return 0
        scenario = json.loads(args.input.read_text(encoding="utf-8"))
        if args.command == "validate":
            errors = validate_scenario(scenario)
            if errors:
                print("\n".join(errors), file=sys.stderr)
                return 1
            print("PASS: hydrology scenario")
            return 0
        normalized = normalize_to_metres(scenario)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(normalized, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"PASS: normalized scenario written to {args.output}")
        return 0
    except (OSError, json.JSONDecodeError, ScenarioError) as exc:
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
