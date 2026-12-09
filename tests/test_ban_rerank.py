"""Task 29: the ban reranker's state, ban sheet, features and ranks (ff/ban_rerank.py), and their JS twin."""
import json
import shutil
import subprocess
from pathlib import Path

import lightgbm as lgb
import pytest

from ff.ban_rerank import (FEATURES, NO_GAP, NO_RANK, History, by_rank, features, matrix, model_doc, opponent_bans,
                           ranked, report, series_table, sheet_of, team_games, with_rows)

NODE = shutil.which("node")
SCRIPT = Path(__file__).parent / "ban_rerank_parity.mjs"


def state(**over):
    """O banned Vi in phase 1 of games 1 and 2, Ahri in phase 1 of game 1, Akali in phase 2 of games 1 and 2, and
    Karma in phase 2 of game 2; Gnar is burned. T's mid owns Azir (6 games) and Ahri (2)."""
    base = {"game": 3,
            "earlier": [{"number": 1, "bans": [["Vi", 1], ["Ahri", 1], ["Akali", 0]]},
                        {"number": 2, "bans": [["Vi", 1], ["Akali", 0], ["Karma", 0]]}],
            "burned": ["Gnar"],
            "pre": {"bans": {"Rumble": 4, "Gnar": 6, "Vi": 1}, "p1": {"Rumble": 3}},
            "tpick": {"Azir": 3},
            "players": [{"id": "p-mid", "role": 2, "pool": {"Azir": 6, "Ahri": 2}, "pool90": {"Azir": 2}},
                        {"id": "p-top", "role": 0, "pool": {"Ahri": 2, "Gnar": 9}, "pool90": {}}],
            "meta": {"counts": {"Rell": 8, "Vi": 4, "Gnar": 9}, "games": 4}}
    return {**base, **over}


def test_the_sheet_orders_by_phase1_count_then_total_then_latest_then_name_and_pads():
    sheet, p1, tot, latest = sheet_of(state())
    # In-series: Vi (2 p1), Ahri (1 p1), then Akali (0 p1, 2 total) before Karma (0 p1, 1 total); then the pre-series
    # bans (Rumble, Vi already in), then the meta (Rell); Gnar is burned everywhere.
    assert sheet == ["Vi", "Ahri", "Akali", "Karma", "Rumble", "Rell"]
    assert (p1["Vi"], tot["Akali"], latest["Karma"]) == (2, 2, 2)
    tie = state(earlier=[{"number": 1, "bans": [["Zed", 1], ["Ahri", 1]]}, {"number": 2, "bans": [["Yone", 1]]}])
    assert sheet_of(tie)[0][:3] == ["Yone", "Ahri", "Zed"]  # same counts: the latest game first, then the name


def test_features_match_the_spike_definitions():
    cands, rows, sheet = features(state())
    assert cands == sorted(cands) and "Gnar" not in cands
    assert set(cands) == {"Vi", "Ahri", "Akali", "Karma", "Rumble", "Rell", "Azir"}
    f = {c: dict(zip(FEATURES, row)) for c, row in zip(cands, rows)}
    assert f["Vi"] == {"s_p1": 2, "s_tot": 2, "s_last": 1, "s_gap": 1, "n_earlier": 2, "sheet_rank": 0, "pre10": 1,
                       "pre10_p1": 0, "meta": 1.0, "own_pool": 0, "own_pool90": 0, "own_role_hint": -1, "t_pick10": 0,
                       "cand_owner_share": 0}
    assert f["Ahri"]["s_last"] == 0 and f["Ahri"]["s_gap"] == 2
    # Two players own Ahri with 2 games each: the larger player id owns it (p-top > p-mid), as in spike B.
    assert (f["Ahri"]["own_pool"], f["Ahri"]["own_role_hint"], f["Ahri"]["cand_owner_share"]) == (2, 0, 2 / 11)
    assert f["Azir"] == {**f["Azir"], "s_gap": NO_GAP, "sheet_rank": NO_RANK, "own_pool": 6, "own_pool90": 2,
                         "own_role_hint": 2, "t_pick10": 3, "cand_owner_share": 0.75}
    assert f["Rell"]["meta"] == 2.0


def test_owner_share_counts_games_with_no_champion_in_the_feed():
    """Spike B's pool total counts a game whose champion the feed left empty; such a game is never a candidate."""
    hand = state(players=[{"id": "p-mid", "role": 2, "pool": {"Azir": 6, "Ahri": 2}, "pool90": {"Azir": 2}, "games": 9}])
    cands, rows, _ = features(hand)
    f = {c: dict(zip(FEATURES, row)) for c, row in zip(cands, rows)}
    assert "" not in cands and f["Azir"]["cand_owner_share"] == 6 / 9 and f["Azir"]["own_pool"] == 6


def test_ranks_break_score_ties_by_sheet_rank_then_name():
    cands, rows, _ = features(state())
    assert ranked(cands, rows, [0.0] * len(cands)) == ["Vi", "Ahri", "Akali", "Karma", "Rumble"]
    scores = [1.0 if c == "Azir" else 0.0 for c in cands]
    assert ranked(cands, rows, scores, 3) == ["Azir", "Vi", "Ahri"]


def test_opponent_bans_mark_the_first_six_bans_of_the_game(mini_games):
    game = mini_games[0]
    blue = opponent_bans(game, "T1")
    assert [first for _, first in blue] == [1, 1, 1, 0, 0]
    assert [c for c, _ in blue] == ["Karma", "Lux", "Maokai", "Nami", "Orianna"]


def test_states_use_only_games_before_the_series_and_this_series_earlier_games(late_series_games, mini_champs):
    history = History(late_series_games, mini_champs)
    entries = team_games(history)
    assert entries and all(e["game"] >= 2 and e["state"]["earlier"] for e in entries)
    s5 = [e for e in entries if e["series"] == "s5" and e["game"] == 3 and e["team"] == "T1"][0]
    st = s5["state"]
    assert [g["number"] for g in st["earlier"]] == [1, 2]
    # Burned: every champion either team picked in games 1 and 2 of s5.
    assert {"Ahri", "Fiora", "Udyr", "Zed"} <= set(st["burned"])
    start = history.series_start["s5"]
    # Pools come from games before the series start only (s1, s2 and the rest), never from s5 itself.
    for player in st["players"]:
        assert sum(player["pool"].values()) == sum(1 for t, c, sid in history.player_games[player["id"]]
                                                   if t < start and sid != "s5" and c)
    # The opponent's pre-series bans are its last 10 games before s5 started.
    assert st["pre"] == history.team("T2", start)["pre"]
    assert st["meta"]["games"] >= 1


def test_series_table_gives_each_game_its_own_form(late_series_games, mini_champs):
    history = History(late_series_games, mini_champs)
    table = series_table(history, "s5")
    assert sorted(table["games"]) == ["1", "2", "3"] and set(table["teams"]) == {"T1", "T2"}
    entry = [e for e in team_games(history) if e["series"] == "s5" and e["game"] == 2 and e["team"] == "T2"][0]
    assert table["games"]["2"]["players"]["T2"] == entry["state"]["players"]
    assert table["games"]["2"]["meta"] == entry["state"]["meta"]
    assert table["teams"]["T1"]["pre"] == entry["state"]["pre"]
    assert table["teams"]["T2"]["tpick"] == entry["state"]["tpick"]
    json.dumps(table)  # plain JSON


def test_report_pairs_lists_and_by_rank_counts_hits():
    rows = [{"series": "a", "game": 2, "actual": ["Vi", "Ahri"], "lists": {"rerank": ["Vi", "Ahri", "Zed"], "sheet": ["Vi", "Zed", "Yone"]}},
            {"series": "b", "game": 3, "actual": ["Azir"], "lists": {"rerank": ["Zed", "Azir"], "sheet": ["Azir", "Zed"]}}]
    out = report(rows)
    assert (out["team_games"], out["series"], out["phase1_bans"]) == (2, 2, 3)
    assert out["by_k"]["3"]["lists"]["rerank"]["hits"] == 3 and out["by_k"]["3"]["lists"]["sheet"]["hits"] == 2
    assert out["by_k"]["3"]["differences"]["rerank_vs_sheet"]["recall_points"] == 33.3
    ranks = by_rank(rows)
    assert [(r["rank"], r["n"], r["banned"]) for r in ranks] == [(1, 2, 1), (2, 2, 2), (3, 1, 0)]


@pytest.mark.skipif(NODE is None, reason="node is not installed")
def test_js_ranks_python_states_the_same(late_series_games, mini_champs, tmp_path):
    entries = with_rows(team_games(History(late_series_games, mini_champs)))
    X, y = matrix(entries)
    params = {"objective": "binary", "num_leaves": 4, "min_data_in_leaf": 1, "min_data_in_bin": 1, "verbose": -1,
              "num_threads": 1, "seed": 0}
    model = lgb.train(params, lgb.Dataset(X, y), 5)
    raw = model.predict(X, raw_score=True)
    expected, at = [], 0
    for e in entries:
        expected.append(ranked(e["cands"], e["rows"], [float(v) for v in raw[at:at + len(e["cands"])]]))
        at += len(e["cands"])
    (tmp_path / "model.json").write_text(json.dumps(model_doc(model, 5)))
    (tmp_path / "states.json").write_text(json.dumps([{"state": e["state"]} for e in entries]))
    out = subprocess.run([NODE, str(SCRIPT), "states", tmp_path / "model.json", tmp_path / "states.json"],
                         capture_output=True, text=True, check=True, timeout=120)
    assert json.loads(out.stdout) == expected
    hand = state()
    (tmp_path / "hand.json").write_text(json.dumps([{"state": hand}]))
    out = subprocess.run([NODE, str(SCRIPT), "states", tmp_path / "model.json", tmp_path / "hand.json"],
                         capture_output=True, text=True, check=True, timeout=120)
    cands, rows, _ = features(hand)
    assert json.loads(out.stdout) == [ranked(cands, rows, [float(v) for v in model.predict(rows, raw_score=True)])]
