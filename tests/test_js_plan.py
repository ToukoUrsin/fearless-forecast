import dataclasses
import json
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

from ff.data import PICK
from ff.export import WEB_DATA, model_doc, write_json, write_series, write_snapshots
from ff.features import History, draft_sequence
from ff.roles import NO_ROLE, ROLES, guess_owner

NODE = shutil.which("node")
SCRIPT = Path(__file__).parent / "js_plan.mjs"
pytestmark = pytest.mark.skipif(NODE is None, reason="node is not installed")
LYON_SERIES = "3000378"


def js(*args):
    out = subprocess.run([NODE, str(SCRIPT), *map(str, args)], capture_output=True, text=True, check=True, timeout=120)
    return json.loads(out.stdout)


def case(players, c, sim, roles):
    """A guess_owner input as Python reads it, and as draft.js owner() reads it."""
    seats = [(p["id"], p["role"], SimpleNamespace(counts=np.array(p["counts"]), recent=np.array(p["recent"])))
             for p in players]
    return guess_owner(seats, c, roles, sim), {"players": players, "taken": [], "c": c, "sim": sim.tolist(),
                                               "roles": [int(r) for r in roles]}


def fixture_cases(games, champs):
    """Every pick of every game after the first, with the open players the roster leaves at that pick."""
    history, out = History(champs), []
    for game in games:
        if history.lineups:
            player_roles, champion_roles = history.roles()
            sim = history.similarity()
            open_ = {tm: [r for r in game.roster if r["team_id"] == tm] for tm in game.teams()}
            for a in draft_sequence(game, history.index):
                if a["type"] != PICK:
                    continue
                players = [{"id": r["player_id"], "role": player_roles.get(r["player_id"], NO_ROLE),
                            "counts": history.player(r["player_id"], game.t).counts.tolist(),
                            "recent": history.player(r["player_id"], game.t).recent.tolist()} for r in open_[a["team"]]]
                out.append(case(players, history.index[a["champ"]], sim, champion_roles))
                open_[a["team"]] = [r for r in open_[a["team"]] if r["character_name"] != a["champ"]]
        history.update(game)
    return out


def random_cases(n=300, champs=8):
    """Small pools with ties, unknown roles, nobody in the role and nobody who played it."""
    rng = np.random.default_rng(0)
    out = []
    for _ in range(n):
        sim = np.round(rng.random((champs, champs)), 2)
        roles = rng.integers(-1, ROLES, champs)
        players = [{"id": f"p{i}", "role": int(rng.integers(-1, ROLES)),
                    "counts": rng.integers(0, 3, champs).tolist() if rng.random() < 0.7 else [0] * champs,
                    "recent": np.round(rng.random(champs) * rng.integers(0, 2, champs), 1).tolist()}
                   for i in range(int(rng.integers(1, 6)))]
        out.append(case(players, int(rng.integers(champs)), sim, roles))
    return out


def test_js_gives_each_pick_to_the_same_player_as_python(late_series_games, mini_champs, tmp_path):
    cases = fixture_cases(late_series_games, mini_champs) + random_cases()
    path = tmp_path / "cases.json"
    write_json(path, [c for _, c in cases])
    assert js("owner", path) == [want for want, _ in cases]


def deck_player(pid, role, comfort, n=12):
    """A player with 3 games on each comfort champion (index) and nothing else."""
    counts = [3 if c in comfort else 0 for c in range(n)]
    return {"id": pid, "name": pid, "role": role, "counts": counts, "recent": [float(x) for x in counts],
            "last20": counts, "days_since": [5.0 if x else 999.0 for x in counts]}


def panels(tmp_path, scratched=(), who=()):
    """Cloud9 Kia (red; Ace plays role 0 on champions 0-2, Bo role 1 on 3-5) against an opponent (blue): 6 bans, the
    opponent picks 3 (Yan's), then Cloud9 Kia picks 0, a role-0 champion."""
    board = {"opp": {"players": [deck_player("Xu", 0, {0, 1, 2}), deck_player("Yan", 1, {3, 4, 5})]},
             "own": {"players": [deck_player("Ace", 0, {0, 1, 2}), deck_player("Bo", 1, {3, 4, 5})]},
             "side": "blue", "draft": [6, 7, 8, 9, 10, 11, 3, 0], "roles": [0, -1, -1, 1] + [-1] * 8,
             "who": [list(x) for x in who], "champs": [f"c{i}" for i in range(12)], "scratched": list(scratched)}
    path = tmp_path / "board.json"
    write_json(path, board)
    out = js("decks", path)
    return [{p["name"]: (p["locked"], p["left"], p["dry"]) for p in out[side]} for side in ("opp", "own")]


def test_cloud9_panel_follows_the_board_as_the_opponent_panel_does(tmp_path):
    opp, own = panels(tmp_path)
    assert opp == {"Xu": (None, 2, True), "Yan": ("c3", 2, False)}
    assert own == {"Ace": ("c0", 2, False), "Bo": (None, 2, True)}
    _, burned = panels(tmp_path, scratched=[4, 5])
    assert burned == {"Ace": ("c0", 2, False), "Bo": (None, 0, True)}
    _, moved = panels(tmp_path, who=[(7, "Bo")])
    assert moved == {"Ace": (None, 2, True), "Bo": ("c0", 2, False)}


def test_a_coach_fix_on_the_opponent_leaves_the_cloud9_panel_alone(tmp_path):
    opp, own = panels(tmp_path, who=[(6, "Xu")])
    assert opp == {"Xu": ("c3", 2, False), "Yan": (None, 2, True)}
    assert own == {"Ace": ("c0", 2, False), "Bo": (None, 2, True)}


def plan_forecasts(model, snapshot, series, game, who=()):
    return js("plan", model, snapshot, series, game, json.dumps([list(x) for x in who]))


def replay_forecasts(series_path, number):
    game = next(g for g in json.loads(Path(series_path).read_text())["games"] if g["number"] == number)
    return game, [[r["champion"] for r in a["forecast"]["top5"]] if a["forecast"] else None for a in game["actions"]]


def true_players(game, snapshot_path):
    """The coach's fixes that put every pick on the player who really played it: [(action index, player id)]."""
    ids = {p["name"].strip(): p["id"] for t in json.loads(Path(snapshot_path).read_text())["teams"]
           for p in t["players"]}
    return [(k, ids[a["player"].strip()]) for k, a in enumerate(game["actions"]) if a["type"] == "pick"]


def same(plan, replay):
    return [k for k, (p, r) in enumerate(zip(plan, replay)) if r is not None and p != r]


def fresh_picks(game):
    """The game with its picks swapped for champions the fixture only ever bans, so games 1-2 burned none of them."""
    fresh = {"T1": ["Karma", "Lux", "Maokai", "Nami", "Orianna"], "T2": ["Poppy", "Quinn", "Rell", "Sion", "Teemo"]}
    left = {tm: list(names) for tm, names in fresh.items()}
    actions = [{**a, "champ": left[a["team"]].pop(0)} if a["type"] == PICK else a for a in game.actions]
    seat = {tm: iter(names) for tm, names in fresh.items()}
    roster = [{**r, "character_name": next(seat[r["team_id"]])} for r in game.roster]
    return dataclasses.replace(game, actions=actions, roster=roster)


def test_plan_on_a_loaded_series_forecasts_game_three_as_replay(late_series_games, mini_champs, tiny_model, tmp_path):
    games = [fresh_picks(g) if g.game_id == "s5-3" else g for g in late_series_games]
    history = write_series(games, mini_champs, tiny_model, tmp_path, "next_pick")
    write_json(tmp_path / "model.json", model_doc(tiny_model, mini_champs, history.similarity()))
    write_snapshots(games, mini_champs, {"s5"}, tmp_path)
    paths = [tmp_path / "model.json", tmp_path / "snapshots" / "s5.json", tmp_path / "series" / "s5.json"]
    game, replay = replay_forecasts(paths[2], 3)
    plan = plan_forecasts(*paths, 3, true_players(game, paths[1]))
    assert len(plan) == len(replay) == 20 and sum(r is not None for r in replay) == 10
    assert same(plan, replay) == []


LYON = [WEB_DATA / "model.json", WEB_DATA / "snapshots" / f"{LYON_SERIES}.json", WEB_DATA / "series" / f"{LYON_SERIES}.json"]


@pytest.mark.skipif(not all(p.exists() for p in LYON), reason="run the pipeline (make all) to export the LYON series")
def test_plan_matches_replay_on_every_action_of_lyon_game_three():
    game, replay = replay_forecasts(LYON[2], 3)
    fixes = true_players(game, LYON[1])
    assert same(plan_forecasts(*LYON, 3, fixes), replay) == []
    # Tactical (the ADC) played Cassiopeia, a mid champion: the live guess gives it to the mid, so until the coach
    # moves it the open players differ from Replay's (true rosters). That one tap is all it takes.
    cassiopeia = [(k, p) for k, p in fixes if game["actions"][k]["champion"] == "Cassiopeia"]
    assert same(plan_forecasts(*LYON, 3, cassiopeia), replay) == []
    unfixed = same(plan_forecasts(*LYON, 3), replay)
    assert unfixed and min(unfixed) > cassiopeia[0][0]


def handoff_forecasts(paths, game, team, guess=False):
    return js("handoff", *paths, game, team, *(["guess"] if guess else []))


def test_open_in_plan_carries_the_real_players_so_plan_matches_replay(late_series_games, mini_champs, tiny_model,
                                                                     tmp_path):
    games = [fresh_picks(g) if g.game_id == "s5-3" else g for g in late_series_games]
    history = write_series(games, mini_champs, tiny_model, tmp_path, "next_pick")
    write_json(tmp_path / "model.json", model_doc(tiny_model, mini_champs, history.similarity()))
    write_snapshots(games, mini_champs, {"s5"}, tmp_path)
    paths = [tmp_path / "model.json", tmp_path / "snapshots" / "s5.json", tmp_path / "series" / "s5.json"]
    game, replay = replay_forecasts(paths[2], 3)
    for team in (game["blue"]["id"], game["red"]["id"]):
        assert same(handoff_forecasts(paths, 3, team), replay) == []


@pytest.mark.skipif(not all(p.exists() for p in LYON), reason="run the pipeline (make all) to export the LYON series")
def test_open_in_plan_on_the_flagship_replay_game_agrees_on_every_action():
    game, replay = replay_forecasts(LYON[2], 3)
    lyon = next(t["id"] for t in (game["blue"], game["red"]) if t["name"].strip() != "Cloud9 Kia")
    assert sum(r is not None for r in replay) >= 10
    assert same(handoff_forecasts(LYON, 3, lyon), replay) == []
    assert same(handoff_forecasts(LYON, 3, lyon, guess=True), replay)
