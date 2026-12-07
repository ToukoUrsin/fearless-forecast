import json

from ff.lint_backtest import lint_report, warning_samples, write_report
from ff.lint_export import fearless_counts
from ff.data import BAN, PICK, Game, champion_list, series_games, to_days


def make_game(series, number, started, blue_picks, red_picks, blue_bans, red_bans):
    teams = {"c9": ("Cloud9 Kia", "blue", blue_picks), "lyon": ("LYON", "red", red_picks)}
    roster = []
    for team_id, (name, side, picks) in teams.items():
        roster.extend({"team_id": team_id, "team_name": name, "side": side, "player_id": f"{team_id}-{i}",
                       "player_name": f"{name} {i}", "character_name": champ, "series_id": series}
                      for i, champ in enumerate(picks))
    actions = []
    for i in range(3):
        actions.extend(({"type": BAN, "team": "c9", "champ": blue_bans[i]},
                        {"type": BAN, "team": "lyon", "champ": red_bans[i]}))
    actions.extend(({"type": PICK, "team": "c9", "champ": blue_picks[0]},
                    {"type": PICK, "team": "lyon", "champ": red_picks[0]},
                    {"type": PICK, "team": "lyon", "champ": red_picks[1]},
                    {"type": PICK, "team": "c9", "champ": blue_picks[1]},
                    {"type": PICK, "team": "c9", "champ": blue_picks[2]},
                    {"type": PICK, "team": "lyon", "champ": red_picks[2]}))
    for i in range(3, 5):
        actions.extend(({"type": BAN, "team": "lyon", "champ": red_bans[i]},
                        {"type": BAN, "team": "c9", "champ": blue_bans[i]}))
    actions.extend(({"type": PICK, "team": "lyon", "champ": red_picks[3]},
                    {"type": PICK, "team": "c9", "champ": blue_picks[3]},
                    {"type": PICK, "team": "c9", "champ": blue_picks[4]},
                    {"type": PICK, "team": "lyon", "champ": red_picks[4]}))
    return Game(to_days(started), number, f"{series}-{number}", series, "LCS 2026 Split 3", "26.20", roster, actions)


def sample_games():
    c9 = ["Garen", "Ahri", "Poppy", "Jinx", "Lulu"]
    lyon = ["Renekton", "Orianna", "LeeSin", "Ashe", "Nami"]
    c9_bans = ["Xerath", "Viktor", "Zed", "Karma", "Nautilus"]
    lyon_bans = ["Vi", "BanA", "BanB", "BanC", "BanD"]
    first = make_game("3000378", 1, "2026-10-03T12:00:00Z", c9, lyon, c9_bans, lyon_bans)
    second = make_game("3000378", 2, "2026-10-04T12:00:00Z", ["Camille", "Yone", "Viego", "Ezreal", "Milio"],
                       ["Gwen", "Ahri", "Xin Zhao", "Aphelios", "Thresh"], ["Leona", "Janna", "Taric", "Rakan", "Braum"],
                       ["Vi", "Syndra", "Yasuo", "Braum", "Rakan"])
    return [first, second]


def test_warning_repro_and_comparators_have_equal_flag_counts():
    games = sample_games()
    samples = warning_samples(games, champion_list(games), fearless_counts(games, series_games(games)))
    c9 = next(sample for sample in samples if sample["game"] == 2 and sample["team"] == "c9")
    assert c9["flags"]["repeat_ban"] == [("BanA", 0), ("BanB", 0), ("Vi", 1)]
    assert all(len(c9["flags"][key]) == 3 for key in ("meta", "own_last10", "union"))
    report = lint_report(games, champion_list(games))
    assert report["team_games"] == 2
    assert report["methods"]["repeat_ban"]["warned"] == report["methods"]["meta"]["warned"]
    assert report["methods"]["repeat_ban"]["came_true"] == 1
    assert report["methods"]["repeat_ban"]["ci95"] is not None


def test_came_true_rate_is_measured_per_evidence_bucket():
    games = sample_games()
    report = lint_report(games, champion_list(games))
    assert report["by_evidence_min"] == 30
    rows = report["by_evidence"]
    assert [(row["k"], row["n"], row["warned"], row["came_true"]) for row in rows] == [(1, 1, 6, 1)]
    assert rows[0]["precision"] == 16.7
    assert rows[0]["ci95"] is not None
    assert sum(row["warned"] for row in rows) == report["methods"]["repeat_ban"]["warned"]


def test_write_report_merges_lint_and_keeps_other_numbers(tmp_path, monkeypatch):
    import ff.lint_backtest as backtest

    monkeypatch.setattr(backtest, "ROOT_NUMBERS", tmp_path / "numbers.json")
    monkeypatch.setattr(backtest, "BUILD_NUMBERS", tmp_path / "build" / "numbers.json")
    monkeypatch.setattr(backtest, "LINT_REPORT", tmp_path / "build" / "lint.json")
    monkeypatch.setattr(backtest, "WEB_NUMBERS", tmp_path / "web" / "numbers.json")
    backtest.ROOT_NUMBERS.write_text(json.dumps({"existing": {"top5": 55.0}}))
    write_report({"team_games": 2})
    for path in (backtest.ROOT_NUMBERS, backtest.BUILD_NUMBERS, backtest.WEB_NUMBERS):
        result = json.loads(path.read_text())
        assert result["existing"]["top5"] == 55.0
        assert result["lint"]["team_games"] == 2