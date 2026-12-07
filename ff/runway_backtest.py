"""Measure POOL_RUNWAY (pre-registered in Task 24): when a player is down to 1 or 0 of their own champions for a game,
do they play off-pool more often than on same-size lists flagged by smallest pool or by latest game?"""
import collections

import numpy as np

from ff.data import BAN, CLOUD9, day_to_iso, series_games
from ff.lint_backtest import blocked_before, phase1_bans, year_of
from ff.lint_export import pool_counts
from ff.metrics import RESAMPLES, SEED, interval, percent, resample_rates

MIN_POOL_GAMES = 2   # a pool champion has 2+ stage games before the series (lint.js MIN_POOL_GAMES)
MAX_LEFT = 1         # lint.js runwayDiagnostics warns at left <= 1, and only for a player with a non-empty pool
MIN_WARNINGS = 30    # below this the README claims nothing and the linter quotes no rate
EXAMPLES = 5
LISTS = ("smallest_pool", "latest_game")


def player_pool(counts):
    """Champions with 2+ stage games for the player before the series."""
    return {champion for champion, games in counts.items() if games >= MIN_POOL_GAMES}


def repeat_ban_set(earlier, opponent_id):
    """The linter's REPEAT_BAN set: opponent phase-1 bans in at least half of this series' earlier games."""
    counts = collections.Counter(champion for game in earlier for champion in set(phase1_bans(game, opponent_id)))
    return {champion for champion, n in counts.items() if n >= len(earlier) / 2}


def runway_left(pool, burned, banned):
    """left(p, k): pool minus Fearless burns of games 1..k-1 minus the opponent's repeat bans for game k."""
    return set(pool) - set(burned) - set(banned)


def is_warning(pool, left):
    """POOL_RUNWAY fires at 1 or 0 champions left, never for a player with no pool at all (as in lint.js)."""
    return bool(pool) and len(left) <= MAX_LEFT


def is_off_pool(counts, champion):
    """The outcome: the champion played in game k had fewer than 2 stage games for the player before the series."""
    return counts.get(champion, 0) < MIN_POOL_GAMES


def player_games(games, rules):
    """One row per player of each team in every 2026 game 2+ (the repeat-ban backtest's universe)."""
    by_series = series_games(games)
    pools = {}
    rows = []
    for game in games:
        if year_of(game.t) != 2026 or game.number < 2:
            continue
        earlier = sorted((old for old in by_series[game.series_id] if old.number < game.number and old.t < game.t),
                         key=lambda row: row.number)
        if not earlier:
            continue
        if game.series_id not in pools:
            pools[game.series_id] = pool_counts(games, min(row.t for row in by_series[game.series_id]))
        rule = rules["rules"].get(game.event.split()[0], "both")
        teams = game.teams()
        game_bans = {action["champ"] for action in game.actions if action["type"] == BAN and action.get("champ")}
        game_picks = {row["character_name"] for row in game.roster if row["character_name"]}
        for team_id in teams:
            opponent_id = next(other for other in teams if other != team_id)
            opponent_bans = {action["champ"] for action in game.actions
                             if action["type"] == BAN and action["team"] == opponent_id and action.get("champ")}
            burned = blocked_before(earlier, team_id, rule)
            banned = repeat_ban_set(earlier, opponent_id)
            for row in game.roster:
                if row["team_id"] != team_id or not row["character_name"]:
                    continue
                counts = pools[game.series_id].get(row["player_id"], collections.Counter())
                pool = player_pool(counts)
                left = runway_left(pool, burned, banned)
                champion = row["character_name"]
                rows.append({"series_id": game.series_id, "game_id": game.game_id, "team_id": team_id,
                             "date": day_to_iso(game.t)[:10], "game": game.number,
                             "game_bans": game_bans, "opponent_bans": opponent_bans, "game_picks": game_picks,
                             "team": game.team_name(team_id), "opponent": game.team_name(opponent_id),
                             "player_id": row["player_id"], "player": row["player_name"].strip(), "pool_size": len(pool),
                             "left": sorted(left, key=lambda name: (-counts[name], name)),
                             "left_games": {name: counts[name] for name in left},
                             "warned": is_warning(pool, left), "picked": champion, "picked_games": counts.get(champion, 0),
                             "off_pool": is_off_pool(counts, champion)})
    return rows


def tie_order(row):
    return row["date"], row["series_id"], row["team"], row["player_id"]


def same_size_flags(rows, n):
    """The comparison lists: n flags on the same player-games, by smallest pool (later game first on ties) and by latest
    game (smallest pool first on ties), then a fixed order."""
    smallest = sorted(range(len(rows)), key=lambda i: (rows[i]["pool_size"], -rows[i]["game"], tie_order(rows[i])))[:n]
    latest = sorted(range(len(rows)), key=lambda i: (-rows[i]["game"], rows[i]["pool_size"], tie_order(rows[i])))[:n]
    return {"smallest_pool": set(smallest), "latest_game": set(latest)}


def ratio_samples(sums, hits, flags):
    """Per-resample precision in percent from resample_rates columns (both share the same denominator, which cancels)."""
    with np.errstate(divide="ignore", invalid="ignore"):
        return 100 * sums[hits] / sums[flags]


def finite_interval(values):
    values = np.asarray(values, float)
    values = values[np.isfinite(values)]
    return interval(values) if values.size else None


def rate_row(hits):
    return {"warned": len(hits), "off_pool": int(sum(hits)), "precision": percent(hits)}


def measure(rows):
    """Counts, precision and the same-size comparisons with 95% bootstrap intervals over whole series."""
    warned = [row["warned"] for row in rows]
    off = [int(row["off_pool"]) for row in rows]
    n = sum(warned)
    flags = {"runway": [bool(w) for w in warned]}
    chosen = same_size_flags(rows, n)
    for name in LISTS:
        flags[name] = [i in chosen[name] for i in range(len(rows))]
    flags["not_warned"] = [not w for w in warned]
    report = {"n_series": len({row["series_id"] for row in rows}), "n_player_games": len(rows),
              "empty_pool_player_games": sum(1 for row in rows if not row["pool_size"])}
    hits = {name: [o for o, f in zip(off, column) if f] for name, column in flags.items()}
    report.update(rate_row(hits["runway"]))
    report["ci95"] = None
    report["not_warned"] = {"n": len(hits["not_warned"]), "off_pool": int(sum(hits["not_warned"])),
                            "rate": percent(hits["not_warned"]), "ci95": None}
    report["lists"] = {name: {**rate_row(hits[name]), "ci95": None} for name in LISTS}
    report["differences"] = {f"runway_vs_{name}": {"points": None, "ci95": None} for name in LISTS}
    report["lift"] = {"points": None, "ci95": None, "ratio": None, "ratio_ci95": None}
    report["by_left"] = [{"left": left, **rate_row([int(row["off_pool"]) for row in rows
                                                     if row["warned"] and len(row["left"]) == left])}
                         for left in range(MAX_LEFT + 1)]
    if not n:
        return report
    names = list(flags)
    columns = []
    for name in names:
        columns.append([o * f for o, f in zip(off, flags[name])])
        columns.append([int(f) for f in flags[name]])
    sums = resample_rates([row["series_id"] for row in rows], columns, resamples=RESAMPLES, seed=SEED)
    precision = {name: ratio_samples(sums, 2 * i, 2 * i + 1) for i, name in enumerate(names)}
    report["ci95"] = finite_interval(precision["runway"])
    report["not_warned"]["ci95"] = finite_interval(precision["not_warned"])
    for name in LISTS:
        report["lists"][name]["ci95"] = finite_interval(precision[name])
        report["differences"][f"runway_vs_{name}"] = {
            "points": round(report["precision"] - report["lists"][name]["precision"], 1),
            "ci95": finite_interval(precision["runway"] - precision[name])}
    rate = report["not_warned"]["rate"]
    if rate is not None:
        with np.errstate(divide="ignore", invalid="ignore"):
            ratio_ci = finite_interval(100 * precision["runway"] / precision["not_warned"])
        report["lift"] = {"points": round(report["precision"] - rate, 1),
                          "ci95": finite_interval(precision["runway"] - precision["not_warned"]),
                          "ratio": round(report["precision"] / rate, 2) if rate else None,
                          "ratio_ci95": [round(value / 100, 2) for value in ratio_ci] if ratio_ci else None}
    return report


def examples(rows, limit=EXAMPLES):
    """Real warned player-games for the write-up, Cloud9 Kia first, newest first."""
    warned = sorted((row for row in rows if row["warned"]), key=lambda row: (row["date"], row["game"]), reverse=True)
    warned.sort(key=lambda row: row["team"] != CLOUD9)
    return [{"series_id": row["series_id"], "date": row["date"], "team": row["team"], "opponent": row["opponent"],
             "player": row["player"], "game": row["game"],
             "left": [{"champion": name, "games": row["left_games"][name]} for name in row["left"]],
             "picked": row["picked"], "picked_stage_games": row["picked_games"], "off_pool": row["off_pool"]}
            for row in warned[:limit]]


def win_shown(report):
    """A win is claimed only with 30+ warnings and every difference's 95% interval above zero."""
    if report["warned"] < MIN_WARNINGS:
        return False
    return all(value["ci95"] is not None and value["ci95"][0] > 0 for value in report["differences"].values())


def runway_report(games, rules):
    rows = player_games(games, rules)
    report = measure(rows)
    report["min_warnings"] = MIN_WARNINGS
    report["max_left"] = MAX_LEFT
    report["win_shown"] = win_shown(report)
    report["examples"] = examples(rows)
    nonempty = [row for row in rows if row["pool_size"]]
    sensitivity = measure(nonempty)
    report["sensitivity_nonempty_pool"] = {key: sensitivity[key] for key in
                                           ("n_player_games", "warned", "off_pool", "precision", "ci95", "not_warned",
                                            "lists", "differences", "lift")}
    report["protocol"] = {
        "universe": "every player of both teams in 2026 LCS and LEC games 2 and later (the repeat-ban universe)",
        "pool": f"champions with {MIN_POOL_GAMES}+ stage games for the player in the data before the series start",
        "left": "pool minus champions picked by either team in earlier games of the series minus the opponent's repeat-ban set for this game",
        "warning": f"left <= {MAX_LEFT} and the player has a pool (lint.js: no POOL_RUNWAY for an empty pool)",
        "outcome": f"off-pool: the champion played had fewer than {MIN_POOL_GAMES} stage games for the player before the series",
        "comparators": "same number of flags on the same player-games: smallest pool (later game first on ties) and latest game (smallest pool first on ties)",
        "intervals": f"95% bootstrap percentile intervals over series, {RESAMPLES} resamples, seed {SEED}",
        "win": f"claimed only with {MIN_WARNINGS}+ warnings and both difference intervals above zero",
        "sensitivity_nonempty_pool": "not pre-registered: the same measures on player-games whose player has a pool"}
    return report
