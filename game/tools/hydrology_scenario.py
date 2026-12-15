#!/usr/bin/env python3
"""Validate and normalize observed or modelled river-stage time series."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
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


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_hec_ras_timestamp(value: Any, timezone_offset: str) -> str:
    """Convert HEC-RAS date strings to RFC 3339 using a caller-supplied offset."""
    if timezone_offset != "Z":
        if not re.fullmatch(r"[+-](?:0[0-9]|1[0-3]):[0-5][0-9]|[+-]14:00", timezone_offset):
            raise ScenarioError("timezone offset must be Z or a valid explicit ±HH:MM offset")
    if isinstance(value, (bytes, bytearray)):
        value = value.decode("utf-8")
    if not isinstance(value, str):
        raise ScenarioError("HEC-RAS time values must be strings")
    value = value.strip()
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is not None:
            return parsed.isoformat().replace("+00:00", "Z")
    except ValueError:
        parsed = None
    if parsed is None:
        for pattern in ("%d%b%Y %H:%M:%S", "%d%b%Y %H:%M:%S.%f"):
            try:
                parsed = datetime.strptime(value, pattern)
                break
            except ValueError:
                continue
    if parsed is None:
        raise ScenarioError(f"unsupported HEC-RAS timestamp format: {value!r}")
    suffix = "+00:00" if timezone_offset == "Z" else timezone_offset
    return parsed.isoformat(timespec="seconds") + suffix


def extract_hec_ras_cell_series(
    time_values: Any,
    water_surface: Any,
    cell_index: int,
    orientation: str,
    timezone_offset: str,
) -> list[dict[str, Any]]:
    """Extract one 2D flow-area cell hydrograph without guessing matrix orientation."""
    times = list(time_values)
    shape = getattr(water_surface, "shape", None)
    if shape is None:
        if not isinstance(water_surface, (list, tuple)) or not water_surface:
            raise ScenarioError("HEC-RAS water-surface matrix is empty")
        first_row = water_surface[0]
        if not isinstance(first_row, (list, tuple)):
            raise ScenarioError("HEC-RAS water-surface matrix must be two-dimensional")
        shape = (len(water_surface), len(first_row))
    if len(shape) != 2 or any(int(size) < 1 for size in shape):
        raise ScenarioError("HEC-RAS water-surface dataset must be a nonempty 2D matrix")
    if type(cell_index) is not int or cell_index < 0:
        raise ScenarioError("cell index must be a nonnegative zero-based integer")
    if orientation == "time-major":
        if shape[0] != len(times) or cell_index >= shape[1]:
            raise ScenarioError("time-major WSE shape must be [time, cell] and match the time vector")
        values = list(water_surface[:, cell_index]) if hasattr(water_surface, "shape") else [water_surface[index][cell_index] for index in range(len(times))]
    elif orientation == "cell-major":
        if shape[1] != len(times) or cell_index >= shape[0]:
            raise ScenarioError("cell-major WSE shape must be [cell, time] and match the time vector")
        values = list(water_surface[cell_index, :]) if hasattr(water_surface, "shape") else [water_surface[cell_index][index] for index in range(len(times))]
    else:
        raise ScenarioError("matrix orientation must be time-major or cell-major")
    samples = []
    for index, (raw_time, raw_value) in enumerate(zip(times, values)):
        try:
            elevation = float(raw_value)
        except (TypeError, ValueError, OverflowError) as exc:
            raise ScenarioError(f"HEC-RAS WSE sample {index} is not numeric") from exc
        if not math.isfinite(elevation):
            raise ScenarioError(f"HEC-RAS WSE sample {index} is not finite")
        samples.append({
            "time": parse_hec_ras_timestamp(raw_time, timezone_offset),
            "waterSurfaceElevation": elevation,
        })
    return samples


def inspect_hec_ras_hdf(input_path: Path) -> list[dict[str, Any]]:
    """List HDF5 datasets and their attributes without loading the full result arrays."""
    try:
        import h5py
    except ImportError as exc:
        raise ScenarioError("HDF5 inspection requires h5py; install it with python -m pip install h5py") from exc
    records: list[dict[str, Any]] = []
    with h5py.File(input_path, "r") as handle:
        def visitor(name: str, item: Any) -> None:
            if isinstance(item, h5py.Dataset):
                records.append({
                    "path": "/" + name,
                    "shape": list(item.shape),
                    "dtype": str(item.dtype),
                    "attributes": {str(key): str(value) for key, value in item.attrs.items()},
                })
        handle.visititems(visitor)
    return records


def import_hec_ras_hdf(
    input_path: Path,
    output_path: Path,
    metadata: dict[str, Any],
    wse_dataset_path: str,
    time_dataset_path: str,
    cell_index: int,
    orientation: str,
    timezone_offset: str,
) -> None:
    """Read a selected HEC-RAS 2D WSE cell from HDF5 into the canonical scenario contract."""
    try:
        import h5py
    except ImportError as exc:
        raise ScenarioError("HEC-RAS HDF5 import requires h5py; install it with python -m pip install h5py") from exc
    with h5py.File(input_path, "r") as handle:
        if wse_dataset_path not in handle:
            raise ScenarioError(f"HEC-RAS WSE dataset not found: {wse_dataset_path}")
        if time_dataset_path not in handle:
            raise ScenarioError(f"HEC-RAS time dataset not found: {time_dataset_path}")
        samples = extract_hec_ras_cell_series(
            handle[time_dataset_path][()],
            handle[wse_dataset_path],
            cell_index,
            orientation,
            timezone_offset,
        )
    scenario = json.loads(json.dumps(metadata))
    if not isinstance(scenario.get("source"), dict):
        raise ScenarioError("metadata.source object is required")
    scenario["source"]["sourceFile"] = input_path.name
    scenario["source"]["sha256"] = sha256_file(input_path)
    scenario["source"]["byteLength"] = input_path.stat().st_size
    scenario["timeSeries"] = samples
    extraction_note = (
        f"HEC-RAS HDF5 dataset {wse_dataset_path}; time dataset {time_dataset_path}; "
        f"zero-based cell {cell_index}; orientation {orientation}; timezone offset {timezone_offset}."
    )
    existing_notes = scenario.get("notes", "")
    scenario["notes"] = (existing_notes + " " + extraction_note).strip()
    normalized = normalize_to_metres(scenario)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(normalized, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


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
    scenario = json.loads(json.dumps(metadata))
    if not isinstance(scenario.get("source"), dict):
        raise ScenarioError("metadata.source object is required")
    scenario["source"]["sourceFile"] = input_path.name
    scenario["source"]["sha256"] = sha256_file(input_path)
    scenario["source"]["byteLength"] = input_path.stat().st_size
    scenario["timeSeries"] = samples
    normalized = normalize_to_metres(scenario)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(normalized, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def export_citygml_dynamizer(
    scenario: dict[str, Any],
    output_path: Path,
    attribute_ref: str,
    observation_property: str = "urn:ogc:def:phenomenon:OGC:waterSurfaceElevation",
    gml_id: str | None = None,
    external_csv_path: Path | None = None,
) -> None:
    """Write a CityGML 3.0 core:dynamizer property fragment with inline or tabulated time series."""
"
    if not isinstance(attribute_ref, str) or not attribute_ref.strip():
        raise ScenarioError("attributeRef must identify a real property on the target CityGML feature")
    if not isinstance(observation_property, str) or not observation_property.strip():
        raise ScenarioError("observationProperty must be a nonempty phenomenon identifier")
    normalized = normalize_to_metres(scenario)
    identifier = gml_id or re.sub(r"[^A-Za-z0-9_.-]", "_", normalized["id"])
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_.-]*", identifier):
        raise ScenarioError("GML identifier must be a valid XML NCName")
    first_time = normalized["timeSeries"][0]["time"]
    last_time = normalized["timeSeries"][-1]["time"]
    core_ns = "http://www.opengis.net/citygml/3.0"
    dynamizer_ns = "http://www.opengis.net/citygml/dynamizer/3.0"
    gml_ns = "http://www.opengis.net/gml/3.2"
    ET.register_namespace("core", core_ns)
    ET.register_namespace("dyn", dynamizer_ns)
    ET.register_namespace("gml", gml_ns)
    q = lambda namespace, name: f"{{{namespace}}}{name}"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    property_fragment = ET.Element(q(core_ns, "dynamizer"))
    provenance_comment = (
        f"scenario={normalized['id']}; status={normalized['status']}; datum=NAVD88; "
        f"geoid={normalized['verticalReference']['geoidModel']}; "
        f"verticalVerification={normalized['verticalReference']['verification']}; "
        f"sourceSha256={normalized['source'].get('sha256', 'not-recorded')}"
    )
    property_fragment.append(ET.Comment(provenance_comment))
    dynamizer = ET.SubElement(property_fragment, q(dynamizer_ns, "Dynamizer"), {q(gml_ns, "id"): "dynamizer_" + identifier})
    ET.SubElement(dynamizer, q(dynamizer_ns, "attributeRef")).text = attribute_ref.strip()
    ET.SubElement(dynamizer, q(dynamizer_ns, "startTime")).text = first_time
    ET.SubElement(dynamizer, q(dynamizer_ns, "endTime")).text = last_time
    dynamic_data = ET.SubElement(dynamizer, q(dynamizer_ns, "dynamicData"))
    if external_csv_path is None:
        series = ET.SubElement(dynamic_data, q(dynamizer_ns, "GenericTimeseries"), {q(gml_ns, "id"): "timeseries_" + identifier})
        ET.SubElement(series, q(dynamizer_ns, "firstTimestamp")).text = first_time
        ET.SubElement(series, q(dynamizer_ns, "lastTimestamp")).text = last_time
        ET.SubElement(series, q(dynamizer_ns, "observationProperty")).text = observation_property.strip()
        ET.SubElement(series, q(dynamizer_ns, "uom")).text = "m"
        ET.SubElement(series, q(dynamizer_ns, "valueType")).text = "double"
        for sample in normalized["timeSeries"]:
            pair_property = ET.SubElement(series, q(dynamizer_ns, "timeValuePair"))
            pair = ET.SubElement(pair_property, q(dynamizer_ns, "TimeValuePair"))
            ET.SubElement(pair, q(dynamizer_ns, "timestamp")).text = sample["time"]
            ET.SubElement(pair, q(dynamizer_ns, "doubleValue")).text = format(sample["waterSurfaceElevation"], ".17g")
    else:
        csv_path = external_csv_path.resolve()
        output_parent = output_path.resolve().parent
        if not csv_path.is_relative_to(output_parent) or csv_path == output_path.resolve():
            raise ScenarioError("external CSV must be a separate file within the Dynamizer fragment directory")
        csv_path.parent.mkdir(parents=True, exist_ok=True)
        with csv_path.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.writer(stream, lineterminator="\\n")
            writer.writerow(["time", "waterSurfaceElevation"])
            for sample in normalized["timeSeries"]:
                writer.writerow([sample["time"], format(sample["waterSurfaceElevation"], ".17g")])
        series = ET.SubElement(dynamic_data, q(dynamizer_ns, "TabulatedFileTimeseries"), {q(gml_ns, "id"): "timeseries_" + identifier})
        ET.SubElement(series, q(dynamizer_ns, "firstTimestamp")).text = first_time
        ET.SubElement(series, q(dynamizer_ns, "lastTimestamp")).text = last_time
        ET.SubElement(series, q(dynamizer_ns, "observationProperty")).text = observation_property.strip()
        ET.SubElement(series, q(dynamizer_ns, "uom")).text = "m"
        ET.SubElement(series, q(dynamizer_ns, "fileLocation")).text = csv_path.relative_to(output_parent).as_posix()
        ET.SubElement(series, q(dynamizer_ns, "fileType"), {"codeSpace": "https://www.iana.org/assignments/media-types/"}).text = "text/csv"
        ET.SubElement(series, q(dynamizer_ns, "mimeType"), {"codeSpace": "https://www.iana.org/assignments/media-types/"}).text = "text/csv"
        ET.SubElement(series, q(dynamizer_ns, "valueType")).text = "double"
        ET.SubElement(series, q(dynamizer_ns, "numberOfHeaderLines")).text = "1"
        ET.SubElement(series, q(dynamizer_ns, "fieldSeparator")).text = ","
        ET.SubElement(series, q(dynamizer_ns, "decimalSymbol")).text = "."
        ET.SubElement(series, q(dynamizer_ns, "timeColumnNo")).text = "0"
        ET.SubElement(series, q(dynamizer_ns, "timeColumnName")).text = "time"
        ET.SubElement(series, q(dynamizer_ns, "valueColumnNo")).text = "1"
        ET.SubElement(series, q(dynamizer_ns, "valueColumnName")).text = "waterSurfaceElevation"
    ET.indent(property_fragment, space="  ")
    ET.ElementTree(property_fragment).write(output_path, encoding="utf-8", xml_declaration=True)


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
    inspect_parser = subparsers.add_parser("inspect-hec-ras-hdf")
    inspect_parser.add_argument("input", type=Path)
    dynamizer_parser = subparsers.add_parser("export-citygml-dynamizer")
    dynamizer_parser.add_argument("input", type=Path, help="validated canonical hydrology scenario JSON")
    dynamizer_parser.add_argument("--output", type=Path, required=True)
    dynamizer_parser.add_argument("--attribute-ref", required=True, help="existing property path on the target CityGML city object")
    dynamizer_parser.add_argument("--observation-property", default="urn:ogc:def:phenomenon:OGC:waterSurfaceElevation")
    dynamizer_parser.add_argument("--gml-id")
    dynamizer_parser.add_argument("--external-csv", type=Path, help="write a companion CSV and use CityGML TabulatedFileTimeseries instead of inline values")
    hdf_parser = subparsers.add_parser("import-hec-ras-hdf")
    hdf_parser.add_argument("input", type=Path)
    hdf_parser.add_argument("--output", type=Path, required=True)
    hdf_parser.add_argument("--metadata", type=Path, required=True, help="JSON scenario metadata excluding timeSeries")
    hdf_parser.add_argument("--wse-dataset", required=True, help="exact HDF5 dataset path for the selected 2D area Water Surface matrix")
    hdf_parser.add_argument("--time-dataset", default="/Results/Unsteady/Output/Output Blocks/Base Output/Unsteady Time Series/Time Date Stamp")
    hdf_parser.add_argument("--cell-index", type=int, required=True, help="zero-based 2D flow-area cell index")
    hdf_parser.add_argument("--orientation", choices=("time-major", "cell-major"), required=True, help="explicit matrix axis order; never inferred")
    hdf_parser.add_argument("--timezone-offset", required=True, help="explicit model-time offset, for example -06:00 or Z")
    args = parser.parse_args(argv)
    try:
        if args.command == "inspect-hec-ras-hdf":
            print(json.dumps(inspect_hec_ras_hdf(args.input), indent=2))
            return 0
        if args.command == "export-citygml-dynamizer":
            scenario = json.loads(args.input.read_text(encoding="utf-8"))
            export_citygml_dynamizer(
                scenario, args.output, args.attribute_ref, args.observation_property, args.gml_id, args.external_csv
            )
            print(f"PASS: CityGML 3.0 Dynamizer property fragment written to {args.output}")
            return 0
        if args.command in ("import-csv", "import-hec-ras-hdf"):
            metadata = json.loads(args.metadata.read_text(encoding="utf-8"))
            if not isinstance(metadata, dict):
                raise ScenarioError("metadata file must contain a JSON object")
            if args.command == "import-csv":
                import_stage_csv(args.input, args.output, metadata)
            else:
                import_hec_ras_hdf(
                    args.input, args.output, metadata, args.wse_dataset, args.time_dataset,
                    args.cell_index, args.orientation, args.timezone_offset
                )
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
