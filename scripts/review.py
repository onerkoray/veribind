"""Independently replay a local editorial checklist against the supplied files."""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

from check_publication import match

ROOT = Path(__file__).resolve().parents[1]


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return obj


def read(path):
    if not path.is_file() or path.stat().st_size > 1048576:
        raise ValueError("Expected a regular file up to 1 MiB")
    return path.read_bytes()


def build(panel, binary):
    cmd = (
        [binary, "check", "-", "--json"]
        if binary
        else ["node", ROOT / "dist/veribind-files.cjs", "--report"]
    )
    proc = subprocess.run(cmd, input=read(panel), capture_output=True, timeout=30)
    if proc.returncode:
        raise ValueError("Verifier rejected the panel or failed to start")
    return from_report(panel, json.loads(proc.stdout))


def from_report(panel, report):
    if report["version"] != 2:
        raise ValueError("Requires a v2 panel")
    names = {f["predicate"]["document"] for f in report["findings"]}
    if len(names) > 32 or any(
        not re.fullmatch(r"[^/\\:\x00-\x1f]+\.md", n, re.I | re.ASCII) for n in names
    ):
        raise ValueError("Use up to 32 adjacent Markdown files with plain filenames")
    docs = {}
    flagged = match(report, panel.resolve().parent, digests=docs)
    if set(docs) != names or len({n.lower() for n in names}) != len(names):
        raise ValueError("Ambiguous filenames")
    return dict(
        veribind_review=1,
        engine=report["engine"],
        panel_sha256=report["input_sha256"],
        documents=docs,
        decisions={r["claim"]: dict(status="open", note="") for r in flagged},
    )


def verify(expected, obj):
    if (
        not isinstance(obj, dict)
        or set(expected) != set(obj)
        or type(obj["veribind_review"]) is not int
    ):
        raise ValueError("Invalid checklist format")
    for key in ("veribind_review", "engine", "panel_sha256", "documents"):
        if expected[key] != obj[key]:
            raise ValueError(f"Checklist mismatch in {key}")
    rows = obj["decisions"]
    if not isinstance(rows, dict) or set(rows) != set(expected["decisions"]):
        raise ValueError("Expected one decision for every flagged claim")
    counts = dict(open=0, reviewed=0, escalated=0)
    for row in rows.values():
        if not isinstance(row, dict) or set(row) != {"status", "note"}:
            raise ValueError("Invalid decision")
        status, note = row["status"], row["note"]
        if (
            not isinstance(status, str)
            or status not in counts
            or not isinstance(note, str)
            or len(note.encode("utf-16-le")) > 1200
            or "\r" in note
            or (status != "open" and not note.strip(" \n\t"))
        ):
            raise ValueError("Invalid status or missing review note")
        counts[status] += 1
    return counts


def check(expected, path):
    return verify(
        expected, json.loads(read(path).decode("utf-8"), object_pairs_hook=unique)
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("panel", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--new", action="store_true", help="Print a blank checklist")
    mode.add_argument("--check", type=Path, help="Verify the decisions for a bulletin")
    p.add_argument(
        "--bin", type=Path, help="Use a native verifier instead of bundled Node/WASM"
    )
    a = p.parse_args()
    expected = build(a.panel, a.bin)
    if a.new:
        print(json.dumps(expected, indent=2))
        return 0
    counts = check(expected, a.check)
    print(
        json.dumps(
            dict(
                panel_sha256=expected["panel_sha256"],
                documents=len(expected["documents"]),
                **counts,
            )
        )
    )
    return int(bool(counts["open"] or counts["escalated"]))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, OSError, subprocess.SubprocessError, RecursionError) as e:
        print("Review check failed.", str(e), file=sys.stderr)
        sys.exit(2)
