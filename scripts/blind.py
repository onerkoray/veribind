"""Build an allowlisted packet. No label files or implementations are included."""

import csv
import io
import json
from pathlib import Path

from panels import PANELS, ROOT


def packet():
    result = {"README.md": Path("research/REVIEWER.md").read_bytes()}
    cases = []
    for name, path in PANELS.items():
        panel = json.loads(path.read_bytes())
        result[f"{name}/panel.json"] = path.read_bytes()
        for c in panel["claims"]:
            doc = c["document"]
            if Path(doc).name != doc or not doc.endswith(".md"):
                raise ValueError("Unexpected document name")
            result[name + "/" + doc] = (path.parent / doc).read_bytes()
            cases.append(name + "/" + c["id"])
    blank = (ROOT / "annotation.csv").read_bytes()
    rows = list(csv.reader(io.StringIO(blank.decode("utf8"))))
    if (
        len(cases) != 50
        or sorted(cases) != sorted(r[0] for r in rows[1:])
        or any(len(r) != 7 or any(r[1:]) for r in rows[1:])
    ):
        raise ValueError("Annotation template must have 50 empty cases")
    result["annotation.csv"] = blank
    result["review-notes.csv"] = (
        "id,reviewer_code,date,source_location,rationale,concern\n"
        + "".join(k + ",,,,,\n" for k in cases)
    ).encode()
    return result
