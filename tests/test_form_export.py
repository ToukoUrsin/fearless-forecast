import json

from ff.data import day_to_iso
from ff.features import History
from ff.form_export import board_series, write_forms


def history_before(games, game, champs):
    before = History(champs)
    for g in games:
        if g.t < game.t:
            before.update(g)
    return before


def test_board_series_are_2026_cloud9_series_with_two_or_more_games(late_series_games):
    assert board_series(late_series_games) == {"s1", "s5"}


def test_each_game_gets_the_form_from_the_games_before_it_only(late_series_games, mini_champs, tmp_path):
    games = late_series_games
    index = write_forms(games, mini_champs, {"s5"}, tmp_path)
    assert index == {"s5": [1, 2, 3]}
    assert json.loads((tmp_path / "form" / "index.json").read_text()) == {"s5": [1, 2, 3]}
    totals = []
    for game in (g for g in games if g.series_id == "s5"):
        doc = json.loads((tmp_path / "form" / f"s5-{game.number}.json").read_text())
        assert doc["series_id"] == "s5" and doc["game"] == game.number and doc["as_of"] == day_to_iso(game.t)
        before = history_before(games, game, mini_champs)
        for team in doc["teams"]:
            for player in team["players"]:
                assert sum(player["counts"]) == len(before.plays[player["id"]])
        totals.append(sum(sum(p["counts"]) for t in doc["teams"] for p in t["players"]))
    assert totals == sorted(totals) and len(set(totals)) == 3


def test_old_form_files_are_removed(late_series_games, mini_champs, tmp_path):
    (tmp_path / "form").mkdir()
    (tmp_path / "form" / "old-1.json").write_text("{}")
    write_forms(late_series_games, mini_champs, {"s5"}, tmp_path)
    assert sorted(p.name for p in (tmp_path / "form").glob("*.json")) == ["index.json", "s5-1.json", "s5-2.json",
                                                                           "s5-3.json"]
