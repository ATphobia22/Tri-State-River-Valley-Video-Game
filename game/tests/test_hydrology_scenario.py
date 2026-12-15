from __future__ import annotations

import importlib.util
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("hydrology_scenario", ROOT / "tools" / "hydrology_scenario.py")
MODULE = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(MODULE)


def valid_scenario():
    return {
        "schema": MODULE.SCHEMA,
        "id": "design-100yr",
        "name": "Design 100-year event",
        "kind": "design-event",
        "status": "candidate",
        "createdAt": "2026-12-15T12:00:00Z",
        "verticalReference": {
            "datum": "NAVD88",
            "geoidModel": "GEOID18",
            "unit": "ft",
            "verification": "unverified"
        },
        "source": {
            "provider": "USACE HEC-RAS",
            "kind": "modelled",
            "upstreamUrl": "https://www.hec.usace.army.mil/",
            "license": "USACE HEC distribution policy",
            "sourceCrs": "EPSG:2966",
            "retrievedAt": "2026-12-15T12:00:00Z"
        },
        "engine": {"name": "HEC-RAS", "version": "6.x", "modelId": "posey-test"},
        "timeSeries": [
            {"time": "2026-12-15T00:00:00Z", "waterSurfaceElevation": 370.0},
            {"time": "2026-12-15T01:00:00Z", "waterSurfaceElevation": 371.0}
        ]
    }


class HydrologyScenarioTests(unittest.TestCase):
    def test_valid_scenario_passes(self):
        self.assertEqual(MODULE.validate_scenario(valid_scenario()), [])

    def test_feet_are_normalized_to_metres(self):
        normalized = MODULE.normalize_to_metres(valid_scenario())
        self.assertEqual(normalized["verticalReference"]["unit"], "m")
        self.assertAlmostEqual(normalized["timeSeries"][0]["waterSurfaceElevation"], 370 * MODULE.FOOT_TO_METRE)

    def test_gage_height_unit_conversion_does_not_change_its_gauge_datum(self):
        scenario = valid_scenario()
        scenario["timeSeries"][0]["gageHeight"] = 8.5
        normalized = MODULE.normalize_to_metres(scenario)
        self.assertAlmostEqual(normalized["timeSeries"][0]["gageHeight"], 8.5 * MODULE.FOOT_TO_METRE)

    def test_verified_scenario_requires_source_hash_and_vertical_receipt(self):
        scenario = valid_scenario()
        scenario["status"] = "verified"
        self.assertTrue(any("source.sha256" in error for error in MODULE.validate_scenario(scenario)))
        self.assertTrue(any("transformationReceipt" in error for error in MODULE.validate_scenario(scenario)))

    def test_exports_citygml_30_dynamizer_with_inline_generic_timeseries(self):
        scenario = valid_scenario()
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "water-dynamizer.xml"
            MODULE.export_citygml_dynamizer(
                scenario, output, "waterSurfaceElevation", "urn:ogc:def:phenomenon:OGC:waterSurfaceElevation"
            )
            root = ET.parse(output).getroot()
            core = "http://www.opengis.net/citygml/3.0"
            dyn = "http://www.opengis.net/citygml/dynamizer/3.0"
            gml = "http://www.opengis.net/gml/3.2"
            self.assertEqual(root.tag, f"{{{core}}}dynamizer")
            dynamizer = root.find(f"{{{dyn}}}Dynamizer")
            self.assertIsNotNone(dynamizer)
            self.assertEqual(dynamizer.findtext(f"{{{dyn}}}attributeRef"), "waterSurfaceElevation")
            self.assertTrue(dynamizer.attrib[f"{{{gml}}}id"].startswith("dynamizer_"))
            series = dynamizer.find(f".//{{{dyn}}}GenericTimeseries")
            self.assertEqual(series.findtext(f"{{{dyn}}}uom"), "m")
            self.assertEqual(series.findtext(f"{{{dyn}}}valueType"), "double")
            pairs = series.findall(f"{{{dyn}}}timeValuePair")
            self.assertEqual(len(pairs), 2)
            expected = 370 * MODULE.FOOT_TO_METRE
            self.assertAlmostEqual(float(pairs[0].findtext(f".//{{{dyn}}}doubleValue")), expected)

    def test_exports_citygml_tabulated_file_timeseries_and_companion_csv(self):
        scenario = valid_scenario()
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "dynamizer.xml"
            csv_output = Path(temporary) / "hydrology" / "stage.csv"
            MODULE.export_citygml_dynamizer(
                scenario, output, "waterSurfaceElevation", external_csv_path=csv_output
            )
            root = ET.parse(output).getroot()
            dyn = "http://www.opengis.net/citygml/dynamizer/3.0"
            series = root.find(f".//{{{dyn}}}TabulatedFileTimeseries")
            self.assertIsNotNone(series)
            self.assertEqual(series.findtext(f"{{{dyn}}}fileLocation"), "hydrology/stage.csv")
            self.assertEqual(series.findtext(f"{{{dyn}}}valueType"), "double")
            rows = csv_output.read_text(encoding="utf-8").splitlines()
            self.assertEqual(len(rows), 3)
            self.assertEqual(rows[0], "time,waterSurfaceElevation")

    def test_dynamizer_export_requires_target_attribute_reference(self):
        with tempfile.TemporaryDirectory() as temporary:
            with self.assertRaises(MODULE.ScenarioError):
                MODULE.export_citygml_dynamizer(valid_scenario(), Path(temporary) / "invalid.xml", "")

    def test_parses_hec_ras_date_stamp_with_explicit_model_timezone(self):
        self.assertEqual(
            MODULE.parse_hec_ras_timestamp("15Nov2026 00:00:00", "-06:00"),
            "2026-11-15T00:00:00-06:00"
        )
        with self.assertRaises(MODULE.ScenarioError):
            MODULE.parse_hec_ras_timestamp("15Nov2026 00:00:00", "")

    def test_extracts_hec_ras_time_major_cell_hydrograph(self):
        samples = MODULE.extract_hec_ras_cell_series(
            ["15Nov2026 00:00:00", "15Nov2026 01:00:00"],
            [[100.0, 200.0], [110.0, 210.0]],
            1,
            "time-major",
            "-06:00"
        )
        self.assertEqual([sample["waterSurfaceElevation"] for sample in samples], [200.0, 210.0])
        self.assertEqual(samples[0]["time"], "2026-11-15T00:00:00-06:00")

    def test_extracts_hec_ras_cell_major_hydrograph_and_rejects_ambiguous_axis(self):
        samples = MODULE.extract_hec_ras_cell_series(
            ["15Nov2026 00:00:00", "15Nov2026 01:00:00"],
            [[100.0, 110.0], [200.0, 210.0]],
            1,
            "cell-major",
            "Z"
        )
        self.assertEqual([sample["waterSurfaceElevation"] for sample in samples], [200.0, 210.0])
        with self.assertRaises(MODULE.ScenarioError):
            MODULE.extract_hec_ras_cell_series(
                ["15Nov2026 00:00:00", "15Nov2026 01:00:00"],
                [[100.0, 110.0], [200.0, 210.0]],
                1,
                "auto",
                "Z"
            )

    def test_rejects_non_monotonic_time(self):
        scenario = valid_scenario()
        scenario["timeSeries"][1]["time"] = scenario["timeSeries"][0]["time"]
        self.assertTrue(any("strictly increasing" in error for error in MODULE.validate_scenario(scenario)))

    def test_rejects_naive_timestamp(self):
        scenario = valid_scenario()
        scenario["timeSeries"][0]["time"] = "2026-12-15T00:00:00"
        self.assertTrue(any("explicit UTC offset" in error for error in MODULE.validate_scenario(scenario)))

    def test_rejects_wrong_vertical_datum(self):
        scenario = valid_scenario()
        scenario["verticalReference"]["datum"] = "NGVD29"
        self.assertTrue(any("NAVD88" in error for error in MODULE.validate_scenario(scenario)))

    def test_verified_vertical_conversion_requires_receipt(self):
        scenario = valid_scenario()
        scenario["verticalReference"]["verification"] = "verified"
        self.assertTrue(any("transformationReceipt" in error for error in MODULE.validate_scenario(scenario)))

    def test_rejects_nan_stage(self):
        scenario = valid_scenario()
        scenario["timeSeries"][0]["waterSurfaceElevation"] = float("nan")
        self.assertTrue(any("finite numeric" in error for error in MODULE.validate_scenario(scenario)))


if __name__ == "__main__":
    unittest.main()
