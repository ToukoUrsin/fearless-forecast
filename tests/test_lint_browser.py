import json
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

import pytest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
FIXTURE = ROOT / "tests" / "fixtures" / "lint_lyon.json"


def test_linter_at_phone_and_desktop_and_capture_screenshots():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    index = {"series": [{"id": "3000378", "date": "2026-10-03", "league": "LCS", "event": "LCS 2026 Split 3",
                          "teams": ["Cloud9 Kia", "LYON"], "games": 4}], "fearless": {"rules": {"LCS": "both"}}}
    facts = json.loads(FIXTURE.read_text())
    numbers = {"lint": {"team_games": 120, "series": 60, "methods": {
        "repeat_ban": {"warned": 5, "came_true": 3, "precision": 60.0},
        "meta": {"warned": 5, "came_true": 2, "precision": 40.0}}}}

    api_calls = 0

    def handle(route):
        nonlocal api_calls
        request = route.request
        path = urlparse(request.url).path
        if path == "/api/lint":
            api_calls += 1
            if api_calls == 1:
                return route.fulfill(status=503, content_type="application/json", body='{"error":"offline"}')
            return route.fulfill(content_type="application/json", body=json.dumps({
                "series": "3000378", "summary": {"errors": 0, "warnings": 0, "info": 0}, "diagnostics": []}))
        if path == "/data/lint/index.json":
            return route.fulfill(content_type="application/json", body=json.dumps(index))
        if path == "/data/lint/3000378.json":
            return route.fulfill(content_type="application/json", body=json.dumps(facts))
        if path == "/data/numbers.json":
            return route.fulfill(content_type="application/json", body=json.dumps(numbers))
        name = unquote(path.lstrip("/")) or "index.html"
        file = (WEB / name).resolve()
        if not file.is_relative_to(WEB) or not file.is_file():
            return route.fulfill(status=404, body="not found")
        return route.fulfill(path=file)

    shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build"))
    shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch(headless=True)
        except Exception as error:
            pytest.skip(f"Headless Chromium is unavailable: {error}")
        page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        page.route("**/*", handle)
        page.goto("http://fearless.test/#lint", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        page.get_by_text("Server check unavailable", exact=False).wait_for()
        assert page.locator("#lint-series").input_value() == "3000378"
        assert page.locator(".lint-status").inner_text() == "Plan builds: 0 errors, 1 warning"
        assert page.locator(".lint-status").evaluate("node => node.classList.contains('has-warnings')")
        assert page.locator(".lint-hero").inner_text().startswith(
            "LYON banned Vi in games 1 and 2. Your game 3 plan still has Vi.")
        assert page.locator(".lint-hero-fixes .lint-fix").count() == 2
        assert page.locator(".lint-measure").inner_text() == (
            "Repeat-ban warnings came true 3 of 5; a meta ban list of the same size: 2. See Proof")
        assert page.locator(".lint-measure a").get_attribute("href") == "#proof"
        assert page.locator(".lint-mark.is-warning").count() == 1
        assert page.evaluate("document.documentElement.scrollWidth <= 390")
        page.screenshot(path=str(shots / "lint-390.png"), full_page=True)

        page.set_viewport_size({"width": 1440, "height": 900})
        assert page.evaluate("document.documentElement.scrollWidth <= 1440")
        assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
        page.screenshot(path=str(shots / "lint-1440.png"), full_page=True)
        page.set_viewport_size({"width": 1920, "height": 1080})
        assert page.evaluate("document.documentElement.scrollWidth <= 1920")
        assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
        page.screenshot(path=str(shots / "lint-1920.png"), full_page=True)
        page.set_viewport_size({"width": 1440, "height": 900})
        page.locator(".lint-hero-fixes").get_by_role("button", name="Swap to Viego (Cloud9's jungle, 8 games)").click()
        page.get_by_text("Plan builds: 0 errors, 0 warnings.", exact=True).wait_for()
        assert page.locator(".lint-status").evaluate("node => node.classList.contains('is-clean')")
        assert page.locator(".lint-mark.is-warning").count() == 0
        row = page.locator(".lint-game").first.element_handle()
        page.wait_for_timeout(450)
        assert row.evaluate("node => node.isSameNode(document.querySelector('.lint-game'))")
        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_text("Game 3: LYON banned Vi again.", exact=True).wait_for()
        page.get_by_text("✓ Re-banned", exact=True).wait_for()
        page.screenshot(path=str(shots / "lint-played.png"), full_page=True)
        browser.close()