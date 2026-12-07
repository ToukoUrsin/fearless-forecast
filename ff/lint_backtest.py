"""Measure repeat-ban warnings against same-size meta, recent-team and combined lists."""
import collections
import datetime as dt
import json

import numpy as np

from ff.data import BAN, BUILD, ROOT, data_dir, load_all, load_game_rows, series_games
from ff.lint_export import fearless_counts
from ff.metrics import RESAMPLES, SEED, interval, percent, resample_rates

ROOT_NUMBERS = ROOT / "numbers.json"
BUILD_NUMBERS = BUILD / "numbers.json"
LINT_REPORT = BUILD / "lint.json"
WEB_NUMBERS = ROOT / "web" / "data" / "numbers.json"
METHODS = ("repeat_ban", "meta", "own_last10", "union")
EVIDENCE_MIN = 30
META_DAYS = 21
META_TOP = 10
LAST_GAMES = 10


def year_of(days):
    return dt.datetime.fromtimestamp(days * 86400, dt.timezone.utc).year


def phase1_bans(game, team_id):
    seen = 0
    out = []
    for action in game.actions:
        if action["type"] != BAN:
            continue
        seen += 1
        if seen <= 6 and action["team"] == team_id and action.get("champ"):
            out.append(action["champ"])
    return out


def picked_by_team(game):
    by_team = collections.defaultdict(set)
    for row in game.roster:
        if row["character_name"]:
            by_team[row["team_id"]].add(row["character_name"])
    return by_team


def banned_before(games, before, team_id=None, after=None):
    counts = collections.Counter()
    for game in games:
        if game.t >= before or (after is not None and game.t < after):
            continue
        for action in game.actions:
            if action["type"] == BAN and action.get("champ") and (team_id is None or action["team"] == team_id):
                counts[action["champ"]] += 1
    return counts


def team_games_before(games, before, team_id):
    return [game for game in games if game.t < before and team_id in game.teams()]


def blocked_before(previous, team_id, rule):
    burned = set()
    for game in previous:
        for team, champs in picked_by_team(game).items():
            if rule == "both" or team == team_id:
                burned.update(champs)
    return burned


def ranked(counter, candidates, n):
    return sorted(candidates, key=lambda champion: (-counter[champion], champion))[:n]


def warning_flags(previous, game, team_id, opponent_id, rule, games, champions):
    if not previous:
        return {key: [] for key in (*METHODS, "evidence")}
    burned = blocked_before(previous, team_id, rule)
    prior_bans = collections.Counter(champ for old in previous for champ in phase1_bans(old, opponent_id))
    threshold = len(previous) / 2
    repeat = sorted((champ for champ, n in prior_bans.items() if n >= threshold and champ not in burned),
                    key=lambda champ: (-prior_bans[champ], champ))
    n = len(repeat)
    if not n:
        return {key: [] for key in (*METHODS, "evidence")}
    actual = set(phase1_bans(game, opponent_id))
    evidence = [((prior_bans[champ], len(previous)), int(champ in actual)) for champ in repeat]
    meta = banned_before(games, game.t, after=game.t - META_DAYS)
    # Keep the comparison list aligned with the visible ten-champion meta list where possible.
    meta_ranked = ranked(meta, (c for c in champions if c not in burned), max(META_TOP, n))
    recent_games = sorted(team_games_before(games, game.t, opponent_id), key=lambda row: row.t)[-LAST_GAMES:]
    own = collections.Counter(champ for old in recent_games for champ in
                              (a["champ"] for a in old.actions if a["type"] == BAN and a["team"] == opponent_id
                               and a.get("champ")))
    candidates = [champ for champ in champions if champ not in burned]
    own_ranked = ranked(own, candidates, n)
    union_ranked = sorted(candidates, key=lambda champion:
                          (-(meta[champion] + own[champion]), champion))[:n]
    return {"repeat_ban": [(champ, int(champ in actual)) for champ in repeat], "evidence": evidence,
            "meta": [(champ, int(champ in actual)) for champ in meta_ranked[:n]],
            "own_last10": [(champ, int(champ in actual)) for champ in own_ranked],
            "union": [(champ, int(champ in actual)) for champ in union_ranked]}


def warning_samples(games, champions, rules):
    """One observation per team-game perspective; each comparator gets the same number of flags."""
    by_series = series_games(games)
    samples = []
    for game in games:
        if year_of(game.t) != 2026 or game.number < 2:
            continue
        earlier = sorted((old for old in by_series[game.series_id]
                          if old.number < game.number and old.t < game.t), key=lambda row: row.number)
        if not earlier:
            continue
        league = game.event.split()[0]
        rule = rules["rules"].get(league, "both")
        teams = game.teams()
        for team_id in teams:
            opponent_id = next(other for other in teams if other != team_id)
            flags = warning_flags(earlier, game, team_id, opponent_id, rule, games, champions)
            samples.append({"series_id": game.series_id, "game_id": game.game_id, "game": game.number,
                            "team": team_id, "opponent": opponent_id, "flags": flags})
    return samples


def method_report(samples):
    values = {method: [(sample["series_id"], hit) for sample in samples
                       for _, hit in sample["flags"][method]] for method in METHODS}
    report = {}
    for method, entries in values.items():
        hits = [hit for _, hit in entries]
        report[method] = {"warned": len(hits), "came_true": sum(hits), "precision": percent(hits), "ci95": None}
    if not values["repeat_ban"]:
        return report, {}
    series_ids = [series_id for series_id, _ in values["repeat_ban"]]
    columns = [[hit for _, hit in values[method]] for method in METHODS]
    columns.extend([np.subtract(columns[0], columns[i]) for i in range(1, len(METHODS))])
    samples_ci = resample_rates(series_ids, columns, resamples=RESAMPLES, seed=SEED)
    for i, method in enumerate(METHODS):
        report[method]["ci95"] = interval(samples_ci[i])
    differences = {}
    for i, method in enumerate(METHODS[1:], 1):
        key = f"repeat_ban_vs_{method}"
        differences[key] = {"points": round(report["repeat_ban"]["precision"] - report[method]["precision"], 1),
                            "ci95": interval(samples_ci[len(METHODS) + i - 1])}
    return report, differences


def evidence_report(samples):
    """REPEAT_BAN came-true rate per evidence bucket: banned in k of the n earlier games of the series."""
    buckets = collections.defaultdict(list)
    for sample in samples:
        for (k, n), hit in sample["flags"].get("evidence", []):
            buckets[(k, n)].append((sample["series_id"], hit))
    rows = []
    for (k, n), entries in sorted(buckets.items(), key=lambda item: (item[0][1], item[0][0])):
        hits = [hit for _, hit in entries]
        ci95 = interval(resample_rates([series_id for series_id, _ in entries], [hits], resamples=RESAMPLES, seed=SEED)[0])
        rows.append({"k": k, "n": n, "warned": len(hits), "came_true": sum(hits), "precision": percent(hits), "ci95": ci95})
    return rows


def lint_report(games, champions, winners=None):
    from ff.runway_backtest import runway_report  # runway_backtest reuses this module's helpers
    from ff.series_checks import series_checks

    rules = fearless_counts(games, series_games(games))
    samples = warning_samples(games, champions, rules)
    methods, differences = method_report(samples)
    return {"team_games": len(samples), "series": len({s["series_id"] for s in samples}),
            "fearless_rules": rules["rules"], "fearless_counts": rules["counts"],
            "methods": methods, "differences": differences, "by_evidence": evidence_report(samples),
            "by_evidence_min": EVIDENCE_MIN, "runway": runway_report(games, rules),
            **series_checks(games, champions, rules, winners or {}),
            "protocol": {"warnings": "phase-1 opponent bans repeated in at least half of earlier series games, excluding Fearless-burned champions",
                         "comparators": "same number of flags from the preceding 21-day meta, opponent bans in its last 10 games, and their union",
                         "outcome": "opponent banned the champion in phase 1 of the current game",
                         "by_evidence": f"warnings grouped by k of n: banned in phase 1 in k of the n earlier games of the series; a warning quotes its own bucket when the bucket has at least {EVIDENCE_MIN} warnings, else the overall rate",
                         "intervals": f"95% bootstrap percentile intervals over series, {RESAMPLES} resamples, seed {SEED}"}}


def write_report(result):
    LINT_REPORT.parent.mkdir(parents=True, exist_ok=True)
    BUILD_NUMBERS.parent.mkdir(parents=True, exist_ok=True)
    LINT_REPORT.write_text(json.dumps(result, indent=2) + "\n")
    if ROOT_NUMBERS.exists():
        numbers = json.loads(ROOT_NUMBERS.read_text())
    else:
        numbers = {}
    numbers["lint"] = result
    encoded = json.dumps(numbers, indent=2) + "\n"
    ROOT_NUMBERS.write_text(encoded)
    BUILD_NUMBERS.write_text(encoded)
    WEB_NUMBERS.parent.mkdir(parents=True, exist_ok=True)
    WEB_NUMBERS.write_text(encoded)


def main():
    games, champions = load_all()
    winners = {game_id: row.get("winner_team_id") for game_id, row in load_game_rows(data_dir()).items()}
    write_report(lint_report(games, champions, winners))


if __name__ == "__main__":
    main()