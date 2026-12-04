from types import SimpleNamespace

import numpy as np

from ff.backtest import best_naive, forecast_rows, numbers, recall, slice_report
from ff.features import BASELINES, COL, FEATURES, SHORTLIST, SKIP_REASONS, baseline_scores
from ff.metrics import SLICES, interval, rank_counts, resample_rates


def toy_features():
    F = np.zeros((4, len(FEATURES)))
    F[:, COL["patch_pres"]] = [0.5, 0.2, 0.1, 0.0]
    F[:, COL["team_bans"]] = [0.0, 1.0, 0.0, 0.0]
    F[:, COL["own_rw"]] = [0.0, 0.0, 2.0, 0.0]
    F[:, COL["own_share"]] = [0.0, 0.3, 0.0, 0.0]
    F[:, COL["opp_rw"]] = [0.0, 0.0, 0.0, 3.0]
    return F


def top(scores):
    return list(np.argsort(-scores, kind="stable"))


def test_baselines_rank_by_their_signal_with_tie_breakers():
    F = toy_features()
    recent = np.array([0.0, 0.0, 4.0, 1.0])
    bans, picks = baseline_scores(F, "b", recent), baseline_scores(F, "p", recent)
    assert set(bans) == set(BASELINES)
    assert top(bans["recent_presence"])[:2] == [2, 3]
    assert top(bans["patch_presence"]) == [0, 1, 2, 3]
    assert top(bans["usual"]) == [1, 0, 2, 3]
    assert top(picks["usual"]) == [2, 1, 0, 3]
    assert top(bans["opp_players"]) == [3, 0, 1, 2]
    assert rank_counts(picks["usual"], 0, np.ones(4, bool)) == (2, 1)


def test_best_naive_takes_the_best_baseline_per_k():
    baselines = {"patch_presence": {"top1": 10.0, "top3": 30.0, "top5": 41.0},
                 "usual": {"top1": 12.0, "top3": 29.0, "top5": 40.0},
                 "opp_players": {"top1": None, "top3": None, "top5": None}}
    assert best_naive(baselines) == {"top1": 12.0, "top3": 30.0, "top5": 41.0,
                                     "baseline": {"top1": "usual", "top3": "patch_presence",
                                                  "top5": "patch_presence"}}


def test_slice_report_counts_every_slice():
    rows = [SimpleNamespace(kind=kind, game_number=n, game_id=f"g{n}", baselines={b: (0, 0) for b in BASELINES})
            for kind in "bp" for n in (1, 3)]
    report = slice_report(rows, [(0, 0), (9, 0), (0, 0), (9, 0)])
    assert set(report) == set(SLICES)
    assert report["all"]["n"] == 4 and report["all"]["model"] == {"top1": 50.0, "top3": 50.0, "top5": 50.0}
    assert report["all_g3+"]["n"] == 2 and report["all_g3+"]["model"]["top5"] == 0.0
    assert report["bans"]["best_naive"]["top1"] == 100.0
    assert report["all"]["difference_top5"] == -50.0
    assert set(report["all"]["ci95"]) == {"model_top5", "best_naive_top5", "difference_top5"}
    assert "ci95" in report["all_g3+"] and "ci95" not in report["bans"]


def test_bootstrap_resamples_whole_games_with_a_fixed_seed():
    games, hits = ["a", "a", "b", "c"], [1, 1, 0, 0.5]
    first, = resample_rates(games, [hits], resamples=200)
    again, = resample_rates(games, [hits], resamples=200)
    assert np.array_equal(first, again) and len(first) == 200
    assert first.min() >= 0 and first.max() <= 100 and len(set(first)) > 1
    lo, hi = interval(first)
    assert 0 <= lo <= 62.5 <= hi <= 100
    same, = resample_rates(["a", "b"], [[1, 1]], resamples=50)
    assert interval(same) == [100.0, 100.0]


def test_numbers_schema(mini_games, mini_champs, tiny_model):
    selection = {"chosen": "mix_0.5", "n": 7, "games": 2, "rates": {"mix_0.5": 50.0}}
    rows, turns = forecast_rows(mini_games, mini_champs, tiny_model, "mix_0.5")
    result = numbers(mini_games, rows, turns, tiny_model, {"num_leaves": 4, "ban_selection": selection})
    assert set(result) >= {"commit", "generated_at", "data", "test", "cloud9_opponents", "candidate_recall",
                           "settings"}
    assert result["data"]["actions"] == {"train": 0, "validation": 0, "test": 100}
    assert result["data"]["games"] == 5 and result["data"]["series"] == 4
    assert result["test"]["all"]["n"] == 100
    assert result["cloud9_opponents"]["all"]["n"] == 40
    assert set(result["test"]["all"]["baselines"]) == set(BASELINES)
    assert result["candidate_recall"]["test"] == 100.0
    assert result["shortlist_recall"] == 100.0
    assert result["data"]["feed"]["all"] == {"games_read": 5, "skipped": {r: 0 for r in SKIP_REASONS}, "games_used": 5}
    assert len(result["test"]["all"]["ci95"]["model_top5"]) == 2
    assert "ci95" in result["cloud9_opponents"]["all"] and "ci95" not in result["cloud9_opponents"]["all_g3+"]
    bans = result["ban_suggestion"]
    assert bans["all"]["n"] == 50 and bans["cloud9"]["n"] == 20
    assert bans["scorer"] == "mix_0.5" and bans["selection"] == selection
    assert "ban_selection" not in result["settings"]
    assert all(set(t.hits) == {"mix_0.5"} for t in turns)
    assert set(bans["all"]) >= {"model", "best_simple", "recent_presence", "real_ban_in_top3", "difference"}
    assert all(len(bans["all"][k]["ci95"]) == 2 for k in ("model", "best_simple", "recent_presence"))


def test_shortlist_recall_is_the_share_of_real_choices_on_the_shortlist():
    rows = [SimpleNamespace(target_cheap_pos=pos) for pos in (0, SHORTLIST - 1, SHORTLIST, 100)]
    assert recall(rows) == 50.0
    assert recall([]) is None
