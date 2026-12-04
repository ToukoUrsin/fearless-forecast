"""Evaluate the final model once on the 2026 test window against the naive baselines; write numbers.json."""
import datetime as dt
import json
import shutil
import subprocess

import lightgbm as lgb
import numpy as np

from ff.data import BUILD, CLOUD9, ROOT, load_all, team_ids
from ff.features import BASELINES, PLAYER_HALF_LIFE, SHORTLIST, TEAM_HALF_LIFE, build_rows
from ff.metrics import KS, SLICES, hit_rates, slice_rows
from ff.train import MODEL_PATH, SETTINGS_PATH, TRAIN_START, model_counts, split_of

NUMBERS_PATH = BUILD / "numbers.json"
ROOT_NUMBERS = ROOT / "numbers.json"
SPLITS = {"train": "2025-04-01 to 2025-07-31", "validation": "2025-08-01 to 2025-12-31", "test": "2026-01-01 onwards"}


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


def slice_report(rows, counts):
    report = {}
    for name in SLICES:
        idx = slice_rows(rows, name)
        baselines = {b: hit_rates([rows[i].baselines[b] for i in idx]) for b in BASELINES}
        report[name] = {"n": len(idx), "model": hit_rates([counts[i] for i in idx]),
                        "baselines": baselines, "best_naive": best_naive(baselines)}
    return report


def recall(rows):
    """Share of actions whose real champion made the model's shortlist, in percent."""
    if not rows:
        return None
    return round(100 * float(np.mean([r.target_cheap_pos < SHORTLIST for r in rows])), 1)


def data_summary(games, rows):
    by_split = {s: [r for r in rows if split_of(r.t) == s] for s in SPLITS}
    return {"series": len({g.series_id for g in games}), "games": len(games),
            "forecast_games": {s: len({r.game_id for r in v}) for s, v in by_split.items()},
            "actions": {s: len(v) for s, v in by_split.items()}}


def numbers(games, rows, model, settings):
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
        "candidate_recall": {"train+validation": recall([r for r in rows if split_of(r.t) != "test"]),
                             "test": recall(test)},
        "shortlist_recall": recall(test),
        "settings": {**settings, "shortlist": SHORTLIST, "splits": SPLITS,
                     "half_life_days": {"player": PLAYER_HALF_LIFE, "team": TEAM_HALF_LIFE},
                     "ties": "a tied champion counts as a fractional hit (random tie-break)"},
    }


def main():
    games, champs = load_all()
    rows, _ = build_rows(games, champs, TRAIN_START)
    model = lgb.Booster(model_file=str(MODEL_PATH))
    result = numbers(games, rows, model, json.loads(SETTINGS_PATH.read_text()))
    NUMBERS_PATH.write_text(json.dumps(result, indent=2) + "\n")
    shutil.copyfile(NUMBERS_PATH, ROOT_NUMBERS)


if __name__ == "__main__":
    main()
