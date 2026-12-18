"""Build a lockfile inventory. --scan sends public package coordinates only to OSV."""

import argparse
import json
import tomllib
from collections import defaultdict
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

OUT = Path("dist")
CARGO = tomllib.loads(Path("Cargo.toml").read_text())
VERSION = CARGO["workspace"]["package"]["version"]


def packages():
    for item in tomllib.loads(Path("Cargo.lock").read_text())["package"]:
        if "source" in item:
            if not item["source"].startswith(
                "registry+https://github.com/rust-lang/crates.io-index"
            ):
                raise ValueError("Unsupported Cargo source")
            yield "crates.io", item["name"], item["version"], "Cargo.lock"
    for root in ("adapters", "integrations/claimtrace", "sdk/typescript"):
        lock = Path(root, "package-lock.json")
        for path, item in json.loads(lock.read_bytes())["packages"].items():
            if path:
                if not item["resolved"].startswith("https://registry.npmjs.org/"):
                    raise ValueError("Unsupported npm source")
                yield (
                    "npm",
                    item.get("name", path.split("node_modules/")[-1]),
                    item["version"],
                    str(lock),
                )
    for line in Path("team/requirements.lock").read_text().splitlines():
        name, version = line.split("==")
        yield "PyPI", name.lower().replace("_", "-"), version, "team/requirements.lock"


def inventory():
    index = defaultdict(set)
    for eco, name, version, path in packages():
        index[eco, name, version].add(path)
    parts = []
    for (eco, name, v), sources in sorted(index.items()):
        kind = {"npm": "npm", "crates.io": "cargo", "PyPI": "pypi"}[eco]
        ref = f"pkg:{kind}/{quote(name)}@{quote(v, safe='')}"
        group, _, short = name.rpartition("/")
        item = {
            "type": "library",
            "bom-ref": ref,
            "name": short,
            "version": v,
            "purl": ref,
            "properties": [
                {"name": "veribind:lockfile", "value": x} for x in sorted(sources)
            ],
        }
        if group:
            item["group"] = group
        parts.append(item)
    bom = {
        "bomFormat": "CycloneDX",
        "specVersion": "1.6",
        "version": 1,
        "metadata": {
            "component": {"type": "application", "name": "veribind", "version": VERSION}
        },
        "components": parts,
    }
    return bom, sorted(index)


def scan(coords):
    queries = [
        {"package": {"name": name, "ecosystem": eco}, "version": v}
        for eco, name, v in coords
    ]
    findings = []
    for start in range(0, len(queries), 200):
        chunk = queries[start : start + 200]
        req = Request(
            "https://api.osv.dev/v1/querybatch",
            data=json.dumps({"queries": chunk}).encode(),
            headers={"Content-Type": "application/json"},
        )
        with urlopen(req, timeout=60) as r:
            results = json.load(r)["results"]
        for query, row in zip(chunk, results, strict=True):
            if not isinstance(row, dict) or set(row) - {"vulns"}:
                raise ValueError("Incomplete OSV response")
            for vuln in row.get("vulns", []):
                findings.append({**query, "id": vuln["id"]})
    return {
        "source": "https://api.osv.dev/v1/querybatch",
        "checked_utc": datetime.now(UTC).isoformat(),
        "packages": len(coords),
        "findings": findings,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--scan", action="store_true")
    args = p.parse_args()
    OUT.mkdir(exist_ok=True)
    bom, coords = inventory()
    (OUT / "bom.cdx.json").write_text(json.dumps(bom, indent=2) + "\n")
    print(len(coords), "unique third-party packages")
    if args.scan:
        output = OUT / "osv.json"
        output.unlink(missing_ok=True)
        result = scan(coords)
        result["bom_sha256"] = sha256((OUT / "bom.cdx.json").read_bytes()).hexdigest()
        output.write_text(json.dumps(result, indent=2) + "\n")
        print(result)
        if result["findings"]:
            raise SystemExit(1)
