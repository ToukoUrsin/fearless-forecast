import json
import shutil
import subprocess
from pathlib import Path

import pytest

from ff.export import write_series, write_snapshots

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


def test_burn_enter_takes_the_exact_name_else_the_first_match():
    exact, only, several, none, empty = js(
        ["burnEnter", "lee", CHAMPS, []], ["burnEnter", "kaisa", CHAMPS, []], ["burnEnter", "so", CHAMPS, []],
        ["burnEnter", "zzz", CHAMPS, []], ["burnEnter", "  ", CHAMPS, []])
    assert exact == {"add": "Lee"} and only == {"add": "Kai'Sa"}
    assert several == {"add": "Sona"} and empty == {}
    assert none == {"unknown": "No champion called zzz"}


def test_an_unknown_name_gets_an_inline_message_not_silence():
    unknown, partial, blank, padded = js(["unknownNote", "xyzzy", CHAMPS], ["unknownNote", "so", CHAMPS],
                                         ["unknownNote", "  ", CHAMPS], ["unknownNote", " xyzzy ", CHAMPS])
    assert unknown == padded == "No champion called xyzzy"
    assert partial == "" and blank == ""


def test_riot_internal_names_and_short_names_find_the_champion():
    names, = js(["allChampions", ["Ahri"]])
    wanted = {"MonkeyKing": "Wukong", "Nunu": "Nunu & Willump", "TF": "Twisted Fate", "mf": "Miss Fortune",
              "J4": "Jarvan IV", "JarvanIV": "Jarvan IV", "KSante": "K'Sante", "Belveth": "Bel'Veth",
              "Renata": "Renata Glasc", "asol": "Aurelion Sol", "lb": "LeBlanc", "DrMundo": "Dr. Mundo",
              "tk": "Tahm Kench", "gp": "Gangplank", "ww": "Warwick"}
    resolved = js(*[["resolve", alias, names] for alias in wanted])
    assert dict(zip(wanted, resolved)) == wanted
    scratched, url = js(["burnEnter", "monkeyking", names, []], ["canonical", "MonkeyKing", names])
    assert scratched == {"add": "Wukong"} and url == "Wukong"
    assert js(["searchHits", "tf", names]) == [["Twisted Fate"]]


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
    state = {"team": "340", "side": "red", "vs": "", "series": "", "game": None,
             "burn": ["Kai'Sa", "Nunu & Willump"], "draft": ["Aurelion Sol", "Ahri"], "who": []}
    hash_, = js(["planHash", state])
    assert hash_.startswith("#plan?team=340&side=red&burn=") and " " not in hash_ and "&W" not in hash_
    route, parsed = js(["route", hash_], ["plan", hash_])
    assert route == "plan" and parsed == state
    other, = js(["planHash", {**state, "vs": "47 1"}])
    assert "&vs=47%201&" in other and js(["plan", other]) == [{**state, "vs": "47 1"}]


def test_plan_url_keeps_the_loaded_series():
    state = {"team": "340", "side": "blue", "vs": "47", "series": "2847 1", "game": None, "burn": ["Ahri"],
             "draft": [], "who": []}
    hash_, = js(["planHash", state])
    assert hash_ == "#plan?team=340&side=blue&vs=47&series=2847%201&burn=Ahri"
    assert js(["plan", hash_]) == [state]


def test_plan_url_keeps_the_chosen_game_and_the_coachs_player_fixes():
    state = {"team": "340", "side": "red", "vs": "", "series": "", "game": 4, "burn": [],
             "draft": ["Ahri", "Sion"], "who": [[6, "23468"], [9, "p 2"]]}
    hash_, = js(["planHash", state])
    assert hash_ == "#plan?team=340&side=red&game=4&draft=Ahri,Sion&who=6%3A23468,9%3Ap%202"
    assert js(["plan", hash_]) == [state]
    bad, = js(["plan", "#plan?game=9&who=6,x:1,25:p,7:,-1:p,8:ok"])
    assert bad["game"] is None and bad["who"] == [[8, "ok"]]


def test_plan_url_defaults_and_bad_input():
    bare, junk, empty_lists = js(["plan", "#plan"], ["plan", "#plan?side=green&draft=%E0%A4%A,Ahri&x=1"],
                                 ["planHash", {"team": "7", "side": "blue", "burn": [], "draft": []}])
    blank = {"team": "", "side": "blue", "vs": "", "series": "", "game": None, "burn": [], "draft": [], "who": []}
    assert bare == blank
    assert junk == {**blank, "draft": ["Ahri"]}
    assert empty_lists == "#plan?team=7&side=blue"


def test_replay_url_keeps_series_game_and_step():
    hash_, back, bad, route = js(["replayHash", {"series": "2847 1", "game": 3, "step": 0}],
                                 ["replay", "#replay?series=2847%201&game=3&step=12"],
                                 ["replay", "#replay?series=x&game=zero&step=-1"], ["route", "#replay?series=x"])
    assert hash_ == "#replay?series=2847%201&game=3&step=0"
    assert back == {"series": "2847 1", "game": 3, "step": 12}
    assert bad == {"series": "x", "game": None, "step": None} and route == "replay"


def test_proof_url_keeps_the_cloud9_opponents_toggle():
    c9, everyone, junk, back = js(["proofHash", {"slice": "c9"}], ["proofHash", {"slice": ""}],
                                  ["proof", "#proof?slice=x"], ["proof", "#proof?slice=c9"])
    assert c9 == "#proof?slice=c9" and everyone == "#proof"
    assert junk == {"slice": ""} and back == {"slice": "c9"}


def test_draft_order_matches_the_exported_games(mini_games, mini_champs, tiny_model, tmp_path):
    write_series(mini_games, mini_champs, tiny_model, tmp_path, "next_pick")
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
    assert js(["locks", players, [9] * 6 + [2], "blue"]) == [[["top", 2]]]


TL_CHAMPS = ["", "Rell", "Jinx", "Ahri", "Taliyah", "Sejuani", "K'Sante", "Kai'Sa", "Azir", "Rakan", "Gnar", "Xin Zhao"]
TL_POOLS = {"top": {"K'Sante": 5, "Gnar": 3}, "jungle": {"Sejuani": 4, "Xin Zhao": 4},
            "mid": {"Ahri": 6, "Azir": 4}, "bot": {"Jinx": 5, "Kai'Sa": 5}, "support": {"Rell": 6, "Rakan": 4}}


def tl_players():
    def vector(pool, scale):
        return [scale * pool.get(c, 0) for c in TL_CHAMPS]
    return [{"name": name, "counts": vector(pool, 1), "recent": vector(pool, 0.1)} for name, pool in TL_POOLS.items()]


def tl_similarity():
    n = len(TL_CHAMPS)
    sim = [[float(i == j) for j in range(n)] for i in range(n)]
    taliyah = TL_CHAMPS.index("Taliyah")
    for name, value in (("Sejuani", 0.6), ("Xin Zhao", 0.5), ("Azir", 0.3)):
        sim[taliyah][TL_CHAMPS.index(name)] = sim[TL_CHAMPS.index(name)][taliyah] = value
    return sim


def test_a_pick_nobody_played_goes_to_the_open_player_with_the_most_similar_pool():
    picks = {6: "Rell", 9: "Jinx", 10: "Ahri", 17: "Taliyah"}
    draft = [TL_CHAMPS.index(picks[k]) if k in picks else 0 for k in range(18)]
    similar, no_similarity = js(["locks", tl_players(), draft, "blue", tl_similarity()],
                                ["locks", tl_players(), draft, "blue", [[0] * len(TL_CHAMPS)] * len(TL_CHAMPS)])
    named = {p: TL_CHAMPS[c] for p, c in similar}
    assert named == {"support": "Rell", "bot": "Jinx", "mid": "Ahri", "jungle": "Taliyah"}
    assert "Taliyah" in {TL_CHAMPS[c] for _, c in no_similarity} and len(no_similarity) == 4


def test_pool_skips_unnamed_champions_and_counts_open_comfort_picks():
    champs = ["", "Rell", "Renata Glasc", "Bard", "Nami"]
    player = {"counts": [1, 6, 8, 1, 0], "last20": [2, 3, 1, 2, 0], "days_since": [1, 2, 3, 4, 999]}
    d, = js(["deck", player, champs, [3]])
    assert d == {"comfort": ["Rell", "Bard"], "others": ["Renata Glasc"], "left": 1, "dry": True}
    players = [{"name": "CoreJJ", "last20": [0, 3, 0, 2, 2]}, {"name": "Yeon", "last20": [0, 2, 0, 0, 0]}]
    rell, nami, none = js(["comfortOf", players, 1, []], ["comfortOf", players, 4, [3]], ["comfortOf", players, 2, []])
    assert rell == {"name": "CoreJJ", "open": 3} and nami == {"name": "CoreJJ", "open": 2} and none is None


def test_ban_suggestion_looks_at_the_opponents_next_pick_on_the_same_board():
    slots = js(["nextPickSlot", 0, "red"], ["nextPickSlot", 0, "blue"], ["nextPickSlot", 13, "red"],
               ["nextPickSlot", 15, "red"], ["nextPickSlot", 17, "blue"], ["nextPickSlot", 19, "blue"])
    assert slots == [7, 6, 16, 16, 18, 19]
    state = {"k": 13, "is_ban": True, "game": 2, "n_burned": 10, "unavailable": [1, 2], "own": ["us"], "opp": ["them"],
             "meta": {}, "team_own": {"bans": [1]}, "team_opp": {"bans": [2]}}
    rival, = js(["rivalState", state, 16])
    assert rival == {**state, "k": 16, "is_ban": False, "own": ["them"], "opp": ["us"],
                     "team_own": {"bans": [2]}, "team_opp": {"bans": [1]}}


def test_ban_suggestion_scores_every_pick_slot_the_opponent_has_left():
    assert js(["pickSlots", 0, "red"], ["pickSlots", 13, "blue"], ["pickSlots", 19, "blue"]) == [
        [7, 8, 11, 16, 19], [17, 18], [19]]


NUMBERS = {"ban_suggestion": {"scorer": "mix_0.25", "all": {
    "n": 900, "model": {"rate": 48.3, "ci95": [45, 51.5]}, "best_simple": {"rate": 47, "ci95": [44, 50]}}}}


def test_the_suggestion_says_which_scorer_it_uses_in_plain_words():
    mixed, simple, missing, forecast = js(["chosenScorer", NUMBERS], ["chosenScorer", {}], ["chosenScorer", None],
                                          ["chosenScorer", {"ban_suggestion": {"scorer": "next_pick"}}])
    assert (mixed, simple, missing, forecast) == ("mix_0.25", "usual_plus_meta", "usual_plus_meta", "next_pick")
    usual, mix, nxt, rest = js(["describeScorer", "usual_plus_meta"], ["describeScorer", "mix_0.25"],
                               ["describeScorer", "next_pick"], ["describeScorer", "all_picks"])
    assert usual.startswith("From the opponent's usual picks and the current meta, not the forecast model:")
    assert "(25%) mixed with their usual picks and the current meta (75%)" in mix
    assert "pick next" in nxt and "rest of this game" in rest


def test_the_hit_rate_line_reads_numbers_json():
    line, none = js(["suggestionRate", NUMBERS], ["suggestionRate", {"ban_suggestion": {"all": {"n": 0}}}])
    assert line == ("In 2026 one of the 3 was picked by the opponent later in the game on 48.3% of ban turns "
                    "(95% interval 45.0-51.5); best simple list: 47.0%.")
    assert none == ""


SELECTION = {"n": 3945, "chosen": "usual_plus_meta",
             "rates": {"next_pick": 45.1, "all_picks": 46.0, "mix_0.25": 48.6, "usual_plus_meta": 49.5}}
SIMPLE_CHOSEN = {"ban_suggestion": {"scorer": "usual_plus_meta", "selection": SELECTION, "all": {
    "n": 900, "model": {"rate": 47, "ci95": [44.7, 49.3]},
    "best_simple": {"rate": 47, "ci95": [44.7, 49.3], "baseline": "usual_plus_meta"}}}}


def test_the_suggestion_says_the_model_did_not_beat_the_simple_list_on_validation():
    simple, mixed, missing = js(
        ["selectionNote", SIMPLE_CHOSEN],
        ["selectionNote", {"ban_suggestion": {"selection": {**SELECTION, "chosen": "mix_0.25"}}}],
        ["selectionNote", NUMBERS])
    assert simple == ("The model did not beat this simple list on the 2025 validation games: hit rate 48.6% at best "
                      "with the model, 49.5% for their usual picks and the meta.")
    assert mixed == ("It beat the simple list on the 2025 validation games: hit rate 48.6%, 49.5% for their usual "
                     "picks and the meta.")
    assert missing == ""
    assert js(["suggestionRate", SIMPLE_CHOSEN]) == [
        "In 2026 one of the 3 was picked by the opponent later in the game on 47.0% of ban turns "
        "(95% interval 44.7-49.3)."]


def test_ban_reason_names_the_comfort_pick_else_the_usual_reason():
    player = {"name": "Inspired", "games": 8, "last_on": "2026-10-03", "recent": 1.2}
    comfort, second, last, plain = js(
        ["banWhy", {"rank": 1, "comfort": {"name": "Inspired", "open": 3}, "player": player}, "2026-10-13T00:00:00Z"],
        ["banWhy", {"rank": 2, "comfort": {"name": "Inspired", "open": 2}}, "2026-10-13T00:00:00Z"],
        ["banWhy", {"rank": 3, "comfort": {"name": "Inspired", "open": 1}}, "2026-10-13T00:00:00Z"],
        ["banWhy", {"rank": 1, "player": player}, "2026-10-13T00:00:00Z"])
    assert comfort == "Their next-pick favourite; one of Inspired's 3 open comfort picks"
    assert second == "Their 2nd choice for the next pick; one of Inspired's 2 open comfort picks"
    assert last == "Their 3rd choice for the next pick; Inspired's last open comfort pick"
    assert plain == "Inspired played it 8 times, last on 3 Oct"
    usual, mixed = js(
        ["banWhy", {"rank": 1, "comfort": {"name": "Inspired", "open": 3}}, "2026-10-13T00:00:00Z", "usual_plus_meta"],
        ["banWhy", {"rank": 2, "comfort": {"name": "Inspired", "open": 1}}, "2026-10-13T00:00:00Z", "mix_0.5"])
    assert usual == "Top of their usual picks and the meta; one of Inspired's 3 open comfort picks"
    assert mixed == "Their 2nd most likely pick this game; Inspired's last open comfort pick"


def test_a_reason_naming_the_other_teams_player_says_the_team():
    blaber = {"name": "Blaber", "games": 4, "last_on": "2026-10-03", "recent": 1.2, "team": "Cloud9 Kia"}
    own = {k: v for k, v in blaber.items() if k != "team"}
    theirs, mine, picked, named = js(["whyLine", {"opp_player": blaber}, "2026-10-13T00:00:00Z"],
                                     ["whyLine", {"player": own}, "2026-10-13T00:00:00Z"],
                                     ["whyLine", {"player": blaber}, "2026-10-13T00:00:00Z"],
                                     ["playerName", own])
    assert theirs == "Blaber (Cloud9 Kia) plays it"
    assert mine == "Blaber played it 4 times, last on 3 Oct"
    assert picked == "Blaber (Cloud9 Kia) played it 4 times, last on 3 Oct" and named == "Blaber"
    one, several = js(
        ["banWhy", {"rank": 3, "comfort": {"name": "Inspired", "open": 1, "team": "Team Liquid"}}, "2026-10-13"],
        ["banWhy", {"rank": 1, "comfort": {"name": "Inspired", "open": 3, "team": "Team Liquid"}}, "2026-10-13"])
    assert one == "Their 3rd choice for the next pick; the last open comfort pick of Inspired (Team Liquid)"
    assert several == "Their next-pick favourite; one of the 3 open comfort picks of Inspired (Team Liquid)"


def test_a_loaded_series_shows_no_reason_from_game_three_or_later(late_series_games, mini_champs, tmp_path):
    write_snapshots(late_series_games, mini_champs, {"s5"}, tmp_path)
    doc = json.loads((tmp_path / "snapshots" / "s5.json").read_text())
    reasons, = js(["snapshotReasons", doc])
    third = [g for g in late_series_games if g.series_id == "s5"][2]
    named = [r for r in reasons if {"player", "opp_player"} & set(r["facts"])]
    assert named and len(reasons) == 2 * len(mini_champs)
    for r in named:
        fact = r["facts"].get("player") or r["facts"]["opp_player"]
        assert fact["last_on"] <= doc["as_of"][:10]
    assert all(r["facts"]["opp_player"]["team"] == "Rival" for r in named if "opp_player" in r["facts"])
    players = [p for t in doc["teams"] for p in t["players"]]
    assert all(d > 0 for p in players for d in p["days_since"])
    before = [g for g in late_series_games if g.t < third.t]
    pools = js(*[["deck", p, mini_champs, []] for p in players])
    for p, pool in zip(players, pools):
        games = [r["character_name"] for g in before for r in g.roster if r["player_id"] == p["id"]]
        assert set(pool["comfort"]) | set(pool["others"]) == set(games)
        assert sum(p["counts"]) == p["last20_games"] == len(games)


def test_snapshot_similarity_fills_only_its_columns():
    sim, = js(["snapshotSim", {"columns": [0, 2], "rows": [[1, 0.5], [0.2, 0.1], [0.5, 1]]}])
    assert sim == [[1, 0, 0.5], [0.2, 0, 0.1], [0.5, 0, 1]]


def reliability_entry(n, model, simple, diff_ci):
    keys = ("top1", "top3", "top5")
    verdict = {k: "wins" if lo > 0 else "loses" if hi < 0 else "ties" for k, (lo, hi) in zip(keys, diff_ci)}
    return {"n": n, "model": dict(zip(keys, model)), "best_simple": dict(zip(keys, simple)),
            "difference": {k: round(m - s, 1) for k, m, s in zip(keys, model, simple)},
            "ci95": {"difference": dict(zip(keys, diff_ci))}, "verdict": verdict}


RELIABILITY = {"phases": {"first_bans": [1, 6]}, "slices": {
    "all": reliability_entry(900, [20, 45, 60], [15, 40, 55], [[3, 7], [3, 7], [2, 8]]),
    "first_bans": reliability_entry(300, [10, 30, 45], [12, 31, 40], [[-4, -0.5], [-3, 1], [1, 9]]),
    "beyond_staples": {"n": 0, "model": {"top1": None}, "best_simple": {"top1": None}}}}


def test_reliability_table_reads_numbers_json_and_says_where_it_loses():
    rows, verdict = js(["reliabilityRows", RELIABILITY], ["reliabilityVerdict", RELIABILITY])
    assert [r["key"] for r in rows] == ["all", "first_bans"]
    bans = rows[1]
    assert bans["name"] == "First bans" and bans["detail"] == "actions 1-6" and bans["n"] == 300
    assert bans["cells"][0] == {"k": 1, "forecast": "10.0", "simple": "12.0", "difference": "\u22122.0",
                                "range": "\u22124.0 to \u22120.5", "verdict": "loses"}
    assert verdict == ("First bans: the forecast loses to the best simple ranking at top 1 and is level with it "
                       "within the noise at top 3. Every other figure in the table is a win for the forecast.")
    ties = {"slices": {"all": reliability_entry(9, [1, 2, 3], [1, 2, 3], [[-1, 1]] * 3)}}
    level, nothing = js(["reliabilityVerdict", ties], ["reliabilityVerdict", {}])
    assert level == ("All actions: the forecast is only level with the best simple ranking within the noise at top 1, "
                     "top 3 and top 5.")
    assert nothing == ""


def test_draft_enter_says_why_a_name_was_not_entered():
    reasons = {"Sion": "scratched", "Ahri": "picked in this game"}
    exact, taken, unknown, partial_taken, several, alias = js(
        ["draftEnter", "kaisa", CHAMPS, reasons], ["draftEnter", "ahri", CHAMPS, reasons],
        ["draftEnter", "asdf", CHAMPS, reasons], ["draftEnter", "si", CHAMPS, reasons],
        ["draftEnter", "so", CHAMPS, {}], ["draftEnter", "asol", CHAMPS, {}])
    assert exact == {"enter": "Kai'Sa"} and alias == {"enter": "Aurelion Sol"}
    assert taken == {"note": "Ahri is picked in this game: pick another."}
    assert unknown == {"note": "No champion called asdf"}
    assert partial_taken == {"note": "Sion is scratched: type more of the name or pick another."}
    assert several == {"enter": "Sona"}


def test_enter_takes_the_first_typeahead_hit_in_both_boxes():
    names, = js(["allChampions", ["Ahri"]])
    va, az = js(["searchHits", "Va", names], ["searchHits", "Az", names])
    assert va[0] == "Varus" and az[0] == "Azir"
    draft = js(["draftEnter", "Va", names, {}], ["draftEnter", "Az", names, {}],
               ["draftEnter", "Va", names, {"Varus": "banned in this game"}],
               ["draftEnter", "Az", names, {"Azir": "scratched"}])
    assert draft == [{"enter": "Varus"}, {"enter": "Azir"},
                     {"note": "Varus is banned in this game: type more of the name or pick another."},
                     {"note": "Azir is scratched: type more of the name or pick another."}]
    scratch = js(["burnEnter", "Va", names, []], ["burnEnter", "Az", names, []], ["burnEnter", "Va", names, ["Varus"]])
    assert scratch == [{"add": "Varus"}, {"add": "Azir"}, {"already": "Varus"}]


def test_typeahead_says_on_the_board_for_this_games_champions_and_scratched_for_earlier_ones():
    labels = js(["takenLabel", "scratched"], ["takenLabel", "banned in this game"],
                ["takenLabel", "picked in this game"], ["takenLabel", ""])
    assert labels == ["scratched", "on the board", "on the board", ""]


def test_a_valid_entry_clears_a_box_holding_a_name_no_champion_has():
    kept = js(["keepQuery", "xyzzy", CHAMPS], ["keepQuery", " xyzzy ", CHAMPS], ["keepQuery", "so", CHAMPS],
              ["keepQuery", "", CHAMPS])
    assert kept == ["", "", "so", ""]
    note, = js(["unknownNote", kept[0], CHAMPS])
    assert note == ""


def test_new_short_names_find_the_champion():
    names, = js(["allChampions", ["Ahri"]])
    wanted = {"ks": "K'Sante", "lb": "LeBlanc", "tk": "Tahm Kench", "asol": "Aurelion Sol", "mf": "Miss Fortune",
              "tf": "Twisted Fate", "j4": "Jarvan IV", "gp": "Gangplank", "kog": "Kog'Maw", "rek": "Rek'Sai",
              "ww": "Warwick", "xin": "Xin Zhao"}
    assert dict(zip(wanted, js(*[["resolve", a, names] for a in wanted]))) == wanted
    assert js(*[["draftEnter", a, names, {}] for a in wanted]) == [{"enter": v} for v in wanted.values()]


def test_a_coach_fix_moves_a_pick_to_another_open_player():
    players = [{"id": f"p{i}", "name": f"P{i}", "role": i, "counts": [0, 0], "recent": [0, 0]} for i in range(5)]
    players[0]["counts"] = [3, 0]
    players[0]["recent"] = [1.0, 0]
    draft = [None] * 6 + [0]
    guessed, fixed, taken = js(["locks", players, draft, "blue", None, [0, 3]],
                               ["locks", players, draft, "blue", None, [0, 3], [[6, "p4"]]],
                               ["locks", players, draft + [None, None, 1], "blue", None, [3, 3], [[9, "p3"]]])
    assert guessed == [["P0", 0]]
    assert fixed == [["P4", 0]]
    assert taken == [["P3", 0], ["P0", 1]]


def test_only_the_opponents_actions_are_scored_in_replay():
    suggestion = [{"champion": "Ahri"}, {"champion": "Sion"}, {"champion": "Sona"}]
    c9_ban = {"team_id": "c9", "champion": "Sion", "forecast": {"rank": 40, "ban_suggestion": suggestion}}
    c9_pick = {"team_id": "c9", "champion": "Lee", "forecast": {"rank": 1}}
    opp_hit = {"team_id": "fly", "champion": "Lee", "forecast": {"rank": 2}}
    opp_miss = {"team_id": "fly", "champion": "Lee", "forecast": {"rank": 9}}
    gone = {"team_id": "fly", "champion": "Lee", "forecast": None}
    results = js(*[["actionResult", a, 5, "fly"] for a in (c9_ban, c9_pick, opp_hit, opp_miss, gone)])
    assert results == [{"kind": "own", "text": ""}, {"kind": "own", "text": ""},
                       {"kind": "called", "text": "Called, ranked 2nd"}, {"kind": "missed", "text": "Missed, ranked 9th"},
                       {"kind": "none", "text": "No forecast"}]
    scored = js(*[["isScored", a, "fly"] for a in (c9_ban, c9_pick, opp_hit, gone)])
    assert scored == [False, False, True, False]
    other_series = js(["actionResult", c9_pick, 5, None], ["isScored", c9_pick, None])
    assert other_series == [{"kind": "called", "text": "Called, ranked 1st"}, True]


def draft_of(n):
    return [f"C{k}" for k in range(n)]


def test_start_next_game_moves_to_the_next_game_everywhere():
    picks = {"C6", "C7", "C8", "C9", "C10", "C11", "C16", "C17", "C18", "C19"}
    loaded, = js(["nextGame", draft_of(0), draft_of(20), 3])
    assert loaded["game"] == 4 and set(loaded["scratched"]) == picks
    burned = [f"B{i}" for i in range(13)]
    typed, fifth, last = js(["nextGame", burned, draft_of(20), 2], ["nextGame", burned, draft_of(20), 4],
                            ["nextGame", burned, draft_of(20), 5])
    assert typed["game"] == 3 and len(typed["scratched"]) == 23
    assert fifth["game"] == 5 and last["game"] == 5
    implied = js(["impliedGame", 23, None], ["impliedGame", 30, 3], ["impliedGame", 49, None], ["impliedGame", 0, None])
    assert implied == [3, 3, 5, 1]
    url, = js(["planHash", {"team": "7", "side": "blue", "game": loaded["game"], "burn": [], "draft": []}])
    assert url == "#plan?team=7&side=blue&game=4"


def test_changes_that_wipe_entries_ask_first():
    team = js(["replaceQuestion", "team", 0, 0], ["replaceQuestion", "team", 3, 0], ["replaceQuestion", "team", 0, 2])
    ask = "Change the opponent? This clears the board and the scratch list."
    assert team == ["", ask, ask]
    load = js(["replaceQuestion", "load", 0, 0], ["replaceQuestion", "load", 20, 0], ["replaceQuestion", "load", 0, 1])
    assert load[0] == "" and load[1] == load[2] == "Load games 1-2 of the real series? This replaces the board and the scratch list."
    side = js(["replaceQuestion", "side", 20, 0], ["replaceQuestion", "side", 0, 4])
    assert side == ["", "Switch sides? This clears the board."]


def test_a_series_chosen_while_paused_stays_paused_and_every_step_is_in_the_url():
    assert js(["openingStep", False], ["openingStep", True]) == [0, None]
    urls = js(*[["replayHash", {"series": "s1", "game": 2, "step": n}] for n in range(21)])
    assert urls == [f"#replay?series=s1&game=2&step={n}" for n in range(21)]
    back = js(*[["replay", u] for u in urls])
    assert [b["step"] for b in back] == list(range(21))


def test_proof_line_for_players_guessed_live():
    line, missing, empty = js(
        ["liveLine", {"top5": 61.23, "ci95": [59.1, 63.4], "true_player": 93.0}], ["liveLine", None],
        ["liveLine", {"top5": None}])
    assert line == ("With players guessed as the app does live: 61.2% (95% interval 59.1-63.4); the guess named the "
                    "player who really played the pick 93.0% of the time.")
    assert missing == empty == ""


def test_why_line_names_the_date_not_days_ago():
    facts = {"player": {"name": "Loki", "games": 8, "last_on": "2026-10-03", "recent": 1.2}}
    same_year, other_year = js(["whyLine", facts, "2026-10-13T00:26:24Z"], ["whyLine", facts, "2027-01-02T00:00:00Z"])
    assert same_year == "Loki played it 8 times, last on 3 Oct"
    assert other_year == "Loki played it 8 times, last on 3 Oct 2026"
