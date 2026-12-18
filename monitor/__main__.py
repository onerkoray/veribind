"""Local economic release monitor, Python 3.10+ and the bundled Node 24 verifier."""

import argparse
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
from contextlib import closing
from pathlib import Path

from .archive import (
    ROOT,
    acknowledge,
    collect,
    connect,
    encode,
    events,
    export,
    head,
    inbox,
    read_job,
    settings,
    verify,
)
from .providers import Problem, observe, require

EXAMPLES = ROOT / "examples/monitor"


def save(db, path, seq=None):
    data = encode(export(db, seq)).encode()
    require(len(data) <= 16 * 1024 * 1024, "Studio export exceeds 16 MiB")
    require(path.suffix == ".json" and not path.is_symlink(), "choose a regular .json output")
    if path.exists():
        old = json.loads(path.read_bytes())
        require(
            isinstance(old, dict) and "monitor" in old,
            "choose an unused path or previous monitor export",
        )
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        temp = Path(tmp) / "out"
        temp.write_bytes(data)
        os.replace(temp, path)


def demo(db):
    """Reconstruct JSON-stat cells from the existing reviewed quarterly fixtures."""
    job = read_job(EXAMPLES / "eu.json", "demo")
    panel = json.loads((ROOT / "benchmarks/international/eu.json").read_bytes())
    for rel in panel["sources"][0]["releases"][1:]:
        day = rel["date"]
        values = {o["id"]: o["value"] for o in rel["observations"]}

        def historical(spec, period, vintage, values=values):
            k = "ea" if spec["filters"]["geo"] == "EA20" else "eu"
            dims = dict(spec["filters"], time=period)
            return encode(
                {
                    "class": "dataset",
                    "id": list(dims),
                    "size": [1] * len(dims),
                    "dimension": {a: {"category": {"index": {b: 0}}} for a, b in dims.items()},
                    "value": {"0": values[k]},
                }
            ).encode()

        run = collect(db, job, day, historical, lambda day=day: day + "T12:00:00Z")
        require(run["status"] == "revised", "demo failed")


def write(obj):
    print(encode(obj), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for action in ("poll", "history", "alerts", "ack", "export", "verify", "demo", "probe"):
        p = sub.add_parser(action)
        if action not in ("demo", "probe"):
            p.add_argument("--db", type=Path, required=True)
        if action == "poll":
            p.add_argument("job", type=Path)
            p.add_argument("--every", type=int, metavar="SECONDS")
            p.add_argument("--fail-on-loss", action="store_true")
            p.add_argument("--output", type=Path)
        if action in ("poll", "probe"):
            p.add_argument("--vintage", metavar="YYYY-MM-DD")
        if action in ("export", "demo"):
            p.add_argument("output", type=Path)
        if action == "export":
            p.add_argument("--run", type=int)
        if action == "alerts":
            p.add_argument("--open", action="store_true")
        if action == "ack":
            p.add_argument("alert")
        if action == "probe":
            p.add_argument("provider")
    a = parser.parse_args()
    if a.action == "probe":
        catalog = json.loads((EXAMPLES / "catalog.json").read_bytes())
        require(a.provider in catalog, "choose " + ", ".join(catalog))
        require(bool(a.vintage) == (a.provider == "alfred"), "use --vintage only with ALFRED")
        period, spec = catalog[a.provider]
        write(observe(spec, period, a.vintage))
        return 0
    if a.action == "demo":
        with closing(connect(":memory:")) as db:
            demo(db)
            save(db, a.output)
            write(verify(db))
        return 0
    require(a.action == "poll" or a.db.is_file(), "archive does not exist")
    require(
        not a.db.is_symlink() and a.db.suffix in (".sqlite", ".db"),
        "choose a dedicated .sqlite or .db file",
    )
    with closing(connect(a.db)) as db:
        if a.action == "poll":
            if a.every is not None:
                require(
                    a.every >= 300 and not a.vintage and not a.fail_on_loss,
                    "scheduled polling requires at least 300 seconds, no vintage or exit gate",
                )
            job = read_job(a.job, "vintage" if a.vintage else "capture")
            while True:
                run = collect(db, job, a.vintage)
                write(
                    dict(
                        seq=run["seq"],
                        day=run["day"],
                        status=run["status"],
                        error=run.get("error"),
                        changes=run["changes"],
                        alerts=[dict(x, id=str(run["seq"]) + "/" + x["claim"]) for x in run["alerts"]],
                        head=head(db, settings(db))[1],
                    )
                )
                if a.output:
                    save(db, a.output)
                if not a.every:
                    if run["status"] == "failed":
                        return 2
                    return int(
                        a.fail_on_loss and any(x["kind"] == "support_lost" for x in run["alerts"])
                    )
                time.sleep(a.every)
        elif a.action == "history":
            for r in events(db):
                write(r)
        elif a.action == "alerts":
            for x in inbox(db):
                if not a.open or not x["ack"]:
                    write(x)
        elif a.action == "ack":
            acknowledge(db, a.alert)
            write({"acknowledged": a.alert})
        elif a.action == "export":
            save(db, a.output, a.run)
        else:
            write(verify(db))
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
    except Problem as e:
        print("monitor:", e, file=sys.stderr)
        sys.exit(2)
    except (
        ValueError,
        KeyError,
        TypeError,
        IndexError,
        AttributeError,
        OSError,
        sqlite3.Error,
        subprocess.SubprocessError,
    ) as e:
        print(
            "monitor: check the configuration, database and local build (" + type(e).__name__ + ")",
            file=sys.stderr,
        )
        sys.exit(2)
