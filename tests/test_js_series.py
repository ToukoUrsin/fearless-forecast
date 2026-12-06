import json
import shutil
import subprocess
from pathlib import Path

import pytest

from ff.forecast_export import trim

NODE = shutil.which("node")
SCRIPT = Path(__file__).parent / "js_series.mjs"
SAMPLE = Path(__file__).parent / "fixtures" / "series_c9_sample.json"
pytestmark = pytest.mark.skipif(NODE is None, reason="node is not installed")


def js(*calls):
    out = subprocess.run([NODE, str(SCRIPT)], input=json.dumps(calls), capture_output=True, text=True, check=True,
                         timeout=60)
    return json.loads(out.stdout)


def doc():
    """The fixture as the web app reads it (web/data/forecast/<id>.json)."""
    return trim(json.loads(SAMPLE.read_text()))


def expected_column(game, which):
    team = next(t for t in game["teams"] if (t["name"].strip() == "Cloud9 Kia") == (which == "c9"))
    top = [x["champion"] for x in team["top"]]
    real = team["real_picks"] or []
    return top, [c for c in real if c in top], [c for c in real if c not in top]


@pytest.mark.parametrize("which", ["opp", "c9"])
def test_each_game_column_lists_the_teams_fifteen_and_marks_the_real_picks(which):
    d = doc()
    cols, = js(["columns", d, which])
    assert [c["number"] for c in cols] == [1, 2, 3, 4] and [c["played"] for c in cols] == [True, True, False, True]
    for col, game in zip(cols, d["games"]):
        top, hit, missed = expected_column(game, which)
        assert [r["champion"] for r in col["rows"]] == top and [r["rank"] for r in col["rows"]] == list(range(1, 16))
        assert [r["champion"] for r in col["rows"] if r["called"]] == [c for c in top if c in hit]
        assert col["missed"] == missed and col["hits"] == len(hit)


def test_opponent_tallies_per_game_and_for_the_series():
    d = doc()
    cols, tallies, total = js(["columns", d, "opp"], ["columnTallies", d, "opp"], ["tally", d, "opp"])
    assert cols[0]["missed"] == ["Varus"] and tallies[0] == "4 of 5 on the list"
    assert cols[2]["real"] == [] and cols[2]["hits"] == 0
    assert tallies[3] == "3 of 5 on the list" and cols[3]["missed"] == ["Alistar", "Ezreal"]
    assert total == {"hits": 11, "of": 15, "games": 3, "totalGames": 3}


def test_tally_keeps_the_all_played_pick_denominator_before_any_game_lands():
    checked, = js(["tallyPrefix", doc(), "opp", 0])
    assert checked == {"hits": 0, "of": 15, "games": 0, "totalGames": 3}


def test_a_scratch_line_shows_only_where_the_champion_was_burned_before():
    d = doc()
    cols, = js(["columns", d, "opp"])
    assert all(r["burned"] == 0 for r in cols[0]["rows"])
    vi = next(r for r in cols[2]["rows"] if r["champion"] == "Vi")
    assert vi["burned"] == 0.6 and vi["share"] == 0.38
    picked, gone, small = js(["pickedLine", 0.62], ["goneLine", 0.41, 3], ["pickedLine", 0.004])
    assert picked == "picks it in 62% of runs" and gone == "gone before game 3 in 41% of runs"
    assert small == "picks it in <1% of runs"


def test_the_columns_fill_left_to_right_then_each_played_game_lands():
    steps, = js(["timeline", doc()])
    assert len(steps) == 8
    assert [s["filled"] for s in steps] == [0, 1, 2, 3, 4, 4, 4, 4]
    assert [s["landed"] for s in steps[:5]] == [[False] * 4] * 5
    assert [s["landed"] for s in steps[5:]] == [[True, False, False, False], [True, True, False, False],
                                               [True, True, False, True]]


def test_the_default_series_is_the_latest_with_three_played_games():
    index = [{"series_id": "a", "date": "2026-09-01T00:00:00Z", "games_played": 3},
             {"series_id": "b", "date": "2026-10-01T00:00:00Z", "games_played": 2},
             {"series_id": "c", "date": "2026-08-01T00:00:00Z", "games_played": 5},
             {"series_id": "d", "date": "2026-09-15T00:00:00Z", "games_played": 4}]
    chosen, short, empty = js(["defaultSeries", index], ["defaultSeries", [index[1]]], ["defaultSeries", []])
    assert chosen["series_id"] == "d" and short["series_id"] == "b" and empty is None


def test_take_it_away_early_pairs_their_games_three_plus_with_cloud9_games_one_two():
    d = doc()
    items, six = js(["takeAway", d], ["takeAway", d, 6])
    assert [x["champion"] for x in items] == ["Renekton", "Rakan", "Taliyah", "Jax", "Ezreal"]
    assert six[:5] == items and six[5]["champion"] == "Vi"
    vi = six[5]
    assert vi == {"champion": "Vi", "takeGame": 1, "takeShare": 0.6, "game": 3, "share": 0.38}
    renekton = items[0]
    assert (renekton["takeGame"], renekton["game"], renekton["share"]) == (2, 3, 0.49)
    line, = js(["takeLine", vi, "Rival Five", 4])
    assert line == ("Cloud9 Kia takes Vi in game 1 (60% of runs) and Rival Five loses it for games 3-4: "
                    "they pick it in 38% of runs in game 3")


def test_take_it_away_early_needs_games_three_plus_and_cloud9_in_the_file():
    d = doc()
    short = {**d, "games": d["games"][:2]}
    nobody = {**d, "games": [{**g, "teams": [{**t, "name": "Other"} for t in g["teams"]]} for g in d["games"]]}
    few, none, top = js(["takeAway", short], ["takeAway", nobody], ["takeAway", d, 2])
    assert few == [] and none == [] and [x["champion"] for x in top] == ["Renekton", "Rakan"]


def test_series_url_round_trips_and_defaults_to_the_opponent():
    state = {"id": "3000378", "team": "c9", "step": 3}
    url, = js(["seriesHash", state])
    assert url == "#series?id=3000378&team=c9&step=3"
    route, back, bare, junk = js(["route", url], ["series", url], ["series", "#series"],
                                 ["series", "#series?id=9%201&team=x&step=-2"])
    assert route == "series" and back == state
    assert bare == {"id": "", "team": "opp", "step": None}
    assert junk == {"id": "9 1", "team": "opp", "step": None}
    final, = js(["seriesHash", {"id": "9 1", "team": "opp"}])
    assert final == "#series?id=9%201&team=opp"


def k15(forecast, best, rate, diff, lo, hi, verdict):
    return {"forecast": forecast, "best_baseline": {"name": best, "rate": rate}, "difference": diff,
            "ci95": {"forecast": [0, 0], "best_baseline": [0, 0], "difference": [lo, hi]}, "verdict": verdict}


def series_numbers():
    slices = {"g1": {"n": 120, "series": 30, "k15": k15(55.0, "usual_meta", 52.5, 2.5, 0.4, 4.6, "wins")},
              "g2": {"n": 120, "series": 30, "k15": k15(50.1, "simple_sim", 50.3, -0.2, -2.0, 1.6, "ties")},
              "g3+": {"n": 70, "series": 30, "k15": k15(40.0, "usual_burn", 44.0, -4.0, -6.5, -1.5, "loses")},
              "all": {"n": 310, "series": 30, "k15": k15(50.0, "simple_sim", 49.0, 1.0, 0.1, 1.9, "wins")}}
    return {"headline_k": 15, "test": {"all_teams": slices, "cloud9_opponents": {"g1": {"n": 0, "series": 0}}}}


def test_prep_rows_read_numbers_json_at_the_headline_k():
    rows, opp = js(["prepRows", series_numbers(), "all_teams"], ["prepRows", series_numbers(), "cloud9_opponents"])
    assert [r["name"] for r in rows] == ["Game 1", "Game 2", "Games 3+", "All games"] and opp == []
    g3 = rows[2]
    assert g3 == {"key": "g3+", "name": "Games 3+", "n": 70, "series": 30, "forecast": "40.0", "simple": "44.0",
                  "simpleName": "the players' usual champions, less the ones likely gone", "difference": "\u22124.0",
                  "range": "\u22126.5 to \u22121.5", "verdict": "loses", "word": "behind"}
    assert rows[0]["simpleName"] == "their usual picks plus the meta" and rows[0]["difference"] == "+2.5"


def test_prep_section_is_hidden_without_series_numbers_and_says_plainly_when_it_loses():
    missing, empty, verdict = js(["prepRows", None, "all_teams"], ["prepRows", {}, "all_teams"],
                                 ["prepVerdict", series_numbers(), "all_teams"])
    assert missing == [] and empty == []
    assert verdict == ("Game 2: level with the simple list within the noise. Games 3+: the simple list is better. "
                       "Every other row is a win for the forecast's list.")
    nums = series_numbers()
    for entry in nums["test"]["all_teams"].values():
        entry["k15"]["verdict"] = "ties"
    nowhere, = js(["prepVerdict", nums, "all_teams"])
    assert nowhere.startswith("The forecast's list does not beat the best simple list.")
    for entry in nums["test"]["all_teams"].values():
        entry["k15"]["verdict"] = "wins"
    everywhere, = js(["prepVerdict", nums, "all_teams"])
    assert everywhere == "The forecast's list beats the best simple list on every row."
