"""Task 29: a ban reranker that does what a ban sheet cannot (lint.ban_rerank).

Ported from spike B, model A (round 2, draft-only features; no in-game data). For each game 2+ of a series and each
team T, it ranks the champions the opponent O will ban in phase 1 (the first six bans of the game). The question a
coach's analyst answers with a ban sheet, answered with what the sheet leaves out: who T's players are and what they
play, O's habits before the series, and the 21-day meta.

Protocol (spike B, fixed before its first evaluation run; unchanged here):
- Universe: 2026 LCS and LEC games 2+ with an earlier game in the series, both team perspectives, where O has phase-1
  bans in the feed. Train: the same on 2025 (early stopping on 2025-08..12, then refit on all of 2025). Never tuned on
  2026.
- SHEET (the fixed baseline): the champions O banned (either phase) earlier in this series, minus Fearless burns (every
  champion picked by either team earlier in the series), ordered by phase-1 count, then total count, then latest game,
  then name; padded with O's bans in its last 10 games before the series (count, then name), then with the 21-day
  global ban count (count, then name).
- Metric: top-3 and top-5 recall of O's real phase-1 bans (ratio of sums). 95% intervals: paired percentile bootstrap
  over whole series, 2,000 resamples, seed 7.

One state format feeds training, the numbers and the runtime tables (web/data/lint/rerank/); web/js/ban-rerank.js
computes the same features from the same state, and tests/ban_rerank_parity.mjs checks the two agree.
"""
import bisect
import collections
import json

import lightgbm as lgb
import numpy as np

from ff.backtest import git_commit
from ff.data import BAN, BUILD, ROOT, load_all, series_games
from ff.export import compact_tree
from ff.forecast_sheet import FORECAST_LISTS, read_numbers, write_numbers
from ff.lint_backtest import year_of
from ff.roles import NO_ROLE, infer_roles
from ff.train import TEST_START, VALIDATION_START

KEY = "ban_rerank"
KS = (3, 5)
TOP = 5
RESAMPLES = 2000
SEED = 7
PHASE1 = 6            # the first six bans of a game are phase 1
LAST_GAMES = 10       # O's bans and T's picks in their last 10 games before the series
META_DAYS = 21
POOL_DAYS = 365
POOL90_DAYS = 90
SHEET_DEPTH = 40      # candidates: the sheet's first 40 names plus T's players' pool champions
NO_RANK = 99
NO_GAP = 9
FEATURES = ("s_p1", "s_tot", "s_last", "s_gap", "n_earlier", "sheet_rank", "pre10", "pre10_p1", "meta", "own_pool",
            "own_pool90", "own_role_hint", "t_pick10", "cand_owner_share")
PARAMS = dict(objective="binary", num_leaves=15, learning_rate=0.03, min_data_in_leaf=100, feature_fraction=0.8,
              bagging_fraction=0.8, bagging_freq=1, lambda_l2=1.0, verbose=-1, seed=0, num_threads=8)
MAX_ROUNDS = 2000
EARLY_STOPPING = 100
MIN_ROUNDS = 50
MODEL_PATH = BUILD / "ban_rerank.txt"
PARITY_PATH = BUILD / "ban_rerank_parity.json"
WEB_MODEL = ROOT / "web" / "data" / "ban_rerank.json"
WEB_TABLES = ROOT / "web" / "data" / "lint" / "rerank"
PROTOCOL = {
    "question": "does a reranker name more of the opponent's next-game phase-1 bans than the series' own ban sheet?",
    "universe": "2026 LCS and LEC games 2+ with an earlier game in the series, both team perspectives, where the opponent has phase-1 bans in the feed",
    "sheet": "the opponent's bans (either phase) earlier in this series, minus Fearless burns, ordered by phase-1 count, then total count, then latest game, then name; padded with its bans in its last 10 games before the series (count, then name), then with the 21-day global ban count",
    "reranker": "spike B model A: LightGBM binary on draft-only features (in-series ban counts and recency, sheet rank, the opponent's pre-series bans, 21-day meta, the planning team's player pools and recent picks); candidates are the sheet's first 40 names plus the planning team's pool champions, minus burns; trained on 2025 only (early stopping on 2025-08..12, then refit on all 2025), never tuned on 2026. Two changes from the spike: a game whose champion the feed left empty counts in a player's pool total but its empty name is never a candidate (the spike scored it as a champion: 150 extra rows), and score ties break by sheet rank, then name (the spike kept set order)",
    "forecast": "the ban forecast shipped before task 29 (build/model.txt, lint.forecast_vs_sheet's forecast list)",
    "metric": "top-3 and top-5 recall of the opponent's real phase-1 bans (the first six bans of the game), ratio of sums",
    "intervals": f"paired 95% percentile bootstrap over whole series, {RESAMPLES} resamples, seed {SEED}",
    "by_rank": "held-out share of rank-r names (r = 1..5) the opponent really banned in phase 1, for LIKELY_BAN's text",
}


def opponent_bans(game, team_id):
    """[[champion, 1 if phase 1 else 0]] for team_id's bans in game, in draft order."""
    out, seen = [], 0
    for action in game.actions:
        if action["type"] != BAN:
            continue
        seen += 1
        if action["team"] == team_id and action.get("champ"):
            out.append([action["champ"], int(seen <= PHASE1)])
    return out


def counts(values):
    return dict(sorted(collections.Counter(values).items()))


class History:
    """Everything the features read, from every game (each lookup is cut at the time it is asked for)."""

    def __init__(self, games, champions):
        self.games = games
        self.by_series = series_games(games)
        self.series_start = {sid: min(g.t for g in rows) for sid, rows in self.by_series.items()}
        cidx = {c: i for i, c in enumerate(champions)}
        lineups = []
        for g in games:
            for tid in g.teams():
                rows = [r for r in g.roster if r["team_id"] == tid]
                if len(rows) == 5 and all(r["character_name"] in cidx for r in rows):
                    lineups.append(([r["player_id"] for r in rows], [cidx[r["character_name"]] for r in rows]))
        self.player_role, _ = infer_roles(lineups, len(champions))
        self.ban_events = sorted((g.t, a["champ"]) for g in games for a in g.actions if a["type"] == BAN and a.get("champ"))
        self.ban_ts = [t for t, _ in self.ban_events]
        self.game_ts = sorted(g.t for g in games)
        self.team_games = collections.defaultdict(list)
        self.player_games = collections.defaultdict(list)
        for g in games:
            for tid in g.teams():
                self.team_games[tid].append(g)
            for r in g.roster:
                self.player_games[r["player_id"]].append((g.t, r["character_name"], g.series_id))

    def meta(self, t):
        """Every ban in the 21 days before t, and how many games (at least 1)."""
        lo, hi = bisect.bisect_left(self.ban_ts, t - META_DAYS), bisect.bisect_left(self.ban_ts, t)
        games = bisect.bisect_left(self.game_ts, t) - bisect.bisect_left(self.game_ts, t - META_DAYS)
        return {"counts": counts(c for _, c in self.ban_events[lo:hi]), "games": max(games, 1)}

    def team(self, team_id, start):
        """The team's bans (all, phase 1) and picks in its last 10 games before the series start."""
        recent = [g for g in self.team_games[team_id] if g.t < start][-LAST_GAMES:]
        bans = [ban for g in recent for ban in opponent_bans(g, team_id)]
        return {"pre": {"bans": counts(c for c, _ in bans), "p1": counts(c for c, first in bans if first)},
                "tpick": counts(r["character_name"] for g in recent for r in g.roster
                                if r["team_id"] == team_id and r["character_name"])}

    def player(self, player_id, before, series_id, start):
        """The player's champions in games before t, outside this series, in the year (and 90 days) before the start.
        games counts every game in the year, also those with no champion in the feed (spike B's pool total, the
        denominator of cand_owner_share); such a game names no champion, so it is never a candidate."""
        pool, pool90, games = collections.Counter(), collections.Counter(), 0
        for t, champ, sid in self.player_games[player_id]:
            if t >= before:
                break
            if sid == series_id:
                continue
            if t >= start - POOL_DAYS:
                games += 1
                if champ:
                    pool[champ] += 1
            if t >= start - POOL90_DAYS and champ:
                pool90[champ] += 1
        return {"id": player_id, "role": int(self.player_role.get(player_id, NO_ROLE)),
                "pool": dict(sorted(pool.items())), "pool90": dict(sorted(pool90.items())), "games": games}

    def players(self, game, team_id, before, series_id, start):
        return [self.player(r["player_id"], before, series_id, start) for r in game.roster if r["team_id"] == team_id]


def make_state(number, earlier, opponent_id, burned, opponent_form, own_form, players, meta):
    """The reranker's state for game number: O's bans in the earlier games, burns, O's and T's form, T's players, meta."""
    return {"game": number,
            "earlier": [{"number": g.number, "bans": opponent_bans(g, opponent_id)} for g in earlier],
            "burned": sorted(burned), "pre": opponent_form["pre"], "tpick": own_form["tpick"], "players": players,
            "meta": meta}


def sheet_of(state):
    """The fixed ban sheet for this state, and the in-series counts the features reuse."""
    p1, tot, latest = collections.Counter(), collections.Counter(), {}
    for game in state["earlier"]:
        for champ, first in game["bans"]:
            tot[champ] += 1
            p1[champ] += first
            latest[champ] = max(latest.get(champ, 0), game["number"])
    burned = set(state["burned"])
    pre, meta = state["pre"]["bans"], state["meta"]["counts"]
    order = sorted((c for c in tot if c not in burned), key=lambda c: (-p1[c], -tot[c], -latest[c], c))
    fill1 = sorted((c for c in pre if c not in burned), key=lambda c: (-pre[c], c))
    fill2 = sorted((c for c in meta if c not in burned), key=lambda c: (-meta[c], c))
    return list(dict.fromkeys(order + fill1 + fill2)), p1, tot, latest


def pool_games(player):
    """The player's games in the pool year: the exported total, or the pool's sum for a state without it."""
    return player["games"] if player.get("games") is not None else sum(player["pool"].values())


def features(state):
    """(candidates sorted by name, one feature row per candidate in FEATURES order, the sheet)."""
    sheet, p1, tot, latest = sheet_of(state)
    rank = {c: i for i, c in enumerate(sheet)}
    burned = set(state["burned"])
    players = state["players"]
    last = {c for c, _ in state["earlier"][-1]["bans"]}
    cands = (set(sheet[:SHEET_DEPTH]) | {c for p in players for c in p["pool"] if p["pool"][c] > 0}) - burned
    pre, meta, tpick = state["pre"], state["meta"], state["tpick"]
    rows = []
    for c in sorted(cands):
        owners = [(p["pool"].get(c, 0), p["id"], p) for p in players if p["pool"].get(c, 0) > 0]
        owner = max(owners, key=lambda o: (o[0], o[1]))[2] if owners else None
        rows.append([p1[c], tot[c], int(c in last), state["game"] - latest[c] if c in latest else NO_GAP,
                     len(state["earlier"]), min(rank.get(c, NO_RANK), NO_RANK), pre["bans"].get(c, 0),
                     pre["p1"].get(c, 0), meta["counts"].get(c, 0) / meta["games"],
                     owner["pool"][c] if owner else 0, owner["pool90"].get(c, 0) if owner else 0,
                     owner["role"] if owner else -1, tpick.get(c, 0),
                     owner["pool"][c] / max(pool_games(owner), 1) if owner else 0])
    return sorted(cands), rows, sheet


def ranked(candidates, rows, scores, k=TOP):
    """Top k candidates by raw score; ties by sheet rank, then name (web/js/ban-rerank.js does the same)."""
    at = FEATURES.index("sheet_rank")
    order = sorted(range(len(candidates)), key=lambda i: (-scores[i], rows[i][at], candidates[i]))
    return [candidates[i] for i in order[:k]]


def team_games(history):
    """One entry per (game 2+, team T): its state, O's real phase-1 bans and the split."""
    out = []
    for g in history.games:
        if g.number < 2:
            continue
        rows = history.by_series[g.series_id]
        earlier = sorted((o for o in rows if o.number < g.number and o.t < g.t), key=lambda o: o.number)
        if not earlier:
            continue
        burned = {r["character_name"] for o in earlier for r in o.roster if r["character_name"]}
        start = history.series_start[g.series_id]
        meta = history.meta(g.t)
        for T in g.teams():
            O = next(x for x in g.teams() if x != T)
            actual = sorted({c for c, first in opponent_bans(g, O) if first})
            if not actual:
                continue
            state = make_state(g.number, earlier, O, burned, history.team(O, start), history.team(T, start),
                               history.players(g, T, g.t, g.series_id, start), meta)
            out.append({"series": g.series_id, "game_id": g.game_id, "game": g.number, "team": T, "opponent": O,
                        "t": g.t, "test": year_of(g.t) == 2026, "actual": actual, "state": state})
    return out


def with_rows(entries):
    for entry in entries:
        entry["cands"], entry["rows"], entry["sheet"] = features(entry["state"])
    return entries


def matrix(entries):
    X = np.array([row for e in entries for row in e["rows"]], dtype=np.float64).reshape(-1, len(FEATURES))
    y = np.array([int(c in e["actual"]) for e in entries for c in e["cands"]], dtype=np.float32)
    return X, y


def train(entries):
    """Spike B's schedule: early stopping on 2025-08..12, then refit on all of 2025 with that many rounds."""
    fit = [e for e in entries if not e["test"] and e["t"] < VALIDATION_START]
    valid = [e for e in entries if not e["test"] and e["t"] >= VALIDATION_START]
    every = [e for e in entries if not e["test"]]
    assert all(e["t"] < TEST_START for e in every), "the reranker trains on 2025 only"
    first = lgb.train(PARAMS, lgb.Dataset(*matrix(fit)), MAX_ROUNDS, valid_sets=[lgb.Dataset(*matrix(valid))],
                      callbacks=[lgb.early_stopping(EARLY_STOPPING, verbose=False)])
    iterations = max(first.best_iteration, MIN_ROUNDS)
    X, y = matrix(every)
    model = lgb.train(PARAMS, lgb.Dataset(X, y), iterations)
    info = {"team_games": len(every), "rows": int(len(y)), "iterations": iterations,
            "early_stopping": {"fit_team_games": len(fit), "validation_team_games": len(valid),
                               "best_iteration": int(first.best_iteration)}}
    return model, info


def score(model, entries):
    X, _ = matrix(entries)
    raw = model.predict(X, raw_score=True)
    at = 0
    for e in entries:
        e["scores"] = [float(v) for v in raw[at:at + len(e["cands"])]]
        at += len(e["cands"])
        e["top"] = ranked(e["cands"], e["rows"], e["scores"])
    return entries


def draws(series_ids):
    sids = sorted(set(series_ids))
    at = {s: i for i, s in enumerate(sids)}
    inverse = np.array([at[s] for s in series_ids])
    return inverse, len(sids), np.random.default_rng(SEED).integers(0, len(sids), (RESAMPLES, len(sids)))


def ci(samples):
    return [round(float(np.percentile(samples, 2.5)), 1), round(float(np.percentile(samples, 97.5)), 1)]


def report(rows):
    """rows: {series, game, actual, lists: {name: top-5 list}}. Recall per list at k, paired differences, by rank."""
    inverse, n_series, boot = draws([r["series"] for r in rows])
    total = lambda values: np.bincount(inverse, np.asarray(values, float), n_series)  # noqa: E731
    actual = total([len(r["actual"]) for r in rows])
    out = {"team_games": len(rows), "series": n_series, "phase1_bans": int(actual.sum()), "by_k": {}}
    names = list(rows[0]["lists"]) if rows else []
    for k in KS:
        hits = {name: total([len(set(r["lists"][name][:k]) & set(r["actual"])) for r in rows]) for name in names}
        resampled = {name: 100 * hits[name][boot].sum(1) / actual[boot].sum(1) for name in names}
        entry = {"lists": {name: {"hits": int(hits[name].sum()),
                                  "recall": round(100 * hits[name].sum() / actual.sum(), 1),
                                  "recall_ci95": ci(resampled[name])} for name in names},
                 "differences": {}}
        for a, b in (("rerank", "sheet"), ("rerank", "forecast"), ("forecast", "sheet")):
            if a in names and b in names:
                entry["differences"][f"{a}_vs_{b}"] = {
                    "recall_points": round(100 * (hits[a].sum() - hits[b].sum()) / actual.sum(), 1),
                    "recall_ci95": ci(resampled[a] - resampled[b])}
        out["by_k"][str(k)] = entry
    return out


def by_rank(rows):
    """Held-out share of rank-r reranker names the opponent banned in phase 1 (r = 1..5), with its interval."""
    out = []
    for r in range(1, TOP + 1):
        named = [row for row in rows if len(row["lists"]["rerank"]) >= r]
        if not named:
            continue
        inverse, n_series, boot = draws([row["series"] for row in named])
        hit = np.bincount(inverse, np.array([float(row["lists"]["rerank"][r - 1] in row["actual"]) for row in named]), n_series)
        n = np.bincount(inverse, np.ones(len(named)), n_series)
        out.append({"rank": r, "n": len(named), "banned": int(hit.sum()), "rate": round(100 * hit.sum() / n.sum(), 1),
                    "ci95": ci(100 * hit[boot].sum(1) / n[boot].sum(1))})
    return out


def evaluate(test, forecast):
    """lint.ban_rerank's measured part. forecast: {game_id|team: the shipped forecast's top names} (may be empty)."""
    rows = []
    missing = 0
    for e in test:
        lists = {"rerank": e["top"], "sheet": e["sheet"][:TOP]}
        shipped = forecast.get(f"{e['game_id']}|{e['team']}")
        if shipped is None:
            missing += 1
        rows.append({"series": e["series"], "game": e["game"], "actual": e["actual"],
                     "lists": {**lists, "forecast": shipped[:TOP]} if shipped is not None else lists})
    full = [r for r in rows if "forecast" in r["lists"]]
    use = full if forecast and len(full) == len(rows) else [{**r, "lists": {k: v for k, v in r["lists"].items() if k != "forecast"}} for r in rows]
    out = report(use)
    out["forecast_missing"] = missing if forecast else len(rows)
    out["by_rank"] = by_rank(use)
    later = [r for r in use if r["game"] >= 3]
    if later:
        out["games_3_plus"] = report(later)
    cands = {(e["game_id"], e["team"]): set(e["cands"]) for e in test}
    out["candidate_ceiling"] = round(100 * sum(len(set(e["actual"]) & cands[(e["game_id"], e["team"])]) for e in test)
                                     / max(sum(len(e["actual"]) for e in test), 1), 1)
    return out


def model_doc(model, iterations):
    dump = model.dump_model()
    return {"features": list(FEATURES), "top": TOP, "iterations": iterations,
            "trees": [compact_tree(t["tree_structure"]) for t in dump["tree_info"]]}


def lint_series(history):
    """The series the linter exports facts for (ff/lint_export.py): 2026, two games or more."""
    return [sid for sid, rows in sorted(history.by_series.items(), key=lambda item: (item[1][0].t, item[0]))
            if len(rows) >= 2 and year_of(rows[0].t) == 2026 and "2026" in rows[0].event]


def series_table(history, sid):
    """The reranker's form for one past series: each team's pre-series form, and per game (as of that game's start)
    the meta and both rosters' pools; latest is as of just after the last game (for games the series never played)."""
    rows = history.by_series[sid]
    start = history.series_start[sid]
    teams = sorted({tid for g in rows for tid in g.teams()})
    games = {}
    for g in rows:
        games[str(g.number)] = {"meta": history.meta(g.t),
                                "players": {tid: history.players(g, tid, g.t, sid, start) for tid in g.teams()}}
    last = max(rows, key=lambda g: g.t)
    end = last.t + 1e-6
    return {"series": sid, "teams": {tid: history.team(tid, start) for tid in teams}, "games": games,
            "latest": {"meta": history.meta(end), "players": {tid: history.players(last, tid, end, sid, start) for tid in last.teams()}}}


def next_table(history):
    """The upcoming series (lint/next.json): every 2026 team's form and latest roster as of the end of the data."""
    end = max(g.t for g in history.games) + 1e-6
    latest = {}
    for g in history.games:
        if year_of(g.t) == 2026:
            for tid in g.teams():
                latest[tid] = g
    return {"series": "next", "teams": {tid: history.team(tid, end) for tid in sorted(latest)}, "games": {},
            "latest": {"meta": history.meta(end),
                       "players": {tid: history.players(g, tid, end, None, end) for tid, g in sorted(latest.items())}}}


def write_json(path, doc):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")


def main():
    games, champions = load_all()
    history = History(games, champions)
    entries = with_rows(team_games(history))
    model, info = train(entries)
    model.save_model(str(MODEL_PATH))
    test = score(model, [e for e in entries if e["test"]])
    forecast = json.loads(FORECAST_LISTS.read_text()) if FORECAST_LISTS.exists() else {}
    measured = evaluate(test, forecast)
    commit, clean = git_commit()
    numbers = read_numbers()
    numbers.setdefault("lint", {})[KEY] = {**measured, "train": info, "protocol": PROTOCOL,
                                           "measured_on": {"commit": commit, "clean": clean}}
    write_numbers(numbers)
    write_json(WEB_MODEL, model_doc(model, info["iterations"]))
    exported = lint_series(history)
    for sid in exported:
        write_json(WEB_TABLES / f"{sid}.json", series_table(history, sid))
    write_json(WEB_TABLES / "next.json", next_table(history))
    keep = set(exported)
    write_json(PARITY_PATH, [{"series": e["series"], "game": e["game"], "team": e["team"], "top": e["top"]}
                             for e in test if e["series"] in keep])
    five = measured["by_k"]["5"]
    print(f"ban_rerank: {measured['team_games']} team-games, {measured['series']} series; top-5 rerank "
          f"{five['lists']['rerank']['recall']} vs sheet {five['lists']['sheet']['recall']} "
          f"({five['differences']['rerank_vs_sheet']})")


if __name__ == "__main__":
    main()
