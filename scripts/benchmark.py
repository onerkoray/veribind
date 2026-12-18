"""Score another method's CSV, or replay each input with the native verifier."""

import argparse
import csv
import hashlib
import json
import subprocess
import sys
from decimal import Decimal
from pathlib import Path

from check_publication import match
from panels import LEGACY, ORIGINAL, PANELS, ROOT

KEYS = ["id", "before", "after", "initial", "final", "impact", "flips"]
IMPACTS = ["unchanged", "value_changed", "conclusion_changed", "indeterminate"]
STATUSES = ["supported", "contradicted", "insufficient_evidence"]


def read_csv(path):
    rows = {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != KEYS:
            raise ValueError("Use header " + ",".join(KEYS))
        for row in reader:
            key = row["id"]
            if (
                not key
                or key in rows
                or None in row
                or row["impact"] not in IMPACTS
                or any(row[k] not in STATUSES for k in ("initial", "final"))
                or not row["flips"]
                or not row["flips"].isdigit()
            ):
                raise ValueError("Duplicate or malformed prediction " + str(key))
            for k in ("before", "after"):
                if row[k] != "NA":
                    v = Decimal(row[k])
                    if not v.is_finite():
                        raise ValueError("Non-finite value")
            rows[key] = row
    return rows


def predict(binary, panels, *, engine=None):
    results = {}
    for group, file in panels.items():
        if binary is None:
            raw = file.read_bytes()
            obj = json.loads(
                subprocess.check_output(
                    ["node", "dist/veribind-files.cjs", "--report"],
                    input=raw,
                    timeout=30,
                )
            )
            if obj["input_sha256"] != hashlib.sha256(raw).hexdigest() or (
                engine and obj["engine"] != engine
            ):
                raise ValueError("Bundled verifier or input digest mismatch")
        else:
            obj = json.loads(subprocess.check_output([binary, "check", file, "--json"]))
        match(obj, file.parent.resolve())
        for f in obj["findings"]:
            key = group + "/" + f["id"]
            results[key] = {
                "id": key,
                "before": f["before"]["value"] or "NA",
                "after": f["after"]["value"] or "NA",
                "initial": f["before"]["status"],
                "final": f["after"]["status"],
                "impact": f["impact"],
                "flips": str(f["flips"]),
            }
    return results


def same(k, x, y):
    if k in ["before", "after"] and "NA" not in (x, y):
        return Decimal(x) == Decimal(y)
    return x == y


def metrics(truth, predictions):
    n = len(truth)
    matrix = {i: {j: 0 for j in IMPACTS + ["absent"]} for i in IMPACTS}
    hits = dict.fromkeys(KEYS[1:], 0)
    errors = {}
    for k, row in truth.items():
        got = predictions.get(k, {})
        matrix[row["impact"]][got.get("impact", "absent")] += 1
        for field in hits:
            if got and same(field, row[field], got[field]):
                hits[field] += 1
            else:
                errors.setdefault(k, []).append(field)
    f1 = {}
    for label in IMPACTS:
        size = sum(matrix[label].values())
        predicted = sum(row[label] for row in matrix.values())
        if size + predicted:
            f1[label] = 2 * matrix[label][label] / (size + predicted)
    return {
        "cases": n,
        "coverage": sum(k in predictions for k in truth) / n,
        "exact_match": (n - len(errors)) / n,
        "field_accuracy": {k: v / n for k, v in hits.items()},
        "impact_macro_f1": sum(f1.values()) / len(f1),
        "impact_f1": f1,
        "confusion": matrix,
        "errors": errors,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--predictions", type=Path)
    source.add_argument(
        "--wasm", action="store_true", help="Replay with bundled Node and WebAssembly"
    )
    parser.add_argument(
        "--emit", action="store_true", help="write native predictions as CSV to stdout"
    )
    source.add_argument("--bin", default="target/debug/veribind")
    parser.add_argument("--suite", choices=["25", "50"], default="50")
    opts = parser.parse_args()
    root, panels = (ROOT, PANELS) if opts.suite == "50" else (LEGACY, ORIGINAL)
    locks = json.loads((root / "manifest.json").read_text())
    for path, digest in locks["files"].items():
        if hashlib.sha256(Path(path).read_bytes()).hexdigest() != digest:
            raise ValueError("Fixture digest changed: " + path)
    truth = read_csv(root / "expected.csv")
    predictions = (
        read_csv(opts.predictions)
        if opts.predictions
        else predict(None if opts.wasm else opts.bin, panels)
    )
    if predictions.keys() - truth.keys():
        raise ValueError("Unexpected case IDs")
    if opts.emit:
        writer = csv.DictWriter(sys.stdout, fieldnames=KEYS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(predictions.values())
        return
    report = metrics(truth, predictions)
    report["suite"] = locks["version"]
    report["by_panel"] = {
        k: metrics(
            {i: x for i, x in truth.items() if i.startswith(k + "/")}, predictions
        )
        for k in panels
    }
    print(json.dumps(report, indent=2))
    if report["errors"] and not opts.predictions:
        sys.exit(1)


if __name__ == "__main__":
    main()
