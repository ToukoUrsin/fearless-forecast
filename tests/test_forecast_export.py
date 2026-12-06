import json
import shutil
from pathlib import Path

from ff.forecast_export import SHOWN, trim, write_forecasts

SAMPLE = Path(__file__).parent / "fixtures" / "series_c9_sample.json"


def sample():
    return json.loads(SAMPLE.read_text())


def setup_dirs(tmp_path, index=None):
    source, out = tmp_path / "series_c9", tmp_path / "web"
    source.mkdir()
    out.mkdir()
    shutil.copy(SAMPLE, source / "900100.json")
    if index is not None:
        (out / "series_index.json").write_text(json.dumps(index))
    return source, out


def test_trim_keeps_the_fifteen_shown_per_team_and_game_in_order():
    doc = sample()
    out = trim(doc)
    assert out["series_id"] == "900100" and out["sims"] == 500 and set(out) == {"series_id", "sims", "games"}
    assert [g["number"] for g in out["games"]] == [1, 2, 3, 4]
    for raw, game in zip(doc["games"], out["games"]):
        assert game["played"] == raw["played"]
        for raw_team, team in zip(raw["teams"], game["teams"]):
            assert len(raw_team["top"]) == 20 and len(team["top"]) == SHOWN == 15
            assert team["top"] == [{k: x[k] for k in ("champion", "share", "burned_before")} for x in raw_team["top"][:15]]
            assert team["real_picks"] == raw_team["real_picks"] and team["id"] == raw_team["id"]
    assert out["games"][0]["teams"][1]["name"] == "Rival Five"


def test_index_takes_names_and_dates_from_the_series_index(tmp_path):
    known = [{"series_id": "900100", "event": "LCS - Split 3 2026", "cloud9": True, "teams": ["Cloud9 Kia", "Rival Five"],
              "started_at": "2026-10-03T20:16:19Z", "games": 4}]
    source, out = setup_dirs(tmp_path, known)
    index = write_forecasts(source, out)
    assert index == [{"series_id": "900100", "event": "LCS - Split 3 2026", "date": "2026-10-03T20:16:19Z",
                      "teams": ["Cloud9 Kia", "Rival Five"], "games_played": 3}]
    assert json.loads((out / "forecast_index.json").read_text()) == index
    assert json.loads((out / "forecast" / "900100.json").read_text()) == trim(sample())


def test_index_falls_back_to_the_forecast_names_and_sorts_newest_first(tmp_path):
    source, out = setup_dirs(tmp_path)
    older = {**sample(), "series_id": "900099"}
    (source / "900099.json").write_text(json.dumps(older))
    (out / "series_index.json").write_text(json.dumps([{"series_id": "900099", "event": "E", "teams": ["A", "B"],
                                                         "started_at": "2026-01-01T00:00:00Z"},
                                                        {"series_id": "900100", "event": "E", "teams": ["C", "D"],
                                                         "started_at": "2026-02-01T00:00:00Z"}]))
    assert [e["series_id"] for e in write_forecasts(source, out)] == ["900100", "900099"]
    (out / "series_index.json").unlink()
    index = write_forecasts(source, out)
    assert {tuple(e["teams"]) for e in index} == {("Cloud9 Kia", "Rival Five")}
    assert all(e["date"] is None and e["event"] is None for e in index)


def test_stale_forecasts_are_removed(tmp_path):
    source, out = setup_dirs(tmp_path)
    (out / "forecast").mkdir()
    (out / "forecast" / "old.json").write_text("{}")
    write_forecasts(source, out)
    assert sorted(p.name for p in (out / "forecast").iterdir()) == ["900100.json"]
    (source / "900100.json").unlink()
    assert write_forecasts(source, out) == [] and not list((out / "forecast").iterdir())
