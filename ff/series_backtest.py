"""Series forecast backtest: before game 1 of each real series, simulate the series (ff/series.py) and score per game
the K champions each team most likely picks against simple prep lists. The temperature is chosen on validation
series with the train-window model; the final model forecasts the 2026 test series once. Writes build/series.json
(merged into numbers.json by ff/backtest.py) and five-game build/series_c9/{series_id}.json for Cloud9 Kia's series."""
import json
import time
from dataclasses import dataclass

import lightgbm as lgb
import numpy as np

from ff.backtest import SERIES_PATH, verdict
from ff.data import BUILD, CLOUD9, PICK, load_all, series_games, team_ids
from ff.features import History, draft_sequence, is_forecastable
from ff.metrics import RESAMPLES, SEED, interval, rank_counts, resample_rates
from ff.roles import ROLES
from ff.series import MAX_GAMES, SIDE_RULE, Board, Setup, prepare, simulate_many
from ff.train import MODEL_PATH, TEST_START, VALIDATION_MODEL_PATH, VALIDATION_START

C9_DIR = BUILD / "series_c9"
N_SIMS = 500
TEMPERATURES = (0.5, 0.75, 1.0, 1.5, 2.0)
KS = (10, 15, 20)
HEADLINE_K = 15
MIN_GAMES = 2
C9_TOP = 20
CLIP = 1e-4
FORECAST = "forecast"
BASELINES = ("usual", "usual_meta", "simple_sim", "usual_burn")
GAME_SLICES = {"g1": lambda g: g == 1, "g2": lambda g: g == 2, "g3+": lambda g: g >= 3, "all": lambda g: True}


@dataclass
class Case:
    """A series to forecast: its Setup (history before game 1), each really played forecastable game's picks per
    team ({number: [picks of teams[0], picks of teams[1]]}, champion indices), the team names, and which team index,
    if any, is Cloud9 Kia."""
    setup: Setup
    played: dict
    names: tuple
    cloud9: int | None


@dataclass
class TeamGame:
    """One team in one played game: its real picks and every method's score per champion (higher = on the list)."""
    series_id: str
    game: int
    team: int
    cloud9_opponent: bool
    real: list
    scores: dict


def team_picks(seq, team_id):
    return [a["champ"] for a in seq if a["type"] == PICK and a["team"] == team_id]


def played_games(series, teams, index):
    """{game number: picks per team} for the series' forecastable games 1-MAX_GAMES between game 1's teams."""
    out = {}
    for game in series:
        seq = draft_sequence(game, index)
        if game.number <= MAX_GAMES and tuple(sorted(teams)) == tuple(game.teams()) and is_forecastable(game, seq):
            out[game.number] = [[index[c] for c in team_picks(seq, tm)] for tm in teams]
    return out


def full_lineups(game):
    return all(sum(r["team_id"] == tm for r in game.roster) == ROLES for tm in game.teams()) and len(game.teams()) == 2


def make_case(history, series, cloud9):
    setup = prepare(history, series)
    c9 = next((i for i, tm in enumerate(setup.teams) if tm in cloud9), None)
    return Case(setup, played_games(series, setup.teams, history.index),
                tuple(series[0].team_name(tm).strip() for tm in setup.teams), c9)


def collect_cases(games, champs, start, end, keep):
    """A Case for each series whose game 1 starts in [start, end), each from the history before its game 1; only
    those keep(case) accepts."""
    by_series, history, cases = series_games(games), History(champs), []
    cloud9 = team_ids(games, CLOUD9)
    for game in games:
        if game.t >= end:
            break
        series = by_series[game.series_id]
        if game.t >= start and game is series[0] and game.number == 1 and full_lineups(game):
            case = make_case(history, series, cloud9)
            if keep(case):
                cases.append(case)
        history.update(game)
    return cases


def enough_games(case):
    return len(case.played) >= MIN_GAMES


def reported_or_cloud9(case):
    """Scored when it has MIN_GAMES played games; exported for Cloud9 Kia with any played game."""
    return enough_games(case) or (case.cloud9 is not None and bool(case.played))


def forecasts(cases, model, temperature):
    """One SeriesForecast per case, simulated up to its last played game. model None: the simple_sim policy."""
    jobs = [(c.setup, max(c.played)) for c in cases]
    return simulate_many(jobs, model and model.model_to_string(), N_SIMS, temperature)


def export_forecasts(cases, model, temperature):
    """One five-game SeriesForecast per Cloud9 Kia case, independently simulated with its series seed."""
    jobs = [(c.setup, MAX_GAMES) for c in cases]
    return simulate_many(jobs, model and model.model_to_string(), N_SIMS, temperature)


def log_loss(shares, real):
    """Mean binary log-loss of "was champion c picked" over every champion, shares clipped to [CLIP, 1 - CLIP]."""
    y = np.zeros(len(shares))
    y[real] = 1
    p = np.clip(shares, CLIP, 1 - CLIP)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def choose_temperature(cases, model):
    """The temperature with the lowest mean log-loss over the cases' played team-games (ties: the earlier one)."""
    losses = {}
    for t in TEMPERATURES:
        out = forecasts(cases, model, t)
        losses[t] = float(np.mean([log_loss(f.picked[g - 1, i], picks[i])
                                   for c, f in zip(cases, out) for g, picks in c.played.items() for i in (0, 1)]))
    chosen = min(TEMPERATURES, key=lambda t: losses[t])
    return {"chosen": chosen, "log_loss": {str(t): round(v, 5) for t, v in losses.items()}, "series": len(cases),
            "team_games": 2 * sum(len(c.played) for c in cases)}


def usual_scores(setup, team):
    """The team's five players' recency-weighted play counts (own_rw), summed per champion."""
    return sum(p[2].recent for p in setup.players[team])


def usual_meta_scores(setup, team):
    """The usual_plus_meta pick ranking at game 1: all five players open on both sides."""
    board = Board(setup)
    return board.usual(team, "p", board.full[team], board.full[1 - team])


def team_games(scored):
    """scored: [(case, its model SeriesForecast, its simple_sim SeriesForecast)]."""
    out = []
    for case, f, s in scored:
        for i in (0, 1):
            usual, meta = usual_scores(case.setup, i), usual_meta_scores(case.setup, i)
            for g, picks in sorted(case.played.items()):
                scores = {FORECAST: f.picked[g - 1, i], "usual": usual, "usual_meta": meta,
                          "simple_sim": s.picked[g - 1, i], "usual_burn": usual * (1 - s.burned[g - 1])}
                out.append(TeamGame(case.setup.series_id, g, i, case.cloud9 == 1 - i, picks[i], scores))
    return out


def scored_items(cases, model_out, simple_out):
    """Cases with enough real games paired with their scored model and simple_sim forecasts."""
    return [(c, f, s) for c, f, s in zip(cases, model_out, simple_out) if enough_games(c)]


def list_hits(scores, real, k):
    """Share of the real picks among the k highest scores; champions tied at the cut share the remaining places
    (a random tie-break's expected value)."""
    if not real:
        return 0.0
    cut = np.sort(scores)[::-1][k - 1]
    above, tied = scores > cut, scores == cut
    chance = np.where(above, 1.0, np.where(tied, (k - above.sum()) / tied.sum(), 0.0))
    return float(chance[real].mean())


def mean_rank(scores, real):
    """Mean 1-based rank of the real picks (ties count half)."""
    ranks = [g + 1 + e / 2 for g, e in (rank_counts(scores, c, np.ones(len(scores), bool)) for c in real)]
    return float(np.mean(ranks)) if ranks else None


def k_entry(items, k):
    """Hit rates of the forecast and every baseline at k, the best baseline after the fact, and 95% intervals over
    whole series for the forecast, the best baseline and their difference."""
    hits = {m: [list_hits(t.scores[m], t.real, k) for t in items] for m in (FORECAST, *BASELINES)}
    rates = {m: round(100 * float(np.mean(v)), 1) for m, v in hits.items()}
    best = max(BASELINES, key=lambda m: rates[m])
    diff = np.subtract(hits[FORECAST], hits[best])
    samples = resample_rates([t.series_id for t in items], [hits[FORECAST], hits[best], diff])
    spans = dict(zip((FORECAST, "best_baseline", "difference"), map(interval, samples)))
    return {FORECAST: rates[FORECAST], "baselines": {m: rates[m] for m in BASELINES},
            "best_baseline": {"name": best, "rate": rates[best]},
            "difference": round(rates[FORECAST] - rates[best], 1), "ci95": spans, "verdict": verdict(spans["difference"])}


def slice_entry(items):
    if not items:
        return {"n": 0, "series": 0}
    entry = {"n": len(items), "series": len({t.series_id for t in items})}
    entry.update({f"k{k}": k_entry(items, k) for k in KS})
    entry["log_loss"] = {m: round(float(np.mean([log_loss(t.scores[m], t.real) for t in items])), 5)
                         for m in (FORECAST, "simple_sim")}
    entry["mean_rank"] = {m: round(float(np.mean([mean_rank(t.scores[m], t.real) for t in items if t.real])), 2)
                          for m in (FORECAST, "simple_sim")}
    return entry


def report(items):
    """Per game slice, for every team and for Cloud9 Kia's opponents only."""
    return {"all_teams": {name: slice_entry([t for t in items if keep(t.game)]) for name, keep in GAME_SLICES.items()},
            "cloud9_opponents": {name: slice_entry([t for t in items if keep(t.game) and t.cloud9_opponent])
                                 for name, keep in GAME_SLICES.items()}}


def top_doc(shares, burned, champs):
    order = np.argsort(-shares, kind="stable")[:C9_TOP]
    return [{"champion": champs[c], "share": round(float(shares[c]), 4), "burned_before": round(float(burned[c]), 4)}
            for c in order]


def c9_doc(case, f, champs, temperature):
    """Per simulated game and team: the top C9_TOP champions by share with their burned-before shares, and the real
    picks when the game was played."""
    games = []
    for g in range(1, len(f.picked) + 1):
        played = case.played.get(g)
        teams = [{"id": tm, "name": name, "top": top_doc(f.picked[g - 1, i], f.burned[g - 1], champs),
                  "real_picks": [champs[c] for c in played[i]] if played else None}
                 for i, (tm, name) in enumerate(zip(case.setup.teams, case.names))]
        games.append({"number": g, "played": played is not None, "teams": teams})
    return {"series_id": case.setup.series_id, "sims": N_SIMS, "temperature": temperature, "sides": SIDE_RULE,
            "games": games}


def write_c9(cases, out, champs, temperature):
    for old in C9_DIR.glob("*.json"):
        old.unlink()
    C9_DIR.mkdir(parents=True, exist_ok=True)
    for case, f in zip(cases, out):
        if case.cloud9 is not None:
            path = C9_DIR / f"{case.setup.series_id}.json"
            path.write_text(json.dumps(c9_doc(case, f, champs, temperature), separators=(",", ":")))


def series_numbers(games, champs, validation_model, model):
    started = time.monotonic()
    validation = collect_cases(games, champs, VALIDATION_START, TEST_START, enough_games)
    selection = choose_temperature(validation, validation_model)
    tuned = time.monotonic()
    cases = collect_cases(games, champs, TEST_START, np.inf, reported_or_cloud9)
    model_out = forecasts(cases, model, selection["chosen"])
    simple_out = forecasts(cases, None, None)
    c9_cases = [c for c in cases if c.cloud9 is not None]
    c9_out = export_forecasts(c9_cases, model, selection["chosen"])
    write_c9(c9_cases, c9_out, champs, selection["chosen"])
    items = team_games(scored_items(cases, model_out, simple_out))
    return {"temperature": selection, "sims": N_SIMS, "k": list(KS), "headline_k": HEADLINE_K,
            "sides": SIDE_RULE, "test": report(items),
            "hit": "share of the team's real picks in game g that are on its top-K list made before game 1",
            "baselines": {"usual": "the five players' recency-weighted pools summed, ignoring burns",
                          "usual_meta": "usual_plus_meta at game 1, ignoring burns",
                          "simple_sim": "the simulator with usual_plus_meta drafting (proportional), so with burns",
                          "usual_burn": "usual times (1 - burned-before-g share from simple_sim)"},
            "best_baseline": "the best baseline per slice and K, chosen after the fact",
            "intervals": f"95% bootstrap percentile intervals, {RESAMPLES} resamples of whole series, seed {SEED}",
            "run_seconds": {"validation": round(tuned - started), "test": round(time.monotonic() - tuned)}}


def main():
    games, champs = load_all()
    doc = series_numbers(games, champs, lgb.Booster(model_file=str(VALIDATION_MODEL_PATH)),
                         lgb.Booster(model_file=str(MODEL_PATH)))
    SERIES_PATH.write_text(json.dumps(doc, indent=2) + "\n")


if __name__ == "__main__":
    main()
