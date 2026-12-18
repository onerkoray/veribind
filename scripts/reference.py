"""Independent Fraction implementation for the fixed benchmark subset only."""

import argparse
import ast
import csv
import itertools
import json
import operator
import subprocess
import sys
from decimal import Decimal
from fractions import Fraction

from panels import PANELS

OPS = {k: getattr(operator, k) for k in ("le", "lt", "eq", "gt", "ge")}
MISSING = "insufficient_evidence"


def evaluate(node, data):
    if isinstance(node, ast.Name):
        return data[node.id]
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Sub):
        return evaluate(node.left, data) - evaluate(node.right, data)
    if (
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and not node.keywords
    ):
        args = [evaluate(v, data) for v in node.args]
        return {
            "abs": abs,
            "bps": lambda x: 100 * x,
            "mean": lambda *a: sum(a) / len(a),
        }[node.func.id](*args)
    raise ValueError("Outside the benchmark subset")


def timeline(panel, claim):
    expr = ast.parse(claim["formula"], mode="eval").body
    ids = {i.id for i in ast.walk(expr) if isinstance(i, ast.Name)} - {
        "abs",
        "bps",
        "mean",
    }
    owners = {s["source"] for s in panel["series"] if s["id"] in ids}
    groups = [s["releases"] for s in panel["sources"] if s["id"] in owners]
    days = {panel["published"]} | {
        r["date"]
        for g in groups
        for r in g
        if panel["published"] < r["date"] <= panel["as_of"]
    }
    for day in sorted(days):
        data = {}
        for g in groups:
            release = max(
                (r for r in g if r["date"] <= day),
                key=lambda r: r["date"],
                default=None,
            )
            if release:
                data.update(
                    {v["id"]: Fraction(v["value"]) for v in release["observations"]}
                )
        if ids - data.keys():
            yield day, None, MISSING
        else:
            value = evaluate(expr, data)
            ok = OPS[claim["op"]](value, Fraction(claim["threshold"]))
            yield day, value, "supported" if ok else "contradicted"


def display(x):
    if x is None:
        return "NA"
    d = Decimal(x.numerator) / Decimal(x.denominator)
    if Fraction(d) != x:
        raise ValueError("Unexpected recurring decimal")
    return format(d, "f")


def predict(case, trace):
    _, a, x = trace[0]
    _, b, y = trace[-1]
    impact = (
        "indeterminate"
        if None in (a, b)
        else "conclusion_changed"
        if x != y
        else "value_changed"
        if a != b
        else "unchanged"
    )
    flips = sum(
        {p[2], q[2]} == {"supported", "contradicted"}
        for p, q in itertools.pairwise(trace)
    )
    return [case, display(a), display(b), x, y, impact, flips]


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument(
        "--compare",
        metavar="CLI",
        help="also check exact values and statuses at every event",
    )
    opts = args.parse_args()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["id", "before", "after", "initial", "final", "impact", "flips"])
    events = 0
    for key, path in PANELS.items():
        panel = json.loads(path.read_bytes())
        if opts.compare:
            native = json.loads(
                subprocess.check_output([opts.compare, "check", path, "--json"])
            )
            paths = {
                f["id"]: [
                    (
                        e["date"],
                        Fraction(e["exact"]) if e["exact"] is not None else None,
                        e["status"],
                    )
                    for e in f["timeline"]
                ]
                for f in native["findings"]
            }
        for claim in panel["claims"]:
            case = key + "/" + claim["id"]
            trace = list(timeline(panel, claim))
            if opts.compare and trace != paths[claim["id"]]:
                raise ValueError((case, trace, paths[claim["id"]]))
            writer.writerow(predict(case, trace))
            events += len(trace)
    print(events, "claim-date pairs evaluated", file=sys.stderr)


if __name__ == "__main__":
    main()
