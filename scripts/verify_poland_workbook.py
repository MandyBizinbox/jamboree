#!/usr/bin/env python3
"""Validate a generated Poland workbook against the original 197-column template.

Read-only. Does not send data to Poland. Use only with synthetic test exports
unless operating inside an approved private CMT environment.
"""
import argparse
import re
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_TEMPLATE = ROOT / "templates" / "Template 26th WSJ Data.xlsx"
DATA_SHEET = "xl/worksheets/sheet2.xml"
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
COLUMN = re.compile(r"^([A-Z]+)([0-9]+)$")


def colnum(name):
    num = 0
    for letter in name:
        num = num * 26 + ord(letter) - 64
    return num


def inspect(workbook, template):
    with zipfile.ZipFile(template) as source, zipfile.ZipFile(workbook) as output:
        if source.testzip() or output.testzip():
            raise ValueError("One of the workbook ZIP archives is damaged")
        missing = set(source.namelist()) - set(output.namelist())
        additional = set(output.namelist()) - set(source.namelist())
        if missing or additional:
            raise ValueError("Export has altered workbook ZIP part names")
        for filename in source.namelist():
            if filename not in {DATA_SHEET, "docProps/core.xml"}:
                if source.read(filename) != output.read(filename):
                    raise ValueError("Protected template part changed: " + filename)
        sheet = ET.fromstring(output.read(DATA_SHEET))
        template_sheet = ET.fromstring(source.read(DATA_SHEET))
        original_rows = {int(row.attrib.get("r", 0)): ET.tostring(row)
                         for row in template_sheet.findall(".//x:sheetData/x:row", NS)}
        rows = sheet.findall(".//x:sheetData/x:row", NS)
        checked = 0
        for row in rows:
            number = int(row.attrib.get("r", 0))
            if number < 5 or original_rows.get(number) == ET.tostring(row):
                continue
            keys = []
            for cell in row.findall("x:c", NS):
                ref = COLUMN.match(cell.attrib.get("r", ""))
                if ref and int(ref.group(2)) == number:
                    keys.append(ref.group(1))
            # Template may contain empty preformatted rows; only check those
            # that actually have a complete imported participant's data.
            if not keys:
                continue
            if len(keys) != len(set(keys)):
                raise ValueError(f"Duplicate cell reference in row {number}")
            present = set(keys)
            wanted = {colname(n) for n in range(1, 198)}
            if wanted - present:
                raise ValueError(f"Data row {number} is missing {len(wanted-present)} Poland columns")
            checked += 1
        if not checked:
            raise ValueError("No populated participant row found")
        return checked


def colname(number):
    result = ""
    while number:
        number, part = divmod(number - 1, 26)
        result = chr(65 + part) + result
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--template", type=Path, default=DEFAULT_TEMPLATE)
    args = parser.parse_args()
    try:
        count = inspect(args.workbook, args.template)
        print(f"VERIFIED: {count} participant rows, 197 mapped columns, template parts unchanged")
        print("NOTE: Polish import acceptance of label/UUID dropdown values remains a separate approval.")
    except (OSError, zipfile.BadZipFile, ET.ParseError, ValueError) as exc:
        print("FAILED: " + str(exc), file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
