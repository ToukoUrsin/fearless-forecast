from types import SimpleNamespace

import numpy as np

from ff.backtest import best_naive, numbers, recall, slice_report
from ff.features import BASELINES, COL, FEATURES, SHORTLIST, baseline_scores
from ff.metrics import SLICES, rank_counts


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
    rows = [SimpleNamespace(kind=kind, game_number=n, baselines={b: (0, 0) for b in BASELINES})
            for kind in "bp" for n in (1, 3)]
    report = slice_report(rows, [(0, 0), (9, 0), (0, 0), (9, 0)])
    assert set(report) == set(SLICES)
    assert report["all"]["n"] == 4 and report["all"]["model"] == {"top1": 50.0, "top3": 50.0, "top5": 50.0}
    assert report["all_g3+"]["n"] == 2 and report["all_g3+"]["model"]["top5"] == 0.0
    assert report["bans"]["best_naive"]["top1"] == 100.0


def test_numbers_schema(mini_games, mini_rows, tiny_model):
    result = numbers(mini_games, mini_rows, tiny_model, {"num_leaves": 4})
    assert set(result) >= {"commit", "generated_at", "data", "test", "cloud9_opponents", "candidate_recall",
                           "settings"}
    assert result["data"]["actions"] == {"train": 0, "validation": 0, "test": 100}
    assert result["data"]["games"] == 5 and result["data"]["series"] == 4
    assert result["test"]["all"]["n"] == 100
    assert result["cloud9_opponents"]["all"]["n"] == 40
    assert set(result["test"]["all"]["baselines"]) == set(BASELINES)
    assert result["candidate_recall"]["test"] == 100.0
    assert result["shortlist_recall"] == 100.0


def test_shortlist_recall_is_the_share_of_real_choices_on_the_shortlist():
    rows = [SimpleNamespace(target_cheap_pos=pos) for pos in (0, SHORTLIST - 1, SHORTLIST, 100)]
    assert recall(rows) == 50.0
    assert recall([]) is None
