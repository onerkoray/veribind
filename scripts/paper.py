"""Render the three-page draft from the measured run using local Chromium."""

import json
import os
from html import escape
from pathlib import Path

from playwright.sync_api import sync_playwright

d = Path("dist")
run = json.loads((d / "performance.json").read_bytes())
stats = json.loads((d / "study.json").read_bytes())
assert run["rounds"] == 50 and run["warmup"] == 5 and run["panels"] == 9
assert stats["cases"] == 50 and stats["total_flips"] == 29 and stats["any_flip"] == 25
raw = Path("research/paper.html").read_text()
host = f"{run['platform']} {run['arch']}, Node {run['runtime']}, {run['cpu']}"
raw = raw.replace("@@HOST@@", escape(host))
for mode, k in [("cli", "CLI"), ("resident_wasm", "WASM")]:
    for pct in ("50", "95"):
        raw = raw.replace(
            "@@" + k + pct + "@@", format(run[mode]["p" + pct + "_ms"], ".2f")
        )
assert "@@" not in raw
(d / "paper.html").write_text(raw)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page()
    page.goto((d / "paper.html").resolve().as_uri())
    page.emulate_media(media="print")
    page.evaluate("document.fonts.ready")
    for footer in page.locator("footer").all():
        remaining = footer.evaluate(
            "(e)=>e.getBoundingClientRect().top-e.previousElementSibling.getBoundingClientRect().bottom"
        )
        print("Footer clearance", remaining)
        if remaining < 8:
            raise ValueError("Body overlaps footer")
    page.pdf(
        path=str(d / "paper.pdf"), print_background=True, prefer_css_page_size=True
    )
    browser.close()
