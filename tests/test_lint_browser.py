import json
import os
import re
import shutil
import socket
import subprocess
import time
from copy import deepcopy
from pathlib import Path
from urllib.parse import unquote, urlparse

import pytest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
FIXTURE = ROOT / "tests" / "fixtures" / "lint_lyon.json"
SERIES_FIXTURE = ROOT / "tests" / "fixtures" / "series_c9_sample.json"


def type_plan(page, text):
    """One input event, like a user edit; fill() retries when the board rewrites played lines."""
    page.locator(".lint-text").evaluate(
        "(node, text) => { node.value = text; node.dispatchEvent(new InputEvent('input')); }", text)


def tiny_forecast(champions):
    """A hand-made model with no trees: the shortlist order decides, and LYON's ban habit puts Vi first."""
    zeros = [0] * len(champions)

    def team(team_id, name, banned):
        habit = {"bans": [5 if c == banned else 0 for c in champions], "picks": zeros, "banned_against": zeros}
        return {"id": team_id, "name": name, "banned_30d": zeros, "history": habit, "players": [
            {"id": f"{team_id}-1", "name": f"{name} One", "role": 0, "counts": zeros, "recent": zeros,
             "days_since": [999] * len(champions)}]}

    model = {"feature_names": [], "champions": champions, "shortlist": 8, "trees": [],
             "similarity": [[1 if i == j else 0 for j in range(len(champions))] for i in range(len(champions))]}
    teams = {"as_of": "2026-10-01", "champion_roles": [], "meta": {key: zeros for key in ("pick", "pres", "ban", "recent")},
             "teams": [team("c9", "Cloud9 Kia", ""), team("lyon", "LYON", "Vi")]}
    return model, teams


def next_doc(facts):
    """next.json for the board: Cloud9 Kia and LYON, whose mid has one pool champion (Orianna, 5 games) and who banned
    Vi in game 1 of both earlier series."""
    own = deepcopy(next(team for team in facts["teams"] if team["name"] == "Cloud9 Kia"))
    lyon = {"id": "lyon", "name": "LYON", "league": "LCS", "series": 2, "players": [
        {"id": "l-mid", "name": "Saint", "role": "mid", "pool": [{"champion": "Orianna", "games": 5}, {"champion": "Ahri", "games": 1}]},
        {"id": "l-top", "name": "Dhokla", "role": "top", "pool": [{"champion": "Jax", "games": 6}, {"champion": "Garen", "games": 4}]}],
        "habit": {"series": 2, "by_game": [{"game": 1, "games": 2, "bans": [{"champion": "Vi", "count": 2}]}]}}
    return {"id": "next", "date": "2026-10-13", "league": "LCS", "cloud9": own["id"], "champions": facts["champions"],
            "fearless": "both", "meta_bans": [], "teams": [own, lyon]}


RERANK_FEATURES = ["s_p1", "s_tot", "s_last", "s_gap", "n_earlier", "sheet_rank", "pre10", "pre10_p1", "meta", "own_pool",
                   "own_pool90", "own_role_hint", "t_pick10", "cand_owner_share"]
# One tree: a champion the opponent banned in phase 1 earlier in the series scores 1, the rest 0 (ties: the ban sheet).
TINY_RERANK = {"features": RERANK_FEATURES, "top": 5, "iterations": 1, "trees": [
    {"split_feature": 0, "threshold": 0.5, "decision_type": "<=", "default_left": True, "missing_type": "None",
     "left_child": {"leaf_value": 0}, "right_child": {"leaf_value": 1}}]}


def rerank_table(facts):
    """A rerank table (ff/ban_rerank.py's shape) for a series from the fixture: LYON banned Karma before the series,
    Rell is the meta ban and Cloud9 Kia's players own their fixture pools."""
    roles = {"top": 0, "jungle": 1, "mid": 2, "bot": 3, "support": 4}
    own = next(team for team in facts["teams"] if team["name"] == "Cloud9 Kia")
    players = [{"id": p["id"], "role": roles[p["role"]], "pool": {e["champion"]: e["games"] for e in p.get("pool", [])},
                "pool90": {}} for p in own["players"]]
    return {"series": facts["id"], "teams": {own["id"]: {"pre": {"bans": {}, "p1": {}}, "tpick": {}},
                                             "lyon": {"pre": {"bans": {"Karma": 3}, "p1": {"Karma": 2}}, "tpick": {}}},
            "games": {}, "latest": {"meta": {"counts": {"Rell": 4}, "games": 2}, "players": {own["id"]: players}}}


def make_handler(real_numbers=False, bo3=False, upcoming=False, habit=False, ended=False, phase2=False, rerank=False):
    """Without rerank the board has no ban reranker (it falls back to REPEAT_BAN and the ban habit); with it, the tiny
    one-tree reranker above."""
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
    if phase2:  # LYON also banned Akali in phase 2 of games 1 and 2 (as in the real 3 Oct series).
        facts["champions"].append("Akali")
        for game in facts["games"][:2]:
            next(team for team in game["teams"] if team["id"] == "lyon")["bans"].append({"champion": "Akali", "phase": 2})
    if ended:  # LYON wins games 3 and 4: the series ends 1-3 and never has a game 5.
        for game in facts["games"][2:]:
            game["winner"] = "lyon"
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
        "meta": {"warned": 5, "came_true": 2, "precision": 40.0}}},
        "test": {"bans": {"model": {"top5": 57.7}}}}
    if rerank:
        numbers["lint"]["ban_rerank"] = {"by_rank": [{"rank": r, "n": 494, "banned": b, "rate": round(100 * b / 494, 1)}
                                                     for r, b in ((1, 361), (2, 280), (3, 230), (4, 190), (5, 160))]}
    if real_numbers:
        numbers = json.loads((ROOT / "numbers.json").read_text())
        facts["pool_years"] = {"from": 2025, "to": 2026}
    third_facts = deepcopy(facts)
    third_facts.update({"id": "3000300", "date": "2026-09-20", "best_of": 3, "games": third_facts["games"][:2]})
    if bo3:
        index["series"].append({"id": "3000300", "date": "2026-09-20", "league": "LCS", "event": "LCS 2026 Split 3",
                                "teams": ["LYON", "Cloud9 Kia"], "games": 2, "best_of": 3})
    if habit:
        second_facts["opponent_habit"] = {"series": 3, "by_game": [{"game": g, "games": 3, "bans": [{"champion": "Karma", "count": 3}, {"champion": "Vi", "count": 2}]} for g in range(1, 6)]}
    upcoming_doc = next_doc(facts)
    if upcoming:
        index["next"] = [{"id": "lyon", "name": "LYON", "league": "LCS", "series": 2}]
    model, teams = tiny_forecast(facts["champions"])
    tables = {doc["id"]: rerank_table(doc) for doc in (facts, second_facts, third_facts)}

    def handle(route):
        request = route.request
        path = urlparse(request.url).path
        if path == "/api/lint":
            return route.fulfill(status=503, content_type="application/json", body='{"error":"offline"}')
        if path == "/data/lint/index.json":
            return route.fulfill(content_type="application/json", body=json.dumps(index))
        if path == "/data/lint/3000378.json":
            return route.fulfill(content_type="application/json", body=json.dumps(facts))
        if path == "/data/lint/3000300.json" and bo3:
            return route.fulfill(content_type="application/json", body=json.dumps(third_facts))
        if path == "/data/lint/next.json" and upcoming:
            return route.fulfill(content_type="application/json", body=json.dumps(upcoming_doc))
        if path == "/data/ban_rerank.json" or path.startswith("/data/lint/rerank/"):
            table = re.fullmatch(r"/data/lint/rerank/(\w+)\.json", path)
            if rerank and path == "/data/ban_rerank.json":
                return route.fulfill(content_type="application/json", body=json.dumps(TINY_RERANK))
            if rerank and table and table.group(1) in tables:
                return route.fulfill(content_type="application/json", body=json.dumps(tables[table.group(1)]))
            return route.fulfill(status=404, body="not found")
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
        if path == "/data/model.json":
            return route.fulfill(content_type="application/json", body=json.dumps(model))
        if path == "/data/teams.json":
            return route.fulfill(content_type="application/json", body=json.dumps(teams))
        if path.startswith("/data/snapshots/"):
            return route.fulfill(status=404, body="not found")
        name = unquote(path.lstrip("/")) or "index.html"
        file = (WEB / name).resolve()
        if not file.is_relative_to(WEB) or not file.is_file():
            return route.fulfill(status=404, body="not found")
        return route.fulfill(path=file)

    return handle


def launch(playwright):
    try:
        return playwright.chromium.launch(headless=True)
    except Exception as error:
        pytest.skip(f"Headless Chromium is unavailable: {error}")


def test_linter_keeps_state_across_tabs_hashes_and_keyboard():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    handle = make_handler()
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", handle)
        page.goto("http://fearless.test/", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator(".strap-long").inner_text().startswith(
            "Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, "
            "and how many champions each player has left.")
        intro = page.locator(".lint-intro")
        assert intro.get_by_role("link", name="download the plugin").get_attribute("href") == "/downloads/draft-linter.zip"
        assert "Bo5" in page.locator("#lint-series option").first.inner_text()

        page.locator(".lint-hero-fixes .lint-fix").first.click()
        page.locator(".lint-hero").get_by_text("No likely bans, repeat bans or Fearless conflicts in this plan.", exact=True).wait_for()
        swapped = page.locator(".lint-text").input_value()
        page.evaluate("location.hash = '#series'")
        page.get_by_role("heading", name="Before game 1: the rest of the series").wait_for()
        page.locator(".brand a").click()
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator(".lint-text").input_value() == swapped
        assert "null" not in page.url

        page.evaluate("location.hash = '#lint?series=3000378'")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator(".lint-text").input_value() == swapped and "null" not in page.url
        page.evaluate("location.hash = '#lint?series=3000378&game=1'")
        page.get_by_role("heading", name="Plan for game 1").wait_for()
        assert "game=1" in page.url and "null" not in page.url
        page.evaluate("location.hash = '#lint?series=9999'")
        page.get_by_text("Series 9999 was not found; opened the default series.", exact=False).wait_for()
        assert page.locator("#lint-series").input_value() == "3000378"

        page.locator("#lint-game").select_option("3")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator(".lint-marks").get_attribute("tabindex") == "-1"
        button = page.locator('.lint-game[data-game="4"] .lint-role[data-role="top"] .lint-role-pick')
        button.focus()
        page.keyboard.press("Enter")
        search = page.locator('.lint-game[data-game="4"] .lint-pool-search')
        assert search.evaluate("node => node === document.activeElement")
        search.fill("zzzz")
        page.get_by_text("No champion matches.", exact=True).wait_for()
        search.fill("Akshan")
        assert page.locator(".lint-option", has_text="Akshan").count() == 1
        page.keyboard.press("Escape")
        assert page.locator(".lint-picker").count() == 0
        assert page.evaluate("document.activeElement.matches('.lint-game[data-game=\"4\"] .lint-role[data-role=\"top\"] .lint-role-pick')")

        text = page.locator(".lint-text").input_value()
        type_plan(page, text.replace("game 3\n", "game 0\ntop: Jax\ngame 3\n", 1))
        kept = page.locator(".lint-text").input_value()
        assert "game 0\ntop: Jax\ngame 3\n" in kept
        page.locator('.lint-diagnostic[data-code="GAME_RANGE"]').wait_for()
        assert page.locator(".lint-edit-note").inner_text() == ""

        page.locator("#lint-series").select_option("3000499")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        page.locator("#lint-series").select_option("3000378")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator(".lint-text").input_value() == kept

        big = "series 3000378 # played through 2\n" + "\n".join(["# note"] * 250)
        type_plan(page, big)
        page.get_by_text("Plan is limited to 200 lines and 20 KB.", exact=True).wait_for()
        assert "plan=" not in page.url or len(page.url) < 6000

        page.set_viewport_size({"width": 430, "height": 900})
        type_plan(page, kept)
        assert page.locator(".lint-editor").evaluate("node => node.getBoundingClientRect().width") > 300
        assert page.locator(".lint-game").first.evaluate("node => node.getBoundingClientRect().width") > 300
        browser.close()


def test_linter_at_phone_and_desktop_and_capture_screenshots():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    handle = make_handler()
    shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build"))
    shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = launch(playwright)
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
            "Repeat-ban warnings came true 3 of 5; the best simple list of the same size (meta ban list): 2. See Proof")
        assert page.locator(".lint-measure a").get_attribute("href") == "#proof"
        assert page.locator(".lint-mark.is-warning").count() == 1
        assert page.locator("[data-screen=lint] .screen-meta").inner_text().startswith("Cloud9 Kia vs LYON")
        evidence = page.locator(".lint-evidence a").first
        assert evidence.inner_text() == "G1 ban 1"
        assert evidence.get_attribute("href") == "#replay?series=3000378&game=1&step=1"
        top = "node => node.getBoundingClientRect().top"
        order = [page.locator("[data-screen=lint] .screen-meta").evaluate(top), page.locator(".lint-source-head").evaluate(top),
                 page.locator(".lint-editor").evaluate(top), page.locator(".lint-diagnostic-section").evaluate(top),
                 page.locator(".lint-game").first.evaluate(top), page.locator(".lint-game.is-current").evaluate(top)]
        assert order == sorted(order) and order[3] < order[4], order  # series header, plan text, diagnostics, boards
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
        page.locator(".lint-text").blur()
        page.evaluate("scrollTo(0, 0); document.querySelector('.lint-source-col').scrollTop = 0")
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
        type_plan(page, edited)
        page.get_by_text("Played game lines come from the real draft; edits were restored.", exact=True).wait_for()
        restored = page.locator(".lint-text").input_value()
        assert "top: Gnar" in restored and "game 3\njungle: Vi\nmid: Azir" in restored
        assert page.locator('.lint-diagnostic[data-code="UNKNOWN_CHAMPION"]').count() == 0

        jungle = page.locator('.lint-game').nth(3).locator('.lint-role[data-role="jungle"] .lint-role-pick')
        jungle.click()
        picker = page.locator('.lint-game').nth(3).locator('.lint-pool-search')
        picker.fill("Gnar")
        gone = page.locator('.lint-option.is-burned').filter(has_text="gone · G1")
        gone.wait_for()
        assert gone.is_disabled()
        picker.fill("Lee S")
        picker.press("Enter")
        assert page.locator('.lint-game').nth(3).locator('.lint-role[data-role="jungle"] .tile').inner_text() == "Lee Sin"

        plan = page.locator(".lint-text").input_value().replace("mid: Azir", "mid: Yone")
        page.locator(".lint-text").fill(plan)
        assert "mid: Yone" in page.locator(".lint-text").input_value()
        page.locator(".lint-hero-fixes").get_by_role("button", name="Swap to Viego (Cloud9's jungle, 8 games)").click()
        page.locator(".lint-hero").get_by_text("No likely bans, repeat bans or Fearless conflicts in this plan.", exact=True).wait_for()
        assert page.locator(".lint-status").inner_text() == "Plan builds: 0 errors, 0 warnings"
        assert page.locator(".lint-status").evaluate("node => node.classList.contains('is-clean')")
        assert page.locator(".lint-mark.is-warning").count() == 0
        row = page.locator(".lint-game").first.element_handle()
        page.wait_for_timeout(450)
        assert row.evaluate("node => node.isSameNode(document.querySelector('.lint-game'))")
        page.get_by_role("button", name="Play the next real game").click()
        page.locator('.lint-game[data-game="3"] .lint-game-results').get_by_text(
            "Vi re-banned by LYON, you swapped it out.", exact=True).wait_for()
        assert page.locator(".lint-hero-text").inner_text() == (
            "Game 3: LYON banned Vi again, you swapped it out. 1 of 1 ban warnings came true.")
        page.get_by_role("heading", name="Plan for game 4").wait_for()
        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_role("heading", name="No more real games: Cloud9 Kia 1–1 LYON").wait_for()
        assert page.locator(".lint-game.is-current").count() == 0
        ended = page.get_by_role("button", name="No more games")
        assert ended.is_disabled()
        colours = ended.evaluate("node => [getComputedStyle(node).color, getComputedStyle(node).backgroundColor]")
        assert colours[0] != colours[1] and colours[1] != "rgb(22, 21, 15)", colours
        page.get_by_text("1 of 1 ban warnings came true. No more games.", exact=True).wait_for()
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

        page.evaluate("location.hash = '#series'")
        page.get_by_role("heading", name="Before game 1: the rest of the series").wait_for()
        assert page.locator("#series-picker option").first.get_attribute("value") == "900200"
        figures = page.locator(".tally .tally-n").all_inner_texts()
        assert figures[1] == "15" and figures[1] != "0"
        assert "0 of 3 played games checked" in page.locator(".tally-note").inner_text()
        game_five = page.locator(".prep-title", has_text="Game 5")
        assert game_five.evaluate("node => getComputedStyle(node).whiteSpace") == "nowrap"
        assert game_five.evaluate("node => node.getBoundingClientRect().height <= 24")
        browser.close()

def test_linter_runway_forecast_history_and_one_product():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    handle = make_handler()
    shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build")) / "t22"
    shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 830})
        page.route("**/*", handle)
        page.goto("http://fearless.test/", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator(".brand").inner_text() == "Fearless Forecast: Draft Linter"
        assert page.locator(".strap-long").inner_text() == ("Check a best-of-five draft plan against what the opponent "
                                                            "already banned, what Fearless burns, and how many champions each player has left.")
        assert page.locator(".skip").inner_text() == "Skip to the board"
        assert page.locator(".nav a").all_text_contents() == ["Linter", "Proof"]

        # Without the ban reranker the board still works: no likely-ban list, REPEAT_BAN leads.
        assert page.locator(".lint-forecast:not(.lint-habit)").count() == 0
        assert page.locator('.lint-diagnostic[data-code="LIKELY_BAN"]').count() == 0
        runway = page.locator('.lint-game[data-game="3"] .lint-runway')
        assert "Blaber 3 left" in runway.inner_text()
        page.screenshot(path=str(shots / "lint-default-1440x830.png"), full_page=False)

        default = page.locator(".lint-text").input_value()
        page.locator(".lint-hero-fixes .lint-fix").first.click()
        page.locator(".lint-hero").get_by_text("No likely bans, repeat bans or Fearless conflicts in this plan.", exact=True).wait_for()
        page.go_back()
        page.locator(".lint-hero").get_by_text("LYON banned Vi in games 1 and 2.", exact=False).wait_for()
        assert page.locator(".lint-text").input_value() == default
        assert page.url.startswith("http://fearless.test/")
        page.locator("#lint-game").select_option("4")
        page.get_by_role("heading", name="Plan for game 4").wait_for()
        page.go_back()
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_role("heading", name="Plan for game 4").wait_for()
        page.go_back()
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.get_by_role("button", name="Play the next real game").is_enabled()
        assert page.locator(".lint-game-results").count() == 0

        planned = default.replace("jungle: Vi", "jungle: Viego").replace("game 4\n", "game 4\njungle: Sejuani\n", 1)
        type_plan(page, planned)
        warning = page.locator('.lint-diagnostic[data-code="POOL_RUNWAY"]')
        warning.get_by_text("If this plan holds, Blaber has 1 jungler left for game 5: Wukong (2 games).",
                            exact=False).wait_for()
        assert "Vi is repeat-banned; Viego, Sejuani, Skarner are used in games 1, 3 and 4." in warning.inner_text()
        assert page.locator('.lint-game[data-game="4"] .lint-role[data-role="jungle"] .lint-badge').inner_text() == "POOL_RUNWAY"
        assert page.locator(".lint-edit-note").inner_text() == ""
        assert page.locator(".lint-hero-text").inner_text().startswith("If this plan holds, Blaber has 1 jungler left")
        low = page.locator('.lint-game[data-game="5"] .lint-runway-player.is-low')
        assert low.inner_text() == "Blaber 1 left"
        page.locator(".lint-text").blur()
        page.evaluate("scrollTo(0, 0)")
        page.screenshot(path=str(shots / "lint-runway-1440x830.png"), full_page=False)
        page.set_viewport_size({"width": 1920, "height": 1080})
        page.screenshot(path=str(shots / "lint-runway-1920.png"), full_page=True)
        page.set_viewport_size({"width": 390, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= 390")
        page.screenshot(path=str(shots / "lint-runway-390.png"), full_page=True)

        type_plan(page, "")
        page.locator(".lint-hero").get_by_text("The plan is empty. Add a game line, or press Reset to the real series.", exact=True).wait_for()
        status = page.locator(".lint-status").inner_text()
        assert re.fullmatch(r"Plan (builds:|has) \d+ errors?, \d+ warnings?\. The plan is empty\. Add a game line, or press Reset to the real series\.", status), status
        assert page.locator(".lint-status").is_visible()
        page.get_by_role("button", name="Reset to the real series").click()
        assert page.locator(".lint-text").input_value().startswith("series 3000378 # played through 2")
        browser.close()


def test_one_product_fits_390_and_keeps_the_typed_text():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    numbers = json.loads((ROOT / "numbers.json").read_text())
    handle = make_handler(real_numbers=True, bo3=True)
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        page.route("**/*", handle)
        page.goto("http://fearless.test/#lint", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator(".nav a").all_text_contents() == ["Linter", "Proof"]
        assert page.locator(".lint-pool-note").inner_text() == (
            "Pools: stage games 2025-2026 with 2+ games. Add scrim pools with a pool line.")

        typed = "game 3\njungle: Vi\nmid: Zzzzz"
        type_plan(page, typed)
        # No series header: one PLAN_SYNTAX error with a fix that writes it, not a second NO_SERIES_STATE warning.
        page.locator('.lint-diagnostic[data-code="PLAN_SYNTAX"]').get_by_text("No series header", exact=False).wait_for()
        assert page.locator('.lint-diagnostic[data-code="NO_SERIES_STATE"]').count() == 0
        assert page.locator(".lint-text").input_value() == typed
        page.locator('.lint-diagnostic[data-code="UNKNOWN_CHAMPION"]').wait_for()
        status = page.locator(".lint-status").inner_text()
        assert re.fullmatch(r"Plan has \d+ errors?, \d+ warnings?", status), status
        page.get_by_role("button", name="Reset to the real series").click()
        assert page.locator(".lint-text").input_value().startswith("series 3000378 # played through 2")

        for screen, ready in (("lint", "Plan for game 3"), ("proof", "How often the checks come true"),
                              ("series", "Before game 1: the rest of the series")):
            page.evaluate(f"location.hash = '#{screen}'")
            page.get_by_role("heading", name=ready).wait_for()
            page.wait_for_timeout(200)
            width = page.evaluate("document.documentElement.scrollWidth")
            assert width <= 390, (screen, width)
            for right in page.locator(".nav a").evaluate_all("nodes => nodes.map((node) => node.getBoundingClientRect().right)"):
                assert right <= 390, (screen, right)

        page.evaluate("location.hash = '#proof'")
        repeat = numbers["lint"]["methods"]["repeat_ban"]
        assert page.locator("[data-screen=proof] .tally-n:not(.rerank-n)").first.inner_text() == f"{repeat['precision']:.1f}%"
        simple = {key: numbers["lint"]["methods"][key]["precision"] for key in ("meta", "own_last10", "union")}
        best = max(simple, key=simple.get)
        figures = page.locator("[data-screen=proof] .figures").all_inner_texts()
        assert any(f"{simple[best]:.1f}%" in block for block in figures), figures
        gap = numbers["lint"]["differences"][f"repeat_ban_vs_{best}"]
        assert f"+{gap['points']:.1f}" in page.locator("[data-screen=proof]").inner_text()
        runway = numbers["lint"]["runway"]
        table = page.locator(".proof-runway tbody tr")
        assert table.count() == 4
        assert table.first.locator("td").first.inner_text() == f"{runway['off_pool']:,} of {runway['warned']:,}"
        evidence = numbers["lint"].get("by_evidence") or []
        assert page.locator(".proof-evidence tbody tr").count() == len(evidence)
        rerank = numbers["lint"].get("ban_rerank")
        if rerank:
            five = rerank["by_k"]["5"]
            assert page.locator("[data-screen=proof] .tally-n").first.inner_text() == signed(
                five["differences"]["rerank_vs_sheet"]["recall_points"])
            block = page.locator(".proof-rerank").inner_text()
            assert f"{five['lists']['rerank']['recall']:.1f}%" in block and f"{five['lists']['sheet']['recall']:.1f}%" in block
        page.get_by_role("heading", name="Earlier work: the series forecast").wait_for()
        link = page.locator(".quiet-link a", has_text="Earlier work: the series forecast")
        assert link.get_attribute("href") == "#series"
        link.click()
        page.get_by_role("heading", name="Before game 1: the rest of the series").wait_for()

        page.evaluate("location.hash = '#lint?series=3000300'")
        page.wait_for_function("document.querySelector('.strap-long').textContent.includes('best-of-three')")
        assert "best-of-three" in page.locator(".strap-long").inner_text()
        assert "best-of-three" in page.locator(".strap-short").inner_text()
        browser.close()


def test_task25_board_markers_role_order_replan_defaults_and_bans():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", make_handler())
        page.goto("http://fearless.test/#lint", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert "game 3\njungle: Vi\nmid: Azir" in page.locator(".lint-text").input_value()

        # Picking on the board keeps role order: top goes above jungle.
        page.locator('.lint-game[data-game="3"] .lint-role[data-role="top"] .lint-role-pick').click()
        search = page.locator('.lint-game[data-game="3"] .lint-pool-search')
        search.fill("Renekton")
        search.press("Enter")
        page.wait_for_function("document.querySelector('.lint-text').value.includes('game 3\\ntop: Renekton\\njungle: Vi\\nmid: Azir')")

        # A ban on a champion Fearless already burned is a warning with better targets.
        text = page.locator(".lint-text").input_value()
        type_plan(page, text.replace("game 3\n", "game 3\nbans: Gnar\n", 1))
        wasted = page.locator('.lint-diagnostic[data-code="WASTED_BAN"]')
        wasted.get_by_text("Gnar is already out of this series for LYON", exact=False).wait_for()
        page.locator('.lint-game[data-game="3"] .lint-bans-row').get_by_text("Gnar", exact=True).wait_for()
        type_plan(page, text)

        # Played through more games than the series has is an error with a one-click fix.
        type_plan(page, text.replace("# played through 2", "# played through 5", 1))
        played = page.locator('.lint-diagnostic[data-code="PLAYED_THROUGH"]')
        played.get_by_text("Played through 5, but this series has 4 real games in the data", exact=False).wait_for()
        played.get_by_role("button", name="Use played through 4").click()
        page.wait_for_function("document.querySelector('.lint-text').value.startsWith('series 3000378 # played through 4')")
        type_plan(page, text)

        # Play the next real game twice: every played header carries the real-draft marker.
        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_role("heading", name="Plan for game 4").wait_for()
        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_role("heading", name="No more real games: Cloud9 Kia 1–1 LYON").wait_for()
        played_text = page.locator(".lint-text").input_value()
        for game in (1, 2, 3, 4):
            assert f"game {game} # played · real draft" in played_text, played_text

        # "Plan game" = Game 1 restarts the plan from game 1 with default picks and nothing played.
        page.reload(wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 5").wait_for()
        page.locator("#lint-game").select_option("1")
        page.get_by_role("heading", name="Plan for game 1").wait_for()
        restarted = page.locator(".lint-text").input_value()
        assert restarted.startswith("series 3000378 # played through 0"), restarted
        assert "# played · real draft" not in restarted
        # Auto-fill adds no diagnostic of its own: Yone is a meta ban. Before game 1 there is no likely-ban list (the ban
        # reranker needs an earlier game of the series), so the most-played champions stay in.
        assert "game 1\ntop: Gnar\njungle: Vi\nmid: Seraphine\nbot: Jinx\nsupport: Lulu" in restarted, restarted

        # Any other series opens with each Cloud9 Kia player's most-played champion still open.
        page.locator("#lint-series").select_option("3000499")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        default = page.locator(".lint-text").input_value()
        # Kai'Sa would leave Zven one bot champion (POOL_RUNWAY): the fill moves on.
        assert "game 3\ntop: Renekton\njungle: Viego\nmid: Seraphine\nbot: Varus\nsupport: Lulu" in default, default
        assert page.locator(".lint-status").inner_text() == "Plan builds: 0 errors, 0 warnings"
        browser.close()


def test_task25_ban_habit_stands_in_without_the_forecast_model():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", make_handler(habit=True))
        page.goto("http://fearless.test/#lint?series=3000499", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        for game in (3, 4, 5):
            panel = page.locator(f'.lint-game[data-game="{game}"] .lint-habit')
            panel.get_by_role("heading", name=f"LYON's first bans in game {game} of their earlier 2026 series").wait_for()
            assert panel.locator("li").first.inner_text().startswith("Karma")
            assert "3 of 3" in panel.locator("li").first.inner_text()
        browser.close()


def test_task25_next_series_mode_with_pressure_bans():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build")) / "t25"
    shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", make_handler(upcoming=True))
        page.goto("http://fearless.test/#lint", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator("label[for=lint-next]").text_content().strip() == "Next series vs"
        page.locator("#lint-next").select_option("lyon")
        page.get_by_role("heading", name="Plan for game 1").wait_for()
        text = page.locator(".lint-text").input_value()
        assert text.startswith("series next vs LYON\n"), text
        assert "upcoming series" in page.locator("[data-screen=lint] .screen-meta").inner_text()
        play = page.get_by_role("button", name="Upcoming: no real games yet")
        assert play.is_disabled()
        assert "series=next-lyon" in page.url

        row = page.locator('.lint-game[data-game="1"] .lint-pressure')
        row.get_by_text("mid Saint: 1 pool champion left", exact=False).wait_for()
        assert "Ban Orianna in game 1" in page.locator('.lint-diagnostic[data-code="PRESSURE_BAN"]').first.inner_text()
        page.screenshot(path=str(shots / "lint-next-1440.png"), full_page=True)
        row.get_by_role("button", name="Add Orianna to game 1 bans").click()
        page.wait_for_function("document.querySelector('.lint-text').value.includes('game 1\\nbans: Orianna')")
        assert page.locator('.lint-game[data-game="1"] .lint-pressure').count() == 0
        page.locator('.lint-game[data-game="1"] .lint-bans-row').get_by_text("Orianna", exact=True).wait_for()

        type_plan(page, page.locator(".lint-text").input_value().replace("series next vs LYON", "series next vs LYNO", 1))
        typo = page.locator('.lint-diagnostic[data-code="PLAN_SERIES"]')
        typo.get_by_text("No 2026 team called LYNO; did you mean LYON?", exact=True).wait_for()
        typo.get_by_role("button", name="Use LYON").click()
        page.wait_for_function("document.querySelector('.lint-text').value.startsWith('series next vs LYON')")

        page.locator("#lint-series").select_option("3000378")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator("#lint-next").input_value() == ""
        browser.close()


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def test_default_load_has_no_failed_requests_and_earlier_work_strip():
    """Against the real node server and the built web/data: the first load of / requests nothing that fails."""
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    node = shutil.which("node")
    if not node or not (WEB / "data" / "lint" / "index.json").is_file():
        pytest.skip("needs Node.js and the built web/data")
    port = free_port()
    server = subprocess.Popen([node, "deploy/server.mjs"], cwd=ROOT, env={**os.environ, "PORT": str(port)},
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.1)
        with sync_playwright() as playwright:
            browser = launch(playwright)
            for width, height in ((1440, 900), (390, 844)):
                page = browser.new_context(viewport={"width": width, "height": height}).new_page()
                failed = []
                page.on("response", lambda res: res.status >= 400 and failed.append(f"{res.status} {res.url}"))
                page.on("requestfailed", lambda req: failed.append(f"failed {req.url}"))
                page.on("console", lambda msg: msg.type == "error" and failed.append(f"console {msg.text}"))
                page.goto(f"http://127.0.0.1:{port}/", wait_until="networkidle")
                page.get_by_role("heading", name="Plan for game 3").wait_for()
                page.wait_for_timeout(500)
                assert failed == [], (width, failed)
                # Task 29: the demo opens on LIKELY_BAN for Vi, from the ban reranker via /api/lint.
                page.wait_for_function("document.querySelector('.lint-hero-text').textContent.startsWith('LYON likely bans Vi')")
                if width == 1440:
                    assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
                    page.locator('.lint-diagnostic[data-code="LIKELY_BAN"]').first.wait_for()
                strip = page.locator(".earlier-strip")
                assert strip.is_hidden()
                for screen in ("series", "replay", "plan"):
                    page.evaluate(f"location.hash = '#{screen}'")
                    strip.wait_for(state="visible")
                    assert strip.inner_text() == "Earlier work: the series forecast model, before the ban reranker. Back to the Linter"
                    assert strip.get_by_role("link", name="Back to the Linter").get_attribute("href") == "#lint"
                page.evaluate("location.hash = '#proof'")
                strip.wait_for(state="hidden")
                page.close()
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)


def test_task26_matchday_switch_record_and_warnings_from_hand_records():
    """Typing 'series next vs LYON' over a past series opens the upcoming series; 'Record game 1' marks it played and
    what is typed in for it (LYON's bans and picks) drives REPEAT_BAN and FEARLESS in game 2."""
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", make_handler(upcoming=True))
        page.goto("http://fearless.test/#lint", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        demo = page.locator(".lint-text").input_value()

        type_plan(page, "series next vs LYON played through 1\n\ngame 1\nmid: Azir\n\ngame 2")
        page.wait_for_function("location.hash.includes('series=next-lyon')")
        assert page.locator("#lint-next").input_value() == "lyon"
        assert page.locator(".lint-text").input_value().startswith("series next vs LYON played through 1\n")
        page.get_by_text("Opened the upcoming series vs LYON", exact=False).wait_for()
        # In an upcoming series 'played through 1' means game 1 was typed in by hand.
        page.locator('.lint-game[data-game="1"]').get_by_text("Played · recorded by hand", exact=True).wait_for()

        type_plan(page, "series next vs LYON\n\ngame 1\nmid: Azir\n\ngame 2")
        page.get_by_role("heading", name="Plan for game 1").wait_for()
        page.locator('.lint-game[data-game="1"]').get_by_role("button", name="Record game 1").click()
        page.get_by_role("heading", name="Plan for game 2").wait_for()
        text = page.locator(".lint-text").input_value()
        assert text == "series next vs LYON # played through 1\n\ngame 1 # played\nLYON bans: \nLYON picks: \nmid: Azir\n\ngame 2", text
        assert page.evaluate("document.activeElement.classList.contains('lint-text')")
        page.locator('.lint-game[data-game="1"]').get_by_text("Played · recorded by hand", exact=True).wait_for()
        # The written lines are still empty: one RECORD_INCOMPLETE warning on each.
        incomplete = page.locator('.lint-diagnostic[data-code="RECORD_INCOMPLETE"]')
        incomplete.first.wait_for()
        assert incomplete.count() == 2
        assert sorted(int(line) for line in incomplete.evaluate_all("(nodes) => nodes.map((node) => node.dataset.line)")) == [4, 5]

        filled = text.replace("LYON bans: ", "LYON bans: Vi, Ahri, Rakan, phase 2: Lulu").replace("LYON picks: ", "LYON picks: Orianna")
        type_plan(page, filled + "\njungle: Vi\nmid: Orianna")
        page.locator('.lint-diagnostic[data-code="FEARLESS"]').get_by_text("Orianna was already picked by LYON in game 1", exact=False).wait_for()
        page.locator('.lint-diagnostic[data-code="REPEAT_BAN"]').get_by_text("LYON banned Vi in 1 of 1 game", exact=False).wait_for()
        card = page.locator('.lint-game[data-game="1"]')
        assert "Recorded by hand: 4 bans, 2 picks" in card.inner_text()
        assert page.locator('.lint-diagnostic[data-code="RECORD_INCOMPLETE"]').count() == 0
        assert card.locator('.lint-role[data-role="mid"] .tile').inner_text() == "Azir"
        # Hand records stay editable: no read-only marks on game 1's lines.
        assert page.locator(".lint-readonly").count() == 0

        # The past series kept its own plan: the switch did not save the typed header over it.
        page.locator("#lint-series").select_option("3000378")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator(".lint-text").input_value() == demo
        browser.close()


def test_task26_typing_is_debounced_and_a_filled_plan_never_freezes_the_page():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", make_handler())
        page.goto("http://fearless.test/#lint", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        plan = ("series 3000378 # played through 2\n\ngame 3\ntop: Renekton\njungle: Viego\nmid: Azir\nbot: Ezreal\nsupport: Rakan\n\n"
                "game 4\ntop: Jax\njungle: Sejuani\nmid: Taliyah\nbot: Kai'Sa\nsupport: Nautilus\n\n"
                "game 5\ntop: Garen\njungle: Skarner\nmid: Ahri\nbot: Ezreal\nsupport: Lulu")
        started = time.monotonic()
        page.locator(".lint-text").fill(plan)
        assert page.evaluate("1 + 1") == 2
        assert time.monotonic() - started < 2, time.monotonic() - started
        page.locator('.lint-diagnostic[data-code="DUPLICATE_PICK"]').wait_for()

        # One lint per burst of typing: count re-renders of the diagnostics list while typing 12 characters.
        page.evaluate("""() => {
            window.__renders = 0;
            new MutationObserver(() => { window.__renders += 1; })
                .observe(document.querySelector('.lint-diagnostics'), { childList: true });
        }""")
        page.locator(".lint-text").focus()
        page.keyboard.press("Control+End")
        page.keyboard.type("\n# notes here", delay=30)
        page.wait_for_timeout(600)
        renders = page.evaluate("window.__renders")
        assert 1 <= renders <= 2, renders
        browser.close()


def test_task26_back_forward_keeps_came_true_and_reset_after_the_series_ends():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    handle = make_handler(ended=True)
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", handle)
        page.goto("http://fearless.test/#lint", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert page.locator("#lint-game option").all_text_contents() == ["Game 1", "Game 2", "Game 3", "Game 4"]
        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_role("heading", name="Plan for game 4").wait_for()
        hero = page.locator(".lint-hero-text")
        page.wait_for_function("document.querySelector('.lint-hero-text').textContent.includes('came true')")
        banner = hero.inner_text()
        page.go_back()
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        page.go_forward()
        page.get_by_role("heading", name="Plan for game 4").wait_for()
        page.wait_for_function("document.querySelector('.lint-hero-text').textContent.includes('came true')")
        assert hero.inner_text() == banner

        page.get_by_role("button", name="Play the next real game").click()
        page.get_by_role("heading", name="Series over: Cloud9 Kia 1–3 LYON").wait_for()
        select = page.locator("#lint-game")
        assert not select.is_disabled()
        assert page.locator("#lint-game option:not([hidden])").all_text_contents() == ["Game 1", "Game 2", "Game 3", "Game 4"]
        page.get_by_role("button", name="Reset to the real series").click()
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        assert "game 3\njungle: Vi\nmid: Azir" in page.locator(".lint-text").input_value()
        assert select.input_value() == "3"
        assert page.get_by_role("button", name="Play the next real game").is_enabled()
        page.reload(wait_until="networkidle")
        page.evaluate("location.hash = location.hash.replace('game=3', 'game=5')")
        page.get_by_role("heading", name="Plan for game 4").wait_for()
        browser.close()


def test_task26_board_swaps_match_the_api_and_the_empty_status_stays_in_view():
    """Against the real node server and the built web/data: week.draft's swaps on the board (checked in the browser)
    are the API's, in the same order; an emptied plan keeps a status line in view next to the text."""
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    node = shutil.which("node")
    if not node or not (WEB / "data" / "lint" / "3000378.json").is_file():
        pytest.skip("needs Node.js and the built web/data")
    port = free_port()
    server = subprocess.Popen([node, "deploy/server.mjs"], cwd=ROOT, env={**os.environ, "PORT": str(port)},
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    week = (ROOT / "plugin" / "demo" / "week.draft").read_text()
    try:
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.1)
        with sync_playwright() as playwright:
            browser = launch(playwright)
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            api = page.request.post(f"http://127.0.0.1:{port}/api/lint", headers={"content-type": "text/plain"}, data=week).json()
            # The board checks in the browser when the API is down: its swaps must be the API's.
            page.route("**/api/lint", lambda route: route.fulfill(status=503, body="{}"))
            page.goto(f"http://127.0.0.1:{port}/#lint", wait_until="networkidle")
            page.get_by_role("heading", name="Plan for game 3").wait_for()
            type_plan(page, week)
            page.get_by_text("Server check unavailable", exact=False).wait_for()
            page.wait_for_timeout(400)
            board = page.evaluate("""() => [...document.querySelectorAll('.lint-diagnostic[data-code]')].map((node) => ({
                code: node.dataset.code, line: Number(node.dataset.line),
                fixes: [...node.querySelectorAll('.lint-fixes .lint-fix')].map((button) => button.textContent) }))""")
            expected = [{"code": item["code"], "line": item["line"], "fixes": [fix["label"] for fix in item["fixes"]]}
                        for item in api["diagnostics"] if item["severity"] != "info" or item["code"] in ("PRESSURE_BAN", "REPEAT_BAN_P2")]
            assert board == expected, (board, expected)
            # Vi is LYON's repeat ban and a likely ban: one LIKELY_BAN with the swaps, no second REPEAT_BAN on the line.
            assert any(item["code"] == "LIKELY_BAN" and item["fixes"] for item in board), board
            assert not any(item["code"] == "REPEAT_BAN" for item in board), board

            # Empty the plan with the keyboard, as a coach would: the status next to the text stays in view.
            page.locator(".lint-text").focus()
            page.keyboard.press("Control+A")
            page.keyboard.press("Delete")
            status = page.locator(".lint-source-status")
            status.get_by_text("The plan is empty", exact=False).wait_for()
            box = status.bounding_box()
            assert box and 0 <= box["y"] and box["y"] + box["height"] <= 900, box
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)


def test_task27_bare_url_demo_resume_series_state_role_order_and_next_select():
    """The bare URL always opens the curated demo (LYON 3 Oct, game 3 with Vi), offering the last edited plan as a link;
    the series-state panel lists LYON's bans with counts and both teams' burns, also at 390 px; the role picker lists
    the player's pool, then champions by league-wide games in that role; the next-series select is not clipped."""
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    with sync_playwright() as playwright:
        browser = launch(playwright)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        context.route("**/*", make_handler(upcoming=True))
        page = context.new_page()
        page.goto("http://fearless.test/", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        demo = page.locator(".lint-text").input_value()
        assert "game 3\njungle: Vi\nmid: Azir" in demo
        assert page.locator(".lint-resume-link").count() == 0

        state = page.locator(".lint-series-state")
        assert "Series so far · games 1–2 played" in state.inner_text()
        bans = state.locator(".lint-state-row").first
        assert "LYON banned" in bans.text_content()
        assert bans.locator(".lint-state-chip.is-repeat").get_by_text("Vi ×2", exact=True).count() == 1
        assert "Burned by Cloud9 Kia" in state.text_content() and "Burned by LYON" in state.text_content()

        # The role picker: the player's pool first, then by league-wide games in that role, then the rest.
        page.locator('.lint-game[data-game="3"] .lint-role[data-role="top"] .lint-role-pick').click()
        labels = page.evaluate("""() => [...document.querySelectorAll('.lint-game[data-game="3"] .lint-option')]
            .map((node) => ({ games: node.querySelector('.games')?.textContent || '', gone: node.disabled }))""")
        open_labels = [row["games"] for row in labels if not row["gone"]]
        kinds = [0 if label and "league-wide" not in label else 1 if "league-wide" in label else 2 for label in open_labels]
        assert kinds == sorted(kinds) and 0 in kinds and 1 in kinds, open_labels
        league = [int(label.split()[0]) for label in open_labels if "league-wide" in label]
        assert league == sorted(league, reverse=True), league
        page.keyboard.press("Escape")

        # An edited plan is kept for the link, but the bare URL still opens the demo.
        edited = demo.replace("mid: Azir", "mid: Syndra")
        type_plan(page, edited)
        page.wait_for_function("location.hash.includes('plan=')")
        page.wait_for_timeout(400)
        fresh = context.new_page()
        fresh.goto("http://fearless.test/", wait_until="networkidle")
        fresh.get_by_role("heading", name="Plan for game 3").wait_for()
        assert fresh.locator(".lint-text").input_value() == demo
        fresh.get_by_role("button", name="Resume your last plan").click()
        fresh.wait_for_function("document.querySelector('.lint-text').value.includes('mid: Syndra')")
        fresh.wait_for_function("location.hash.includes('plan=')")
        fresh.reload(wait_until="networkidle")
        fresh.get_by_role("heading", name="Plan for game 3").wait_for()
        assert "mid: Syndra" in fresh.locator(".lint-text").input_value()

        # The next-series select shows its whole text at 1440 px.
        clipped = page.evaluate("""() => {
            const select = document.querySelector('#lint-next');
            const style = getComputedStyle(select);
            const probe = document.createElement('span');
            probe.style.font = style.font;
            probe.style.whiteSpace = 'pre';
            probe.style.position = 'absolute';
            probe.style.display = 'inline-block';
            probe.style.visibility = 'hidden';
            document.body.append(probe);
            const need = Math.max(...[...select.options].map((option) => {
                probe.textContent = option.text;
                return probe.getBoundingClientRect().width;
            }));
            probe.remove();
            const room = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            return need > room ? [need, room] : null;
        }""")
        assert clipped is None, clipped

        # The series-state panel fits a 390 px phone.
        phone = context.new_page()
        phone.set_viewport_size({"width": 390, "height": 844})
        phone.goto("http://fearless.test/", wait_until="networkidle")
        phone.get_by_role("heading", name="Plan for game 3").wait_for()
        panel = phone.locator(".lint-series-state")
        panel.get_by_text("Vi ×2", exact=True).wait_for()
        box = panel.bounding_box()
        assert box["x"] >= 0 and box["x"] + box["width"] <= 390, box
        assert phone.evaluate("document.documentElement.scrollWidth") <= 390
        browser.close()


def signed(x):
    """proof.js signed(): a Unicode minus or a plus, one decimal."""
    return ("\u2212" if x < 0 else "+") + f"{abs(x):.1f}"


def test_task28_phase_two_bans_real_picks_and_proof_units():
    """Phase-1 and phase-2 bans are listed apart and a phase-2 repeat is a visible REPEAT_BAN_P2 note; the picker says
    "planned" for a champion only planned earlier; a past series opens on the picks really played; Proof differences
    are in points."""
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    numbers = json.loads((ROOT / "numbers.json").read_text())
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", make_handler(real_numbers=True, phase2=True))
        page.goto("http://fearless.test/", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()

        state = page.locator(".lint-series-state")
        phase1, phase2 = state.locator(".lint-state-phase1"), state.locator(".lint-state-phase2")
        assert "LYON banned · phase 1" in phase1.text_content() and "LYON banned · phase 2" in phase2.text_content()
        assert phase1.locator(".lint-state-chip.is-repeat").get_by_text("Vi ×2", exact=True).count() == 1
        assert phase2.locator(".lint-state-chip.is-repeat").get_by_text("Akali ×2", exact=True).count() == 1
        assert "Akali" not in phase1.text_content()

        # Akali at mid: a visible phase-2 note, the hero and the mid badge say so.
        page.locator(".lint-hero-fixes .lint-fix").first.click()
        page.locator(".lint-hero").get_by_text("No likely bans, repeat bans or Fearless conflicts in this plan.", exact=True).wait_for()
        plan = page.locator(".lint-text").input_value()
        assert "mid: Azir" in plan
        type_plan(page, plan.replace("mid: Azir", "mid: Akali", 1))
        note = page.locator('.lint-diagnostics .lint-diagnostic[data-code="REPEAT_BAN_P2"]')
        note.wait_for()
        assert "LYON banned Akali in phase 2 of 2 games (games 1 and 2)" in note.inner_text()
        page.wait_for_function("document.querySelector('.lint-hero-text').textContent.startsWith('No phase-1 repeat bans')")
        hero = page.locator(".lint-hero-text").inner_text()
        assert "1 note" in hero and "Akali" in hero and "No repeat bans" not in hero
        assert page.locator('.lint-game[data-game="3"] .lint-role[data-role="mid"] .lint-badge').inner_text() == "REPEAT_BAN_P2"

        # The game 4 picker: Akali is only planned for game 3, Gnar was played in game 1.
        page.locator('.lint-game[data-game="4"] .lint-role[data-role="mid"] .lint-role-pick').click()
        search = page.locator('.lint-game[data-game="4"] .lint-pool-search')
        search.fill("Akali")
        page.locator('.lint-game[data-game="4"] .lint-option', has_text="Akali").locator(".games").get_by_text(
            "planned · G3", exact=True).wait_for()
        search.fill("Gnar")
        page.locator('.lint-game[data-game="4"] .lint-option', has_text="Gnar").locator(".games").get_by_text(
            "gone · G1", exact=True).wait_for()
        page.keyboard.press("Escape")

        # Proof: a difference of two rates has its interval in points.
        page.evaluate("location.hash = '#proof'")
        page.get_by_role("heading", name="How often the checks come true").wait_for()
        lines = page.locator("[data-screen=proof] .figure-line").all_inner_texts()
        assert not [line for line in lines if re.search(r"points; 95% interval [^.]*%", line)], lines
        meta = numbers["lint"]["differences"].get("repeat_ban_vs_meta")
        if meta and meta.get("ci95"):
            lo, hi = meta["ci95"]
            assert (f"REPEAT_BAN vs meta: {signed(meta['points'])} points; 95% interval {signed(lo)} to {signed(hi)}."
                    in lines), lines

        # A past series other than the demo opens on the picks Cloud9 Kia really played in that game.
        real = browser.new_page(viewport={"width": 1440, "height": 900})
        real.route("**/*", make_handler())
        real.goto("http://fearless.test/#lint?series=3000499&game=2", wait_until="networkidle")
        real.get_by_role("heading", name="Plan for game 2").wait_for()
        text = real.locator(".lint-text").input_value()
        block = text.split("game 2 # real picks", 1)[1].split("\ngame ", 1)[0]
        assert "Jinx" in block, text
        real.locator('.lint-game[data-game="2"] .lint-game-state').get_by_text(
            "Planning now · the picks really played", exact=True).wait_for()
        real.get_by_role("button", name="Play the next real game").click()
        real.get_by_role("heading", name="Plan for game 3").wait_for()
        assert "game 2 # played · real draft" in real.locator(".lint-text").input_value()
        browser.close()


def test_task29_likely_ban_from_the_ban_reranker_on_the_board():
    """With the ban reranker in, the demo opens on LIKELY_BAN for Vi (rank 1, with the repeat evidence folded in) on
    the first screen, REPEAT_BAN does not fire on that line too, the game panels list five names with held-out rates,
    and the hero's one-click swap clears it; with the measured numbers the sheet sentence shows once."""
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    numbers = json.loads((ROOT / "numbers.json").read_text())
    shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build")) / "t29"
    shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = launch(playwright)
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.route("**/*", make_handler(rerank=True))
        page.goto("http://fearless.test/", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        page.wait_for_function("document.querySelector('.lint-hero-text').textContent.startsWith('LYON likely bans')")
        assert page.locator(".lint-hero-text").inner_text() == (
            "LYON likely bans Vi in phase 1 of game 3 (rank 1 of 5), and banned it in phase 1 of games 1 and 2. "
            "Your game 3 plan still has Vi.")
        assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
        likely = page.locator('.lint-diagnostic[data-code="LIKELY_BAN"]', has_text="likely bans Vi")
        likely.get_by_text("LYON likely bans Vi in phase 1 of game 3 (rank 1 of 5); banned in phase 1 of G1, G2. "
                           "Held out: rank-1 names were banned 73% (n=494).", exact=False).wait_for()
        assert page.locator('.lint-diagnostic[data-code="REPEAT_BAN"]').count() == 0
        assert page.locator('.lint-game[data-game="3"] .lint-role[data-role="jungle"] .lint-badge').inner_text() == "LIKELY_BAN"

        panel = page.locator('.lint-game[data-game="3"] .lint-forecast')
        panel.get_by_role("heading", name="LYON's likely first bans, game 3").wait_for()
        items = panel.locator("li")
        assert items.count() == 5
        assert items.first.inner_text().startswith("Vi") and "#1" in items.first.inner_text()
        assert "73%" in panel.inner_text() and "a rate per rank, not per champion" in panel.inner_text()
        assert items.nth(1).inner_text().startswith("Ahri")
        page.screenshot(path=str(shots / "likely-ban-1440x900.png"), full_page=False)

        page.locator(".lint-hero-fixes").get_by_role("button", name="Swap to Viego (Cloud9's jungle, 8 games)").click()
        page.wait_for_function("!document.querySelector('.lint-hero-text').textContent.includes('likely bans Vi')")
        assert "jungle: Viego" in page.locator(".lint-text").input_value()
        assert page.locator('.lint-diagnostic[data-code="LIKELY_BAN"]', has_text="likely bans Vi").count() == 0

        if numbers.get("lint", {}).get("ban_rerank", {}).get("by_k"):
            measured = browser.new_page(viewport={"width": 1440, "height": 900})
            measured.route("**/*", make_handler(rerank=True, real_numbers=True))
            measured.goto("http://fearless.test/", wait_until="networkidle")
            measured.locator('.lint-game[data-game="3"] .lint-forecast li').first.wait_for()
            sentence = measured.locator(".lint-forecast-measured")
            assert sentence.count() == 1
            assert sentence.inner_text().startswith("5-name ban list: ")
        browser.close()
