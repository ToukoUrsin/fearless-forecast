"""Task 27, pre-registered: does the ban forecast name the opponent's next-game phase-1 bans better than the coach's own
in-series ban sheet? The protocol (PROTOCOL below) was written to numbers.json lint.forecast_vs_sheet before the first
run (python -m ff.forecast_sheet --register), as lint.runway and lint.in_series were.

Universe: the repeat-ban universe (2026 LCS and LEC games 2+, both team perspectives), team-games where the opponent's
phase-1 bans are in the feed. For each team-game, lists of the champions the opponent will ban:
- forecast: the ban forecast behind FORECAST_BAN (build/model.txt: trained on 2025 games only, scored on held-out 2026)
  at the opponent's first ban turn, ranked by ff.bans.ranked exactly as the app ranks it. Its state is built from the
  games before this one only (the History is updated after the game is scored) and from no action of this game: every
  champion burned by Fearless in this series is unavailable, the opponent's side is the side it really had.
- sheet: champions the opponent banned (either phase) in earlier games of this series, not burned, ranked by count, then
  the latest game, then name; cut at k, never padded (its coverage is reported).
- sheet_padded: the sheet, then the opponent's bans in its last 10 games before this one (ranked by count, then name),
  to fill to k.
- sheet_then_forecast: the sheet, then the forecast's ranking, to fill to k (same size as the forecast).
- union: the sheet's top k and the forecast's top k together (up to 2k names; descriptive).
Outcome: a named champion is a hit when the opponent banned it in phase 1 (the first six bans of the game) of this game.
"""
import json
import sys

import lightgbm as lgb
import numpy as np

from ff.bans import ranked
from ff.data import BAN, BUILD, load_all
from ff.features import ActionState, History, draft_sequence, draft_sides
from ff.lint_backtest import BUILD_NUMBERS, LAST_GAMES, LINT_REPORT, ROOT_NUMBERS, WEB_NUMBERS, phase1_bans, year_of
from ff.metrics import RESAMPLES, SEED, interval
from ff.series_checks import opponent_bans
from ff.train import MODEL_PATH, TEST_START

KEY = "forecast_vs_sheet"
# Each team-game's forecast top 5 (game_id|team -> names), for ff/ban_rerank.py's comparison with the shipped forecast.
FORECAST_LISTS = BUILD / "forecast_lists.json"
KS = (3, 5)
LISTS = ("forecast", "sheet", "sheet_padded", "sheet_then_forecast", "union", "sheet_phase1_first")
COMPARISONS = (("forecast", "sheet"), ("forecast", "sheet_padded"), ("sheet_then_forecast", "sheet"),
               ("union", "sheet"), ("forecast", "sheet_phase1_first"))
MIN_CASES = 30
FORECAST_DEPTH = 20   # the forecast's ranking is read this deep to pad the sheet
PROTOCOL = {
    "question": "does the ban forecast name the opponent's next-game phase-1 bans better than the coach's in-series ban sheet?",
    "universe": "2026 LCS and LEC games 2+, both team perspectives (the repeat-ban universe), team-games where the opponent has phase-1 bans in the feed",
    "forecast": "the FORECAST_BAN model (build/model.txt, trained on 2025 only) at the opponent's first ban turn, top k of ff.bans.ranked; its state uses only games before this one and no action of this game; champions burned by Fearless in the series are unavailable; the opponent's real side",
    "sheet": "champions the opponent banned (either phase) earlier in this series, not burned by Fearless, ranked by count, then the latest game, then name; cut at k and not padded (coverage reported)",
    "sheet_padded": "the sheet, then the opponent's bans in its last 10 games before this one (by count, then name), not burned, to fill to k",
    "sheet_then_forecast": "the sheet, then the forecast's ranking, to fill to k",
    "union": "the sheet's top k plus the forecast's top k (up to 2k names, descriptive)",
    "outcome": "hit: the opponent banned the named champion in phase 1 (the first six bans) of this game",
    "measures": "per k (3 and 5): names listed, hits, hits per team-game, precision (hits / names), recall (hits / the opponent's phase-1 bans), sheet coverage (team-games with k names)",
    "differences": "recall points (and precision points) of forecast minus sheet, forecast minus sheet_padded, sheet_then_forecast minus sheet, union minus sheet; all team-games and games 3+",
    "intervals": f"95% bootstrap percentile intervals over whole series, {RESAMPLES} resamples, seed {SEED}",
    "claim": f"the forecast wins at k only if both recall differences (forecast minus sheet, forecast minus sheet_padded) have 95% intervals above zero on {MIN_CASES}+ team-games; otherwise no win is claimed",
    "sensitivity_sheet_phase1_first": "not pre-registered, added after the first run: the sheet with ties broken by phase-1 count before the latest game (the order of lint.in_series all_bans), since the registered tie-break by name puts phase-2 bans of the same game level with phase-1 ones; reported with its difference, not part of the win rule",
}


def side_of(game, team_id):
    seq = [a for a in game.actions if a["type"] in (BAN, "team-picked-character")]
    return draft_sides(game, seq).get(team_id) or game.side(team_id)


def forecast_state(history, game, team_id, opponent_id):
    """The opponent's first ban turn of this game as the model sees it before any action of the game."""
    players = {r["player_id"]: history.player(r["player_id"], game.t) for r in game.roster}
    meta = history.meta(game.patch)
    meta["recent"] = history.recent_presence(game.t)
    used = sorted({history.index[c] for c in history.burned[game.series_id] if c in history.index})
    available = np.ones(history.n, bool)
    available[used] = False
    k = 0 if side_of(game, opponent_id) == "blue" else 1
    return ActionState(game, k, "b", opponent_id, team_id, -1, available,
                       [players[r["player_id"]] for r in game.roster if r["team_id"] == opponent_id],
                       [players[r["player_id"]] for r in game.roster if r["team_id"] == team_id],
                       meta, history.team(opponent_id, game.t), history.team(team_id, game.t), len(used),
                       history.similarity())


def sheet_list(earlier, opponent_id, burned, phase1_first=False):
    counts, latest, first = {}, {}, {}
    for old in earlier:
        for champ, phase in opponent_bans(old, opponent_id):
            counts[champ] = counts.get(champ, 0) + 1
            latest[champ] = max(latest.get(champ, 0), old.number)
            first[champ] = first.get(champ, 0) + (phase == 1)
    if phase1_first:
        return sorted((c for c in counts if c not in burned), key=lambda c: (-counts[c], -first[c], -latest[c], c))
    return sorted((c for c in counts if c not in burned), key=lambda c: (-counts[c], -latest[c], c))


def last_bans(recent, opponent_id, burned):
    counts = {}
    for old in recent:
        for action in old.actions:
            if action["type"] == BAN and action["team"] == opponent_id and action.get("champ"):
                counts[action["champ"]] = counts.get(action["champ"], 0) + 1
    return sorted((c for c in counts if c not in burned), key=lambda c: (-counts[c], c))


def fill(first, then, k):
    out = list(first[:k])
    for champ in then:
        if len(out) >= k:
            break
        if champ not in out:
            out.append(champ)
    return out


def team_game_lists(sheet, padding, forecast, k, sheet_phase1=None):
    return {"forecast": forecast[:k], "sheet": sheet[:k], "sheet_padded": fill(sheet, padding, k),
            "sheet_then_forecast": fill(sheet, forecast, k),
            "union": list(dict.fromkeys([*sheet[:k], *forecast[:k]])),
            "sheet_phase1_first": (sheet if sheet_phase1 is None else sheet_phase1)[:k]}


def collect(games, champions, model):
    history = History(champions)
    by_series, by_team, rows = {}, {}, []
    previous_t = -np.inf
    for game in games:
        assert game.t >= previous_t, "games must be in time order: the history may only hold earlier games"
        previous_t = game.t
        earlier = sorted((old for old in by_series.get(game.series_id, []) if old.number < game.number and old.t < game.t),
                         key=lambda row: row.number)
        if year_of(game.t) == 2026 and game.number >= 2 and earlier:
            assert game.t >= TEST_START, "the forecast is scored only on held-out 2026 games"
            burned = {r["character_name"] for old in earlier for r in old.roster if r["character_name"]}
            teams = game.teams()
            for team_id in teams:
                opponent_id = next(other for other in teams if other != team_id)
                actual = set(phase1_bans(game, opponent_id))
                if not actual:
                    continue
                state = forecast_state(history, game, team_id, opponent_id)
                forecast = [history.champs[c] for c in ranked(model, state, FORECAST_DEPTH)]
                sheet = sheet_list(earlier, opponent_id, burned)
                sheet_phase1 = sheet_list(earlier, opponent_id, burned, phase1_first=True)
                recent = by_team.get(opponent_id, [])[-LAST_GAMES:]
                padding = last_bans(recent, opponent_id, burned)
                rows.append({"series_id": game.series_id, "game_id": game.game_id, "game": game.number,
                             "team": team_id, "opponent": opponent_id, "actual": sorted(actual),
                             "lists": {k: team_game_lists(sheet, padding, forecast, k, sheet_phase1) for k in KS}})
        history.update(game)
        by_series.setdefault(game.series_id, []).append(game)
        for team_id in game.teams():
            by_team.setdefault(team_id, []).append(game)
    return rows


def resampled_sums(series_ids, columns, resamples=RESAMPLES, seed=SEED):
    """Each column's total over bootstrap resamples of whole series (the same resamples for every column)."""
    groups, inverse = np.unique(np.asarray(series_ids), return_inverse=True)
    draws = np.random.default_rng(seed).integers(0, len(groups), (resamples, len(groups)))
    return [np.bincount(inverse, weights=np.asarray(c, float), minlength=len(groups))[draws].sum(1) for c in columns]


def pct(top, bottom):
    return round(100 * top / bottom, 1) if bottom else None


def report(rows):
    out = {"team_games": len(rows), "series": len({row["series_id"] for row in rows}),
           "phase1_bans": int(sum(len(row["actual"]) for row in rows)), "by_k": {}}
    if not rows:
        return out
    series_ids = [row["series_id"] for row in rows]
    actual = [len(row["actual"]) for row in rows]
    for k in KS:
        names = {name: [len(row["lists"][k][name]) for row in rows] for name in LISTS}
        hits = {name: [len(set(row["lists"][k][name]) & set(row["actual"])) for row in rows] for name in LISTS}
        sums = resampled_sums(series_ids, [actual, *names.values(), *hits.values()])
        size = len(LISTS)
        total_actual = sums[0]
        name_sums, hit_sums = dict(zip(LISTS, sums[1:1 + size])), dict(zip(LISTS, sums[1 + size:]))
        with np.errstate(divide="ignore", invalid="ignore"):
            recall_s = {name: 100 * hit_sums[name] / total_actual for name in LISTS}
            precision_s = {name: 100 * hit_sums[name] / name_sums[name] for name in LISTS}
        entry = {"lists": {}, "differences": {}}
        for name in LISTS:
            entry["lists"][name] = {
                "names": int(sum(names[name])), "hits": int(sum(hits[name])),
                "hits_per_team_game": round(sum(hits[name]) / len(rows), 2),
                "precision": pct(sum(hits[name]), sum(names[name])), "precision_ci95": interval(precision_s[name]),
                "recall": pct(sum(hits[name]), sum(actual)), "recall_ci95": interval(recall_s[name])}
        entry["lists"]["sheet"]["coverage"] = {
            "full": int(sum(n >= k for n in names["sheet"])), "empty": int(sum(n == 0 for n in names["sheet"])),
            "mean_names": round(float(np.mean(names["sheet"])), 2)}
        for a, b in COMPARISONS:
            rec = entry["lists"][a]["recall"] - entry["lists"][b]["recall"]
            prec = entry["lists"][a]["precision"] - entry["lists"][b]["precision"]
            entry["differences"][f"{a}_vs_{b}"] = {
                "recall_points": round(rec, 1), "recall_ci95": interval(recall_s[a] - recall_s[b]),
                "precision_points": round(prec, 1), "precision_ci95": interval(precision_s[a] - precision_s[b])}
        above = lambda key: entry["differences"][key]["recall_ci95"][0] > 0  # noqa: E731
        below = lambda key: entry["differences"][key]["recall_ci95"][1] < 0  # noqa: E731
        entry["forecast_wins"] = len(rows) >= MIN_CASES and above("forecast_vs_sheet") and above("forecast_vs_sheet_padded")
        entry["forecast_loses"] = below("forecast_vs_sheet") and below("forecast_vs_sheet_padded")
        out["by_k"][str(k)] = entry
    return out


def forecast_vs_sheet(games, champions, model, rows=None):
    rows = collect(games, champions, model) if rows is None else rows
    result = {**report(rows), "games_3_plus": report([row for row in rows if row["game"] >= 3])}
    result["forecast_wins"] = {k: result["by_k"][str(k)]["forecast_wins"] for k in map(str, KS)} if rows else {}
    return result


def read_numbers():
    return json.loads(ROOT_NUMBERS.read_text()) if ROOT_NUMBERS.exists() else {}


def write_numbers(numbers):
    encoded = json.dumps(numbers, indent=2) + "\n"
    for path in (ROOT_NUMBERS, BUILD_NUMBERS, WEB_NUMBERS):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(encoded)
    LINT_REPORT.parent.mkdir(parents=True, exist_ok=True)
    LINT_REPORT.write_text(json.dumps(numbers.get("lint", {}), indent=2) + "\n")


def register():
    """Write the protocol, with no results, before the first run."""
    numbers = read_numbers()
    numbers.setdefault("lint", {})[KEY] = {"protocol": PROTOCOL, "status": "registered, not yet run"}
    write_numbers(numbers)


def main():
    if "--register" in sys.argv:
        register()
        return
    games, champions = load_all()
    model = lgb.Booster(model_file=str(MODEL_PATH))
    rows = collect(games, champions, model)
    FORECAST_LISTS.parent.mkdir(parents=True, exist_ok=True)
    FORECAST_LISTS.write_text(json.dumps({f"{row['game_id']}|{row['team']}": row["lists"][5]["forecast"] for row in rows}))
    numbers = read_numbers()
    numbers.setdefault("lint", {})[KEY] = {**forecast_vs_sheet(games, champions, model, rows), "protocol": PROTOCOL}
    write_numbers(numbers)


if __name__ == "__main__":
    main()
