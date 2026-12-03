import zstandard

from conftest import FIXTURES
from ff.data import (BAN, PICK, build_games, extract_drafts, load_actions, load_game_rows, load_rosters,
                     load_series, parse_draft_events, to_days)

EVENTS = FIXTURES / "events_900001.ndjson"


def parsed():
    with open(EVENTS) as fh:
        return list(parse_draft_events(fh, "900001"))


def test_game_id_is_last_game_in_series_state():
    assert [(a["g"], a["champ"]) for a in parsed()] == [("g1", "Ahri"), ("g1", "Braum"), ("g2", "Corki"),
                                                         ("g2", None)]


def test_reversals_and_other_character_events_are_ignored():
    actions = parsed()
    assert [a["type"] for a in actions] == [BAN, PICK, BAN, PICK]
    assert [a["team"] for a in actions] == ["T1", "T2", "T2", "T1"]


def test_extract_drafts_reads_zst_files_into_cache(tmp_path):
    (tmp_path / "lol").mkdir()
    zst = tmp_path / "lol" / "events_900001_grid.jsonl.zst"
    zst.write_bytes(zstandard.ZstdCompressor().compress(EVENTS.read_bytes()))
    out = tmp_path / "build" / "drafts.jsonl"
    extract_drafts(tmp_path, out, workers=1)
    by_game = load_actions(out)
    assert {g: [a["champ"] for a in v] for g, v in by_game.items()} == {"g1": ["Ahri", "Braum"],
                                                                       "g2": ["Corki", None]}
    assert all(a["s"] == "900001" for v in by_game.values() for a in v)


def test_build_games_keeps_full_lol_rosters_in_time_order():
    root = FIXTURES / "grid"
    games = build_games(load_series(root), load_game_rows(root), load_rosters(root), {"g1": [{"x": 1}]})
    assert [g.game_id for g in games] == ["g1", "g2"]
    assert [len(g.roster) for g in games] == [10, 10]
    assert games[0].actions == [{"x": 1}] and games[1].actions == []
    assert games[1].t == to_days("2026-02-01T18:00:00Z") + 2 / 24
    assert games[0].side("T1") == "blue" and games[0].team_name("T2") == "Team B"
