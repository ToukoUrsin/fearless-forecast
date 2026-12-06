import dataclasses
from types import SimpleNamespace

import numpy as np
import pytest

from ff.data import PICK
from ff.features import History
from ff import series_backtest
from ff.series import (MAX_GAMES, ORDER, Board, ModelPolicy, play_game, prepare, run, series_rng, simulate,
                       simulate_many, usual_policy)
from ff.series_backtest import (BASELINES, FORECAST, GAME_SLICES, KS, TeamGame, collect_cases, export_forecasts,
                                forecasts, list_hits, log_loss, mean_rank, report, scored_items, team_games,
                                usual_scores)

EXTRA = [f"Zz{i:02d}" for i in range(40)]


@pytest.fixture
def champs(mini_champs):
    """The fixture's 30 champions are too few for five Fearless games; 40 never-played ones fill the pool."""
    return mini_champs + EXTRA


def history_before(games, champs, t):
    history = History(champs)
    for g in games:
        if g.t < t:
            history.update(g)
    return history


def s5(games):
    return [g for g in games if g.series_id == "s5"]


@pytest.fixture
def s5_setup(late_series_games, champs):
    series = s5(late_series_games)
    return prepare(history_before(late_series_games, champs, series[0].t), series)


def test_setup_takes_game_one_teams_side_and_players(s5_setup):
    assert s5_setup.teams == ("T1", "T2")
    assert [[p[0] for p in team] for team in s5_setup.players] == [["a1", "a2", "a3", "a4", "a5"],
                                                                   ["b1", "b2", "b3", "b4", "b5"]]


def test_order_is_the_real_draft_order():
    assert len(ORDER) == 20
    assert sum(1 for kind, side in ORDER if kind == "p" and side == 0) == 5
    assert sum(1 for kind, side in ORDER if kind == "p" and side == 1) == 5
    assert [kind for kind, _ in ORDER].count("b") == 10


@pytest.mark.parametrize("seed", range(4))
def test_no_champion_is_picked_twice_across_simulated_games(s5_setup, tiny_model, seed):
    out = run(s5_setup, ModelPolicy(tiny_model, 1.0), 1, np.random.default_rng(seed))
    times = out.picked.sum((0, 1))
    assert set(np.unique(times)) <= {0.0, 1.0}
    assert times.sum() == 10 * MAX_GAMES
    for g in range(1, MAX_GAMES):
        assert np.array_equal(out.burned[g], out.picked[:g].sum((0, 1)))
    assert not out.burned[0].any()


def test_a_game_never_uses_a_burned_champion(s5_setup, tiny_model):
    board = Board(s5_setup)
    burned = np.zeros((30, board.n), bool)
    burned[:, :10] = True
    burned[::2, 10:15] = True
    for policy in (ModelPolicy(tiny_model, 0.75), usual_policy):
        blue, red = play_game(board, policy, 2, burned, np.random.default_rng(1))
        assert not (blue & burned).any() and not (red & burned).any() and not (blue & red).any()
        assert (blue.sum(1) == 5).all() and (red.sum(1) == 5).all()


def test_shares_sum_to_five_per_team_game(s5_setup, tiny_model):
    for policy in (ModelPolicy(tiny_model, 1.5), usual_policy):
        out = run(s5_setup, policy, 40, np.random.default_rng(3), games=3)
        assert out.picked.shape == (3, 2, len(s5_setup.sim)) and out.burned.shape == (3, len(s5_setup.sim))
        assert np.allclose(out.picked.sum(-1), 5)
        assert (out.picked <= 1).all() and (out.burned <= 1).all()


def test_simulation_is_deterministic_with_a_fixed_seed(late_series_games, champs, tiny_model):
    series = s5(late_series_games)
    history = history_before(late_series_games, champs, series[0].t)
    first = simulate(history, series, tiny_model, 30, 1.0, np.random.default_rng(7), games=2)
    again = simulate(history, series, tiny_model, 30, 1.0, np.random.default_rng(7), games=2)
    other = simulate(history, series, tiny_model, 30, 1.0, np.random.default_rng(8), games=2)
    assert np.array_equal(first.picked, again.picked) and np.array_equal(first.burned, again.burned)
    assert not np.array_equal(first.picked, other.picked)
    assert series_rng("s5").random() == series_rng("s5").random()


def test_worker_processes_match_a_run_in_process(s5_setup, tiny_model):
    model_string = tiny_model.model_to_string()
    pooled = simulate_many([(s5_setup, 2), (s5_setup, 1)], model_string, 20, 1.0, workers=2)
    local = run(s5_setup, ModelPolicy(tiny_model, 1.0), 20, series_rng("s5"), 2)
    assert np.array_equal(pooled[0].picked, local.picked) and len(pooled[1].picked) == 1
    simple, = simulate_many([(s5_setup, 2)], None, 20, None, workers=1)
    assert np.array_equal(simple.picked, run(s5_setup, usual_policy, 20, series_rng("s5"), 2).picked)


def rotated(game, champs, shift=7):
    """The game with every champion swapped for another one: the same rosters and order, other drafts."""
    swap = {c: champs[(i + shift) % len(champs)] for i, c in enumerate(champs)}
    roster = [{**r, "character_name": swap[r["character_name"]]} for r in game.roster]
    actions = [{**a, "champ": swap[a["champ"]]} for a in game.actions]
    return dataclasses.replace(game, roster=roster, actions=actions)


def test_nothing_from_the_series_reaches_its_forecast(late_series_games, mini_champs, champs, tiny_model):
    changed = [rotated(g, mini_champs) if g.series_id == "s5" else g for g in late_series_games]
    start = s5(late_series_games)[0].t
    case, = collect_cases(late_series_games, champs, start, np.inf, lambda c: True)
    other, = collect_cases(changed, champs, start, np.inf, lambda c: True)
    assert case.setup.series_id == "s5" and sorted(case.played) == [1, 2, 3]
    assert case.played != other.played and case.cloud9 == 0 and case.names == ("Cloud9 Kia", "Team B")
    expected = history_before(late_series_games, champs, start)
    for setup in (case.setup, other.setup):
        for team in setup.players:
            for player_id, _, state in team:
                assert np.array_equal(state.counts, expected.pool_counts(player_id))
        assert np.array_equal(setup.sim, expected.similarity())
    a = run(case.setup, ModelPolicy(tiny_model, 1.0), 25, np.random.default_rng(0), 3)
    b = run(other.setup, ModelPolicy(tiny_model, 1.0), 25, np.random.default_rng(0), 3)
    assert np.array_equal(a.picked, b.picked)


def test_played_games_hold_each_teams_real_picks(late_series_games, champs):
    case, = collect_cases(late_series_games, champs, s5(late_series_games)[0].t, np.inf, lambda c: True)
    index = {c: i for i, c in enumerate(champs)}
    first = s5(late_series_games)[0]
    for i, tm in enumerate(case.setup.teams):
        real = [a["champ"] for a in first.actions if a["type"] == PICK and a["team"] == tm]
        assert case.played[1][i] == [index[c] for c in real]


def test_five_game_export_keeps_scored_rows_identical(late_series_games, champs, tiny_model, monkeypatch):
    actual_simulate_many = series_backtest.simulate_many
    monkeypatch.setattr(series_backtest, "N_SIMS", 8)
    monkeypatch.setattr(series_backtest, "simulate_many",
                        lambda jobs, model, n_sims, temperature: actual_simulate_many(
                            jobs, model, n_sims, temperature, workers=1))
    case, = collect_cases(late_series_games, champs, s5(late_series_games)[0].t, np.inf,
                          lambda c: c.cloud9 is not None)
    assert case.cloud9 == 0 and sorted(case.played) == [1, 2, 3]

    model_out, = forecasts([case], tiny_model, 1.0)
    simple_out, = forecasts([case], None, None)
    before = team_games(scored_items([case], [model_out], [simple_out]))
    before_report = report(before)

    exported, = export_forecasts([case], tiny_model, 1.0)
    assert exported.picked.shape[0] == MAX_GAMES
    assert np.array_equal(exported.picked[:3], model_out.picked)
    assert np.array_equal(exported.burned[:3], model_out.burned)

    model_again, = forecasts([case], tiny_model, 1.0)
    simple_again, = forecasts([case], None, None)
    after = team_games(scored_items([case], [model_again], [simple_again]))
    assert report(after) == before_report
    assert [(t.series_id, t.game, t.team, t.real) for t in after] == [
        (t.series_id, t.game, t.team, t.real) for t in before]
    for old, new in zip(before, after):
        assert old.scores.keys() == new.scores.keys()
        assert all(np.array_equal(old.scores[m], new.scores[m]) for m in old.scores)


def test_list_hits_counts_real_picks_in_the_top_k_with_ties():
    scores = np.array([5.0, 4.0, 3.0, 3.0, 3.0, 0.0])
    assert list_hits(scores, [0, 1], 2) == 1.0
    assert list_hits(scores, [0, 5], 2) == 0.5
    assert list_hits(scores, [2], 3) == pytest.approx(1 / 3)
    assert list_hits(scores, [0, 2, 5], 4) == pytest.approx((1 + 2 / 3) / 3)
    assert list_hits(scores, [], 2) == 0.0


def test_mean_rank_and_log_loss():
    scores = np.array([0.9, 0.5, 0.5, 0.0])
    assert mean_rank(scores, [0]) == 1.0 and mean_rank(scores, [1]) == 2.5 and mean_rank(scores, [0, 3]) == 2.5
    assert log_loss(np.array([1.0, 0.0]), [0]) < 1e-3 < log_loss(np.array([0.5, 0.5]), [0])


def test_baselines_score_from_the_pre_series_pools(late_series_games, champs, tiny_model):
    case, = collect_cases(late_series_games, champs, s5(late_series_games)[0].t, np.inf, lambda c: True)
    f = run(case.setup, ModelPolicy(tiny_model, 1.0), 20, np.random.default_rng(0), 3)
    s = run(case.setup, usual_policy, 20, np.random.default_rng(0), 3)
    items = team_games([(case, f, s)])
    assert [(t.game, t.team) for t in items] == [(1, 0), (2, 0), (3, 0), (1, 1), (2, 1), (3, 1)]
    assert [t.cloud9_opponent for t in items] == [False] * 3 + [True] * 3
    third = items[2]
    usual = usual_scores(case.setup, 0)
    assert np.array_equal(usual, sum(p[2].recent for p in case.setup.players[0]))
    assert np.allclose(third.scores["usual_burn"], usual * (1 - s.burned[2]))
    assert np.array_equal(third.scores[FORECAST], f.picked[2, 0]) and np.array_equal(third.scores["simple_sim"],
                                                                                       s.picked[2, 0])
    assert np.array_equal(items[0].scores["usual_meta"], items[2].scores["usual_meta"])
    assert set(third.scores) == {FORECAST, *BASELINES}


def team_game(series_id, game, forecast_hit, usual_hit, opponent=False):
    """A team-game with one real pick (champion 0) among 30; each method ranks it first (hit) or ties all 30."""
    def scores(hit):
        return np.array([2.0, *[1.0] * 29]) if hit else np.ones(30)
    by_method = {m: scores(usual_hit) for m in BASELINES}
    return TeamGame(series_id, game, 0, opponent, [0], {FORECAST: scores(forecast_hit), **by_method})


def test_report_compares_with_the_best_baseline_per_slice_with_series_intervals():
    items = ([team_game(f"s{i}", g, True, False, opponent=i < 3) for i in range(6) for g in (1, 2, 3)]
             + [team_game("s9", 1, False, True)])
    out = report(items)
    assert set(out) == {"all_teams", "cloud9_opponents"} and set(out["all_teams"]) == set(GAME_SLICES)
    g3 = out["all_teams"]["g3+"]
    assert g3["n"] == 6 and g3["series"] == 6 and set(g3) >= {f"k{k}" for k in KS}
    k15 = g3["k15"]
    assert k15[FORECAST] == 100.0 and k15["best_baseline"]["rate"] == 50.0 and g3["k10"]["baselines"]["usual"] == 33.3
    assert k15["difference"] == 50.0 and k15["ci95"]["difference"] == [50.0, 50.0]
    assert k15["verdict"] == "wins" and set(k15["ci95"]) == {FORECAST, "best_baseline", "difference"}
    assert out["all_teams"]["g1"]["n"] == 7 and out["cloud9_opponents"]["all"]["n"] == 9
    assert out["all_teams"]["g1"]["mean_rank"][FORECAST] > 1.0
    assert report([])["all_teams"]["all"] == {"n": 0, "series": 0}


def test_usual_policy_spreads_over_available_champions(s5_setup):
    board = Board(s5_setup)
    available = np.ones((2, board.n), bool)
    available[1, :] = False
    available[1, 3] = True
    turn = SimpleNamespace(team=0, kind="p", k=6, game=1, n_burned=np.zeros(2))
    groups = [(board.full[0], board.full[1])]
    probs = usual_policy(board, turn, groups, np.zeros(2, int), available)
    assert np.allclose(probs.sum(1), 1) and probs[1, 3] == 1.0
