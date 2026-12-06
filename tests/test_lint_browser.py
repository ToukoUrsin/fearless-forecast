import json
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

    def handle(route):
        request = route.request
        path = urlparse(request.url).path
        if path == "/api/lint":
            return route.fulfill(status=503, content_type="application/json", body='{"error":"offline"}')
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

    shots = ROOT / "build"
    shots.mkdir(exist_ok=True)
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
        assert page.locator(".lint-measure").inner_text() == (
            "On 2026 games 2+, repeat bans came true 3 of 5 warnings; a meta list of the same size was right 2 of 5.")
        assert page.locator(".lint-mark.is-warning").count() == 1
        assert page.evaluate("document.documentElement.scrollWidth <= 390")
        page.screenshot(path=str(shots / "lint-390.png"), full_page=True)

        page.set_viewport_size({"width": 1440, "height": 1000})
        assert page.evaluate("document.documentElement.scrollWidth <= 1440")
        page.screenshot(path=str(shots / "lint-1440.png"), full_page=True)
        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_text("✓ Re-banned", exact=True).wait_for()
        page.screenshot(path=str(shots / "lint-played.png"), full_page=True)
        browser.close()