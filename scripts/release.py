"""Package tracked sources and allowlisted build outputs. No publication step."""

import argparse
import json
import shutil
import subprocess
import tomllib
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from blind import packet
from inventory import VERSION, inventory

DATA = "Veribind-Revision-50.1"
NAME = "Veribind-" + VERSION
WHEEL = tomllib.loads(Path("sdk/python/pyproject.toml").read_text())["project"][
    "version"
]
STUDY = [
    "dist/" + p
    for p in [
        "scores.json",
        "reference.csv",
        "reference-scores.json",
        "study.json",
        "performance.json",
    ]
]
EXTRA = [
    "dist/" + p
    for p in [
        "home.html",
        "team.html",
        "index.html",
        "paper.pdf",
        "paper.html",
        "veribind-files.cjs",
        "readers-LICENSE.txt",
        "bom.cdx.json",
        "osv.json",
        f"veribind-sdk-{VERSION}.tgz",
        f"veribind_sdk-{WHEEL}-py3-none-any.whl",
    ]
]


def hashes(files):
    return "".join(
        sha256(data).hexdigest() + "  " + name + "\n"
        for name, data in sorted(files.items())
    ).encode()


def pack(dest, name, paths, extra):
    files = {p: Path(p).read_bytes() for p in paths}
    files.update(extra)
    files["SHA256SUMS"] = hashes(files)
    output = dest / (name + ".zip")
    with ZipFile(output, "w") as z:
        for path, data in sorted(files.items()):
            info = ZipInfo(name + "/" + path, (2026, 12, 18, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            z.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as z:
        for path, data in files.items():
            if z.read(name + "/" + path) != data:
                raise ValueError(path)
    print(output, len(files), "entries")
    return output


def validate():
    def read(name):
        return json.loads(Path("dist", name + ".json").read_bytes())

    bom, coords = inventory()
    scan = read("osv")
    age = (
        datetime.now(UTC) - datetime.fromisoformat(scan["checked_utc"])
    ).total_seconds()
    if (
        bom != read("bom.cdx")
        or scan["packages"] != len(coords)
        or scan["findings"]
        or not 0 <= age <= 86400
        or scan["bom_sha256"]
        != sha256(Path("dist/bom.cdx.json").read_bytes()).hexdigest()
    ):
        raise ValueError("Refresh dependency inventory and resolve findings")
    for name in ["scores", "reference-scores"]:
        score = read(name)
        if (
            score["suite"] != "revision-50.1"
            or score["cases"] != 50
            or score["exact_match"] != 1
        ):
            raise ValueError(name)
    run = read("performance")
    for key, path in {
        "cli": "target/release/veribind",
        "wasm": "target/wasm32-unknown-unknown/release/veribind_wasm.wasm",
        "suite": "benchmarks/revision-50/manifest.json",
    }.items():
        if (
            run["engine"] != VERSION
            or run["sha256"][key] != sha256(Path(path).read_bytes()).hexdigest()
        ):
            raise ValueError("Stale performance results")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("out", type=Path)
    dest = p.parse_args().out
    dest.mkdir(parents=True, exist_ok=True)
    validate()
    tracked = (
        subprocess.check_output(["git", "ls-files", "-z"])
        .decode()
        .strip("\0")
        .split("\0")
    )
    for f in tracked:
        if (
            Path(f).is_symlink()
            or Path(f).name in (".env", "routes.json")
            or "node_modules" in Path(f).parts
        ):
            raise ValueError(f)
    inputs = [
        f
        for f in tracked
        if f.startswith(
            (
                "benchmarks/",
                "examples/us-brief/",
                "examples/bea/",
                "schemas/panel",
                "schemas/report",
            )
        )
        or f
        in (
            "LICENSE",
            "docs/V2.md",
            "research/ARCHIVE.md",
            "research/zenodo-draft.json",
            "scripts/benchmark.py",
            "scripts/reference.py",
            "scripts/check_publication.py",
            "scripts/language.json",
            "scripts/study.py",
            "scripts/panels.py",
        )
    ]
    inputs = [f for f in inputs if not f.startswith("benchmarks/prose/")]
    prose = pack(
        dest,
        "Veribind-Prose-72.1",
        [f for f in tracked if f.startswith("benchmarks/prose/")]
        + ["site/measure.cjs", "site/scan.cjs", "scripts/prose_bench.cjs", "LICENSE"],
        {
            "README.md": b"# Veribind Prose-72.1\n\nRun `node scripts/prose_bench.cjs --check` with Node 24 here. See [the methodology and attribution](benchmarks/prose/README.md).\n"
        },
    )
    dataset = pack(
        dest,
        DATA,
        inputs + STUDY,
        {"README.md": Path("research/REPLICATION.md").read_bytes()},
    )
    blind = pack(dest, "Veribind-Blind-Review-50.1", [], packet())
    web = pack(
        dest,
        "Veribind-Web-" + VERSION,
        [],
        {
            name: Path("dist/public", name).read_bytes()
            for name in [
                "index.html",
                "robots.txt",
                "sitemap.xml",
                "favicon.ico",
                "favicon.svg",
                "favicon-96.png",
                "apple-touch-icon.png",
                "og.png",
            ]
        },
    )
    info = {
        "engine": VERSION,
        "commit": subprocess.check_output(
            ["git", "rev-parse", "HEAD"], text=True
        ).strip(),
        "tracked_changes": bool(
            subprocess.check_output(
                ["git", "status", "--porcelain", "--untracked-files=no"]
            )
        ),
        "sources": len(tracked),
        "sources_sha256": sha256(
            hashes({name: Path(name).read_bytes() for name in tracked})
        ).hexdigest(),
    }
    release = pack(
        dest,
        NAME,
        tracked + STUDY + EXTRA,
        {
            "dist/build-info.json": (json.dumps(info, indent=2) + "\n").encode(),
            "dist/" + prose.name: prose.read_bytes(),
            "dist/" + dataset.name: dataset.read_bytes(),
            "dist/" + web.name: web.read_bytes(),
            "dist/" + blind.name: blind.read_bytes(),
        },
    )
    paths = [dataset, release, web, blind, prose]
    for src, label, suffix in [
        ("home", "Home", "html"),
        ("index", "Studio", "html"),
        ("paper", "Methods", "pdf"),
    ]:
        out = dest / f"Veribind-{label}-{VERSION}.{suffix}"
        shutil.copyfile(f"dist/{src}.{suffix}", out)
        paths.append(out)
    (dest / (NAME + "-SHA256SUMS.txt")).write_bytes(
        hashes({p.name: p.read_bytes() for p in paths})
    )


if __name__ == "__main__":
    main()
