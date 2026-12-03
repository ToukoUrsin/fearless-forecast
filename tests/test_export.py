import dataclasses
import json

import numpy as np

from ff.export import burned_before, draft_sides, model_doc, teams_doc, write_series
from ff.features import FEATURES, SHORTLIST, build_rows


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
    assert set(doc["meta"]) == {"pick", "pres", "ban"}
    teams = {t["name"]: t for t in doc["teams"]}
    assert set(teams) == {"Cloud9 Kia", "Team B", "Team C"} and teams["Team C"]["league"] == "LCS"
    c9 = teams["Cloud9 Kia"]
    assert [p["id"] for p in c9["players"]] == ["a1", "a2", "a3", "a4", "a5"]
    a1 = c9["players"][0]
    fiora = mini_champs.index("Fiora")
    assert len(a1["counts"]) == len(mini_champs) and a1["counts"][fiora] == 1
    assert a1["days_since"][fiora] == 2.0 and a1["days_since"][mini_champs.index("Zed")] == 999.0
    assert set(c9["history"]) == {"bans", "picks", "banned_against"}


def test_series_json_has_forecasts_for_every_action(mini_games, mini_champs, tiny_model, tmp_path):
    write_series(mini_games, mini_champs, tiny_model, tmp_path)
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


def test_board_sides_follow_the_draft_order_not_the_roster_label(mini_games):
    game = mini_games[0]
    flipped = [{**r, "side": "red" if r["side"] == "blue" else "blue"} for r in game.roster]
    swapped = dataclasses.replace(game, roster=flipped)
    first = game.actions[0]["team"]
    assert draft_sides(swapped, game.actions)[first] == "blue"
    assert set(draft_sides(swapped, game.actions).values()) == {"blue", "red"}
    assert draft_sides(swapped, []) == {tm: swapped.side(tm) for tm in swapped.teams()}
