"""Write the static app data: web/data/model.json, teams.json, numbers.json, series/{series_id}.json,
plus build/parity.json (test states scored in Python, for the js/model.js parity test)."""
import collections
import dataclasses
import json
import shutil

import lightgbm as lgb
import numpy as np

from ff.data import BAN, BUILD, CLOUD9, ROOT, day_to_iso, load_all, team_ids
from ff.features import (FEATURES, PLAYER_HALF_LIFE, SHORTLIST, TEAM_HALF_LIFE, action_states, build_rows,
                         draft_sequence, feature_matrix, ranked_available)
from ff.train import MODEL_PATH, TEST_START, predict

WEB_DATA = ROOT / "web" / "data"
ROOT_NUMBERS = ROOT / "numbers.json"
PARITY_PATH = BUILD / "parity.json"
PARITY_STATES = 50
TREE_KEYS = ("split_feature", "threshold", "decision_type", "default_left", "missing_type")
LEAGUES = ("LCS", "LEC")
OTHER_LCS_SERIES = 10
TOP = 5


def rounded(values, digits=3):
    return [round(float(v), digits) for v in values]


def compact_tree(node):
    """Keep only what an evaluator needs to walk a LightGBM tree."""
    if "leaf_value" in node:
        return {"leaf_value": node["leaf_value"]}
    out = {k: node[k] for k in TREE_KEYS}
    out["left_child"] = compact_tree(node["left_child"])
    out["right_child"] = compact_tree(node["right_child"])
    return out


def model_doc(model, champs, sim):
    dump = model.dump_model()
    return {"feature_names": list(FEATURES), "champions": list(champs), "shortlist": SHORTLIST,
            "half_life_days": {"player": PLAYER_HALF_LIFE, "team": TEAM_HALF_LIFE},
            "similarity": [rounded(row) for row in sim],
            "trees": [compact_tree(t["tree_structure"]) for t in dump["tree_info"]]}


def league_of(event):
    return next((lg for lg in LEAGUES if event.startswith(lg) and "2026" in event), None)


def league_teams(games):
    """{team_id: league} for teams playing LCS 2026 or LEC 2026."""
    return {r["team_id"]: league_of(g.event) for g in games if league_of(g.event) for r in g.roster}


def latest_players(games, team_id):
    last = next(g for g in reversed(games) if team_id in g.teams())
    return [(r["player_id"], r["player_name"]) for r in last.roster if r["team_id"] == team_id], last


def player_doc(history, player_id, name, t):
    state = history.player(player_id, t)
    return {"id": player_id, "name": name, "counts": [int(c) for c in state.counts],
            "recent": rounded(state.recent), "days_since": rounded(state.last, 1)}


def team_doc(history, games, team_id, league, t):
    players, last = latest_players(games, team_id)
    habits = history.team(team_id, t)
    return {"id": team_id, "name": last.team_name(team_id), "league": league,
            "players": [player_doc(history, pid, name, t) for pid, name in players],
            "history": {k: rounded(v) for k, v in habits.items()}}


def teams_doc(games, history):
    t, patch = games[-1].t, games[-1].patch
    meta = history.meta(patch)
    return {"as_of": day_to_iso(t), "patch": patch, "champions": history.champs,
            "meta": {k: rounded(v, 4) for k, v in meta.items()},
            "teams": [team_doc(history, games, tid, lg, t) for tid, lg in sorted(league_teams(games).items())]}


def series_games(games):
    by_series = collections.defaultdict(list)
    for g in games:
        by_series[g.series_id].append(g)
    return by_series


def export_series_ids(games, cloud9):
    """2026 Cloud9 Kia series, then the most recent other LCS series."""
    by_series = series_games(games)
    with_c9 = {s for s, gs in by_series.items() if any(set(g.teams()) & cloud9 for g in gs)}
    mine = [s for s in with_c9 if by_series[s][0].t >= TEST_START]
    others = sorted((s for s, gs in by_series.items() if s not in with_c9 and gs[0].event.startswith("LCS")),
                    key=lambda s: by_series[s][-1].t, reverse=True)
    return sorted(mine, key=lambda s: by_series[s][0].t) + others[:OTHER_LCS_SERIES]


def burned_before(games):
    """{game_id: champions picked in earlier games of the same series}."""
    burned, out = collections.defaultdict(set), {}
    for g in games:
        out[g.game_id] = sorted(burned[g.series_id])
        burned[g.series_id] |= {r["character_name"] for r in g.roster}
    return out


def softmax(scores):
    e = np.exp(scores - scores.max())
    return e / e.sum()


def forecast(row, scores, champs):
    """Top-5 with probabilities over the shortlist, and the real champion's 1-based rank."""
    order = np.argsort(-scores, kind="stable")
    probs = softmax(scores)
    where = np.flatnonzero(row.shortlist[order] == row.target)
    rank = int(where[0]) + 1 if where.size else row.target_cheap_pos + 1
    return {"top5": [{"champion": champs[row.shortlist[i]], "p": round(float(probs[i]), 3)} for i in order[:TOP]],
            "rank": rank}


def draft_sides(game, seq):
    """{team_id: side}. Blue always bans first, so the draft order decides; the roster's side label often
    disagrees with it in the GRID data and is only the fallback for games without a draft."""
    if not seq or seq[0]["team"] not in game.teams():
        return {tm: game.side(tm) for tm in game.teams()}
    return {tm: "blue" if tm == seq[0]["team"] else "red" for tm in game.teams()}


def action_doc(k, action, sides, forecasts, game_id):
    return {"index": k, "type": "ban" if action["type"] == BAN else "pick",
            "team_id": action["team"], "side": sides.get(action["team"]), "champion": action["champ"],
            "forecast": forecasts.get((game_id, k))}


def game_doc(game, index, burned, forecasts):
    seq = draft_sequence(game, index)
    sides = draft_sides(game, seq)
    teams = {sides[tm]: {"id": tm, "name": game.team_name(tm)} for tm in game.teams()}
    return {"game_id": game.game_id, "number": game.number, "started_at": day_to_iso(game.t), "patch": game.patch,
            "blue": teams.get("blue"), "red": teams.get("red"), "burned_before": burned[game.game_id],
            "actions": [action_doc(k, a, sides, forecasts, game.game_id) for k, a in enumerate(seq)]}


def series_doc(series_id, games, index, burned, forecasts, cloud9):
    first = games[0]
    return {"series_id": series_id, "event": first.event, "cloud9": bool(set(first.teams()) & cloud9),
            "teams": [{"id": tm, "name": first.team_name(tm)} for tm in first.teams()],
            "games": [game_doc(g, index, burned, forecasts) for g in games]}


def series_forecasts(model, rows, champs):
    return {(r.game_id, r.k): forecast(r, s, champs) for r, s in zip(rows, predict(model, rows))}


def write_json(path, doc):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":")))


def write_series(games, champs, model, out_dir):
    cloud9 = team_ids(games, CLOUD9)
    ids = export_series_ids(games, cloud9)
    by_series = series_games(games)
    start = min(by_series[s][0].t for s in ids)
    rows, history = build_rows(games, champs, start)
    rows = [r for r in rows if r.series_id in ids]
    forecasts, burned = series_forecasts(model, rows, champs), burned_before(games)
    for old in out_dir.glob("series/*.json"):
        old.unlink()
    docs = [series_doc(s, by_series[s], history.index, burned, forecasts, cloud9) for s in ids]
    for doc in docs:
        write_json(out_dir / "series" / f"{doc['series_id']}.json", doc)
    write_json(out_dir / "series_index.json", [index_entry(d) for d in docs])
    return history


def index_entry(doc):
    return {"series_id": doc["series_id"], "event": doc["event"], "cloud9": doc["cloud9"],
            "teams": [t["name"] for t in doc["teams"]], "started_at": doc["games"][0]["started_at"],
            "games": len(doc["games"])}


def vectors(values):
    return {k: v.tolist() for k, v in values.items()}


def players_doc(players):
    return [{"counts": p.counts.tolist(), "recent": p.recent.tolist(), "last": p.last.tolist()} for p in players]


def state_doc(state):
    """Everything js/model.js needs to score one action state (the similarity matrix comes from model.json)."""
    return {"k": state.k, "is_ban": state.kind == "b", "game": state.game.number, "n_burned": state.n_burned,
            "unavailable": np.flatnonzero(~state.available).tolist(),
            "own": players_doc(state.own), "opp": players_doc(state.opp_players),
            "meta": vectors({k: state.meta[k] for k in ("pick", "pres", "ban")}),
            "team_own": vectors(state.team_own), "team_opp": vectors(state.team_opp)}


def ranked(model, state, k=TOP):
    """The model's top-k champion indices for a state, exactly as the app ranks them."""
    F = feature_matrix(state)
    shortlist = ranked_available(F, state.available)[:SHORTLIST]
    scores = model.predict(F[shortlist].astype(np.float32))
    return [int(c) for c in shortlist[np.argsort(-scores, kind="stable")[:k]]]


def parity_doc(states, model, sim):
    """States with Python's top-5, all scored with the exported (rounded) similarity matrix."""
    states = [dataclasses.replace(s, sim=sim) for s in states]
    return {"states": [{"state": state_doc(s), "top5": ranked(model, s)} for s in states]}


def first_states(games, champs, start, n=PARITY_STATES):
    """The first n action states of games starting at or after start, with history built online."""
    _, history = build_rows(games, champs, np.inf, start)
    states = []
    for game in (g for g in games if g.t >= start):
        states.extend(action_states(history, game))
        history.update(game)
        if len(states) >= n:
            break
    return states[:n]


def main(out_dir=WEB_DATA):
    games, champs = load_all()
    model = lgb.Booster(model_file=str(MODEL_PATH))
    history = write_series(games, champs, model, out_dir)
    doc = model_doc(model, champs, history.similarity())
    write_json(out_dir / "model.json", doc)
    write_json(out_dir / "teams.json", teams_doc(games, history))
    shutil.copyfile(ROOT_NUMBERS, out_dir / "numbers.json")
    states = first_states(games, champs, TEST_START)
    write_json(PARITY_PATH, parity_doc(states, model, np.array(doc["similarity"])))


if __name__ == "__main__":
    main()
