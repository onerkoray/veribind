"""Build two CSP-locked pages. Home contains a complete offline Studio."""

import base64
import hashlib
import json
import re
from pathlib import Path

from panels import PANELS
from site_kit import shell


def read(filename):
    return Path(filename).read_text(encoding="utf8")


def enc(blob):
    return base64.b64encode(blob).decode()


shared = read("web/kit.css") + "\n" + read("site/base.css")
for f in Path("web/fonts").glob("*.woff2"):
    shared = shared.replace(
        "fonts/" + f.name, "data:font/woff2;base64," + enc(f.read_bytes())
    )
studio = read("dist/index.html")
child = re.search(r"'sha256-([^']+)' 'wasm-unsafe-eval'", studio).group(1)
for page in ["home", "team"]:
    html = shell(read(f"site/{page}.html")).replace(
        "@@NOTE@@",
        "Shared editorial workspace"
        if page == "team"
        else "Local WebAssembly · 1.0 RC 1",
    )
    css = shared + "\n" + read(f"site/{page}.css") + "\n" + read("web/shell.css")
    js = read(f"site/{page}.js")
    if page == "home":
        html = html.replace("@@REVIEW@@", read("site/review.html"))
        html = html.replace("@@SCAN@@", read("site/scan.html"))
        html = html.replace("@@COMPARE@@", read("site/compare.html"))
        css += "\n" + read("site/compare.css")
        css += "\n" + read("site/review.css") + "\n" + read("site/scan.css")
        files = {
            n: enc(Path("examples/us-brief", n).read_bytes())
            for n in ["panel.json", "brief.md", "labor.md"]
        }
        js += "\n" + read("site/measure.cjs")
        demo = {
            name: enc(Path("examples/compare", name).read_bytes())
            for name in (
                "draft.txt",
                "previous.json",
                "record.json",
                "tr-previous.json",
                "tr-record.json",
            )
        }
        js += (
            "\n"
            + read("site/scan.cjs")
            + "\n"
            + read("site/compare.cjs")
            + "\n"
            + read("site/scan.js").replace("/* COMPARISON */", read("site/compare.js"))
        )
        js = js.replace("@@COMPARE_FILES@@", enc(json.dumps(demo).encode()))
        js = js.replace(
            "@@PROSE_CASES@@", enc(read("benchmarks/prose/cases.psv").encode())
        )
        scan_inputs = {
            "tr": enc(Path("examples/tr-bulten/panel.json").read_bytes())
        } | {key: enc(path.read_bytes()) for key, path in PANELS.items()}
        texts = {
            lang: read(f"examples/scan/{lang}.txt") for lang in ("tr", "en", "mixed")
        }
        js = js.replace("@@SCAN_INPUTS@@", enc(json.dumps(scan_inputs).encode()))
        js = js.replace("@@SCAN_EXAMPLES@@", enc(json.dumps(texts).encode()))
        js += "\n" + read("site/review.js")
        js = js.replace("@@SAMPLE_FILES@@", enc(json.dumps(files).encode()))
        js = js.replace(
            "@@PANELS@@",
            enc(
                json.dumps(
                    {k: json.loads(p.read_bytes()) for k, p in PANELS.items()}
                ).encode()
            ),
        )
        tr_files = {
            n: enc(Path("examples/tr-bulten", n).read_bytes())
            for n in ("panel.json", "bulten.md")
        }
        js = js.replace("@@TR_FILES@@", enc(json.dumps(tr_files).encode()))
        for key, path in {
            "LANGUAGE": "scripts/language.json",
            "WASM": "target/wasm32-unknown-unknown/release/veribind_wasm.wasm",
            "API": "schemas/team-openapi.json",
            "STUDIO": "dist/index.html",
        }.items():
            js = js.replace("@@" + key + "@@", enc(Path(path).read_bytes()))
    notices = studio[studio.rindex("<!--") + 4 : studio.rindex("-->")]
    html = (
        html.replace("@@CHILD@@", child)
        .replace("@@HASH@@", enc(hashlib.sha256(js.encode()).digest()))
        .replace("@@STYLE@@", css)
        .replace("@@LOGO@@", read("brand/logo.svg"))
        .replace("@@NOTICES@@", notices)
        .replace("@@SCRIPT@@", js)
    )
    assert "</script" not in js.lower()
    Path("dist", page + ".html").write_bytes(html.encode())
