"""Rebuild Revision-50 from a second transcription, then compare labels."""

import argparse
import csv
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

from benchmark import KEYS, read_csv, same
from panels import PANELS, ROOT
from reference import predict, timeline

LEDGER = Path("research/source-check.csv")
FIELDS = ["url", "vintage", "series", "value", "location", "capture_sha256"]


def extract(i, series, text, table):
    if i <= 3:
        label = {
            "sales": "Real final sales to private domestic purchasers",
            "gdi": "Real GDI",
            "gdp": "Real GDP",
            "pce": "PCE price index",
        }[series]
        rows = [r[-1] for r in table if r[0] == label]
        if not rows and (i, series) == (0, "gdi"):
            return "NA", "Advance estimate, GDI omitted"
        return rows[-1], "Q1 related measures, " + label + ", last estimate"
    if i <= 7:
        start = text.index("Table 2. Nonfarm business sector:")
        line = re.search(r"^(?:2025 )?I (.*)$", text[start:], re.M).group(1)
        pos = {"productivity": 0, "ulc": 5}[series]
        return line.replace(" r", "").split()[
            pos
        ], f"Table 2, previous quarter annual rate, 2025 I, column {pos + 1}"
    if i in (11, 12):
        if series == "prod":
            return re.search(
                r"production sector is estimated to have grown by ([0-9.]+)% in Quarter 1 2025",
                text,
            ).group(1), "Production section, Q1 output"
        pos = {"gdp": 1, "head": 2}[series]
        return next(r for r in table if r[0] == "Q1 2025")[
            pos
        ], f"Chained volumes, Q1 2025, column {pos}"
    if i == 13:
        # Documented direct reading of the Statistics Canada page, see SOURCE_CHECK.md.
        return {"gdp": "0.5", "exports": "1.6", "imports": "1.1", "spend": "0.3"}[
            series
        ], "30 May, Q1 " + series + " paragraph (web transcription)"
    if i == 14:
        search = {
            "gdp": "following a ([0-9.]+)% gain in the first quarter",
            "exports": "Exports declined 7.5% in the second quarter of 2025 after increasing ([0-9.]+)%",
            "imports": "international imports declined 1.3% in the second quarter, after rising ([0-9.]+)%",
            "spend": "Household spending increased 1.1% in the second quarter after rising ([0-9.]+)%",
        }
        return re.search(search[series], text).group(
            1
        ), "29 August, previous quarter in " + series + " paragraph"
    heading = (
        "Growth rates of employment in persons"
        if series == "jobs"
        else "Growth rates of GDP in volume"
    )
    name = {
        "jobs": "Euro area",
        "ea": "Euro area",
        "eu": "EU",
        "dk": "Denmark",
        "de": "Germany",
        "fr": "France",
        "es": "Spain",
        "at": "Austria",
        "pt": "Portugal",
        "ie": "Ireland",
        "it": "Italy",
        "be": "Belgium",
    }[series]
    start = next((j for j, r in enumerate(table) if r[0].startswith(heading)), None)
    if start is None and i == 8 and series == "jobs":
        return "NA", "GDP flash, employment omitted"
    if start is None:
        raise ValueError(heading)
    end = next(
        (
            j
            for j, r in enumerate(table)
            if j > start and r[0].startswith("Growth rates")
        ),
        len(table),
    )
    block = table[start:end]
    row = next((r for r in block if r[0].rstrip("* ") == name), None)
    if not row and series == "dk" and i in (15, 17, 19, 21, 23):
        return "NA", "Denmark absent in GDP flash table"
    if row is None:
        raise ValueError((i, name))
    return row[4], heading + ", " + name + ", Q/Q column 4"


def capture(directory):
    from bs4 import BeautifulSoup

    with (ROOT / "observations.csv").open(encoding="utf8") as src:
        index = list(csv.DictReader(src))
    entries = []
    for i, url in enumerate(dict.fromkeys(row["url"] for row in index)):
        digest = ""
        text = ""
        table = []
        if i != 13:
            raw = (directory / (str(i) + ".html")).read_bytes()
            digest = hashlib.sha256(raw).hexdigest()
            soup = BeautifulSoup(raw, "html.parser")

            def clean(x):
                return (
                    " ".join(x.stripped_strings).replace("\xa0", " ").replace("−", "-")
                )

            table = [
                [" ".join(clean(cell).split()) for cell in tr.select("th,td")]
                for tr in soup.select("tr")
            ]
            table = [r for r in table if r]
            text = "\n".join(
                " ".join(x.split()) for x in clean(soup).splitlines() if x.strip()
            )
        for r in index:
            if r["url"] == url:
                v, location = extract(i, r["series"], text, table)
                entries.append([url, r["vintage"], r["series"], v, location, digest])
    with LEDGER.open("w", encoding="utf8", newline="") as out:
        w = csv.writer(out, lineterminator="\n")
        w.writerow(FIELDS)
        w.writerows(entries)


def audit():
    with LEDGER.open(encoding="utf8") as src:
        rows = list(csv.DictReader(src))
    values = {(r["url"], r["vintage"], r["series"]): r["value"] for r in rows}
    if len(values) != len(rows):
        raise ValueError("Duplicate cell")
    results = {}
    dates = 0
    issues = []
    for key, path in PANELS.items():
        p = json.loads(path.read_bytes())
        for s in p["sources"]:
            for r in s["releases"]:
                seen = {x["id"]: x["value"] for x in r["observations"]}
                r["observations"] = []
                for series in p["series"]:
                    if series["source"] != s["id"]:
                        continue
                    k = series["id"]
                    cell = (r["source"], r["date"], k)
                    value = values.pop(cell)
                    if not same("before", value, seen.pop(k, "NA")):
                        issues.append(cell)
                    if value != "NA":
                        r["observations"].append({"id": k, "value": value})
                if seen:
                    raise ValueError("Unexpected observation")
        for c in p["claims"]:
            case = key + "/" + c["id"]
            trace = list(timeline(p, c))
            dates += len(trace)
            results[case] = dict(zip(KEYS, map(str, predict(case, trace)), strict=True))
    truth = read_csv(ROOT / "expected.csv")
    if values or set(results) != set(truth):
        raise ValueError("Coverage mismatch")
    errors = [
        (k, f)
        for k in truth
        for f in KEYS[1:]
        if not same(f, truth[k][f], results[k][f])
    ]
    counts = Counter(r["value"] == "NA" for r in rows)
    report = dict(
        releases=len({r["url"] for r in rows}),
        observed=counts[False],
        absent=counts[True],
        source_disagreements=issues,
        claim_dates=dates,
        cases=len(results),
        label_disagreements=errors,
        human_review="pending",
    )
    print(json.dumps(report, indent=2))
    return int(bool(issues or errors))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--capture",
        type=Path,
        help="Re-extract a trusted numbered HTML cache into the ledger",
    )
    opt = parser.parse_args()
    if opt.capture:
        capture(opt.capture)
    raise SystemExit(audit())
