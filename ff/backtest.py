"""Evaluate the final model once on the 2026 test window against the naive baselines; write numbers.json."""
import datetime as dt
import json
import shutil
import subprocess

import lightgbm as lgb
import numpy as np

from ff.bans import SUGGEST, ban_report, ban_turns
from ff.data import BUILD, CLOUD9, ROOT, champion_list, load_all, team_ids
from ff.features import (BASELINES, PLAYER_HALF_LIFE, RECENT_DAYS, SHORTLIST, SKIP_REASONS, TEAM_HALF_LIFE,
                         action_states, build_rows, draft_sequence, make_row, skip_reason)
from ff.metrics import (KS, RESAMPLES, SEED, SLICES, hit_fraction, hit_rates, interval, percent, resample_rates,
                        slice_rows)
from ff.roles import MAIN_SHARE, LiveGuess
from ff.train import MODEL_PATH, SETTINGS_PATH, TRAIN_START, model_counts, split_of

NUMBERS_PATH = BUILD / "numbers.json"
SERIES_PATH = BUILD / "series.json"
ROOT_NUMBERS = ROOT / "numbers.json"
SPLITS = {"train": "2025-04-01 to 2025-07-31", "validation": "2025-08-01 to 2025-12-31", "test": "2026-01-01 onwards"}
INTERVAL_SLICES = ("all", "all_g3+")
INTERVAL_K = 5
BAN_HIT = (f"a ban turn is a hit when at least one of the {SUGGEST} suggested champions was picked by the opponent "
           "later in that game")
STAPLES = 10
PHASES = {"first_bans": (1, 6), "first_picks": (7, 12), "second_bans": (13, 16), "second_picks": (17, 20)}
RELIABILITY = {
    "all": lambda r, staple: True,
    **{name: lambda r, staple, lo=lo, hi=hi: lo <= r.k + 1 <= hi for name, (lo, hi) in PHASES.items()},
    "beyond_staples": lambda r, staple: not staple,
}
LIVE_RULE = (f"each pick goes to the open player in the champion's role (roles learned from earlier rosters; a champion "
             f"has one when {MAIN_SHARE:.0%} or more of its games were in it), else to the open player who played it "
             f"most recently, else to the one whose pool is most similar")


def git_commit():
    """The commit measured. Remote CI machines get a copy without .git, so scripts/stamp.sh writes .commit first."""
    def git(*args):
        try:
            return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        except OSError:
            return ""
    commit = git("rev-parse", "HEAD")
    if commit:
        return commit, git("status", "--porcelain") == ""
    stamp = ROOT / ".commit"
    if stamp.exists():
        sha, _, state = stamp.read_text().strip().partition(" ")
        return sha, state == "clean"
    return "", False


def best_naive(baselines):
    """Highest baseline per k, chosen after the fact."""
    out, source = {}, {}
    for k in KS:
        key = f"top{k}"
        scored = {name: rates[key] for name, rates in baselines.items() if rates[key] is not None}
        source[key] = max(scored, key=scored.get) if scored else None
        out[key] = scored.get(source[key])
    return {**out, "baseline": source}


def top5_intervals(rows, counts, best):
    """95% intervals over games for the forecast's top-5 rate, the best simple ranking's, and their difference."""
    model = [hit_fraction(*c, INTERVAL_K) for c in counts]
    naive = [hit_fraction(*r.baselines[best], INTERVAL_K) for r in rows]
    samples = resample_rates([r.game_id for r in rows], [model, naive, np.subtract(model, naive)])
    return dict(zip(("model_top5", "best_naive_top5", "difference_top5"), map(interval, samples)))


def slice_report(rows, counts):
    report = {}
    for name in SLICES:
        idx = slice_rows(rows, name)
        baselines = {b: hit_rates([rows[i].baselines[b] for i in idx]) for b in BASELINES}
        report[name] = {"n": len(idx), "model": hit_rates([counts[i] for i in idx]),
                        "baselines": baselines, "best_naive": best_naive(baselines)}
        if name in INTERVAL_SLICES and idx:
            add_intervals(report[name], [rows[i] for i in idx], [counts[i] for i in idx])
    return report


def add_intervals(entry, rows, counts):
    key = f"top{INTERVAL_K}"
    entry["difference_top5"] = round(entry["model"][key] - entry["best_naive"][key], 1)
    entry["ci95"] = top5_intervals(rows, counts, entry["best_naive"]["baseline"][key])


def recall(rows):
    """Share of actions whose real champion made the model's shortlist, in percent."""
    if not rows:
        return None
    return round(100 * float(np.mean([r.target_cheap_pos < SHORTLIST for r in rows])), 1)


def feed_counts(games):
    """Games read from the feed, how many were skipped and why, and how many were used."""
    index = {c: i for i, c in enumerate(champion_list(games))}
    reasons = [skip_reason(g, draft_sequence(g, index)) for g in games]
    return {"games_read": len(games), "skipped": {r: reasons.count(r) for r in SKIP_REASONS},
            "games_used": reasons.count(None)}


def data_summary(games, rows):
    by_split = {s: [r for r in rows if split_of(r.t) == s] for s in SPLITS}
    return {"series": len({g.series_id for g in games}), "games": len(games),
            "forecast_games": {s: len({r.game_id for r in v}) for s, v in by_split.items()},
            "actions": {s: len(v) for s, v in by_split.items()},
            "feed": {"all": feed_counts(games), "test": feed_counts([g for g in games if split_of(g.t) == "test"])}}


def is_staple(state):
    """Whether the real champion is among the STAPLES most present champions (picks and bans, all leagues) of the
    last RECENT_DAYS; champions tied with the last of them count as staples too."""
    recent = state.meta["recent"]
    cut = np.sort(recent)[::-1][STAPLES - 1]
    return bool(recent[state.target] > 0 and recent[state.target] >= cut)


def verdict(difference):
    """wins / loses when the 95% interval of the difference is above / below zero, else ties."""
    lo, hi = difference
    return "wins" if lo > 0 else "loses" if hi < 0 else "ties"


def reliability_entry(rows, counts):
    """Top-1/3/5 for the forecast and the best simple ranking (per k, chosen after the fact as in the headline), with
    95% intervals over games for each and for their difference."""
    baselines = {b: hit_rates([r.baselines[b] for r in rows]) for b in BASELINES}
    best = best_naive(baselines)
    entry = {"n": len(rows), "model": hit_rates(counts), "best_simple": best}
    if not rows:
        return entry
    keys = [f"top{k}" for k in KS]
    model = [[hit_fraction(*c, k) for c in counts] for k in KS]
    simple = [[hit_fraction(*r.baselines[best["baseline"][key]], k) for r in rows] for k, key in zip(KS, keys)]
    differences = [np.subtract(m, s) for m, s in zip(model, simple)]
    samples = resample_rates([r.game_id for r in rows], model + simple + differences)
    spans = [dict(zip(keys, map(interval, samples[i:i + len(KS)]))) for i in range(0, len(samples), len(KS))]
    entry["difference"] = {key: round(entry["model"][key] - best[key], 1) for key in keys}
    entry["ci95"] = dict(zip(("model", "best_simple", "difference"), spans))
    entry["verdict"] = {key: verdict(spans[2][key]) for key in keys}
    return entry


def reliability(rows, counts, staples):
    """Where the forecast is reliable: all actions, each draft phase, and actions beyond the staples.
    staples: {(game_id, k): whether the real champion was a staple}."""
    slices = {}
    for name, keep in RELIABILITY.items():
        idx = [i for i, r in enumerate(rows) if keep(r, staples[(r.game_id, r.k)])]
        slices[name] = reliability_entry([rows[i] for i in idx], [counts[i] for i in idx])
    return {"phases": {name: list(span) for name, span in PHASES.items()},
            "staples": f"the real champion was not among the {STAPLES} most present champions (picks and bans, all "
                        f"leagues) of the previous {RECENT_DAYS:g} days; ties with the {STAPLES}th count as staples",
            "best_simple": "whichever simple ranking scored best on that slice at that k, chosen after the fact, as "
                           "in the headline",
            "verdict": "wins or loses when the 95% interval of the difference is above or below zero, else ties",
            "slices": slices}


def ban_suggestion(turns, cloud9, selection):
    return {"suggested": SUGGEST, "hit": BAN_HIT, "scorer": selection["chosen"], "selection": selection,
            "all": ban_report(turns), "cloud9": ban_report([t for t in turns if t.team in cloud9])}


def forecast_rows(games, champs, model, scorer, start=TRAIN_START):
    """Feature rows of games from start on, the chosen ban scorer on every ban turn of a test game, for every test
    action whether its real champion was a staple ({(game_id, k): bool}), and the test actions again with each pick's
    player guessed as the app does live ({rows, picks, right}: right = picks given to the player who played it)."""
    turns, staples, live = [], {}, {"rows": [], "picks": 0, "right": 0}

    def visit(history, game, states):
        if split_of(game.t) == "test":
            turns.extend(ban_turns(model, history, game, states, (scorer,)))
            staples.update({(game.game_id, s.k): is_staple(s) for s in states})
            guess = LiveGuess(history, game)
            live["rows"].extend(make_row(s) for s in action_states(history, game, guess))
            live["picks"] += guess.picks
            live["right"] += guess.right

    rows, _ = build_rows(games, champs, start, visit=visit)
    return rows, turns, staples, live


def live_assignment(live, model):
    """The test top-5 rate with every pick's player guessed by the app's live rule instead of taken from the rosters,
    its 95% interval over games, and how often the rule gave a pick to the player who really played it."""
    rows, picks = live["rows"], live["picks"]
    entry = {"n": len(rows), "top5": None, "ci95": None, "picks": picks,
             "true_player": round(100 * live["right"] / picks, 1) if picks else None, "rule": LIVE_RULE}
    if not rows:
        return entry
    hits = [hit_fraction(*c, INTERVAL_K) for c in model_counts(model, rows)]
    samples, = resample_rates([r.game_id for r in rows], [hits])
    return {**entry, "top5": percent(hits), "ci95": interval(samples)}


def numbers(games, rows, turns, staples, live, model, settings):
    settings = dict(settings)
    selection = settings.pop("ban_selection")
    test = [r for r in rows if split_of(r.t) == "test"]
    counts = model_counts(model, test)
    cloud9 = team_ids(games, CLOUD9)
    opponents = [i for i, r in enumerate(test) if r.opp in cloud9]
    commit, clean = git_commit()
    return {
        "commit": commit,
        "worktree_clean": clean,
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "data": data_summary(games, rows),
        "test": slice_report(test, counts),
        "cloud9_opponents": slice_report([test[i] for i in opponents], [counts[i] for i in opponents]),
        "reliability": reliability(test, counts, staples),
        "live_assignment": live_assignment(live, model),
        "ban_suggestion": ban_suggestion(turns, cloud9, selection),
        "candidate_recall": {"train+validation": recall([r for r in rows if split_of(r.t) != "test"]),
                             "test": recall(test)},
        "shortlist_recall": recall(test),
        "settings": {**settings, "shortlist": SHORTLIST, "splits": SPLITS,
                     "half_life_days": {"player": PLAYER_HALF_LIFE, "team": TEAM_HALF_LIFE},
                     "ties": "a tied champion counts as a fractional hit (random tie-break)",
                     "intervals": f"95% bootstrap percentile intervals, {RESAMPLES} resamples of whole games, "
                                  f"seed {SEED}"},
    }


def main():
    games, champs = load_all()
    model = lgb.Booster(model_file=str(MODEL_PATH))
    settings = json.loads(SETTINGS_PATH.read_text())
    rows, turns, staples, live = forecast_rows(games, champs, model, settings["ban_selection"]["chosen"])
    result = numbers(games, rows, turns, staples, live, model, settings)
    lint_path = BUILD / "lint.json"
    if lint_path.exists():
        result["lint"] = json.loads(lint_path.read_text())
    elif ROOT_NUMBERS.exists():
        previous = json.loads(ROOT_NUMBERS.read_text())
        if "lint" in previous:
            result["lint"] = previous["lint"]
    if SERIES_PATH.exists():
        result["series"] = json.loads(SERIES_PATH.read_text())
    NUMBERS_PATH.write_text(json.dumps(result, indent=2) + "\n")
    shutil.copyfile(NUMBERS_PATH, ROOT_NUMBERS)


if __name__ == "__main__":
    main()
