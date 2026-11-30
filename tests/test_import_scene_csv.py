import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))


class CsvImportTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def data(self, scene):
        file = self.root / scene / "data.json"
        file.parent.mkdir()
        file.write_bytes((ROOT / "src/screens" / scene / "data.json").read_bytes())
        return file

    def csv(self, columns, rows, name="input.csv"):
        file = self.root / name
        with file.open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(columns)
            writer.writerows(rows)
        return file

    def test_preview_apply_and_repeated_import(self):
        from import_scene_csv import import_rows

        data = self.data("chili-monitor")
        original = data.read_bytes()
        incoming = self.csv(
            ["outbound", "year", "inbound"], [(41, 2019, 54), (60, 2024, 73)]
        )
        summary = import_rows(data, "chili-monitor.shipments", [incoming])
        self.assertEqual(summary, {"inserted": 1, "updated": 1, "unchanged": 0})
        self.assertEqual(data.read_bytes(), original)
        self.assertEqual(
            import_rows(data, "chili-monitor.shipments", [incoming], apply=True),
            summary,
        )
        result = json.loads(data.read_text("utf-8"))
        self.assertEqual(result["shipments"][0]["outbound"], 41)
        self.assertEqual(result["shipments"][-1]["year"], 2024)
        applied = data.read_bytes()
        self.assertEqual(
            import_rows(data, "chili-monitor.shipments", [incoming], apply=True),
            {"inserted": 0, "updated": 0, "unchanged": 2},
        )
        self.assertEqual(data.read_bytes(), applied)

    def test_rejects_invalid_batches_without_partial_writes(self):
        from import_scene_csv import import_rows

        data = self.data("chili-monitor")
        original = data.read_bytes()
        headers = ["year", "inbound", "outbound"]
        accepted = self.csv(headers, [(2024, 12, 18)])
        for columns, rows, message in (
            (headers, [(2024, 8, 3)], "duplicate key"),
            (headers, [(2025, "NaN", 14)], "inbound"),
            (headers, [(2025, 12, -6)], "outbound"),
            (["year", "year", "inbound"], [(2025, 1, 2)], "duplicate"),
            (["year", "inbound", "misspelled"], [(2025, 1, 2)], "outbound"),
        ):
            with self.subTest(message=message):
                invalid = self.csv(columns, rows, "invalid.csv")
                with self.assertRaisesRegex(ValueError, "invalid.csv.*" + message):
                    import_rows(
                        data, "chili-monitor.shipments", [accepted, invalid], apply=True
                    )
                self.assertEqual(data.read_bytes(), original)

    def test_work_orders_validate_references_and_monotonic_transitions(self):
        from import_scene_csv import import_rows

        data = self.data("civic-pulse")
        original = data.read_bytes()
        fields = [
            "id",
            "districtId",
            "serviceId",
            "title",
            "receivedAt",
            "assignedAt",
            "closedAt",
        ]
        for district, assigned, closed, field in (
            ("missing", "", "", "districtId"),
            ("cangshan", "", "15:50", "closedAt"),
            ("cangshan", "15:45", "15:44", "closedAt"),
            ("cangshan", "15:55", "16:01", "closedAt"),
        ):
            source = self.csv(
                fields,
                [
                    (
                        "CHECK-01",
                        district,
                        "lights",
                        "巡查,东侧",
                        "15:40",
                        assigned,
                        closed,
                    )
                ],
            )
            with self.subTest(field=field, times=(assigned, closed)):
                with self.assertRaisesRegex(ValueError, "input.csv:2.*" + field):
                    import_rows(data, "civic-pulse.reports", [source], apply=True)
        self.assertEqual(data.read_bytes(), original)
        source = self.csv(
            fields,
            [
                (
                    "CHECK-01",
                    "cangshan",
                    "lights",
                    "巡查,东侧\n二层",
                    "15:40",
                    "15:55",
                    "16:00",
                )
            ],
        )
        summary = import_rows(data, "civic-pulse.reports", [source], apply=True)
        self.assertEqual(summary["inserted"], 1)
        result = json.loads(data.read_text("utf-8"))
        self.assertEqual(result["reports"][-1]["title"], "巡查,东侧\n二层")

    def test_wind_unit_fields_use_existing_scene_validation(self):
        from import_scene_csv import TABLES, import_rows

        data = self.data("wind")
        fields = list(TABLES["wind.units"].fields)
        unit = json.loads(data.read_text("utf-8"))["units"][0]
        unit.update(id="G1032", direction=360)
        source = self.csv(fields, [[unit.get(field) for field in fields]])
        with self.assertRaisesRegex(ValueError, "input.csv:2.*direction"):
            import_rows(data, "wind.units", [source], apply=True)
        unit.update(direction=270)
        source = self.csv(fields, [[unit.get(field) for field in fields]])
        self.assertEqual(
            import_rows(data, "wind.units", [source], apply=True)["inserted"], 1
        )
        self.assertEqual(
            json.loads(data.read_text("utf-8"))["units"][-1]["direction"], 270
        )

    def test_concurrent_apply_keeps_existing_data_and_lock(self):
        from import_scene_csv import import_rows

        data = self.data("population")
        before = data.read_bytes()
        lock = data.with_name(".scene-import-data.lock")
        lock.write_text("other writer", encoding="utf-8")
        source = self.csv(["year", "population", "growth"], [(2024, 404, -0.3)])
        with self.assertRaisesRegex(ValueError, "another import"):
            import_rows(data, "population.history", [source], apply=True)
        self.assertEqual(data.read_bytes(), before)
        self.assertEqual(lock.read_text("utf-8"), "other writer")
