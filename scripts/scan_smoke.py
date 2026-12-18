"""Exercise offline prose selection, WASM, downloads and Node replay."""

import json
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def check(p, tmp):
    issues = []
    p.on("pageerror", lambda e: issues.append(str(e)))
    p.on(
        "request",
        lambda req: issues.append(req.url) if req.url.startswith("http") else None,
    )
    p.set_default_timeout(7000)
    p.goto(Path(os.getenv("VB_HOME", "dist/home.html")).resolve().as_uri())
    p.click("#scanStart")
    p.wait_for_selector("#scanToken")
    saved = tmp / "scan.json"
    panel = Path("examples/tr-bulten/panel.json")
    text = Path("examples/scan/tr.txt")

    def verify(code):
        r = subprocess.run(
            ["node", "scripts/scan.cjs", "verify", "tr", text, panel, saved],
            capture_output=True,
            check=False,
        )
        assert r.returncode == code, (r.stdout, r.stderr)

    def save(code):
        with p.expect_download() as dl:
            p.click("#exportScan")
        dl.value.save_as(saved)
        verify(code)
        return json.loads(saved.read_bytes())

    assert p.locator("#markedText button").count() == 2
    assert p.input_value("#scanOp") == "eq"
    assert p.is_hidden("#scanResult")
    p.click("#bindNumber")
    assert p.is_visible("#scanError")
    p.select_option("#scanFormula", "announced")
    p.click("#bindNumber")
    assert "2025-07-03" in p.inner_text("#scanLoss")
    p.select_option("#scanOp", "ge")
    assert p.is_hidden("#scanResult") and p.is_disabled("#exportScan")
    p.click("#markedText button:first-child")
    save(1)
    p.click("#nextPending")
    assert p.input_value("#scanOp") == "gt"
    p.select_option("#scanFormula", "announced")
    p.click("#bindNumber")
    assert "2025-08-01" in p.inner_text("#scanLoss")
    p.click("#scanStudio")
    p.frame_locator("#studio").locator('#detail:has-text("130000")').wait_for()
    p.click("#back")
    with p.expect_download() as brief:
        p.click("#briefSave")
    content = brief.value.path().read_text(encoding="utf8")
    assert content.count("Mayısta") == 1 and "Piyasa" not in content
    assert "payroll = 139000" in content and "payroll > 130000" in content
    assert "2025-07-03" in content and "2025-08-01" in content
    packet = save(0)
    assert "Mayısta" not in saved.read_text(encoding="utf8")
    assert all(row["result"]["review"] for row in packet["entries"])
    good = saved.read_bytes()
    saved.write_bytes(good.replace(b'"139000"', b'"149000"'))
    verify(2)
    p.set_input_files("#scanFile", saved)
    p.wait_for_selector('#scanError:has-text("differ")')
    assert "2 checked" in p.inner_text("#scanProgress")
    saved.write_bytes(good)
    p.click("#resetNumber")
    p.select_option("#skipReason", "context")
    p.click("#skipNumber")
    assert "1 skipped" in p.inner_text("#scanProgress")
    p.once("dialog", lambda dialog: dialog.accept())
    p.set_input_files("#scanFile", saved)
    p.wait_for_selector('#scanProgress:has-text("2 checked")')
    p.select_option("#scanFilter", "pending")
    assert p.locator("#scanRows button").count() == 0
    p.select_option("#scanFilter", "review")
    assert p.locator("#scanRows button").count() == 2
    for w in (1440, 1024, 861, 820, 430, 390, 360, 320):
        p.set_viewport_size({"width": w, "height": 970})
        assert p.evaluate("document.body.scrollWidth") <= w
    p.click("#editScan")
    assert p.evaluate("document.body.scrollWidth") <= 320
    p.set_viewport_size({"width": 1340, "height": 940})
    p.click("#sampleEN")
    p.click("#runScan")
    p.wait_for_selector('#scanToken:has-text("2.5")')
    assert p.locator('#scanFormula option[value="prices"]').count() == 0
    p.select_option("#scanFormula", "sales_gap")
    p.click("#bindNumber")
    assert "2 reversals" in p.inner_text("#scanImpact")
    p.click("#editScan")
    p.set_input_files("#panelFile", panel)
    p.wait_for_selector("#scanner:not([inert])")
    p.select_option("#scanLocale", "tr")
    custom = tmp / "İnceleme.md"
    custom.write_bytes(b'<img src="http://example.invalid/no">\r\n139 bin ve %2,5')
    p.set_input_files("#draftFile", custom)
    p.wait_for_selector("#scanner:not([inert])")
    p.once("dialog", lambda dialog: dialog.accept())
    p.click("#runScan")
    p.wait_for_selector('#scanToken:has-text("139 bin")')
    assert p.locator("#markedText img").count() == 0
    p.click("#nextNum")
    assert p.is_hidden("#selection") and "No matching" in p.inner_text("#scanReading")
    p.set_input_files("#scanFile", saved)
    p.wait_for_selector('#scanError:has-text("text_sha256")')
    p.click("#proseLab summary")
    p.click("#labRun")
    assert (
        p.locator("#labStats td").all_inner_texts()
        == ["24/24", "24/24", "0", "12/12"] * 2
    )
    p.click("#editScan")
    p.click("#sampleMixed")
    p.click("#runScan")
    p.wait_for_selector('#cautionTitle:has-text("Date or time")')
    p.select_option("#scanFilter", "caution")
    assert p.locator("#scanRows button").count() == 4
    p.click("#markedText button:nth-of-type(3)")
    p.select_option("#numberFormat", "en")
    p.click("#suggestFormula")
    assert p.input_value("#scanFormula") == "output"
    p.select_option("#scanOp", "eq")
    p.click("#bindNumber")
    p.wait_for_selector('#scanError:has-text("decrease")')
    p.select_option("#direction", "negative")
    p.click("#bindNumber")
    p.wait_for_selector('#scanDates:has-text("supported")')
    with p.expect_download() as dl:
        p.click("#exportScan")
    mixed = dl.value.path()
    packet = json.loads(mixed.read_bytes())
    assert packet["entries"][2]["result"]["threshold"] == "-0.2"
    r = subprocess.run(
        [
            "node",
            "scripts/scan.cjs",
            "verify",
            "tr",
            "examples/scan/mixed.txt",
            "examples/us-brief/panel.json",
            mixed,
        ],
        capture_output=True,
        check=False,
    )
    assert r.returncode == 1 and json.loads(r.stdout)["checked"] == 1, r.stderr
    p.click("#markedText button:last-child")
    assert (
        p.is_hidden("#selection") and p.inner_text("#cautionTitle") == "Approximation"
    )
    p.set_input_files("#scanFile", mixed)
    p.wait_for_selector('#scanProgress:has-text("1 checked")')
    p.click("#markedText button:nth-of-type(3)")
    assert (
        p.input_value("#numberFormat") == "en"
        and p.input_value("#direction") == "negative"
    )
    for w in (1280, 820, 390, 320):
        p.set_viewport_size({"width": w, "height": 940})
        assert p.evaluate("document.body.scrollWidth") <= w
    p.click("#scanBack")
    p.click("#reviewStart")
    p.wait_for_selector("#reviewForm")
    assert p.locator("#reviewList button").count() == 5
    assert not issues, issues


if __name__ == "__main__":
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        check(browser.new_page(), Path(tmp))
        browser.close()
    print(
        "Offline prose, eight widths, Studio, Node verification, input rejection and strict review isolation passed"
    )
