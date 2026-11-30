"""Check or atomically merge CSV rows into a supported scene dataset."""

import argparse
import csv
import io
import json
import math
import os
import re
import stat
import tempfile
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass
from pathlib import Path

from scene_data import read_scene_data, validate_scene_data

ROOT = Path(__file__).resolve().parents[1]
MAX_BYTES = 4 * 1024 * 1024
MAX_ROWS = 20_000


@dataclass(frozen=True)
class Table:
    scene: str
    collection: str
    key: str
    fields: dict


TABLES = {
    "civic-pulse.reports": Table(
        "civic-pulse",
        "reports",
        "id",
        {
            "id": str,
            "districtId": str,
            "serviceId": str,
            "title": str,
            "receivedAt": str,
            "assignedAt": None,
            "closedAt": None,
        },
    ),
    "wind.units": Table(
        "wind",
        "units",
        "id",
        {
            "id": str,
            **dict.fromkeys(
                (
                    "capacity",
                    "power",
                    "speed",
                    "direction",
                    "temp",
                    "day",
                    "month",
                    "year",
                    "active",
                    "load",
                    "rpm",
                    "trendScale",
                    "rotorPhase",
                ),
                float,
            ),
        },
    ),
    "chili-monitor.shipments": Table(
        "chili-monitor",
        "shipments",
        "year",
        {"year": int, "inbound": float, "outbound": float},
    ),
    "population.history": Table(
        "population",
        "history",
        "year",
        {"year": int, "population": float, "growth": float},
    ),
}


def cell(raw, converter, column):
    value = raw.strip()
    if converter is None:
        return value or None
    if not value:
        raise ValueError(f"{column}: required cell is empty")
    try:
        result = converter(value)
        if converter is float and not math.isfinite(result):
            raise ValueError
        if converter is int and not re.fullmatch(r"[+-]?[0-9]+", value):
            raise ValueError
        return result
    except ValueError as error:
        raise ValueError(f"{column}: invalid {converter.__name__} value") from error


def read_batch(files, table):
    rows = {}
    remaining = MAX_BYTES
    for file in files:
        with file.open("rb") as stream:
            raw = stream.read(remaining + 1)
        remaining -= len(raw)
        if remaining < 0:
            raise ValueError(f"{file}: CSV batch exceeds {MAX_BYTES} bytes")
        try:
            content = raw.decode("utf-8-sig")
        except UnicodeError as error:
            raise ValueError(f"{file}: expected UTF-8 CSV") from error
        reader = csv.reader(io.StringIO(content, newline=""), strict=True)
        line = 1
        try:
            header = [name.strip() for name in next(reader, [])]
            if len(set(header)) != len(header):
                raise ValueError("duplicate column names")
            missing = table.fields.keys() - set(header)
            unknown = set(header) - table.fields.keys()
            if missing or unknown:
                raise ValueError(
                    "columns mismatch. Missing: "
                    + ", ".join(sorted(missing))
                    + ". Unknown: "
                    + ", ".join(sorted(unknown))
                )
            while True:
                line = reader.line_num + 1
                raw_row = next(reader, None)
                if raw_row is None:
                    break
                if not raw_row:
                    continue
                if len(raw_row) != len(header):
                    raise ValueError(
                        f"expected {len(header)} cells, found {len(raw_row)}"
                    )
                record = {
                    name: cell(value, table.fields[name], name)
                    for name, value in zip(header, raw_row)
                }
                key = record[table.key]
                if key in rows:
                    raise ValueError(
                        f"duplicate key {key!r}, first seen at {rows[key][1]}"
                    )
                if len(rows) >= MAX_ROWS:
                    raise ValueError(f"CSV batch exceeds {MAX_ROWS} rows")
                rows[key] = (record, f"{file}:{line}")
        except (csv.Error, ValueError) as error:
            raise ValueError(f"{file}:{line}: {error}") from error
    if not rows:
        raise ValueError("CSV batch contains no data rows")
    return rows


@contextmanager
def write_lock(path):
    lock = path.with_name(".scene-import-data.lock")
    try:
        stream = lock.open("x", encoding="utf-8")
    except FileExistsError as error:
        raise ValueError(f"{path}: another import holds {lock.name}") from error
    try:
        with stream:
            stream.write(str(os.getpid()) + "\n")
        yield
    finally:
        lock.unlink()


def replace_data(path, content, original):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb", dir=path.parent, prefix=".scene-import-", delete=False
        ) as stream:
            temporary = Path(stream.name)
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        temporary.chmod(stat.S_IMODE(path.stat().st_mode))
        if path.read_bytes() != original:
            raise ValueError(f"{path}: scene data changed during import, preview again")
        os.replace(temporary, path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def import_rows(path, table_name, files, *, apply=False):
    table = TABLES[table_name]
    if path.parent.name != table.scene:
        raise ValueError(f"{path}: expected the dataset for {table.scene}")
    incoming = read_batch(files, table)
    with write_lock(path) if apply else nullcontext():
        original = path.read_bytes()
        data = read_scene_data(path)
        entries = data[table.collection]
        index = {record[table.key]: i for i, record in enumerate(entries)}
        locations = {}
        summary = {"inserted": 0, "updated": 0, "unchanged": 0}
        for key, (record, location) in incoming.items():
            position = index.get(key)
            if position is None:
                position = len(entries)
                entries.append(record)
                summary["inserted"] += 1
            else:
                updated = {**entries[position], **record}
                summary["unchanged" if updated == entries[position] else "updated"] += 1
                entries[position] = updated
            locations[position] = location
        try:
            validate_scene_data(table.scene, data)
        except ValueError as error:
            location = re.match(rf"^{table.collection}\[([0-9]+)\]", str(error))
            source = locations.get(int(location[1]), path) if location else path
            raise ValueError(f"{source}: {error}") from error
        if apply and (summary["inserted"] or summary["updated"]):
            content = (
                json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
            )
            replace_data(path, content.encode("utf-8"), original)
    return summary


def main():
    parser = argparse.ArgumentParser(description="校验或批量导入场景 CSV")
    parser.add_argument("table", choices=TABLES)
    parser.add_argument("csv", nargs="*", type=Path)
    action = parser.add_mutually_exclusive_group()
    action.add_argument(
        "--apply", action="store_true", help="验证通过后原子写入 data.json"
    )
    action.add_argument("--template", action="store_true", help="输出 CSV 表头")
    args = parser.parse_args()
    table = TABLES[args.table]
    if args.template:
        if args.csv:
            parser.error("--template 不接受输入文件")
        print(",".join(table.fields))
        return 0
    if not args.csv:
        parser.error("至少提供一个 CSV 文件")
    path = ROOT / "src" / "screens" / table.scene / "data.json"
    try:
        result = import_rows(path, args.table, args.csv, apply=args.apply)
    except (OSError, ValueError) as error:
        parser.exit(1, f"导入失败　{error}\n")
    print(
        f"{'导入完成' if args.apply else '预检通过'}　"
        f"新增 {result['inserted']} 条，更新 {result['updated']} 条，"
        f"相同 {result['unchanged']} 条。"
    )
    if not args.apply:
        print("未改动数据文件。使用 --apply 提交本批数据。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
