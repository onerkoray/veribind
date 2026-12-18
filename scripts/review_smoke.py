"""Real files, local review decisions and independent command-line replay."""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def test(p, tmp):
    base = tmp / "bulletin"
    shutil.copytree("examples/us-brief", base)
    panel, brief, labor = [base / x for x in ("panel.json", "brief.md", "labor.md")]
    check = tmp / "review.json"
    files = [panel, brief, labor]
    cmd = [sys.executable, "scripts/review.py", panel]

    def verify(code):
        proc = subprocess.run([*cmd, "--check", check], capture_output=True)
        assert proc.returncode == code, (proc.stderr, proc.stdout)

    def save(code):
        with p.expect_download() as dl:
            p.click("#saveCheck")
        dl.value.save_as(check)
        verify(code)

    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "request",
        lambda req: errors.append(req.url) if req.url.startswith("http") else None,
    )
    p.set_default_timeout(6000)
    p.goto(Path(os.getenv("VB_HOME", "dist/home.html")).resolve().as_uri())
    p.click("#reviewStart")
    p.wait_for_selector("#reviewForm")
    assert p.locator("#reviewList button").count() == 5
    assert p.locator("#documentList span").count() == 2
    save(1)
    blank = json.loads(check.read_bytes())
    assert blank == json.loads(subprocess.check_output([*cmd, "--new"]))
    if Path("target/release/veribind").is_file():
        assert blank == json.loads(
            subprocess.check_output([*cmd, "--new", "--bin", "target/release/veribind"])
        )
    p.select_option("#disposition", "reviewed")
    p.click("#record")
    assert p.is_visible("#reviewError")
    p.fill("#editorNote", 'Checked the release "A:B" · Türkçe')
    p.click("#record")
    assert p.inner_text("#anchor") == "brief.md · L6 · EN"
    p.click("#inspectClaim")
    p.frame_locator("#studio").locator(
        "#detail:has-text('Private final sales')"
    ).wait_for()
    p.click("#back")
    p.fill("#editorNote", "Ask the editor about June.")
    p.select_option("#disposition", "escalated")
    p.click("#record")
    save(1)
    assert (
        json.loads(check.read_bytes())["decisions"]["sales_gap"]["status"]
        == "escalated"
    )
    p.click("#reviewBack")
    p.click("#reviewStart")
    p.click("#newReview")
    p.set_input_files("#batch", [panel, brief])
    p.wait_for_selector('#reviewError:has-text("Missing document")')
    original = brief.read_bytes()
    brief.write_bytes(original.replace(b"at least 2.5", b"at least 2.6"))
    p.set_input_files("#batch", files)
    p.wait_for_selector('#reviewError:has-text("Sentence mismatch")')
    verify(2)
    brief.write_bytes(original + b"\n")
    verify(2)
    p.set_input_files("#batch", files)
    p.wait_for_selector("#importBox", state="hidden")
    p.set_input_files("#checkFile", check)
    p.wait_for_selector('#reviewError:has-text("digest mismatch")')
    assert p.input_value("#editorNote") == ""
    brief.write_bytes(original)
    p.set_input_files("#batch", files)
    p.wait_for_selector("#reviewError", state="hidden")
    p.wait_for_selector("#reviewBody:not([inert])")
    p.set_input_files("#checkFile", check)
    p.wait_for_selector('#reviewState:has-text("restored")')
    assert p.input_value("#editorNote").endswith("Türkçe")
    p.select_option("#queueMode", "pending")
    for i in range(4):
        assert p.locator("#reviewList button").count() == 4 - i
        p.fill("#editorNote", "Confirmed the change.")
        p.select_option("#disposition", "reviewed")
        p.click("#record")
    assert p.is_hidden("#reviewDetail")
    save(0)
    p.select_option("#queueMode", "all")
    assert p.locator("#reviewList button").count() == 9
    for width in (1440, 1024, 851, 768, 430, 390, 360, 320):
        p.set_viewport_size({"width": width, "height": 900})
        assert p.evaluate("document.body.scrollWidth") <= width, width
    good = check.read_text()
    panel.write_bytes(panel.read_bytes() + b"\n")
    verify(2)
    p.set_input_files("#batch", files)
    p.wait_for_selector('#progressLabel:has-text("0 of 5")')
    p.set_input_files("#checkFile", check)
    p.wait_for_selector('#reviewError:has-text("panel mismatch")')
    panel.write_bytes(panel.read_bytes()[:-1])
    p.set_input_files("#batch", files)
    p.wait_for_selector("#reviewError", state="hidden")
    p.wait_for_selector("#reviewBody:not([inert])")
    check.write_text(good.replace("{", '{"veribind_review":1,', 1))
    verify(2)
    p.set_input_files("#checkFile", check)
    p.wait_for_selector('#reviewError:has-text("Duplicate JSON")')
    malformed = json.loads(good)
    del malformed["decisions"]["sales_gap"]
    check.write_text(json.dumps(malformed))
    verify(2)
    p.set_input_files("#checkFile", check)
    p.wait_for_selector('#reviewError:has-text("list of flagged")')
    p.click("#trExample")
    p.wait_for_selector("#trSource")
    assert p.locator("#reviewList button").count() == 2
    assert "139.000 oldu." in p.inner_text("#quote")
    assert p.locator("#quote").get_attribute("lang") == "tr"
    assert p.locator("#history .reviewTag").all_text_contents() == [
        "Destekleniyor",
        "Desteklenmiyor",
        "Desteklenmiyor",
    ]
    p.locator("#reviewList button").nth(1).click()
    assert p.locator("#history .reviewTag").all_text_contents() == [
        "Destekleniyor",
        "Destekleniyor",
        "Desteklenmiyor",
    ]
    assert "130.000 eşiğini aştı." in p.inner_text("#quote")
    assert p.evaluate("document.body.scrollWidth") <= 320
    with p.expect_download() as dl:
        p.click("#saveCheck")
    dl.value.save_as(check)
    assert (
        subprocess.run(
            [
                sys.executable,
                "scripts/review.py",
                "examples/tr-bulten/panel.json",
                "--check",
                check,
            ]
        ).returncode
        == 1
    )
    mixed = json.loads(panel.read_bytes())
    mixed["claims"][0]["subject"] = "Büyüme farkı"
    mixed["claims"][0]["threshold"] = "3.25"
    mixed["claims"][3]["subject"] = "Reel büyüme"
    mixed["claims"][3]["threshold"] = "-0.25"
    panel.write_text(json.dumps(mixed, ensure_ascii=False), encoding="utf8")
    lines = brief.read_text(encoding="utf8").splitlines()
    lines[4] = "Büyüme farkı 3,25 yüzde puan eşiğinin altında kaldı."
    lines[7] = "* Reel büyüme %-0,25 eşiğinin altında kaldı."
    brief.write_bytes(("\r\n".join(lines) + "\r\n").encode())
    p.set_input_files("#batch", files)
    p.wait_for_selector('#quote:has-text("3,25 yüzde puan")')
    save(1)
    p.select_option("#queueMode", "all")
    p.locator('#reviewList button:has-text("Reel büyüme")').click()
    assert "%-0,25" in p.inner_text("#quote")
    brief.write_bytes(brief.read_bytes().replace(b"%-0,25", b"%-0.25"))
    p.set_input_files("#batch", files)
    p.wait_for_selector('#reviewError:has-text("Sentence mismatch")')
    verify(2)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        test(browser.new_page(), Path(tmp))
        browser.close()
    print(
        "Bulletin review, Studio, eight widths, checklist round trip and rejection cases passed"
    )
