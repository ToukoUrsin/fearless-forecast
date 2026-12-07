"""Task 25: the pre-registered in-series baseline, off-pool cost and pressure-ban measurements (ff/series_checks.py)."""
from ff.data import champion_list
from ff.series_checks import (MIN_SHOWN, compare_flags, in_series_flags, one_rate, opponent_bans, pressure_report,
                              series_checks, two_rates)
from test_lint_export import make_game, sample_games

C9 = ["Gnar", "Seraphine", "Wukong", "Caitlyn", "Milio"]
LYON = ["Ornn", "Syndra", "Sejuani", "Jhin", "Rell"]


def three_games():
    """One series where LYON's phase-1 bans are Xerath, Zed, Karma in game 1 and Xerath, Viktor, Talon in game 2."""
    c9_bans = ["Azir", "Corki", "Lucian", "Leona", "Ezreal"]
    picks = lambda shift: ([f"{name}{shift}" if shift else name for name in C9], [f"{name}{shift}" if shift else name for name in LYON])  # noqa: E731
    first = make_game("s1", 1, "2026-10-03T12:00:00Z", *picks(0), c9_bans, ["Xerath", "Zed", "Karma", "Braum", "Rakan"])
    second = make_game("s1", 2, "2026-10-03T13:00:00Z", *picks(2), c9_bans, ["Xerath", "Viktor", "Talon", "Braum", "Rakan"])
    third = make_game("s1", 3, "2026-10-03T14:00:00Z", *picks(3), c9_bans, ["Xerath", "Zed", "Viktor", "Nami", "Taric"])
    return [first, second, third]


def test_opponent_bans_marks_the_first_six_bans_of_a_game_as_phase_one():
    game = three_games()[0]
    assert opponent_bans(game, "lyon") == [("Xerath", 1), ("Zed", 1), ("Karma", 1), ("Braum", 2), ("Rakan", 2)]


def test_in_series_lists_flag_as_many_champions_as_repeat_ban_on_the_same_team_game():
    first, second, third = three_games()
    champions = sorted({"Xerath", "Zed", "Karma", "Viktor", "Talon", "Braum", "Rakan", "Nami", "Taric", "Azir"})
    repeat, lists = in_series_flags([first, second], third, "c9", "lyon", "both", champions)
    assert repeat == [("Xerath", 1), ("Karma", 0), ("Talon", 0), ("Viktor", 1), ("Zed", 1)]
    assert lists["previous_game"] == [("Talon", 0), ("Viktor", 1), ("Xerath", 1), ("Braum", 0), ("Rakan", 0)]
    # Braum, Rakan and Xerath were each banned twice; Xerath's two phase-1 bans break the tie.
    assert [champ for champ, _ in lists["all_bans"]][:3] == ["Xerath", "Braum", "Rakan"]
    assert all(len(rows) == len(repeat) for rows in lists.values())
    report = compare_flags([{"series_id": "s1", "game": 3, "repeat_ban": repeat, **lists}], ("previous_game", "all_bans"))
    assert report["methods"]["repeat_ban"] == {"warned": 5, "came_true": 3, "precision": 60.0, "ci95": [60.0, 60.0]}
    assert report["methods"]["previous_game"]["came_true"] == 2
    assert report["differences"]["repeat_ban_vs_previous_game"]["points"] == 20.0


def test_in_series_flags_skip_champions_fearless_already_burned():
    first, _, third = three_games()
    second = make_game("s1", 2, "2026-10-03T13:00:00Z", [f"{name}2" for name in C9], ["Xerath", *LYON[1:]],
                       ["Azir", "Corki", "Lucian", "Leona", "Ezreal"], ["Zed", "Viktor", "Talon", "Braum", "Rakan"])
    repeat, lists = in_series_flags([first, second], third, "c9", "lyon", "both", ["Xerath", "Zed", "Viktor", "Talon"])
    assert "Xerath" not in {champ for champ, _ in repeat}
    assert all("Xerath" not in {champ for champ, _ in rows} for rows in lists.values())
    assert ("Zed", 1) in repeat


def test_two_rates_give_no_interval_under_the_minimum_and_claim_only_when_the_interval_excludes_zero():
    small = [{"series_id": f"s{i}", "flag": i % 2 == 0, "win": i % 3 == 0} for i in range(8)]
    out = two_rates(small, "flag", "win")
    assert out["with"]["n"] + out["without"]["n"] == 8
    assert out["with"]["ci95"] is None and out["difference"]["ci95"] is None and out["shown"] is False
    clear = [{"series_id": f"s{i}", "flag": i < 20, "win": int(i >= 20)} for i in range(40)]
    out = two_rates(clear, "flag", "win")
    assert out["with"] == {"n": 20, "hits": 0, "rate": 0.0, "ci95": [0.0, 0.0]}
    assert out["difference"] == {"points": -100.0, "ci95": [-100.0, -100.0]}
    assert out["shown"] is True
    mixed = [{"series_id": f"s{i}", "flag": i % 2 == 0, "win": int(i % 4 < 2)} for i in range(40)]
    assert two_rates(mixed, "flag", "win")["shown"] is False


def test_one_rate_hides_the_interval_under_min_shown():
    rows = [{"series_id": f"s{i}", "hit": 1} for i in range(MIN_SHOWN - 1)]
    assert one_rate(rows, "hit") == {"n": MIN_SHOWN - 1, "hits": MIN_SHOWN - 1, "rate": 100.0, "ci95": None}
    rows.append({"series_id": "last", "hit": 0})
    assert one_rate(rows, "hit")["ci95"] is not None


def test_pressure_report_counts_what_happened_to_the_last_pool_champion():
    base = {"pool_size": 3, "game_bans": set(), "opponent_bans": set(), "game_picks": set(), "off_pool": False}
    rows = [
        {**base, "series_id": "a", "left": ["Ahri"], "game_bans": {"Ahri"}, "opponent_bans": {"Ahri"}, "picked": "Zoe", "off_pool": True},
        {**base, "series_id": "b", "left": ["Ahri"], "picked": "Ahri", "game_picks": {"Ahri"}},
        {**base, "series_id": "c", "left": ["Azir"], "game_picks": {"Azir", "Zoe"}, "picked": "Zoe", "off_pool": True},
        {**base, "series_id": "d", "left": ["Azir"], "picked": "Orianna", "off_pool": True},
        {**base, "series_id": "e", "left": [], "picked": "Zoe", "off_pool": True},
        {**base, "series_id": "f", "left": ["Azir", "Ahri"], "picked": "Ahri"},
        {**base, "series_id": "g", "pool_size": 0, "left": [], "picked": "Zoe", "off_pool": True},
    ]
    report = pressure_report(rows)
    one = report["one_left"]
    assert one["n"] == 4
    assert (one["banned"]["hits"], one["banned_by_other_team"]["hits"], one["picked_it"]["hits"], one["taken_by_other"]["hits"]) == (1, 1, 1, 1)
    assert one["picked_it_when_open"] == {"n": 2, "hits": 1, "rate": 50.0, "ci95": None}
    assert one["off_pool_by_ban"]["with"]["n"] == 1 and one["off_pool_by_ban"]["with"]["ci95"] is None
    assert report["zero_left"] == {"n": 1, "hits": 1, "rate": 100.0, "ci95": None}


def test_series_checks_write_their_protocol_with_the_results():
    games = sample_games()
    winners = {game.game_id: "c9" for game in games}
    report = series_checks(games, champion_list(games), {"rules": {"LCS": "both"}}, winners)
    assert set(report) == {"in_series", "off_pool_cost", "pressure"}
    for block in report.values():
        assert "intervals" in block["protocol"]
    assert report["off_pool_cost"]["team_games"] == 2 * len(games)
    assert report["in_series"]["protocol"]["claim"] == "a difference is shown only when its 95% interval excludes zero"
