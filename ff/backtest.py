"""Evaluate the final model once on the 2026 test window against the naive baselines; write numbers.json."""
import datetime as dt
import json
import shutil
import subprocess

import lightgbm as lgb
import numpy as np

from ff.bans import SUGGEST, ban_report, ban_turns
from ff.data import BUILD, CLOUD9, ROOT, champion_list, load_all, team_ids
from ff.features import (BASELINES, PLAYER_HALF_LIFE, SHORTLIST, SKIP_REASONS, TEAM_HALF_LIFE, build_rows,
                         draft_sequence, skip_reason)
from ff.metrics import KS, RESAMPLES, SEED, SLICES, hit_fraction, hit_rates, interval, resample_rates, slice_rows
from ff.train import MODEL_PATH, SETTINGS_PATH, TRAIN_START, model_counts, split_of

NUMBERS_PATH = BUILD / "numbers.json"
ROOT_NUMBERS = ROOT / "numbers.json"
SPLITS = {"train": "2025-04-01 to 2025-07-31", "validation": "2025-08-01 to 2025-12-31", "test": "2026-01-01 onwards"}
INTERVAL_SLICES = ("all", "all_g3+")
INTERVAL_K = 5
BAN_HIT = (f"a ban turn is a hit when at least one of the {SUGGEST} suggested champions was picked by the opponent "
           "later in that game")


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


def ban_suggestion(turns, cloud9, selection):
    return {"suggested": SUGGEST, "hit": BAN_HIT, "scorer": selection["chosen"], "selection": selection,
            "all": ban_report(turns), "cloud9": ban_report([t for t in turns if t.team in cloud9])}


def forecast_rows(games, champs, model, scorer, start=TRAIN_START):
    """Feature rows of games from start on, and the chosen ban scorer on every ban turn of a test game."""
    turns = []

    def visit(history, game, states):
        if split_of(game.t) == "test":
            turns.extend(ban_turns(model, history, game, states, (scorer,)))

    rows, _ = build_rows(games, champs, start, visit=visit)
    return rows, turns


def numbers(games, rows, turns, model, settings):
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
    rows, turns = forecast_rows(games, champs, model, settings["ban_selection"]["chosen"])
    result = numbers(games, rows, turns, model, settings)
    NUMBERS_PATH.write_text(json.dumps(result, indent=2) + "\n")
    shutil.copyfile(NUMBERS_PATH, ROOT_NUMBERS)


if __name__ == "__main__":
    main()
