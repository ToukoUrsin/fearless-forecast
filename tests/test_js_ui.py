import json
import shutil
import subprocess
from pathlib import Path

import pytest

from ff.export import write_series

NODE = shutil.which("node")
SCRIPT = Path(__file__).parent / "js_ui.mjs"
pytestmark = pytest.mark.skipif(NODE is None, reason="node is not installed")
CHAMPS = ["Ahri", "Aurelion Sol", "Kai'Sa", "Lee Sin", "Lee", "Sion", "Sona", "Nunu & Willump"]


def js(*calls):
    out = subprocess.run([NODE, str(SCRIPT)], input=json.dumps(calls), capture_output=True, text=True, check=True,
                         timeout=60)
    return json.loads(out.stdout)


def test_burn_enter_only_ever_adds():
    assert js(["burnEnter", "ahri", CHAMPS, []],
              ["burnEnter", "ahri", CHAMPS, ["Ahri"]],
              ["burnEnter", "AHRI", CHAMPS, ["Sion"]]) == [{"add": "Ahri"}, {"already": "Ahri"}, {"add": "Ahri"}]


def test_burn_enter_prefers_exact_name_then_only_match_else_nothing():
    exact, only, several, none, empty = js(
        ["burnEnter", "lee", CHAMPS, []], ["burnEnter", "kaisa", CHAMPS, []], ["burnEnter", "so", CHAMPS, []],
        ["burnEnter", "zzz", CHAMPS, []], ["burnEnter", "  ", CHAMPS, []])
    assert exact == {"add": "Lee"} and only == {"add": "Kai'Sa"}
    assert several == {} and none == {} and empty == {}


def test_search_lists_matches_with_the_exact_name_first():
    hits, nunu = js(["searchHits", "sion", CHAMPS], ["resolve", "nunu", CHAMPS])
    assert hits == ["Sion"]
    assert nunu == "Nunu & Willump"
    assert js(["searchHits", "lee", CHAMPS]) == [["Lee", "Lee Sin"]]


def test_search_ranks_name_starts_then_word_starts_then_substrings():
    names = ["Aurelion Sol", "Azir", "Kha'Zix", "Sona", "Xayah", "Zac"]
    az, so, zi = js(["searchHits", "Az", names], ["searchHits", "so", names], ["searchHits", "zi", names])
    assert az == ["Azir", "Kha'Zix"]
    assert so == ["Sona", "Aurelion Sol"]
    assert zi == ["Kha'Zix", "Azir"]


def test_every_champion_can_be_found_even_if_the_data_never_saw_it():
    seen = ["", "Ahri", "Kai'Sa", "Locke"]
    names, = js(["allChampions", seen])
    assert names == sorted(names, key=str.lower) and "" not in names
    assert {"Teemo", "Nunu & Willump", "Bel'Veth", "Locke"} <= set(names)
    assert names.count("Kai'Sa") == 1 and len(names) > 160
    teemo, nunu, belveth = js(["resolve", "teemo", names], ["resolve", "nunu", names], ["burnEnter", "belveth", names, []])
    assert teemo == "Teemo" and nunu == "Nunu & Willump" and belveth == {"add": "Bel'Veth"}


def test_plan_url_round_trips_names_with_spaces_and_punctuation():
    state = {"team": "340", "side": "red", "burn": ["Kai'Sa", "Nunu & Willump"], "draft": ["Aurelion Sol", "Ahri"]}
    hash_, = js(["planHash", state])
    assert hash_.startswith("#plan?team=340&side=red&burn=") and " " not in hash_ and "&W" not in hash_
    route, parsed = js(["route", hash_], ["plan", hash_])
    assert route == "plan" and parsed == state


def test_plan_url_defaults_and_bad_input():
    bare, junk, empty_lists = js(["plan", "#plan"], ["plan", "#plan?side=green&draft=%E0%A4%A,Ahri&x=1"],
                                 ["planHash", {"team": "7", "side": "blue", "burn": [], "draft": []}])
    assert bare == {"team": "", "side": "blue", "burn": [], "draft": []}
    assert junk == {"team": "", "side": "blue", "burn": [], "draft": ["Ahri"]}
    assert empty_lists == "#plan?team=7&side=blue"


def test_replay_url_keeps_series_and_game():
    hash_, back, bad, route = js(["replayHash", {"series": "2847 1", "game": 3}], ["replay", "#replay?series=2847%201&game=3"],
                                 ["replay", "#replay?series=x&game=zero"], ["route", "#replay?series=x"])
    assert hash_ == "#replay?series=2847%201&game=3"
    assert back == {"series": "2847 1", "game": 3} and bad == {"series": "x", "game": None} and route == "replay"


def test_draft_order_matches_the_exported_games(mini_games, mini_champs, tiny_model, tmp_path):
    write_series(mini_games, mini_champs, tiny_model, tmp_path)
    full = [[{"side": a["side"], "type": a["type"]} for a in g["actions"]]
            for path in (tmp_path / "series").glob("*.json") for g in json.loads(path.read_text())["games"]
            if len(g["actions"]) == 20]
    order, = js(["order"])
    assert full and all(f == [{"side": o["side"], "type": o["type"]} for o in order] for f in full)
    assert [o["index"] for o in order] == list(range(20))


def test_each_pick_goes_to_the_open_player_who_played_it_most_recently():
    players = [{"name": "top", "counts": [3, 1, 0], "recent": [1.0, 0.2, 0]},
               {"name": "mid", "counts": [1, 2, 0], "recent": [0.5, 0.9, 0]}]
    blue_picks_first = [9, 9, 9, 9, 9, 9, 0]
    assert js(["locks", players, blue_picks_first, "blue"]) == [[["top", 0]]]
    assert js(["locks", players, blue_picks_first, "red"]) == [[]]
    assert js(["locks", players, [9] * 6 + [1, 9, 9, 0], "blue"]) == [[["mid", 1], ["top", 0]]]
    assert js(["locks", players, [9] * 6 + [2], "blue"]) == [[]]


def test_why_line_names_the_date_not_days_ago():
    facts = {"player": {"name": "Loki", "games": 8, "last_on": "2026-10-03", "recent": 1.2}}
    same_year, other_year = js(["whyLine", facts, "2026-10-13T00:26:24Z"], ["whyLine", facts, "2027-01-02T00:00:00Z"])
    assert same_year == "Loki played it 8 times, last on 3 Oct"
    assert other_year == "Loki played it 8 times, last on 3 Oct 2026"
