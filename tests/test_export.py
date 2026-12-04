import dataclasses
import json

import numpy as np
import pytest

from ff.export import (COMFORT_WINDOW, burned_before, comfort_counts, draft_shift, draft_sides, model_doc, teams_doc,
                       write_series)
from ff.features import FEATURES, SHORTLIST, History, build_rows


def walk(node, x):
    while "leaf_value" not in node:
        assert node["decision_type"] == "<="
        node = node["left_child"] if x[node["split_feature"]] <= node["threshold"] else node["right_child"]
    return node["leaf_value"]


def test_model_json_trees_reproduce_lightgbm(mini_rows, mini_champs, tiny_model):
    doc = model_doc(tiny_model, mini_champs, np.eye(len(mini_champs)))
    assert doc["feature_names"] == FEATURES and doc["champions"] == mini_champs and doc["shortlist"] == SHORTLIST
    assert np.array(doc["similarity"]).shape == (len(mini_champs), len(mini_champs))
    X = np.concatenate([r.X for r in mini_rows]).astype(np.float64)
    ours = [sum(walk(t, x) for t in doc["trees"]) for x in X]
    np.testing.assert_allclose(ours, tiny_model.predict(X), atol=1e-9)
    assert json.loads(json.dumps(doc)) == doc


def test_teams_json_snapshots_league_teams(mini_games, mini_champs):
    _, history = build_rows(mini_games, mini_champs)
    doc = teams_doc(mini_games, history)
    assert doc["patch"] == "26.2" and doc["champions"] == mini_champs
    assert set(doc["meta"]) == {"pick", "pres", "ban", "recent"}
    assert np.allclose(doc["meta"]["recent"], history.recent_presence(mini_games[-1].t), atol=1e-4)
    teams = {t["name"]: t for t in doc["teams"]}
    assert set(teams) == {"Cloud9 Kia", "Team B", "Team C"} and teams["Team C"]["league"] == "LCS"
    c9 = teams["Cloud9 Kia"]
    assert [p["id"] for p in c9["players"]] == ["a1", "a2", "a3", "a4", "a5"]
    a1 = c9["players"][0]
    fiora = mini_champs.index("Fiora")
    assert len(a1["counts"]) == len(mini_champs) and a1["counts"][fiora] == 1
    assert a1["days_since"][fiora] == 2.0 and a1["days_since"][mini_champs.index("Zed")] == 999.0
    assert set(c9["history"]) == {"bans", "picks", "banned_against"}


def test_teams_json_drops_test_accounts_and_players_with_under_three_2026_games(mini_games, mini_champs):
    renamed = [dataclasses.replace(g, roster=[{**r, "player_name": "C9TEST2"} if r["player_id"] == "a2" else r
                                              for r in g.roster]) for g in mini_games]
    _, history = build_rows(renamed, mini_champs)
    teams = {t["name"]: t for t in teams_doc(renamed, history)["teams"]}
    assert [p["id"] for p in teams["Cloud9 Kia"]["players"]] == ["a1", "a3", "a4", "a5"]
    assert teams["Team C"]["players"] == []
    assert len(teams["Team B"]["players"]) == 5


def test_pool_depth_counts_the_players_own_last_20_games(mini_games, mini_champs):
    _, history = build_rows(mini_games, mini_champs)
    a1 = next(t for t in teams_doc(mini_games, history)["teams"] if t["name"] == "Cloud9 Kia")["players"][0]
    played = {mini_champs[c]: n for c, n in enumerate(a1["last20"]) if n}
    assert played == {"Ahri": 2, "Udyr": 1, "Fiora": 1} and a1["last20_games"] == 4


def test_pool_depth_ignores_games_before_the_last_20_however_recent():
    history = History(["A", "B", "C"])
    history.plays["p"] = [(day, 0) for day in range(5)] + [(5 + day, 1 if day < 12 else 2) for day in range(20)]
    counts, games = comfort_counts(history, "p")
    assert counts.tolist() == [0, 12, 8] and games == COMFORT_WINDOW
    assert comfort_counts(history, "nobody")[0].tolist() == [0, 0, 0]


def test_tendencies_count_bans_and_picks_in_the_teams_2026_games(mini_games, mini_champs):
    _, history = build_rows(mini_games, mini_champs)
    team_b = next(t for t in teams_doc(mini_games, history)["teams"] if t["name"] == "Team B")["tendencies"]
    assert team_b["games"] == 5
    assert team_b["bans"][0] == {"champion": "Poppy", "n": 3} and len(team_b["bans"]) == 5
    assert [p["n"] for p in team_b["picks"]] == [2] * 5 and team_b["picks"][0]["champion"] == "Annie"
    assert team_b["shift"] == {"g1_games": 4, "g3_games": 0, "g45_games": 0, "g3plus_games": 0,
                                 "rises": [], "falls": []}


def test_draft_shift_compares_game_1_with_games_3_and_later():
    drafts = [(1, {"Azir"}, {"Braum"}), (1, {"Azir"}, {"Corki"}), (2, {"Xayah"}, set()),
              (3, {"Diana"}, {"Braum"}), (4, set(), {"Diana"})]
    shift = draft_shift(drafts)
    assert shift["g1_games"] == 2 and shift["g3plus_games"] == 2
    assert shift["g3_games"] == 1 and shift["g45_games"] == 1
    assert shift["rises"] == [{"champion": "Diana", "g1": 0, "g3plus": 2, "g3": 1, "g45": 1}]
    assert shift["falls"] == [{"champion": "Azir", "g1": 2, "g3plus": 0, "g3": 0, "g45": 0},
                              {"champion": "Corki", "g1": 1, "g3plus": 0, "g3": 0, "g45": 0}]


def three_game_series(games):
    """The fixture with s2's game relabelled as game 3 of s1."""
    return [dataclasses.replace(g, series_id="s1", number=3, game_id="s1-3") if g.series_id == "s2" else g
            for g in games]


def test_each_team_carries_its_latest_series_of_three_or_more_games(mini_games, mini_champs):
    games = three_game_series(mini_games)
    _, history = build_rows(games, mini_champs)
    teams = {t["name"]: t for t in teams_doc(games, history)["teams"]}
    real = teams["Team B"]["latest_series"]
    assert real["series_id"] == "s1" and real["games"] == 3 and real["cloud9"] is True
    assert real["other"] == {"id": "T1", "name": "Cloud9 Kia"} and real["side"] == "red"
    assert real["burned"] == burned_before(games)["s1-3"] and len(real["burned"]) == 20
    assert teams["Cloud9 Kia"]["latest_series"]["other"]["name"] == "Team B"
    assert teams["Team C"]["latest_series"] is None


@pytest.mark.parametrize("scorer", ["next_pick", "mix_0.5", "usual_plus_meta"])
def test_cloud9_ban_turns_carry_three_suggested_bans(mini_games, mini_champs, tiny_model, tmp_path, scorer):
    write_series(mini_games, mini_champs, tiny_model, tmp_path, scorer)
    game = json.loads((tmp_path / "series" / "s1.json").read_text())["games"][1]
    for k, a in enumerate(game["actions"]):
        suggestion = a["forecast"].get("ban_suggestion")
        assert (suggestion is not None) == (a["type"] == "ban" and a["team_id"] == "T1")
        if suggestion is None:
            continue
        later = {b["champion"] for b in game["actions"][k + 1:] if b["type"] == "pick" and b["team_id"] == "T2"}
        taken = set(game["burned_before"]) | {b["champion"] for b in game["actions"][:k]}
        assert len(suggestion) == 3 and [x["why"]["rank"] for x in suggestion] == [1, 2, 3]
        assert not {x["champion"] for x in suggestion} & taken
        assert all(x["picked_later"] == (x["champion"] in later) for x in suggestion)


def test_replay_totals_count_opponent_actions_over_every_cloud9_game(mini_games, mini_champs, tiny_model, tmp_path):
    write_series(mini_games, mini_champs, tiny_model, tmp_path, "next_pick")
    totals = json.loads((tmp_path / "replay_totals.json").read_text())
    assert totals["games"] == 4 and totals["actions"] == 40
    assert 0 <= totals["called"] <= 40 and totals["pct"] == round(100 * totals["called"] / 40, 1)


def test_series_json_has_forecasts_for_every_action(mini_games, mini_champs, tiny_model, tmp_path):
    write_series(mini_games, mini_champs, tiny_model, tmp_path, "next_pick")
    index = json.loads((tmp_path / "series_index.json").read_text())
    assert [s["series_id"] for s in index] == ["s1", "s2", "s3", "s4"]
    assert [s["cloud9"] for s in index] == [True, True, True, False]
    s1 = json.loads((tmp_path / "series" / "s1.json").read_text())
    game1, game2 = s1["games"]
    assert game1["burned_before"] == [] and game2["burned_before"] == burned_before(mini_games)["s1-2"]
    assert len(game2["burned_before"]) == 10 and game2["blue"]["name"] == "Team B"
    assert len(game2["actions"]) == 20
    first = game2["actions"][0]
    assert first["type"] == "ban" and first["side"] == "blue" and first["champion"] == "Poppy"
    probs = [c["p"] for c in first["forecast"]["top5"]]
    assert len(probs) == 5 and probs == sorted(probs, reverse=True) and sum(probs) <= 1.003
    assert not {c["champion"] for c in first["forecast"]["top5"]} & set(game2["burned_before"])
    assert all(1 <= a["forecast"]["rank"] <= len(mini_champs) for a in game2["actions"])


def test_series_json_names_the_player_of_every_pick(mini_games, mini_champs, tiny_model, tmp_path):
    write_series(mini_games, mini_champs, tiny_model, tmp_path, "next_pick")
    game = json.loads((tmp_path / "series" / "s1.json").read_text())["games"][1]
    roster = {(r["team_id"], r["character_name"]): r["player_name"]
              for g in mini_games if g.game_id == game["game_id"] for r in g.roster}
    picks = [a for a in game["actions"] if a["type"] == "pick"]
    assert len(picks) == 10
    assert all(a["player"] and a["player"] == roster[(a["team_id"], a["champion"])] for a in picks)
    assert all(a["player"] is None for a in game["actions"] if a["type"] == "ban")


def test_why_facts_give_the_date_a_player_last_played_it(mini_games, mini_champs, tiny_model, tmp_path):
    write_series(mini_games, mini_champs, tiny_model, tmp_path, "next_pick")
    facts = []
    for path in (tmp_path / "series").glob("*.json"):
        for game in json.loads(path.read_text())["games"]:
            facts += [(game["started_at"], r["why"][key]) for a in game["actions"] if a["forecast"]
                      for r in a["forecast"]["top5"] for key in ("player", "opp_player") if key in r["why"]]
    assert facts
    for started, fact in facts:
        assert "days" not in fact and len(fact["last_on"]) == 10 and fact["last_on"] < started[:10]


def test_board_sides_follow_the_draft_order_not_the_roster_label(mini_games):
    game = mini_games[0]
    flipped = [{**r, "side": "red" if r["side"] == "blue" else "blue"} for r in game.roster]
    swapped = dataclasses.replace(game, roster=flipped)
    first = game.actions[0]["team"]
    assert draft_sides(swapped, game.actions)[first] == "blue"
    assert set(draft_sides(swapped, game.actions).values()) == {"blue", "red"}
    assert draft_sides(swapped, []) == {tm: swapped.side(tm) for tm in swapped.teams()}
