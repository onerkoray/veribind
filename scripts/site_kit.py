"""Embed a shared, offline korayoner.dev shell. Keep the upstream kit unchanged."""

import base64
import hashlib
import json
from pathlib import Path


def shell(html):
    def read(name):
        return Path("web", name).read_text(encoding="utf8").strip()

    meta = json.loads(read("kit.json"))
    theme = read("theme.js")
    icon = base64.b64encode(Path("brand/logo.svg").read_bytes()).decode()
    head = f"""<meta name="description" content="{meta["description"]}">
<meta name="author" content="Koray Öner">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#0b0d10" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,{icon}">
<script>{theme}</script>"""
    digest = base64.b64encode(hashlib.sha256(theme.encode()).digest()).decode()
    logo = (
        Path("brand/logo.svg").read_text().replace("<svg ", '<svg aria-hidden="true" ')
    )
    html = html.replace("@@LOGO@@", logo)
    return (
        html.replace("script-src ", f"script-src 'sha256-{digest}' ")
        .replace("<title>", head + "\n<title>")
        .replace("@@TOOLS@@", read("tools.html"))
        .replace("@@FOOT@@", read("foot.html"))
        .replace("@@TAGLINE@@", meta["tagline"])
        .replace("<body>", '<body>\n<a class="skip" href="#main">Skip to content</a>')
    )
