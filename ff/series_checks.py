"""Task 25 measurements, pre-registered here before the first run (the protocol below is written to numbers.json with the
results, as lint.runway does):

1. In-series baseline for REPEAT_BAN. On the repeat-ban universe (2026 LCS and LEC games 2+, both team perspectives),
   the linter's set (opponent phase-1 bans in at least half of this series' earlier games, not burned by Fearless,
   ranked by count) against two lists of the same size on the same team-games: (a) "previous game": the opponent's bans
   in the previous game of this series only (phase-1 bans first, then phase-2, then the rest by name) and (b) "all bans":
   every opponent ban of either phase in earlier games of this series, ranked by count. "Phase-1 bans of earlier games
   ranked by count" is the REPEAT_BAN rule itself at the same size, so it is not a separate list. Outcome: the opponent
   bans the champion in phase 1 of the current game. Differences with 95% bootstrap intervals over series.
2. Off-pool cost. Every team-game of 2026 LCS and LEC: does the team win less often when one of its players picks a
   champion with 0 stage games for that player before the series ("off-pool"), against team-games where none did? Then,
   on the runway universe (games 2+), among player-games where the player was down to 1 or 0 pool champions (the
   POOL_RUNWAY warning), the win rate when that player went off-pool (0 stage games) against when they did not. A
   difference is claimed only when its 95% interval excludes zero (rule 2.3); otherwise "not shown".
3. Pressure-ban precision (the runway seen from the other side): on the runway universe, player-games with exactly 1
   pool champion left: how often that last champion was banned in the game (by either team, and by the other team),
   picked by the player, or picked by someone else; and how often the player went off-pool (fewer than 2 stage games,
   the runway outcome) when the last champion was banned against when it was open. Player-games with 0 left: off-pool rate.

Intervals: 95% bootstrap percentile intervals over whole series, 1,000 resamples, seed 2026 (ff.metrics). A rate on
fewer than MIN_SHOWN player- or team-games carries no interval (the Proof page says "n too small")."""
import collections

import numpy as np

from ff.data import BAN, series_games
from ff.lint_backtest import blocked_before, phase1_bans, year_of
from ff.lint_export import pool_counts
from ff.metrics import RESAMPLES, SEED, interval, percent, resample_rates
from ff.runway_backtest import player_games

MIN_SHOWN = 10        # below this many observations a rate carries no interval
MIN_CLAIM = 30        # the linter quotes a measured rate only from this many observations
IN_SERIES_LISTS = ("previous_game", "all_bans")


def opponent_bans(game, team_id):
    """All bans of team_id in a game, in draft order, with their phase (1 for the first six bans of the game)."""
    out, seen = [], 0
    for action in game.actions:
        if action["type"] != BAN:
            continue
        seen += 1
        if action["team"] == team_id and action.get("champ"):
            out.append((action["champ"], 1 if seen <= 6 else 2))
    return out


def in_series_flags(earlier, game, team_id, opponent_id, rule, champions):
    """(REPEAT_BAN flags, {list: same-size flags}) for one team-game; each flag is (champion, hit 0/1)."""
    burned = blocked_before(earlier, team_id, rule)
    counts = collections.Counter(champ for old in earlier for champ in phase1_bans(old, opponent_id))
    threshold = len(earlier) / 2
    repeat = sorted((champ for champ, n in counts.items() if n >= threshold and champ not in burned),
                    key=lambda champ: (-counts[champ], champ))
    n = len(repeat)
    if not n:
        return [], {name: [] for name in IN_SERIES_LISTS}
    actual = set(phase1_bans(game, opponent_id))
    candidates = [champ for champ in champions if champ and champ not in burned]
    previous = {}
    for champ, phase in opponent_bans(earlier[-1], opponent_id):
        previous.setdefault(champ, 3 - phase)  # phase 1 scores 2, phase 2 scores 1
    any_bans = collections.Counter(champ for old in earlier for champ, _ in opponent_bans(old, opponent_id))
    last_seen = {champ: old.number for old in earlier for champ, _ in opponent_bans(old, opponent_id)}
    lists = {
        "previous_game": sorted(candidates, key=lambda champ: (-previous.get(champ, 0), champ))[:n],
        "all_bans": sorted(candidates, key=lambda champ: (-any_bans[champ], -counts[champ], -last_seen.get(champ, 0),
                                                         champ))[:n],
    }
    hit = lambda champ: int(champ in actual)  # noqa: E731
    return [(champ, hit(champ)) for champ in repeat], {name: [(champ, hit(champ)) for champ in rows]
                                                       for name, rows in lists.items()}


def in_series_samples(games, champions, rules):
    by_series = series_games(games)
    samples = []
    for game in games:
        if year_of(game.t) != 2026 or game.number < 2:
            continue
        earlier = sorted((old for old in by_series[game.series_id] if old.number < game.number and old.t < game.t),
                         key=lambda row: row.number)
        if not earlier:
            continue
        rule = rules["rules"].get(game.event.split()[0], "both")
        teams = game.teams()
        for team_id in teams:
            opponent_id = next(other for other in teams if other != team_id)
            repeat, lists = in_series_flags(earlier, game, team_id, opponent_id, rule, champions)
            samples.append({"series_id": game.series_id, "game": game.number, "repeat_ban": repeat, **lists})
    return samples


def compare_flags(samples, names):
    """Precision of REPEAT_BAN and each same-size list, and the differences, with intervals over series."""
    methods = ("repeat_ban", *names)
    series_ids = [sample["series_id"] for sample in samples for _ in sample["repeat_ban"]]
    columns = [[hit for sample in samples for _, hit in sample[name]] for name in methods]
    report = {"team_games": len(samples), "series": len({sample["series_id"] for sample in samples}), "methods": {},
              "differences": {}}
    for name, hits in zip(methods, columns):
        report["methods"][name] = {"warned": len(hits), "came_true": int(sum(hits)), "precision": percent(hits),
                                   "ci95": None}
    if not series_ids:
        return report
    diffs = [np.subtract(columns[0], column) for column in columns[1:]]
    sums = resample_rates(series_ids, [*columns, *diffs], resamples=RESAMPLES, seed=SEED)
    for i, name in enumerate(methods):
        report["methods"][name]["ci95"] = interval(sums[i])
    for i, name in enumerate(names):
        report["differences"][f"repeat_ban_vs_{name}"] = {
            "points": round(report["methods"]["repeat_ban"]["precision"] - report["methods"][name]["precision"], 1),
            "ci95": interval(sums[len(methods) + i])}
    return report


def in_series_report(games, champions, rules):
    samples = in_series_samples(games, champions, rules)
    report = compare_flags(samples, IN_SERIES_LISTS)
    report["games_3_plus"] = compare_flags([sample for sample in samples if sample["game"] >= 3], IN_SERIES_LISTS)
    report["shown"] = {key: value["ci95"] is not None and (value["ci95"][0] > 0 or value["ci95"][1] < 0)
                       for key, value in report["differences"].items()}
    return report


def ratio(sums, top, bottom):
    with np.errstate(divide="ignore", invalid="ignore"):
        return 100 * sums[top] / sums[bottom]


def finite_interval(values):
    values = np.asarray(values, float)
    values = values[np.isfinite(values)]
    return interval(values) if values.size else None


def two_rates(rows, flag, outcome):
    """Rate of outcome where flag is true and where it is false, their difference, each with a series-bootstrap
    interval (none under MIN_SHOWN observations)."""
    yes = [row for row in rows if row[flag]]
    no = [row for row in rows if not row[flag]]
    out = {"with": {"n": len(yes), "hits": int(sum(row[outcome] for row in yes)), "rate": percent([row[outcome] for row in yes]),
                    "ci95": None},
           "without": {"n": len(no), "hits": int(sum(row[outcome] for row in no)), "rate": percent([row[outcome] for row in no]),
                       "ci95": None},
           "difference": {"points": None, "ci95": None}, "shown": False}
    if out["with"]["rate"] is not None and out["without"]["rate"] is not None:
        out["difference"]["points"] = round(out["with"]["rate"] - out["without"]["rate"], 1)
    if not rows:
        return out
    columns = [[int(row[flag]) * row[outcome] for row in rows], [int(row[flag]) for row in rows],
               [int(not row[flag]) * row[outcome] for row in rows], [int(not row[flag]) for row in rows]]
    sums = resample_rates([row["series_id"] for row in rows], columns, resamples=RESAMPLES, seed=SEED)
    with_rate, without_rate = ratio(sums, 0, 1), ratio(sums, 2, 3)
    if len(yes) >= MIN_SHOWN:
        out["with"]["ci95"] = finite_interval(with_rate)
    if len(no) >= MIN_SHOWN:
        out["without"]["ci95"] = finite_interval(without_rate)
    if len(yes) >= MIN_SHOWN and len(no) >= MIN_SHOWN:
        out["difference"]["ci95"] = finite_interval(with_rate - without_rate)
        ci = out["difference"]["ci95"]
        out["shown"] = bool(ci and (ci[0] > 0 or ci[1] < 0))
    return out


def one_rate(rows, outcome):
    hits = [row[outcome] for row in rows]
    out = {"n": len(hits), "hits": int(sum(hits)), "rate": percent(hits), "ci95": None}
    if len(hits) >= MIN_SHOWN:
        sums = resample_rates([row["series_id"] for row in rows], [hits], resamples=RESAMPLES, seed=SEED)
        out["ci95"] = interval(sums[0])
    return out


def team_game_rows(games, winners):
    """One row per team in every 2026 game with a known winner: did any player pick a champion with 0 stage games?"""
    by_series = series_games(games)
    pools = {}
    rows = []
    for game in games:
        if year_of(game.t) != 2026 or not winners.get(game.game_id):
            continue
        if game.series_id not in pools:
            pools[game.series_id] = pool_counts(games, min(row.t for row in by_series[game.series_id]))
        for team_id in game.teams():
            players = [row for row in game.roster if row["team_id"] == team_id and row["character_name"]]
            off = any(pools[game.series_id].get(row["player_id"], collections.Counter()).get(row["character_name"], 0) == 0
                      for row in players)
            rows.append({"series_id": game.series_id, "game_id": game.game_id, "team_id": team_id, "off_pool": off,
                         "win": int(winners[game.game_id] == team_id)})
    return rows


def off_pool_cost(games, rules, winners, runway_rows=None):
    rows = team_game_rows(games, winners)
    report = {"team_games": len(rows), "series": len({row["series_id"] for row in rows}),
              "any_player": two_rates(rows, "off_pool", "win")}
    runway_rows = runway_rows if runway_rows is not None else player_games(games, rules)
    warned = [{**row, "off_zero": row["picked_games"] == 0, "win": int(winners.get(row["game_id"]) == row["team_id"])}
              for row in runway_rows if row["warned"] and winners.get(row["game_id"])]
    report["down_to_one_or_zero"] = {"player_games": len(warned), **two_rates(warned, "off_zero", "win")}
    return report


def pressure_report(runway_rows):
    """Player-games with 1 pool champion left: was it banned, picked, or taken; did the player go off-pool?"""
    one = []
    for row in runway_rows:
        if not row["pool_size"] or len(row["left"]) != 1:
            continue
        last = row["left"][0]
        one.append({"series_id": row["series_id"], "banned": last in row["game_bans"],
                    "banned_by_other_team": last in row["opponent_bans"], "picked_it": int(row["picked"] == last),
                    "taken_by_other": int(last in row["game_picks"] and row["picked"] != last),
                    "off_pool": int(row["off_pool"])})
    zero = [{"series_id": row["series_id"], "off_pool": int(row["off_pool"])} for row in runway_rows
            if row["pool_size"] and not row["left"]]
    for row in one:
        row["banned_int"] = int(row["banned"])
        row["banned_by_other_int"] = int(row["banned_by_other_team"])
    open_rows = [row for row in one if not row["banned"] and not row["taken_by_other"]]
    return {"one_left": {"n": len(one), "banned": one_rate(one, "banned_int"),
                         "banned_by_other_team": one_rate(one, "banned_by_other_int"),
                         "picked_it": one_rate(one, "picked_it"), "taken_by_other": one_rate(one, "taken_by_other"),
                         "off_pool_by_ban": two_rates(one, "banned", "off_pool"),
                         "picked_it_when_open": one_rate(open_rows, "picked_it")},
            "zero_left": one_rate(zero, "off_pool"), "min_claim": MIN_CLAIM}


def series_checks(games, champions, rules, winners):
    rows = player_games(games, rules)
    return {
        "in_series": {**in_series_report(games, champions, rules), "protocol": {
            "universe": "2026 LCS and LEC games 2+, both team perspectives (the repeat-ban universe)",
            "warning": "REPEAT_BAN: opponent phase-1 bans in at least half of this series' earlier games, not burned, ranked by count",
            "previous_game": "same number of flags from the opponent's bans in the previous game only: phase 1 first, then phase 2, then the rest by name",
            "all_bans": "same number of flags from every opponent ban (both phases) in earlier games of this series, ranked by count, then phase-1 count, then the latest game",
            "phase1_earlier": "phase-1 bans of earlier games ranked by count is the REPEAT_BAN rule itself at the same size, so it is not a separate list",
            "outcome": "the opponent bans the champion in phase 1 of the current game",
            "intervals": f"95% bootstrap percentile intervals over series, {RESAMPLES} resamples, seed {SEED}",
            "claim": "a difference is shown only when its 95% interval excludes zero"}},
        "off_pool_cost": {**off_pool_cost(games, rules, winners, rows), "protocol": {
            "universe": "every team-game of 2026 LCS and LEC with a recorded winner",
            "off_pool": "a player of the team picked a champion with 0 stage games for that player in the data before the series",
            "down_to_one_or_zero": "runway universe (games 2+): player-games warned by POOL_RUNWAY (1 or 0 pool champions left); win rate when that player went off-pool (0 stage games) against when they did not",
            "intervals": f"95% bootstrap percentile intervals over series, {RESAMPLES} resamples, seed {SEED}; none under {MIN_SHOWN} observations",
            "claim": "a difference is claimed only when its 95% interval excludes zero; otherwise not shown"}},
        "pressure": {**pressure_report(rows), "protocol": {
            "universe": "runway universe (2026 LCS and LEC games 2+, every player with a pool)",
            "one_left": "player-games with exactly 1 pool champion left after Fearless burns and the other team's repeat bans",
            "banned": "that champion was banned in the game (either team; banned_by_other_team: by the team facing the player)",
            "off_pool": "the player picked a champion with fewer than 2 stage games before the series (the runway outcome)",
            "picked_it_when_open": "the player picked their last pool champion, on player-games where it was neither banned nor picked by someone else",
            "intervals": f"95% bootstrap percentile intervals over series, {RESAMPLES} resamples, seed {SEED}; none under {MIN_SHOWN} observations"}},
    }
