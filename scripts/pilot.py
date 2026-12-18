"""Prepare and score private paired editorial reviews. No networking or telemetry."""

import argparse
import json
import subprocess
import sys
from pathlib import Path

from review import build, read, unique


def require(ok, text):
    if not ok:
        raise ValueError(text)


def prepare(panel):
    base = build(panel, None)
    run = {
        "reviewer": "",
        "setup_seconds": None,
        "review_seconds": None,
        "selected_ids": [],
    }
    return dict(
        veribind_pilot=1,
        engine=base["engine"],
        panel_sha256=base["panel_sha256"],
        documents=base["documents"],
        publisher_code="",
        issue_code="",
        consent_confirmed=False,
        paid=None,
        repeat_requested=None,
        manual=run.copy(),
        assisted=run.copy(),
        adjudication={"reviewer": "", "material_ids": [], "complete": False},
    )


def score(panel, record):
    expected = prepare(panel)
    require(
        isinstance(record, dict) and set(record) == set(expected),
        "Unexpected record structure",
    )
    for k in ["veribind_pilot", "engine", "panel_sha256", "documents"]:
        require(record[k] == expected[k], f"Mismatch in {k}")
    require(record["consent_confirmed"] is True, "Publisher consent must be recorded")
    require(
        type(record["paid"]) is bool
        and type(record["repeat_requested"]) in (bool, type(None)),
        "Record payment and reuse separately",
    )
    for k in ["manual", "assisted", "adjudication"]:
        require(
            isinstance(record[k], dict) and set(record[k]) == set(expected[k]),
            "Invalid role fields",
        )
    names = [record[k]["reviewer"] for k in ["manual", "assisted", "adjudication"]]
    require(
        all(
            isinstance(v, str) and v.strip() and len(v) <= 80
            for v in [*names, record["publisher_code"], record["issue_code"]]
        ),
        "Supply anonymous codes",
    )
    require(
        len(set(n.strip().casefold() for n in names)) == 3,
        "Require three distinct reviewer codes",
    )
    require(
        record["adjudication"]["complete"] is True,
        "Complete adjudication before scoring",
    )
    ids = {c["id"] for c in json.loads(read(panel))["claims"]}

    def labels(values):
        require(
            isinstance(values, list)
            and all(isinstance(k, str) and k in ids for k in values)
            and len(set(values)) == len(values),
            "Duplicate or unknown claim",
        )
        return set(values)

    truth = labels(record["adjudication"]["material_ids"])

    def measure(found):
        tp = len(found & truth)
        return dict(
            true_positive=tp,
            false_alerts=len(found - truth),
            missed=len(truth - found),
            precision=tp / len(found) if found else None,
            recall=tp / len(truth) if truth else None,
        )

    result = {
        "coverage": "declared claims only",
        "claims": len(ids),
        "material": len(truth),
        "paid": record["paid"],
        "repeat_requested": record["repeat_requested"],
    }
    result["verifier_flags"] = measure(set(build(panel, None)["decisions"]))
    for k in ("manual", "assisted"):
        choice = record[k]
        a, b = choice["setup_seconds"], choice["review_seconds"]
        require(
            type(a) is int and type(b) is int and 0 <= a <= 86400 and 0 < b <= 86400,
            "Enter integer seconds, including positive review time",
        )
        result[k] = dict(
            **measure(labels(choice["selected_ids"])),
            setup_seconds=a,
            review_seconds=b,
            total_seconds=a + b,
        )
    result["seconds_saved_including_setup"] = (
        result["manual"]["total_seconds"] - result["assisted"]["total_seconds"]
    )
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("panel", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--new", type=Path)
    mode.add_argument("--score", type=Path)
    a = p.parse_args()
    try:
        if a.new:
            record = prepare(a.panel)
            with a.new.open("x", encoding="utf8") as out:
                json.dump(record, out, ensure_ascii=False, indent=2)
        else:
            print(
                json.dumps(
                    score(a.panel, json.loads(read(a.score), object_pairs_hook=unique)),
                    indent=2,
                )
            )
    except (ValueError, OSError, subprocess.SubprocessError, RecursionError) as err:
        print("Pilot record invalid.", err, file=sys.stderr)
        sys.exit(2)
