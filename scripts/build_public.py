"""Build the static site for veribind.korayoner.dev. The Pages workflow deploys it."""

import base64
import json
import os
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

out = Path("dist/public")
out.mkdir(parents=True, exist_ok=True)
kit = json.loads(subprocess.check_output(["node", "scripts/catalog.mjs", "public"]))
for name in ("robots.txt", "sitemap.xml"):
    (out / name).write_text(kit[name])
(out / "favicon.svg").write_text(kit["favicon"])
head = "\n".join(
    line
    for line in kit["head"].splitlines()
    if line.startswith(
        (
            '<meta property="og:',
            '<meta name="twitter:',
            '<link rel="canonical"',
            '<link rel="icon"',
            '<link rel="apple-touch-icon"',
        )
    )
)
html = (
    Path("dist/home.html")
    .read_text()
    .replace("<body>", "<body data-static>")
    .replace("img-src data:", "img-src 'self' data:")
    .replace("</head>", head + "\n</head>")
)
(out / "index.html").write_text(html)
css = Path("web/kit.css").read_text().split("/* Palette")[0]
for f in Path("web/fonts").glob("*.woff2"):
    css = css.replace(
        "fonts/" + f.name,
        "data:font/woff2;base64," + base64.b64encode(f.read_bytes()).decode(),
    )
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page()
    for size in (16, 32, 48, 96, 180, 1200):
        page.set_viewport_size({"width": size, "height": 630 if size == 1200 else size})
        svg = kit["og"] if size == 1200 else kit["favicon"]
        if size == 180:
            svg = svg.replace('rx="7"', 'rx="0"')
        page.set_content(
            f"<style>{css}body{{margin:0}}svg{{width:100%;display:block}}</style>{svg}"
        )
        page.evaluate("document.fonts.ready")
        dest = {96: "favicon-96.png", 180: "apple-touch-icon.png", 1200: "og.png"}.get(
            size
        )
        page.screenshot(
            path=(out / dest if dest else Path(f"dist/ico-{size}.png")),
            omit_background=True,
        )
    browser.close()
subprocess.run(["node", "scripts/catalog.mjs", "icons"], check=True)
