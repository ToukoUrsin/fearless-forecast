import collections

from ff.data import champion_list, series_games
from ff.lint_backtest import lint_report
from ff.lint_export import fearless_counts
from ff.runway_backtest import (is_off_pool, is_warning, player_games, player_pool, repeat_ban_set, runway_left,
                                runway_report)
from test_lint_backtest import make_game

BANS = ["Xerath", "Viktor", "Zed", "Karma", "Nautilus"]


def lyon(tag):
    """LYON picks a new champion name every game, so no LYON player has a pool."""
    return [f"L{tag}{i}" for i in range(5)]


def runway_games():
    """Synthetic: before the series Cloud9's players each have two pool champions (2 games each); bot also has Ashe once.
    Game 1 burns both bot champions and LYON's phase-1 bans (Vi, Syndra, Zed) become game 2's repeat-ban set."""
    prior = [["Garen", "Ahri", "Vi", "Jinx", "Lulu"]] * 2 + [["Darius", "Syndra", "Sejuani", "Ezreal", "Nami"]] * 2 \
        + [["Sion", "Zoe", "Elise", "Ashe", "Bard"]]
    games = [make_game(f"p{i}", 1, f"2026-09-0{i + 1}T12:00:00Z", picks, lyon(f"p{i}"), BANS, ["Vi", "Syndra", "Zed", "Braum", "Rakan"])
             for i, picks in enumerate(prior)]
    games.append(make_game("s", 1, "2026-10-03T12:00:00Z", ["Camille", "Orianna", "Viego", "Ezreal", "Milio"],
                           ["Renekton", "LeBlanc", "LeeSin", "Jinx", "Rell"], BANS, ["Vi", "Syndra", "Zed", "Braum", "Rakan"]))
    games.append(make_game("s", 2, "2026-10-04T12:00:00Z", ["Garen", "Ahri", "Sejuani", "Ashe", "Lulu"],
                           lyon("s2"), BANS, ["Taric", "Janna", "Yasuo", "Braum", "Rakan"]))
    return games


def test_left_is_pool_minus_fearless_burns_minus_repeat_bans():
    assert player_pool(collections.Counter({"Jinx": 2, "Ezreal": 5, "Ashe": 1})) == {"Jinx", "Ezreal"}
    assert runway_left({"Jinx", "Ezreal", "Kai'Sa"}, burned={"Jinx", "Garen"}, banned={"Kai'Sa"}) == {"Ezreal"}
    assert is_warning({"Jinx", "Ezreal"}, {"Ezreal"}) and is_warning({"Jinx"}, set())
    assert not is_warning({"Jinx", "Ezreal"}, {"Jinx", "Ezreal"})
    assert not is_warning(set(), set())  # lint.js never warns for a player with no pool
    games = runway_games()
    assert repeat_ban_set([games[5]], "lyon") == {"Vi", "Syndra", "Zed"}


def test_off_pool_means_fewer_than_two_stage_games_before_the_series():
    counts = collections.Counter({"Jinx": 2, "Ashe": 1})
    assert not is_off_pool(counts, "Jinx")
    assert is_off_pool(counts, "Ashe") and is_off_pool(counts, "Zoe")


def test_player_games_warn_and_score_each_player_in_game_two():
    games = runway_games()
    rows = player_games(games, fearless_counts(games, series_games(games)))
    assert {row["game"] for row in rows} == {2} and len(rows) == 10
    c9 = {row["player_id"]: row for row in rows if row["team"] == "Cloud9 Kia"}
    assert c9["c9-0"]["left"] == ["Darius", "Garen"] and not c9["c9-0"]["warned"]
    assert c9["c9-1"]["left"] == ["Ahri"] and c9["c9-1"]["warned"] and not c9["c9-1"]["off_pool"]
    assert c9["c9-2"]["left"] == ["Sejuani"] and c9["c9-2"]["warned"]
    bot = c9["c9-3"]
    assert bot["left"] == [] and bot["warned"] and bot["off_pool"] and bot["picked"] == "Ashe" and bot["picked_games"] == 1
    assert not any(row["warned"] for row in rows if row["team"] == "LYON")
    assert all(row["off_pool"] and row["pool_size"] == 0 for row in rows if row["team"] == "LYON")


def test_runway_report_counts_comparisons_examples_and_claims_nothing_under_30_warnings():
    games = runway_games()
    report = runway_report(games, fearless_counts(games, series_games(games)))
    assert (report["n_series"], report["n_player_games"], report["empty_pool_player_games"]) == (1, 10, 5)
    assert (report["warned"], report["off_pool"], report["precision"]) == (3, 1, 33.3)
    assert report["not_warned"] == {"n": 7, "off_pool": 5, "rate": 71.4, "ci95": [71.4, 71.4]}
    assert report["lists"]["smallest_pool"]["warned"] == report["lists"]["latest_game"]["warned"] == 3
    assert report["lists"]["smallest_pool"]["precision"] == 100.0
    assert report["differences"]["runway_vs_smallest_pool"] == {"points": -66.7, "ci95": [-66.7, -66.7]}
    assert report["lift"]["points"] == -38.1
    assert [row["left"] for row in report["by_left"]] == [0, 1]
    assert [row["warned"] for row in report["by_left"]] == [1, 2]
    assert report["win_shown"] is False and report["min_warnings"] == 30 and report["max_left"] == 1
    assert [case["player"] for case in report["examples"]] == ["Cloud9 Kia 1", "Cloud9 Kia 2", "Cloud9 Kia 3"]
    bot = report["examples"][2]
    assert bot == {"series_id": "s", "date": "2026-10-04", "team": "Cloud9 Kia", "opponent": "LYON", "player": "Cloud9 Kia 3",
                   "game": 2, "left": [], "picked": "Ashe", "picked_stage_games": 1, "off_pool": True}
    assert report["examples"][0]["left"] == [{"champion": "Ahri", "games": 2}]
    assert report["sensitivity_nonempty_pool"]["n_player_games"] == 5


def test_lint_report_carries_the_runway_block():
    games = runway_games()
    report = lint_report(games, champion_list(games))
    assert report["runway"]["warned"] == 3
