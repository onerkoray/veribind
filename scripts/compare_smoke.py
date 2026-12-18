"""Exercise the offline release comparison against the command-line replay."""

import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright


def check(p):
    base = Path("examples/compare")
    draft, previous, record = [
        base / n for n in ("draft.txt", "previous.json", "record.json")
    ]
    latest = Path("examples/us-brief/panel.json")
    cmd = ["node", "scripts/scan.cjs", "compare", "en", draft, previous, record, latest]
    issues = []
    p.on("pageerror", lambda e: issues.append(str(e)))
    p.on(
        "request", lambda r: issues.append(r.url) if r.url.startswith("http") else None
    )
    p.set_default_timeout(9000)
    p.goto(Path(os.getenv("VB_HOME", "dist/home.html")).resolve().as_uri())
    p.click("#compareStart")
    p.wait_for_selector("#changeQuote")
    assert "3 of 4" in p.inner_text("#attentionSummary")
    assert "2.5 percentage points" in p.inner_text("#changeQuote mark")
    p.click("#switchExample")
    p.wait_for_selector('#changeQuote mark:has-text("139 bin")')
    assert "2025-07-03" in p.inner_text("#changeStory")
    p.click("#changeList button:nth-child(2)")
    assert "130.000" in p.inner_text("#changeQuote mark")
    assert "2025-08-01" in p.inner_text("#changeStory")
    p.click("#switchExample")
    p.wait_for_selector('#changeQuote mark:has-text("2.5")')
    for mode, num in [("lost", 2), ("number", 1), ("evidence", 0), ("all", 4)]:
        p.select_option("#changeFilter", mode)
        assert p.locator("#changeList button").count() == num
    p.click("#changeList button:nth-child(4)")
    assert "3 reversals" in p.inner_text("#changeSource")
    p.click("#changeStudio")
    p.frame_locator("#studio").locator('#detail:has-text("ulc")').wait_for()
    p.click("#back")
    for w in (320, 390, 850, 1280):
        p.set_viewport_size({"width": w, "height": 940})
        assert p.evaluate("document.body.scrollWidth") <= w, w
    p.click("#compareMine")
    p.wait_for_selector("#scanToken")
    p.click("#editScan")
    for selector, path in [("#draftFile", draft), ("#panelFile", previous)]:
        p.set_input_files(selector, path)
        p.wait_for_selector("#scanner:not([inert])")
    p.select_option("#scanLocale", "en")
    p.click("#runScan")
    p.wait_for_selector('#scanToken:has-text("2.5")')
    assert p.is_disabled("#comparePanel")
    p.set_input_files("#scanFile", record)
    p.wait_for_selector('#scanProgress:has-text("4 checked")')
    assert p.is_enabled("#comparePanel")
    p.set_input_files("#compareFile", previous)
    p.wait_for_selector('#scanError:has-text("later")')
    assert "4 checked" in p.inner_text("#scanProgress")
    p.set_input_files("#compareFile", latest)
    p.wait_for_selector("#changeTitle")
    for button, args in [("#saveChanges", []), ("#saveUpdated", ["--record"])]:
        with p.expect_download() as dl:
            p.click(button)
        assert json.loads(dl.value.path().read_bytes()) == json.loads(
            subprocess.check_output(cmd + args)
        )
    p.click("#changeBack")
    assert "4 checked" in p.inner_text("#scanProgress")
    with p.expect_download() as dl:
        p.click("#exportScan")
    assert json.loads(dl.value.path().read_bytes()) == json.loads(record.read_bytes())
    assert not issues, issues
    print("Offline comparison, CLI parity, exports and original record passed")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        check(browser.new_page())
        browser.close()
