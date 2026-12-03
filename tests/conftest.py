import json
from pathlib import Path

import lightgbm as lgb
import pytest

from ff.data import BAN, PICK, Game, champion_list, to_days
from ff.features import build_rows
from ff.train import dataset

FIXTURES = Path(__file__).parent / "fixtures"
DRAFT_ORDER = ([(BAN, "blue"), (BAN, "red")] * 3
               + [(PICK, side) for side in ("blue", "red", "red", "blue", "blue", "red")]
               + [(BAN, "red"), (BAN, "blue")] * 2
               + [(PICK, side) for side in ("red", "blue", "blue", "red")])


def roster_rows(spec, teams, team_id, side, series_id):
    return [{"team_id": team_id, "team_name": teams[team_id]["name"], "side": side, "player_id": player,
             "player_name": player.upper(), "character_name": champ, "series_id": series_id}
            for player, champ in zip(teams[team_id]["players"], spec["picks"][team_id])]


def draft_actions(spec):
    left = {(kind, side): list(spec["picks" if kind == PICK else "bans"][spec[side]])
            for kind in (BAN, PICK) for side in ("blue", "red")}
    return [{"type": kind, "team": spec[side], "champ": left[(kind, side)].pop(0)} for kind, side in DRAFT_ORDER]


def make_game(spec, league):
    series_id = spec["series"]
    roster = (roster_rows(spec, league["teams"], spec["blue"], "blue", series_id)
              + roster_rows(spec, league["teams"], spec["red"], "red", series_id))
    return Game(to_days(league["start"]) + spec["day"], spec["number"], f"{series_id}-{spec['number']}",
                series_id, league["event"], spec["patch"], roster, draft_actions(spec))


@pytest.fixture
def mini_games():
    league = json.loads((FIXTURES / "mini_league.json").read_text())
    return [make_game(spec, league) for spec in league["games"]]


@pytest.fixture
def mini_champs(mini_games):
    return champion_list(mini_games)


@pytest.fixture
def mini_rows(mini_games, mini_champs):
    return build_rows(mini_games, mini_champs)[0]


@pytest.fixture
def tiny_model(mini_rows):
    params = {"objective": "lambdarank", "num_leaves": 4, "min_data_in_leaf": 1, "min_data_in_bin": 1,
              "verbose": -1, "num_threads": 1, "seed": 0}
    return lgb.train(params, dataset(mini_rows), 5)
