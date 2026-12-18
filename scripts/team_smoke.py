"""Exercise a private loopback API, served desk and offline home in Chromium."""

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from threading import Thread

import httpx
import uvicorn
from playwright.sync_api import sync_playwright

from team.api import app
from team.storage import bootstrap


def visit(browser, root, owner):
    page = browser.new_page(viewport={"width": 1380, "height": 940})
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(Path("dist/home.html").resolve().as_uri())
    page.wait_for_selector("#plot svg")
    assert "2.4 pp" in page.inner_text("#math")
    page.click('button[data-index="2"]')
    assert page.inner_text("#outcome") == "Supported"
    page.locator("#slider").fill("28")
    assert page.inner_text("#outcome") == "Below threshold"
    page.locator(".launch").first.click()
    page.frame_locator("#studio").locator("#workspace").wait_for()
    page.click("#back")
    page.goto(root + "/")
    page.click("#reviewStart")
    page.wait_for_selector("#reviewForm")
    page.click("#trExample")
    page.wait_for_selector("#trSource")
    page.click("#inspectClaim")
    page.frame_locator("#studio").locator("#workspace").wait_for()
    page.click("#back")
    page.goto(root + "/team")
    page.fill("#token", owner["owner"]["token"])
    page.click("#login button")
    page.click("#sample")
    page.wait_for_selector('#claims h2:text("5 need review")')
    page.fill("#note", "Check the updated denominator.")
    page.select_option("#decision", "reviewed")
    prompts = []

    def cancel(dialog):
        prompts.append(dialog.message)
        dialog.dismiss()

    page.on("dialog", cancel)
    for selector in ["#refresh", "[data-tab=people]", "#exit", "[data-category=open]"]:
        page.click(selector)
        assert page.input_value("#note") == "Check the updated denominator."
    assert len(prompts) == 4, prompts
    page.remove_listener("dialog", cancel)
    page.click("#save")
    page.wait_for_selector('#detail small:text("Revision 1")')
    page.click("#refresh")
    page.wait_for_selector('#claims h2:text("4 need review")')
    assert page.input_value("#note") == "Check the updated denominator."
    page.click("[data-category=reviewed]")
    assert page.locator("[data-claim]").count() == 1
    page.click("[data-category=escalated]")
    assert page.is_visible("#allClaims")
    page.click("#allClaims")
    page.click("[data-category=open]")
    assert page.locator("[data-claim]").count() == 4
    page.click("#theme")
    page.click("[data-tab=people]")
    page.fill("#newName", "Reviewer")
    page.click("#invite button")
    page.wait_for_selector('#secret:text("vb_")')
    page.click("[data-tab=audit]")
    page.wait_for_selector('#content .badge:text("Chain verified")')
    page.click("[data-tab=routes]")
    page.wait_for_selector("#routing")
    page.click("[data-tab=queue]")
    page.wait_for_selector("#claims")
    for width in (1380, 768, 390, 360):
        page.set_viewport_size({"width": width, "height": 920})
        assert page.evaluate("document.body.scrollWidth") <= width
        if os.getenv("VB_SHOTS"):
            page.screenshot(path=Path(tempfile.gettempdir(), f"desk{width}.png"))
    page.click("[data-tab=people]")
    page.click("#content summary")
    page.fill("#org", "Second desk")
    page.click("#provision button")
    page.wait_for_selector('#board h2:text("No reports yet")')
    page.select_option("#scope", owner["workspace"]["id"])
    page.wait_for_selector("#claims")
    page.click("#exit")
    assert page.is_visible("#login") and not page.input_value("#token")
    assert not errors, errors


def main():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["VERIBIND_DB"] = str(Path(tmp) / "local.sqlite")
        o = bootstrap("Research", "Editor")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            root = f"http://127.0.0.1:{sock.getsockname()[1]}"
            server = uvicorn.Server(
                uvicorn.Config(app, log_level="error", access_log=False)
            )
            thread = Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
            thread.start()
            try:
                for _ in range(100):
                    if server.started:
                        break
                    time.sleep(0.05)
                assert httpx.get(root + "/health", trust_env=False).is_success
                with sync_playwright() as pw:
                    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
                    visit(b, root, o)
                    b.close()
                for created in (True, False):
                    result = subprocess.check_output(
                        [
                            sys.executable,
                            "-m",
                            "team",
                            "push",
                            "examples/monitor/capture.json",
                            "--workspace",
                            o["workspace"]["id"],
                        ],
                        env={
                            **os.environ,
                            "VERIBIND_URL": root,
                            "VERIBIND_TOKEN": o["owner"]["token"],
                        },
                    )
                    assert json.loads(result)["created"] == created
            finally:
                server.should_exit = True
                thread.join(5)
    print(
        "Home, embedded Studio, workspace, browser decisions, audit and monitor bridge passed."
    )


if __name__ == "__main__":
    main()
