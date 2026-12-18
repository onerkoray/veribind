"""Compare all three hosted execution records. Local runs are never sufficient."""

import argparse
import json
import re
import tomllib
from pathlib import Path

SYSTEMS = {"Linux": "ubuntu-24.04", "Windows": "windows-2025", "Darwin": "macos-15"}
CHECKS = [
    "en-tr",
    "CRLF",
    "changed lines",
    "stale checklist",
    "action policy",
    "native",
    "wasm",
    "parity",
    "mutation",
    "prose replay",
    "prose-72.1",
    "release comparison",
]


def unique(pairs):
    d = dict(pairs)
    if len(d) != len(pairs):
        raise ValueError("Repeated JSON key")
    return d


def verify(rows, commit, run, attempt):
    if not re.fullmatch("[0-9a-f]{40}", commit) or not all(
        re.fullmatch("[1-9][0-9]*", v) for v in (run, attempt)
    ):
        raise ValueError("Expected full commit, hosted run and attempt")
    version = tomllib.loads(Path("Cargo.toml").read_text(encoding="utf8"))["workspace"][
        "package"
    ]["version"]
    prose = json.loads(Path("benchmarks/prose/expected.json").read_bytes())
    seen = set()
    for item in rows:
        system = item["platform"]
        if system not in SYSTEMS or system in seen:
            raise ValueError("Unexpected or duplicate platform")
        expected = {
            "commit": commit,
            "github_run": run,
            "attempt": attempt,
            "engine": version,
            "runner": SYSTEMS[system],
            "cases": 50,
            "checks": CHECKS,
            "prose": prose,
        }
        if not all(item.get(k) == v for k, v in expected.items()):
            raise ValueError(f"{system} result mismatch")
        if (
            not item["python"].startswith("3.12.")
            or not item["node"].startswith("v24.")
            or not item["arch"]
        ):
            raise ValueError("Toolchain or architecture mismatch")
        seen.add(system)
    if seen != set(SYSTEMS):
        raise ValueError("Missing hosted platform")
    return {
        "commit": commit,
        "github_run": run,
        "attempt": attempt,
        "engine": version,
        "platforms": sorted(seen),
        "checks": CHECKS,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    for key in ("commit", "run", "attempt"):
        p.add_argument("--" + key, required=True)
    a = p.parse_args()
    try:
        files = list(a.folder.rglob("platform-check.json"))
        if len(files) != 3 or any(f.stat().st_size > 65536 for f in files):
            raise ValueError("Expected three small records")
        rows = [json.loads(f.read_bytes(), object_pairs_hook=unique) for f in files]
        print(json.dumps(verify(rows, a.commit, a.run, a.attempt), indent=2))
    except (
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
        OSError,
        RecursionError,
    ) as e:
        p.error(str(e))
