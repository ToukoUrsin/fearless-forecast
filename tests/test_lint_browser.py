import json
import os
from copy import deepcopy
from pathlib import Path
from urllib.parse import unquote, urlparse

import pytest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
FIXTURE = ROOT / "tests" / "fixtures" / "lint_lyon.json"
SERIES_FIXTURE = ROOT / "tests" / "fixtures" / "series_c9_sample.json"


def test_linter_at_phone_and_desktop_and_capture_screenshots():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    index = {"series": [
        {"id": "3000499", "date": "2026-10-12", "league": "LCS", "event": "LCS 2026 Split 3",
         "teams": ["LYON", "Cloud9 Kia"], "games": 4, "best_of": 5},
        {"id": "3000378", "date": "2026-10-03", "league": "LCS", "event": "LCS 2026 Split 3",
         "teams": ["LYON", "Cloud9 Kia"], "games": 4, "best_of": 5},
    ], "fearless": {"rules": {"LCS": "both"}}}
    facts = json.loads(FIXTURE.read_text())
    facts["teams"].reverse()
    lyon = next(team for team in facts["games"][0]["teams"] if team["id"] == "lyon")
    lyon["picks"].append(
        {"champion": "Skarner", "role": "top"})
    facts["champions"].append("Skarner")
    second_facts = deepcopy(facts)
    second_facts["id"] = "3000499"
    second_facts["date"] = "2026-10-12"
    series_index = [{"series_id": "900100", "date": "2026-09-01", "games_played": 3,
                     "teams": ["Cloud9 Kia", "Rival Five"]},
                    {"series_id": "900200", "date": "2026-10-01", "games_played": 3,
                     "teams": ["Cloud9 Kia", "Rival Five"]}]
    series_doc = json.loads(SERIES_FIXTURE.read_text())
    series_doc["games"].append(deepcopy(series_doc["games"][-1]))
    series_doc["games"][-1]["number"] = 5
    series_doc["games"][-1]["played"] = False
    for team in series_doc["games"][-1]["teams"]:
        team["real_picks"] = []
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
        if path == "/data/lint/3000499.json":
            return route.fulfill(content_type="application/json", body=json.dumps(second_facts))
        if path == "/data/forecast_index.json":
            return route.fulfill(content_type="application/json", body=json.dumps(series_index))
        if path in {"/data/forecast/900100.json", "/data/forecast/900200.json"}:
            doc = deepcopy(series_doc)
            doc["series_id"] = path.rsplit("/", 1)[-1].removesuffix(".json")
            return route.fulfill(content_type="application/json", body=json.dumps(doc))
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
        assert page.locator("[data-screen=lint] .screen-meta").inner_text().startswith("Cloud9 Kia vs LYON")
        evidence = page.locator(".lint-evidence a").first
        assert evidence.inner_text() == "G1 ban 1"
        assert evidence.get_attribute("href") == "#replay?series=3000378&game=1&step=1"
        current = page.locator(".lint-game.is-current")
        source_head = page.locator(".lint-source-head")
        game_four = page.locator(".lint-game").nth(3)
        assert current.evaluate("node => node.getBoundingClientRect().bottom") < source_head.evaluate(
            "node => node.getBoundingClientRect().top") < game_four.evaluate("node => node.getBoundingClientRect().top")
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
        page.set_viewport_size({"width": 1477, "height": 830})
        planned = page.locator(".lint-text").input_value()
        page.locator(".lint-text").fill(planned.replace("game 4\n", "game 4\njungle: Skarner\n", 1))
        fearless = page.locator('.lint-diagnostic[data-code="FEARLESS"]')
        fearless.get_by_text("already picked by", exact=False).wait_for()
        repeated = page.locator('.lint-diagnostic[data-code="REPEAT_BAN"]')
        assert fearless.evaluate("node => node.getBoundingClientRect().top") < repeated.evaluate(
            "node => node.getBoundingClientRect().top")
        message = fearless.locator("p", has_text="already picked by")
        bounds = message.evaluate("node => { const {top, bottom} = node.getBoundingClientRect(); return {top, bottom}; }")
        assert 0 <= bounds["top"] and bounds["bottom"] <= 830, bounds
        assert page.evaluate("scrollY") == 0
        assert page.locator(".lint-source-col").evaluate("node => node.scrollTop") == 0
        page.screenshot(path=str(shots / "lint-diagnostics-1477.png"), full_page=True)
        page.locator('.lint-game[data-game="4"]').evaluate("node => node.scrollIntoView({block: 'start'})")
        page.locator('.lint-game[data-game="4"] .lint-role[data-role="jungle"] .lint-badge').click()
        assert fearless.evaluate("node => node.classList.contains('is-flash')")
        page.wait_for_function("""() => {
          const node = document.querySelector('.lint-diagnostic[data-code="FEARLESS"] p');
          const {top, bottom} = node.getBoundingClientRect();
          return top >= 0 && bottom <= innerHeight;
        }""")
        page.locator("#lint-game").select_option("3")
        page.set_viewport_size({"width": 1440, "height": 900})
        planned = page.locator(".lint-text").input_value()
        assert "game 1 # played · real draft" in planned
        edited = planned.replace("top: Gnar", "top: UnknownChamp")
        page.locator(".lint-text").fill(edited)
        page.get_by_text("Played game lines and the header come from the real draft; edits were restored.", exact=True).wait_for()
        restored = page.locator(".lint-text").input_value()
        assert "top: Gnar" in restored and "game 3\njungle: Vi\nmid: Seraphine" in restored
        assert page.locator('.lint-diagnostic[data-code="UNKNOWN_CHAMPION"]').count() == 0

        jungle = page.locator('.lint-game').nth(3).locator('.lint-role[data-role="jungle"] .lint-role-pick')
        jungle.click()
        picker = page.locator('.lint-game').nth(3).locator('.lint-pool-search')
        picker.fill("Gnar")
        gone = page.locator('.lint-option.is-burned').filter(has_text="gone · G1")
        gone.wait_for()
        assert gone.is_disabled()
        picker.fill("Wuk")
        picker.press("Enter")
        assert page.locator('.lint-game').nth(3).locator('.lint-role[data-role="jungle"] .tile').inner_text() == "Wukong"

        plan = page.locator(".lint-text").input_value().replace("mid: Seraphine", "mid: Yone")
        page.locator(".lint-text").fill(plan)
        assert "mid: Yone" in page.locator(".lint-text").input_value()
        page.locator(".lint-hero-fixes").get_by_role("button", name="Swap to Viego (Cloud9's jungle, 8 games)").click()
        page.get_by_text("Plan builds: 0 errors, 0 warnings.", exact=True).wait_for()
        assert page.locator(".lint-status").evaluate("node => node.classList.contains('is-clean')")
        assert page.locator(".lint-mark.is-warning").count() == 0
        row = page.locator(".lint-game").first.element_handle()
        page.wait_for_timeout(450)
        assert row.evaluate("node => node.isSameNode(document.querySelector('.lint-game'))")
        page.get_by_role("button", name="Play the next real game").click()
        page.locator('.lint-game[data-game="3"] .lint-game-results').get_by_text(
            "Vi re-banned by LYON, you swapped it out.", exact=True).wait_for()
        page.get_by_role("heading", name="Plan for game 4").wait_for()
        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_role("heading", name="Plan for game 5").wait_for()
        assert page.get_by_role("button", name="No more games").is_disabled()
        page.get_by_text("1 of 1 repeat-ban warnings came true. No more games.", exact=True).wait_for()
        page.screenshot(path=str(shots / "lint-played.png"), full_page=True)

        plan_before_reload = page.locator(".lint-text").input_value()
        page.reload(wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 5").wait_for()
        assert page.locator(".lint-text").input_value() == plan_before_reload
        page.locator("#lint-series").select_option("3000499")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator("#lint-series").input_value() == "3000499"
        page.go_back()
        page.get_by_role("heading", name="Plan for game 5").wait_for()
        assert page.locator("#lint-series").input_value() == "3000378"

        page.get_by_role("link", name="Series", exact=True).click()
        page.get_by_role("heading", name="Before game 1: the rest of the series").wait_for()
        assert page.locator("#series-picker option").first.get_attribute("value") == "900200"
        figures = page.locator(".tally .tally-n").all_inner_texts()
        assert figures[1] == "15" and figures[1] != "0"
        assert "0 of 3 played games checked" in page.locator(".tally-note").inner_text()
        game_five = page.locator(".prep-title", has_text="Game 5")
        assert game_five.evaluate("node => getComputedStyle(node).whiteSpace") == "nowrap"
        assert game_five.evaluate("node => node.getBoundingClientRect().height <= 24")
        browser.close()