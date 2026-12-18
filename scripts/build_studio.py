"""Embed the exact Rust artifact, example, fonts and licenses for file:// use."""

import base64
import csv
import hashlib
import json
import subprocess
import sys
from pathlib import Path

from panels import PANELS
from panels import ROOT as root
from site_kit import shell


def b64(data):
    return base64.b64encode(data).decode("ascii")


def read(path):
    return Path(path).read_text(encoding="utf-8")


subprocess.run(["node", "adapters/build.mjs"], check=True)
suite = {
    "panels": {k: b64(path.read_bytes()) for k, path in PANELS.items() if k != "us"},
    "truth": list(csv.DictReader(read(root / "expected.csv").splitlines())),
}
sample = json.loads(
    subprocess.check_output(
        ["node", "dist/veribind-files.cjs", "examples/files/us.csv"]
    )
)
css = read("web/kit.css") + "\n" + read("web/style.css") + "\n" + read("web/shell.css")
for f in Path("web/fonts").glob("*.woff2"):
    css = css.replace(
        "fonts/" + f.name, "data:font/woff2;base64," + b64(f.read_bytes())
    )
wasm = Path("target/wasm32-unknown-unknown/release/veribind_wasm.wasm")
js = read("web/studio.js").replace(
    "@@BEA@@", b64(Path("examples/bea/panel.json").read_bytes())
)
js = js.replace("@@MULTI@@", b64(Path("examples/us-brief/panel.json").read_bytes()))
js = (
    read("dist/readers.js")
    + "\n"
    + read("web/lineage.js")
    .replace("@@SUITE@@", b64(json.dumps(suite).encode()))
    .replace("@@CELLS@@", b64(json.dumps(sample["cells"]).encode()))
    + "\n"
    + js
)
demo_path = Path("dist/demo.json")
subprocess.run(
    [sys.executable, "-m", "monitor", "demo", demo_path],
    check=True,
    stdout=subprocess.DEVNULL,
)
alerts = (
    read("web/monitor.js")
    .replace("@@DEMO4@@", b64(demo_path.read_bytes()))
    .replace("@@CAPTURE4@@", b64(Path("examples/monitor/capture.json").read_bytes()))
)
js = alerts + "\n" + js.replace("@@WASM@@", b64(wasm.read_bytes()))
html = (
    shell(read("web/index.html"))
    .replace("@@NOTE@@", "Files and review notes stay in this tab.")
    .replace("@@HASH@@", b64(hashlib.sha256(js.encode()).digest()))
)
licenses = [
    Path("dist/readers-LICENSE.txt"),
    Path("LICENSE"),
    Path("THIRD-PARTY.txt"),
    Path("web/LICENSE-ClaimTrace.txt"),
    Path("scripts/kit/LICENSE"),
    *sorted(Path("web/fonts").glob("*.txt")),
]
html = html.replace("@@NOTICES@@", "\n".join(map(read, licenses)).replace("--", "- -"))
html = (
    html.replace("@@LOGO@@", read("brand/logo.svg"))
    .replace("@@STYLE@@", css)
    .replace("@@SCRIPT@@", js)
)
assert "@@SCRIPT@@" not in html and "</script" not in js.lower()
Path("dist").mkdir(exist_ok=True)
Path("dist/index.html").write_bytes(html.encode())
