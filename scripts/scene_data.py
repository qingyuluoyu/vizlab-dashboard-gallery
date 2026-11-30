"""Validate the data contracts of scenes that publish editable JSON."""

import json
import re
from pathlib import Path


def records(value, path):
    if not isinstance(value, list) or any(not isinstance(row, dict) for row in value):
        raise ValueError(f"{path}: expected an array of objects")
    return value


def unique(value, seen, path):
    if value in seen:
        raise ValueError(f"{path}: duplicate value {value!r}")
    seen.add(value)


def text(value, path):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{path}: expected nonempty text")


def number(value, path, minimum=-9_007_199_254_740_991, maximum=9_007_199_254_740_991):
    if type(value) not in (int, float) or not minimum <= value <= maximum:
        raise ValueError(
            f"{path}: expected a finite number from {minimum} to {maximum}"
        )


def year_rows(value, path):
    seen = set()
    for index, row in enumerate(records(value, path)):
        year = row.get("year")
        field = f"{path}[{index}].year"
        if type(year) is not int or not 1 <= year <= 9999:
            raise ValueError(f"{field}: expected an integer year from 1 to 9999")
        unique(year, seen, field)
        yield row, f"{path}[{index}]"


def identified(row, seen, path):
    identifier = row.get("id")
    if not isinstance(identifier, str) or not re.fullmatch(
        r"[a-z0-9][a-z0-9-]{0,63}", identifier
    ):
        raise ValueError(f"{path}.id: expected a lowercase alphanumeric ID")
    unique(identifier, seen, f"{path}.id")
    text(row.get("name"), f"{path}.name")


def validate_chili(data):
    company_ids, plot_ids = set(), set()
    for index, company in enumerate(records(data.get("companies"), "companies")):
        path = f"companies[{index}]"
        identified(company, company_ids, path)
        for plot_index, plot in enumerate(
            records(company.get("plots"), f"{path}.plots")
        ):
            plot_path = f"{path}.plots[{plot_index}]"
            identified(plot, plot_ids, plot_path)
            reading = plot.get("reading")
            if not isinstance(reading, dict):
                raise ValueError(f"{plot_path}.reading: expected an object")
            reading_path = f"{plot_path}.reading"
            for key in ("soilTemperature", "airTemperature"):
                number(reading.get(key), f"{reading_path}.{key}")
            for key in ("soilHumidity", "airHumidity", "growth"):
                number(reading.get(key), f"{reading_path}.{key}", 0, 100)
            for key in ("illuminance", "carbonDioxide"):
                number(reading.get(key), f"{reading_path}.{key}", 0)
            for key in ("status", "stage"):
                text(reading.get(key), f"{reading_path}.{key}")
            switches = reading.get("switches")
            if (
                not isinstance(switches, list)
                or len(switches) != 5
                or any(type(state) is not bool for state in switches)
            ):
                raise ValueError(f"{reading_path}.switches: expected five booleans")

    for row, path in year_rows(data.get("shipments"), "shipments"):
        for key in ("inbound", "outbound"):
            number(row.get(key), f"{path}.{key}", 0)


def validate_population(data):
    if not data.get("annual"):
        raise ValueError("annual: expected at least one sample year")
    map_file = Path(__file__).resolve().parents[1] / "assets/geo/china.json"
    features = json.loads(map_file.read_text(encoding="utf-8"))["features"]
    province_names = {feature["properties"].get("name") for feature in features}
    for row, path in year_rows(data["annual"], "annual"):
        if "genderRatio" in row:
            number(row["genderRatio"], f"{path}.genderRatio", 0)
        provinces = row.get("provinces", {})
        if not isinstance(provinces, dict):
            raise ValueError(f"{path}.provinces: expected an object keyed by province")
        for name, sample in provinces.items():
            province_path = f"{path}.provinces.{name}"
            if name not in province_names:
                raise ValueError(f"{province_path}: province is missing from the map")
            if not isinstance(sample, dict):
                raise ValueError(f"{province_path}: expected an object")
            number(sample.get("population"), f"{province_path}.population", 0)
            number(sample.get("urbanization"), f"{province_path}.urbanization", 0, 100)

    for row, path in year_rows(data.get("history"), "history"):
        number(row.get("population"), f"{path}.population", 0)
        number(row.get("growth"), f"{path}.growth")


VALIDATORS = {
    "chili-monitor": validate_chili,
    "population": validate_population,
}


def validate_scene_data(scene, data):
    validator = VALIDATORS.get(scene)
    if validator is not None:
        text(data.get("source"), "source")
        validator(data)
