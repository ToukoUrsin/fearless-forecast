"""Load GRID series, games, rosters and draft actions (port of research/drafts.py + loaders of draft_ex.py)."""
import collections
import csv
import datetime as dt
import io
import json
import multiprocessing
import os
from dataclasses import dataclass
from pathlib import Path

import zstandard

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
DRAFTS_CACHE = BUILD / "drafts.jsonl"
DEFAULT_DATA_DIR = "../stl-hackathon-2026-grid-starter"
BAN = "team-banned-character"
PICK = "team-picked-character"
DRAFT_TYPES = (BAN, PICK)
CLOUD9 = "Cloud9 Kia"


@dataclass
class Game:
    t: float
    number: int
    game_id: str
    series_id: str
    event: str
    patch: str
    roster: list
    actions: list

    def teams(self):
        return sorted({r["team_id"] for r in self.roster})

    def team_name(self, team_id):
        return next(r["team_name"] for r in self.roster if r["team_id"] == team_id)

    def side(self, team_id):
        return next(r["side"] for r in self.roster if r["team_id"] == team_id)


def data_dir():
    return Path(os.environ.get("DATA_DIR") or DEFAULT_DATA_DIR)


def to_days(iso):
    return dt.datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() / 86400


def day_to_iso(days):
    return dt.datetime.fromtimestamp(days * 86400, dt.timezone.utc).isoformat().replace("+00:00", "Z")


def parse_draft_events(lines, series_id):
    """Yield one dict per ban/pick in file order; the game is the last game in the event's series state."""
    for line in lines:
        if "character" not in line:
            continue
        envelope = json.loads(line)
        for event in envelope["events"]:
            if event["type"] not in DRAFT_TYPES:
                continue
            games = (event.get("seriesState") or {}).get("games", [])
            delta = event["target"].get("stateDelta") or {}
            yield {"s": series_id, "g": games[-1]["id"] if games else None, "t": envelope["occurredAt"],
                   "type": event["type"], "team": event["actor"]["id"], "champ": delta.get("name"),
                   "cid": event["target"]["id"]}


def series_id_of(path):
    return Path(path).name.split("_")[1]


def extract_file(path):
    with open(path, "rb") as fh:
        lines = io.TextIOWrapper(zstandard.ZstdDecompressor().stream_reader(fh), encoding="utf-8")
        return list(parse_draft_events(lines, series_id_of(path)))


def extract_drafts(root, out_path, workers=16):
    files = sorted(Path(root, "lol").glob("events_*_grid.jsonl.zst"))
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_path.with_suffix(".tmp")
    with multiprocessing.get_context("spawn").Pool(workers) as pool, open(tmp, "w") as out:
        for actions in pool.imap(extract_file, files):
            out.writelines(json.dumps(a) + "\n" for a in actions)
    tmp.replace(out_path)


def ensure_drafts(root=None, path=DRAFTS_CACHE):
    if not Path(path).exists():
        extract_drafts(root or data_dir(), path)
    return Path(path)


def load_actions(path):
    by_game = collections.defaultdict(list)
    with open(path) as fh:
        for line in fh:
            action = json.loads(line)
            by_game[action["g"]].append(action)
    return by_game


def read_csv(path):
    with open(path, newline="") as fh:
        return list(csv.DictReader(fh))


def load_series(root):
    return {r["series_id"]: r for r in read_csv(Path(root, "lol", "series.csv"))}


def load_game_rows(root):
    return {r["game_id"]: r for r in read_csv(Path(root, "meta", "games.csv")) if r["title"] == "lol"}


def load_rosters(root):
    by_game = collections.defaultdict(list)
    for r in read_csv(Path(root, "meta", "rosters.csv")):
        if r["title"] == "lol" and r["participation_status"] == "active":
            by_game[r["game_id"]].append(r)
    return by_game


def game_time(game_row, series_row):
    if game_row["started_at"]:
        return to_days(game_row["started_at"])
    return to_days(series_row["scheduled_start"]) + int(game_row["game_number"]) / 24


def build_games(series, game_rows, rosters, actions):
    """Games with a full 10-player roster, sorted by start time."""
    games = []
    for gid, roster in rosters.items():
        row = game_rows.get(gid)
        s = series.get(roster[0]["series_id"])
        if not row or not s or len(roster) != 10:
            continue
        games.append(Game(game_time(row, s), int(row["game_number"]), gid, s["series_id"], s["event"],
                          row["patch"], roster, actions.get(gid, [])))
    games.sort(key=lambda g: (g.t, g.series_id, g.number))
    return games


def series_games(games):
    """{series_id: its games}, each list in the order given (start time for build_games' output)."""
    by_series = collections.defaultdict(list)
    for g in games:
        by_series[g.series_id].append(g)
    return by_series


def team_ids(games, name):
    return {r["team_id"] for g in games for r in g.roster if r["team_name"] == name}


def champion_list(games):
    names = {r["character_name"] for g in games for r in g.roster}
    names |= {a["champ"] for g in games for a in g.actions if a["champ"]}
    return sorted(names)


def load_all(root=None, drafts_path=DRAFTS_CACHE):
    root = root or data_dir()
    actions = load_actions(ensure_drafts(root, drafts_path))
    games = build_games(load_series(root), load_game_rows(root), load_rosters(root), actions)
    return games, champion_list(games)


if __name__ == "__main__":
    ensure_drafts()
