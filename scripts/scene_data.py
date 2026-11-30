"""Validate the data contracts of scenes that publish editable JSON."""

import json
import re
from datetime import date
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


def code(value, path):
    if not isinstance(value, str) or not re.fullmatch(
        r"[A-Z0-9][A-Z0-9-]{0,31}", value
    ):
        raise ValueError(f"{path}: expected an uppercase alphanumeric code")
    return value


def validate_wind(data):
    units = records(data.get("units"), "units")
    if not units:
        raise ValueError("units: expected at least one turbine")
    seen = set()
    for index, row in enumerate(units):
        path = f"units[{index}]"
        unique(code(row.get("id"), f"{path}.id"), seen, f"{path}.id")
        for key in ("power", "speed", "day", "month", "year", "active", "rpm"):
            number(row.get(key), f"{path}.{key}", 0)
        number(row.get("capacity"), f"{path}.capacity", 0.01)
        if row.get("direction") == 360:
            raise ValueError(f"{path}.direction: 360° must be entered as 0°")
        number(row.get("direction"), f"{path}.direction", 0, 360)
        number(row.get("temp"), f"{path}.temp")
        number(row.get("load"), f"{path}.load", 0, 100)
        number(row.get("trendScale"), f"{path}.trendScale", 0.01, 100)
        number(row.get("rotorPhase"), f"{path}.rotorPhase", -6.3, 6.3)


CIVIC_SERVICES = ("water", "roads", "lights", "clean")


def civic_minute(value, path):
    if not isinstance(value, str) or not re.fullmatch(
        r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", value
    ):
        raise ValueError(f"{path}: expected a time in HH:MM")
    hours, minutes = map(int, value.split(":"))
    total = hours * 60 + minutes
    if total > 16 * 60:
        raise ValueError(f"{path}: cannot be later than snapshot time 16:00")
    return total


def validate_civic(data):
    snapshot_date = data.get("snapshotDate")
    if not isinstance(snapshot_date, str) or not re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}", snapshot_date
    ):
        raise ValueError("snapshotDate: expected YYYY-MM-DD")
    try:
        date.fromisoformat(snapshot_date)
    except ValueError as error:
        raise ValueError("snapshotDate: invalid calendar date") from error
    districts = records(data.get("districts"), "districts")
    if not districts:
        raise ValueError("districts: expected at least one district")
    district_ids = set()
    for index, row in enumerate(districts):
        path = f"districts[{index}]"
        identified(row, district_ids, path)
        text(row.get("place"), f"{path}.place")
        tickets = row.get("tickets")
        if not isinstance(tickets, list) or len(tickets) != len(CIVIC_SERVICES):
            raise ValueError(f"{path}.tickets: expected four service totals")
        for count in [*tickets, row.get("sensors")]:
            if type(count) is not int or not 0 <= count <= 1_000_000:
                raise ValueError(f"{path}: counts must be integers from 0 to 1000000")

    seen = set()
    for index, row in enumerate(records(data.get("reports"), "reports")):
        path = f"reports[{index}]"
        unique(code(row.get("id"), f"{path}.id"), seen, f"{path}.id")
        district_id = row.get("districtId")
        if not isinstance(district_id, str) or district_id not in district_ids:
            raise ValueError(f"{path}.districtId: unknown district")
        if row.get("serviceId") not in CIVIC_SERVICES:
            raise ValueError(f"{path}.serviceId: unknown service")
        title = row.get("title")
        text(title, f"{path}.title")
        if len(title) > 160:
            raise ValueError(f"{path}.title: at most 160 characters")
        received = civic_minute(row.get("receivedAt"), f"{path}.receivedAt")
        assigned_at, closed_at = row.get("assignedAt"), row.get("closedAt")
        if assigned_at is None:
            if closed_at is not None:
                raise ValueError(f"{path}.closedAt: assign the order before closing it")
            continue
        assigned = civic_minute(assigned_at, f"{path}.assignedAt")
        if assigned < received:
            raise ValueError(f"{path}.assignedAt: cannot precede receipt")
        if (
            closed_at is not None
            and civic_minute(closed_at, f"{path}.closedAt") < assigned
        ):
            raise ValueError(f"{path}.closedAt: cannot precede assignment")


VALIDATORS = {
    "chili-monitor": validate_chili,
    "population": validate_population,
    "civic-pulse": validate_civic,
    "wind": validate_wind,
}


def validate_scene_data(scene, data):
    validator = VALIDATORS.get(scene)
    if validator is not None:
        text(data.get("source"), "source")
        validator(data)


def read_scene_data(path):
    def unique_fields(pairs):
        fields = {}
        for key, value in pairs:
            if key in fields:
                raise ValueError(f"Duplicate JSON field: {key}")
            fields[key] = value
        return fields

    data = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_fields)
    if not isinstance(data, dict):
        raise ValueError("Scene data must be a JSON object")
    validate_scene_data(path.parent.name, data)
    return data
