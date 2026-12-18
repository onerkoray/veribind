"""Check an extracted Veribind preview offline using Python and Node.js."""

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

from benchmark import metrics, predict, read_csv
from panels import PANELS, ROOT
from review import build


def files():
    root = Path.cwd()
    names = set()
    for line in Path("SHA256SUMS").read_text(encoding="utf-8").splitlines():
        sha, name = line.split("  ", 1)
        f = Path(name)
        if (
            name in names
            or f.is_absolute()
            or f.is_symlink()
            or not f.resolve().is_relative_to(root)
        ):
            raise ValueError("Invalid manifest entry")
        if hashlib.sha256(f.read_bytes()).hexdigest() != sha:
            raise ValueError("Content changed in " + name)
        names.add(name)
    required = {
        "dist/veribind-files.cjs",
        "dist/index.html",
        "dist/team.html",
        "dist/home.html",
        "dist/reference.csv",
        "site/scan.cjs",
        "scripts/scan.cjs",
        "examples/scan/tr.txt",
        "examples/scan/en.txt",
    }
    if not required <= names:
        raise ValueError("Incomplete distribution")
    info = json.loads(Path("dist/build-info.json").read_bytes())
    sources = sorted(n for n in names if not n.startswith("dist/"))
    digest = hashlib.sha256()
    for name in sources:
        digest.update(
            (
                hashlib.sha256(Path(name).read_bytes()).hexdigest() + "  " + name + "\n"
            ).encode()
        )
    if len(sources) != info["sources"] or digest.hexdigest() != info["sources_sha256"]:
        raise ValueError("Source manifest mismatch")
    return len(names)


def main():
    os.chdir(Path(__file__).resolve().parents[1])
    count = files()
    subprocess.run(["node", "scripts/comparison_examples.cjs"], check=True)
    version = json.loads(Path("schemas/team-openapi.json").read_bytes())["info"][
        "version"
    ]
    if json.loads(Path("dist/build-info.json").read_bytes())["engine"] != version:
        raise ValueError("Build version mismatch")
    comparison = json.loads(
        subprocess.check_output(
            [
                "node",
                "scripts/scan.cjs",
                "compare",
                "en",
                "examples/compare/draft.txt",
                "examples/compare/previous.json",
                "examples/compare/record.json",
                "examples/us-brief/panel.json",
            ]
        )
    )
    if comparison["engine"] != version or comparison["counts"] != dict(
        bound=4, pending=0, skipped=0, changed=4, attention=3, reversals=6
    ):
        raise ValueError("Release comparison failed")
    subprocess.run(
        ["node", "scripts/prose_bench.cjs", "--check"],
        stdout=subprocess.DEVNULL,
        check=True,
    )
    web = "Veribind-Web-" + version
    with ZipFile(Path("dist", web + ".zip")) as z:
        if z.testzip() or not all(
            t in z.read(web + "/index.html")
            for t in (b'id="reviewStart"', b'id="scanStart"', b'id="compareStart"')
        ):
            raise ValueError("Static publication bundle failed")
    with ZipFile("dist/Veribind-Revision-50.1.zip") as z:
        if any("/benchmarks/prose/" in name for name in z.namelist()):
            raise ValueError("Unexpected prose data in Revision-50.1")
    with ZipFile("dist/Veribind-Prose-72.1.zip") as z:
        for file in [
            *Path("benchmarks/prose").glob("*"),
            Path("site/scan.cjs"),
            Path("site/measure.cjs"),
            Path("scripts/prose_bench.cjs"),
        ]:
            if (
                file.is_file()
                and z.read("Veribind-Prose-72.1/" + file.as_posix())
                != file.read_bytes()
            ):
                raise ValueError("Mismatch in text benchmark")
    from blind import packet

    name = "Veribind-Blind-Review-50.1"
    with ZipFile(Path("dist", name + ".zip")) as z:
        approved = {name + "/" + k: v for k, v in packet().items()}
        if set(z.namelist()) != set(approved) | {name + "/SHA256SUMS"} or any(
            z.read(k) != v for k, v in approved.items()
        ):
            raise ValueError("Unexpected reviewer packet contents")
    sample = build(Path("examples/tr-bulten/panel.json"), None)
    if set(sample["decisions"]) != {"announced", "expectation"}:
        raise ValueError("Turkish publication replay failed")
    predictions = predict(None, PANELS, engine=version)
    for src in (ROOT / "expected.csv", Path("dist/reference.csv")):
        truth = read_csv(src)
        if (
            len(truth) != 50
            or predictions.keys() != truth.keys()
            or metrics(truth, predictions)["errors"]
        ):
            raise ValueError("Replay diverged from " + str(src))
    check = build(PANELS["us"], None)
    if len(check["documents"]) != 2 or len(check["decisions"]) != 5:
        raise ValueError("Unexpected bulletin checklist")
    print(
        f"Veribind {version} · {count} file hashes · {len(PANELS)} panels · 50/50 cases · 2 documents · 5 flagged claims"
    )


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as e:
        print("Bundle check failed.", e, file=sys.stderr)
        sys.exit(1)
