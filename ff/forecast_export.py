"""Write the Series screen's data: web/data/forecast/{series_id}.json (each Cloud9 Kia series forecast in
build/series_c9/, written by ff/series_backtest.py, trimmed to the 15 champions per team and game the screen shows)
and web/data/forecast_index.json (one entry per series, newest first, with names and dates from series_index.json)."""
import json

from ff.data import BUILD, ROOT

SOURCE = BUILD / "series_c9"
WEB_DATA = ROOT / "web" / "data"
SHOWN = 15


def trim_team(team):
    return {"id": team["id"], "name": team["name"].strip(),
            "top": [{"champion": x["champion"], "share": x["share"], "burned_before": x["burned_before"]}
                    for x in team["top"][:SHOWN]],
            "real_picks": team["real_picks"]}


def trim(doc):
    return {"series_id": doc["series_id"], "sims": doc["sims"],
            "games": [{"number": g["number"], "played": g["played"], "teams": [trim_team(t) for t in g["teams"]]}
                      for g in doc["games"]]}


def index_entry(doc, known):
    """The series' event, date and team names from series_index.json (the forecast's own names if it is missing
    there), and how many of its games were really played."""
    entry = known.get(doc["series_id"], {})
    return {"series_id": doc["series_id"], "event": entry.get("event"), "date": entry.get("started_at"),
            "teams": entry.get("teams") or [t["name"].strip() for t in doc["games"][0]["teams"]],
            "games_played": sum(g["played"] for g in doc["games"])}


def read_index(out_dir):
    path = out_dir / "series_index.json"
    return {e["series_id"]: e for e in json.loads(path.read_text())} if path.exists() else {}


def write_json(path, doc):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":")))


def write_forecasts(source=SOURCE, out_dir=WEB_DATA):
    docs = [json.loads(p.read_text()) for p in sorted(source.glob("*.json"))]
    known = read_index(out_dir)
    for old in out_dir.glob("forecast/*.json"):
        old.unlink()
    for doc in docs:
        write_json(out_dir / "forecast" / f"{doc['series_id']}.json", trim(doc))
    index = sorted((index_entry(d, known) for d in docs), key=lambda e: e["date"] or "", reverse=True)
    write_json(out_dir / "forecast_index.json", index)
    return index


if __name__ == "__main__":
    write_forecasts()
