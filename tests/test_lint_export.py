import json

from ff.data import BAN, PICK, Game, champion_list, to_days
from ff.lint_export import export_lint


def make_game(series, number, started, blue_picks, red_picks, blue_bans, red_bans, event="LCS 2026 Split 3"):
    teams = {"c9": ("Cloud9 Kia", "blue", blue_picks), "lyon": ("LYON", "red", red_picks)}
    roster = []
    for team_id, (name, side, picks) in teams.items():
        roster.extend({"team_id": team_id, "team_name": name, "side": side, "player_id": f"{team_id}-{i}",
                       "player_name": f"{name} {i}", "character_name": champ, "series_id": series}
                      for i, champ in enumerate(picks))
    actions = []
    for ban_index in range(3):
        actions.extend((
            {"type": BAN, "team": "c9", "champ": blue_bans[ban_index], "cid": ""},
            {"type": BAN, "team": "lyon", "champ": red_bans[ban_index], "cid": ""},
        ))
    pick_order = [("c9", 0), ("lyon", 0), ("lyon", 1), ("c9", 1), ("c9", 2), ("lyon", 2)]
    actions.extend({"type": PICK, "team": team_id, "champ": teams[team_id][2][index], "cid": ""}
                   for team_id, index in pick_order)
    for ban_index in range(3, 5):
        actions.extend((
            {"type": BAN, "team": "lyon", "champ": red_bans[ban_index], "cid": ""},
            {"type": BAN, "team": "c9", "champ": blue_bans[ban_index], "cid": ""},
        ))
    pick_order = [("lyon", 3), ("c9", 3), ("c9", 4), ("lyon", 4)]
    actions.extend({"type": PICK, "team": team_id, "champ": teams[team_id][2][index], "cid": ""}
                   for team_id, index in pick_order)
    return Game(to_days(started), number, f"{series}-{number}", series, event, "26.20", roster, actions)


def sample_games():
    c9 = ["Garen", "Ahri", "Vi", "Jinx", "Lulu"]
    lyon = ["Renekton", "Orianna", "LeeSin", "Ashe", "Nami"]
    bans_a = ["Xerath", "Viktor", "Zed", "Karma", "Nautilus"]
    prior = make_game("prior", 1, "2026-09-29T12:00:00Z", c9, lyon, bans_a,
                      ["Vi", "Syndra", "Sylas", "Braum", "Rakan"])
    first = make_game("3000378", 1, "2026-10-03T12:00:00Z", ["Gnar", "Seraphine", "Wukong", "Caitlyn", "Milio"],
                      ["Ornn", "Syndra", "Vi", "Jhin", "Rell"], bans_a, ["Vi", "Orianna", "Yasuo", "Braum", "Rakan"])
    second = make_game("3000378", 2, "2026-10-04T12:00:00Z", ["Camille", "Yone", "Vi", "Ezreal", "Nautilus"],
                       ["Gwen", "Ahri", "Xin Zhao", "Aphelios", "Thresh"], bans_a,
                       ["Vi", "Syndra", "Yasuo", "Braum", "Rakan"])
    return [prior, first, second]


def test_export_has_real_series_roles_pools_meta_and_fearless_counts(tmp_path):
    games = sample_games()
    champs = champion_list(games)
    index = export_lint(games, champs, tmp_path)
    assert [row["id"] for row in index["series"]] == ["3000378"]
    doc = json.loads((tmp_path / "3000378.json").read_text())
    assert doc["fearless"] == "own"
    assert "" not in doc["champions"]
    assert doc["games"][0]["teams"][0]["side"] == "blue"
    assert len(doc["games"][0]["teams"][1]["bans"]) == 5
    assert [a["phase"] for a in doc["games"][0]["teams"][1]["bans"]] == [1, 1, 1, 2, 2]
    c9 = next(team for team in doc["teams"] if team["id"] == "c9")
    mid = next(player for player in c9["players"] if player["id"] == "c9-1")
    assert mid["role"] == "jungle" or mid["role"] == "mid"
    assert {row["champion"] for row in mid["pool"]} == {"Ahri"}
    assert all(row["champion"] for player in c9["players"] for row in player["pool"])
    assert "Seraphine" not in {row["champion"] for row in mid["pool"]}
    assert {row["champion"] for row in doc["meta_bans"]} >= {"Vi"}
    assert index["fearless"]["counts"]["LCS"]["other_team_repeats"] >= 1
    assert doc["pool_years"] == {"from": 2026, "to": 2026}
    prior_champions = {"Garen", "Ahri", "Vi", "Jinx", "Lulu", "Renekton", "Orianna", "LeeSin", "Ashe", "Nami"}
    assert set(doc["champion_roles"]) <= prior_champions
    assert "Seraphine" not in doc["champion_roles"]
    for roles in doc["champion_roles"].values():
        assert set(roles) <= {"top", "jungle", "mid", "bot", "support"}
        assert all(n == 1 for n in roles.values())


def test_export_adds_winners_format_score_and_cloud9_first(tmp_path):
    games = sample_games()
    games[1].roster.reverse()
    champs = champion_list(games)
    game_rows = {
        "3000378-1": {"winner_team_id": "c9", "best_of": "5"},
        "3000378-2": {"winner_team_id": "lyon", "best_of": "5"},
    }
    index = export_lint(games, champs, tmp_path, game_rows=game_rows)
    doc = json.loads((tmp_path / "3000378.json").read_text())
    assert doc["games"][0]["winner"] == "c9"
    assert doc["best_of"] == 5
    assert doc["score"] == {"cloud9": 1, "opponent": 1}
    assert doc["teams"][0]["name"] == "Cloud9 Kia"
    assert doc["games"][0]["teams"][0]["name"] == "Cloud9 Kia"
    assert index["series"][0]["teams"][0] == "Cloud9 Kia"
    assert index["series"][0]["best_of"] == 5
    assert index["series"][0]["score"] == {"cloud9": 1, "opponent": 1}


def test_role_meta_counts_only_the_series_year(tmp_path):
    old = make_game("old", 1, "2025-06-01T12:00:00Z", ["Garen", "Ahri", "Vi", "Corki", "Lulu"],
                    ["Renekton", "Orianna", "LeeSin", "Ashe", "Nami"], ["Xerath", "Viktor", "Zed", "Karma", "Nautilus"],
                    ["Vi", "Syndra", "Sylas", "Braum", "Rakan"], event="LTA 2025 Split 2")
    games = [old, *sample_games()]
    export_lint(games, champion_list(games), tmp_path)
    doc = json.loads((tmp_path / "3000378.json").read_text())
    assert doc["role_meta"]["year"] == 2026
    meta, roles = doc["role_meta"]["counts"], doc["champion_roles"]
    assert "Corki" not in meta
    assert all(n <= roles[champ][role] for champ, by_role in meta.items() for role, n in by_role.items())
    total = lambda counts: sum(n for by_role in counts.values() for n in by_role.values())
    assert 0 < total(meta) < total(roles)


def test_export_writes_next_series_facts_and_the_opponent_ban_habit(tmp_path):
    games = sample_games()
    index = export_lint(games, champion_list(games), tmp_path)
    assert index["next"] == [{"id": "lyon", "name": "LYON", "league": "LCS", "series": 2}]
    upcoming = json.loads((tmp_path / "next.json").read_text())
    assert upcoming["id"] == "next" and upcoming["cloud9"] == "c9"
    assert {team["name"] for team in upcoming["teams"]} == {"Cloud9 Kia", "LYON"}
    lyon = next(team for team in upcoming["teams"] if team["name"] == "LYON")
    assert [player["pool"] for player in lyon["players"]][1] == [{"champion": "Ahri", "games": 1}, {"champion": "Orianna", "games": 1}, {"champion": "Syndra", "games": 1}]
    assert lyon["habit"]["series"] == 2
    assert lyon["habit"]["by_game"][0]["bans"][0] == {"champion": "Vi", "count": 2}
    doc = json.loads((tmp_path / "3000378.json").read_text())
    assert doc["opponent_habit"] == {"series": 1, "by_game": [{"game": 1, "games": 1, "bans": [
        {"champion": "Sylas", "count": 1}, {"champion": "Syndra", "count": 1}, {"champion": "Vi", "count": 1}]}]}
