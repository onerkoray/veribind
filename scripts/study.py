"""Reproduce the study counts and compare two blinded CSV annotations."""

import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path

from benchmark import KEYS, read_csv, same
from panels import PANELS, ROOT


def main():
    p = argparse.ArgumentParser(description=__doc__)
    modes = p.add_mutually_exclusive_group()
    modes.add_argument("--blank", action="store_true")
    modes.add_argument("--compare", nargs=2, type=Path)
    modes.add_argument("--results", type=Path, default=ROOT / "expected.csv")
    opt = p.parse_args()
    keys = [
        name + "/" + c["id"]
        for name, path in PANELS.items()
        for c in json.loads(path.read_bytes())["claims"]
    ]
    if opt.blank:
        writer = csv.writer(sys.stdout, lineterminator="\n")
        writer.writerow(KEYS)
        writer.writerows([k] + [""] * 6 for k in keys)
        return

    def read(file):
        rows = read_csv(file)
        if set(rows) != set(keys):
            raise ValueError("Full suite required")
        return rows

    if opt.compare:
        left, right = map(read, opt.compare)
        issues = {
            k: [f for f in KEYS[1:] if not same(f, left[k][f], right[k][f])]
            for k in keys
        }
        print(
            json.dumps(
                {
                    "matched": sum(not v for v in issues.values()),
                    "cases": len(keys),
                    "disagreements": {k: v for k, v in issues.items() if v},
                },
                indent=2,
            )
        )
        return
    rows = read(opt.results)
    impacts = Counter(r["impact"] for r in rows.values())
    endpoints = {
        k
        for k, r in rows.items()
        if {r["initial"], r["final"]} == {"supported", "contradicted"}
    }
    changed = {k for k, r in rows.items() if int(r["flips"])}
    print(
        json.dumps(
            {
                "cases": len(rows),
                "by_impact": impacts,
                "endpoint_changes": len(endpoints),
                "any_flip": len(changed),
                "total_flips": sum(int(r["flips"]) for r in rows.values()),
                "missed_by_endpoints": sorted(changed - endpoints),
                "flips_by_case": {
                    k: int(r["flips"]) for k, r in rows.items() if int(r["flips"]) > 1
                },
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
