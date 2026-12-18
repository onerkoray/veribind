"""Browser coverage for the dashboard, Studio handoff and shared navigation."""

import csv
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def run(page, tmp):
    errors = []
    remote = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on(
        "request",
        lambda req: remote.append(req.url) if req.url.startswith("http") else None,
    )
    page.set_default_timeout(6000)
    page.goto(Path("dist/home.html").resolve().as_uri())
    page.wait_for_selector("#plot svg")
    assert page.locator("#stats b").all_inner_texts() == ["50", "21", "29", "4"]
    assert page.locator("html").get_attribute("data-theme") == "dark"
    page.click("#theme")
    assert page.locator("html").get_attribute("data-theme") == "light"
    page.click("#missed")
    assert page.locator("#list button").count() == 4
    page.click("[data-group=estat]")
    assert page.locator("#list button").count() == 31
    page.select_option("#period", "2026-Q2")
    assert page.locator("#list button").count() == 5
    page.click("[data-outcome=indeterminate]")
    assert page.locator("#list button").count() == 1
    page.click("#editions button:first-child")
    assert "Insufficient" in page.inner_text("#outcome")
    page.click("#copyView")
    url = page.input_value("#linkValue")
    page.click("#linkbox .close")
    page.goto(url)
    page.reload()
    page.wait_for_selector("#plot svg")
    assert "Insufficient" in page.inner_text("#outcome")
    assert page.locator("#list button").count() == 1
    page.click("#reset")
    page.keyboard.press("/")
    assert page.evaluate("document.activeElement.id") == "search"
    page.fill("#search", "nothing-here")
    assert page.is_visible("#empty") and page.is_disabled("#download")
    page.fill("#search", "sales_gap")
    page.locator("#slider").fill("28")
    with page.expect_download() as event:
        page.click("#download")
    path = Path(tmp) / "rows.csv"
    event.value.save_as(path)
    with path.open() as src:
        [row] = list(csv.DictReader(src))
    assert row["case"] == "us/sales_gap" and row["threshold"] == "2.5"
    page.click("#evidence .launch")
    frame = page.frame_locator("#studio")
    frame.locator("#scenario:text('Edited scenario')").wait_for()
    assert "2.8" in frame.locator("#detail").inner_text()
    assert frame.locator("html").get_attribute("data-theme") == "light"
    frame.locator("#theme").click()
    page.click("#back")
    page.wait_for_selector("html[data-theme=dark]")
    page.click("[data-view=bench]")
    frame.locator("#bench:has-text('50 of 50 cases')").wait_for()
    page.click("#back")
    page.click("#teamLink")
    assert page.locator("#desk").get_attribute("href") == "http://127.0.0.1:8080/team"
    page.keyboard.press("Escape")
    page.click("#guideLink")
    assert page.locator("#related a").count() == 4
    page.keyboard.press("Escape")
    page.click("#reset")
    for width in (1440, 1150, 1024, 912, 820, 768, 600, 430, 390, 360, 320):
        page.set_viewport_size({"width": width, "height": 840})
        page.wait_for_timeout(65)
        assert page.evaluate("document.body.scrollWidth") <= width, width
        assert page.evaluate(
            "document.querySelector('.vb-bar nav').scrollWidth <= document.querySelector('.vb-bar nav').clientWidth+1"
        ), width
    page.click(".kd-family summary")
    assert page.locator(".kd-family nav a").count() >= 6
    assert page.evaluate("document.body.scrollWidth") <= 320
    page.keyboard.press("Escape")
    assert not page.is_visible(".kd-family nav")
    counts = page.evaluate("""() => {
      let total = 0;
      for (const f of allRows) {
        select(f);
        for (let i = 0; i < f.timeline.length; i++) {
          chosen = i;
          draw();
          const content = $('math').textContent + $('plot').innerHTML + $('operands').innerHTML;
          if (!document.querySelector('#plot svg') || /undefined|NaN/.test(content))
            throw Error(f.key);
          total++;
        }
      }
      return [allRows.length, total];
    }""")
    assert counts == [50, 123], counts
    assert not errors and not remote, (errors, remote)


if __name__ == "__main__":
    with sync_playwright() as pw, TemporaryDirectory() as tmp:
        b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        run(b.new_page(color_scheme="dark"), tmp)
        b.close()
        print(
            "Dashboard filters, CSV, share link, theme, Studio handoff and 11 viewports passed"
        )
